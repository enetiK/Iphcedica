import React, { useEffect, useRef, useState } from 'react';
import { ARENA_BY_ID, ARENA_SPECS, ArenaId, getArenaObstacles } from '../engine/arenaTerrain';
import {
  BattleState,
  SandboxConfig,
  SandboxEnemyMode,
  findClosestThreat,
} from '../engine/battleSim';
import {
  CounterKind,
  ELEMENT_BY_ID,
  ELEMENTS,
  ENEMY_STRENGTHS,
  EnemyStrengthId,
  MODIFIER_SPECS,
  OPPONENT_ARCHETYPES,
  OpponentArchetype,
  SPATIAL_MODES,
  SpellKind,
  getEnemyStrengthSpec,
} from '../engine/iphcedicaData';
import {
  buildIncantation,
  calcAout,
  calcCost,
  calcCounterCost,
  calcDamage,
  calcDamagePhaseRad,
  calcEnergy,
  calcIntrinsicLoadF,
  formatDegreeLabel,
  getStrongCounterElements,
} from '../engine/iphcedicaMath';
import {
  SpeechEngineSnapshot,
  VOICEVOX_CHARACTERS,
  VOICEVOX_CREDIT_TEXT,
  VoiceSettings,
} from '../engine/speechChant';
import {
  CameraPreset,
  ProjectedCallout,
  ProjectedEnemyBadge,
  ProjectedTelegraph,
} from '../scene/BattlefieldScene';

interface BattleHudProps {
  state: BattleState;
  telegraph: ProjectedTelegraph;
  callouts: ProjectedCallout[];
  enemyBadges: ProjectedEnemyBadge[];
  cameraPreset: CameraPreset;
  muted: boolean;
  voiceSnap: SpeechEngineSnapshot;
  onChargeKey: (code: string) => void;
  onCast: (kind: SpellKind) => void;
  onCounter: (counter: CounterKind) => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onToggleVoice: () => void;
  onUpdateVoiceSettings: (patch: Partial<VoiceSettings>) => void;
  onTestVoiceChant: () => void;
  onTogglePause: () => void;
  onOpenGuide: () => void;
  onRestart: () => void;
  onSandboxPatch: (patch: Partial<SandboxConfig>) => void;
  onSandboxReset: () => void;
  onSandboxVolley: (volley: 'single' | 'burst' | 'dual') => void;
  onSandboxSwitch: (next: {
    archetypeId?: OpponentArchetype['id'];
    arenaId?: ArenaId;
    spatialN?: number;
    strengthId?: EnemyStrengthId;
  }) => void;
  onReturnTitle: () => void;
}

const CAMERA_LABEL: Record<CameraPreset, string> = {
  shoulder: '戦術視点',
  broadside: '側面視点',
  overhead: '俯瞰視点',
};

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const BattleHud: React.FC<BattleHudProps> = ({
  state,
  telegraph,
  callouts,
  enemyBadges,
  cameraPreset,
  muted,
  voiceSnap,
  onChargeKey,
  onCast,
  onCounter,
  onCycleCamera,
  onToggleMute,
  onToggleVoice,
  onUpdateVoiceSettings,
  onTestVoiceChant,
  onTogglePause,
  onOpenGuide,
  onRestart,
  onSandboxPatch,
  onSandboxReset,
  onSandboxVolley,
  onSandboxSwitch,
  onReturnTitle,
}) => {
  const [dockOpen, setDockOpen] = useState(true);
  const [sandboxOpen, setSandboxOpen] = useState(true);
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const voicePopoverRef = useRef<HTMLDivElement | null>(null);
  const [playerGhostHp, setPlayerGhostHp] = useState(state.player.hp);
  const [enemyGhostHp, setEnemyGhostHp] = useState(state.enemy.hp);
  const ghostRafRef = useRef<number>(0);

  // Close Voice Settings popover on outside pointer down
  useEffect(() => {
    if (!voiceMenuOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (voicePopoverRef.current && !voicePopoverRef.current.contains(ev.target as Node)) {
        setVoiceMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [voiceMenuOpen]);

  // Smooth trailing damage ghost bar
  useEffect(() => {
    const tick = () => {
      setPlayerGhostHp((prev) =>
        Math.abs(prev - state.player.hp) < 0.2
          ? state.player.hp
          : prev + (state.player.hp - prev) * 0.14,
      );
      setEnemyGhostHp((prev) =>
        Math.abs(prev - state.enemy.hp) < 0.2
          ? state.enemy.hp
          : prev + (state.enemy.hp - prev) * 0.14,
      );
    };
    ghostRafRef.current = window.setTimeout(tick, 50);
    return () => window.clearTimeout(ghostRafRef.current);
  }, [state.player.hp, state.enemy.hp, playerGhostHp, enemyGhostHp]);

  const { player, enemy, charge, spatialN } = state;
  const playerShields = state.shields.filter((s) => s.owner === 'player');
  const enemyShields = state.shields.filter((s) => s.owner === 'enemy');
  const closestThreat = findClosestThreat(state, 'player');
  const suggestedCounters = closestThreat ? getStrongCounterElements(closestThreat.element) : [];

  const isSkirmish = state.mode === 'skirmish';
  const visibleEnemyIds = state.visibleEnemyIds;
  const visibleCount = visibleEnemyIds.length;
  const remainingEnemies = Math.max(0, state.enemyTotalCount - state.enemyDefeatedCount);

  // Live charge preview metrics (for attack preview & [B] 360° all-visible-enemies preview)
  const hasCharge = charge.element !== null && charge.ain > 0;
  const chargeElem = charge.element ? ELEMENT_BY_ID[charge.element] : null;
  const previewKind: SpellKind =
    charge.modifiers.esse || charge.modifiers.emes ? 'shield' : 'attack';

  let previewChant = '';
  let previewCost = 0;
  let previewAoeCost = 0;
  let previewEnergy = 0;
  let previewDamage = 0;
  let previewOverload = false;

  if (hasCharge && charge.element) {
    const load = calcIntrinsicLoadF(
      charge.element,
      previewKind,
      charge.modifiers,
      charge.barrierFra,
      1,
      1.0,
    );
    previewCost = calcCost(charge.ain, load.f);
    if (visibleCount > 0) {
      const aoeLoad = calcIntrinsicLoadF(
        charge.element,
        'attack_all',
        charge.modifiers,
        charge.barrierFra,
        visibleCount,
        1.0,
      );
      previewAoeCost = calcCost(charge.ain, aoeLoad.f);
    }
    const aout = calcAout(charge.ain);
    previewEnergy = calcEnergy(aout, spatialN, 1.0);
    const phaseRad = calcDamagePhaseRad({
      gapDeg: player.gapDeg,
      attackerHp: player.hp,
      attackerMaxHp: player.maxHp,
      gasDeg: load.gasDeg,
      gdpDeg: enemy.gdpDeg,
    });
    previewDamage = calcDamage(aout, phaseRad, spatialN);
    previewChant = buildIncantation(charge.element, charge.ain, previewKind, charge.modifiers);
    previewOverload = charge.ain >= 8.0;
  }

  // Live Counter-Magic cost calculation against closest hostile projectile
  const counterButtons: Array<{
    kind: CounterKind;
    key: string;
    label: string;
    sub: string;
    valid: boolean;
    cost: number;
    affordable: boolean;
  }> = (
    [
      { kind: 'noi', key: '1', label: 'Noi', sub: '否定' },
      { kind: 'rutesia', key: '2', label: 'Rutesia', sub: '転換' },
      { kind: 'mittis', key: '3', label: 'Mittis', sub: '半反転' },
      { kind: 'zelis', key: '4', label: 'Zelis', sub: '全反転' },
    ] as const
  ).map((item) => {
    if (!closestThreat) {
      return { ...item, valid: false, cost: 0, affordable: false };
    }
    const calc = calcCounterCost(
      item.kind,
      closestThreat.element,
      closestThreat.energy,
      closestThreat.initialCost,
      closestThreat.loadF,
      spatialN,
      closestThreat.casterH,
    );
    return {
      ...item,
      valid: calc.valid,
      cost: calc.cost,
      affordable: calc.valid && player.mana >= calc.cost,
    };
  });

  const isAdventure = state.mode === 'adventure';
  const isMultiEnemy = isSkirmish || isAdventure || state.enemies.length > 1;
  const activeStrength = getEnemyStrengthSpec(state.strengthId);

  const playerHpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
  const playerGhostPct = Math.max(playerHpPct, Math.min(100, (playerGhostHp / player.maxHp) * 100));
  const playerManaPct = Math.max(0, Math.min(100, (player.mana / player.maxMana) * 100));

  const enemyHpPct = Math.max(0, Math.min(100, (enemy.hp / enemy.maxHp) * 100));
  const enemyGhostPct = Math.max(enemyHpPct, Math.min(100, (enemyGhostHp / enemy.maxHp) * 100));
  const enemyManaPct = Math.max(0, Math.min(100, (enemy.mana / enemy.maxMana) * 100));

  const chargeDeg = hasCharge ? Math.min(5, Math.floor(charge.ain / 2)) : 0;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* WORLD-PROJECTED 3D OVERLAYS (Skirmish Enemy Badges, Enemy Telegraph & Clash Callouts) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {isMultiEnemy &&
          enemyBadges.map((b) => {
            const pct = Math.max(0, Math.min(100, (b.hp / Math.max(1, b.maxHp)) * 100));
            return (
              <div
                key={b.id}
                className="absolute -translate-x-1/2 -translate-y-full px-1.5 py-0.5 rounded bg-[#0a0f1a]/88 border"
                style={{
                  left: `${b.x}px`,
                  top: `${b.y}px`,
                  borderColor: b.focused
                    ? '#38bdf8'
                    : b.visible
                      ? 'rgba(245, 215, 130, 0.85)'
                      : 'rgba(100, 116, 139, 0.5)',
                  opacity: b.visible ? 1 : 0.62,
                }}
              >
                <div className="flex items-center justify-between gap-1.5 text-[9px] leading-none whitespace-nowrap">
                  <span
                    className="font-semibold"
                    style={{ color: b.visible ? '#fef3c7' : '#94a3b8' }}
                  >
                    {b.name}
                  </span>
                  {b.visible && (
                    <span className="font-mono-num text-[8px] text-[#f5d782]">視</span>
                  )}
                </div>
                <div className="w-[62px] h-1 bg-slate-900 rounded-xs overflow-hidden mt-0.5">
                  <div
                    className="h-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: b.visible ? '#ef4444' : '#64748b',
                    }}
                  />
                </div>
                {b.castingColor && typeof b.castingProgress === 'number' && (
                  <div className="w-[62px] h-0.5 bg-slate-800 rounded-xs overflow-hidden mt-0.5">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.min(100, Math.max(6, b.castingProgress * 100))}%`,
                        backgroundColor: b.castingColor,
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}

        {!isMultiEnemy && telegraph.visible && (
          <div
            className="absolute -translate-x-1/2 -translate-y-full hud-panel rounded px-2.5 py-1.5 min-w-[170px] max-w-[260px]"
            style={{
              left: `${Math.max(110, Math.min(window.innerWidth - 110, telegraph.x))}px`,
              top: `${Math.max(90, Math.min(window.innerHeight - 160, telegraph.y - 10))}px`,
              borderColor: telegraph.color,
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
              <span style={{ color: telegraph.color }}>敵詠唱 · {telegraph.elementName}</span>
              <span className="font-mono-num text-slate-300">
                {Math.round(telegraph.progress * 100)}%
              </span>
            </div>
            <div className="text-[11px] font-mono-num text-[#faf6ea] truncate mt-0.5">
              {telegraph.incantation}
            </div>
            <div className="h-1 bg-slate-800 rounded-full overflow-hidden mt-1">
              <div
                className="h-full"
                style={{
                  width: `${Math.min(100, Math.max(4, telegraph.progress * 100))}%`,
                  backgroundColor: telegraph.color,
                }}
              />
            </div>
          </div>
        )}

        {callouts.map((c) => {
          const opacity = Math.max(0, 1 - c.age / c.maxAge);
          return (
            <div
              key={c.id}
              className="absolute -translate-x-1/2 -translate-y-1/2 text-xs font-bold font-mono-num whitespace-nowrap hud-text-shadow"
              style={{
                left: `${Math.max(80, Math.min(window.innerWidth - 80, c.x))}px`,
                top: `${Math.max(70, Math.min(window.innerHeight - 130, c.y))}px`,
                color: c.color,
                opacity,
              }}
            >
              {c.text}
            </div>
          );
        })}
      </div>

      {/* TOP PERIMETER HUD */}
      <div className="fixed top-3 inset-x-3.5 flex items-start justify-between gap-3">
        {/* TOP-LEFT: Player Vitality & Defenses */}
        <div className="w-[270px] sm:w-[295px] hud-panel rounded-md px-3 py-2">
          <div className="flex items-baseline justify-between mb-1">
            <span className="text-xs font-bold text-[#e0f2fe] tracking-wide">
              {player.name}
            </span>
            <span className="text-xs font-mono-num text-[#faf6ea]">
              {player.hp.toFixed(1)}
              <span className="text-slate-400"> / {player.maxHp} T</span>
            </span>
          </div>
          {/* HP Bar */}
          <div className="relative h-2.5 bg-slate-900 rounded-xs overflow-hidden border border-slate-700/70">
            <div
              className="absolute inset-y-0 left-0 bg-[#f59e0b]/75"
              style={{ width: `${playerGhostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[#38bdf8]"
              style={{ width: `${playerHpPct}%` }}
            />
          </div>

          {/* Mana Bar */}
          <div className="flex items-baseline justify-between mt-1.5 mb-0.5">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">魔力 Ar</span>
            <span className="text-[11px] font-mono-num text-[#a5f3fc]">
              {player.mana.toFixed(1)}
              <span className="text-slate-500"> / {player.maxMana}</span>
            </span>
          </div>
          <div className="relative h-1.5 bg-slate-900 rounded-xs overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#6366f1]"
              style={{ width: `${playerManaPct}%` }}
            />
          </div>

          {/* Active Shields / Barrier / Recast */}
          {(playerShields.length > 0 || state.barriers.player || player.recastTimer > 0.02) && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-1.5 border-t border-slate-700/50">
              {playerShields.map((sh) => {
                const sp = ELEMENT_BY_ID[sh.element];
                return (
                  <span
                    key={sh.id}
                    className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-900/90 border"
                    style={{ borderColor: sp.colorHex, color: sp.coreHex }}
                  >
                    盾:{sp.name} {sh.energy.toFixed(1)}R
                  </span>
                );
              })}
              {state.barriers.player && (
                <span
                  className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-900/90 border"
                  style={{
                    borderColor: ELEMENT_BY_ID[state.barriers.player.element].colorHex,
                    color: '#f5d782',
                  }}
                >
                  結界:{ELEMENT_BY_ID[state.barriers.player.element].name}{' '}
                  {state.barriers.player.remainingSec.toFixed(1)}s
                </span>
              )}
              {player.recastTimer > 0.02 && (
                <span className="text-[10px] font-mono-num text-amber-300 ml-auto">
                  硬直 {player.recastTimer.toFixed(1)}s
                </span>
              )}
            </div>
          )}
        </div>

        {/* TOP-CENTER: Arena, Elevation, Match Clock, ERI n, Sandbox Toolbar & Transient Toast */}
        <div className="flex flex-col items-center gap-1.5 max-w-[685px]">
          <div className="hud-panel-subtle rounded px-3 py-1 flex items-center gap-2.5 text-[11px] font-mono-num">
            {state.mode === 'sandbox' && (
              <>
                <span className="text-[#38bdf8] font-sans font-bold">サンドボックス</span>
                <span className="text-slate-600">|</span>
              </>
            )}
            {isSkirmish && (
              <>
                <span className="text-[#34d399] font-sans font-bold">多人数戦</span>
                <span className="text-slate-600">|</span>
              </>
            )}
            <span className="text-[#f5d782] font-sans font-semibold">
              {ARENA_BY_ID[state.arenaId].shortName}
            </span>
            <span className="text-slate-600">|</span>
            <span
              className={`font-sans font-semibold ${
                activeStrength.id === 'fierce'
                  ? 'text-rose-300'
                  : activeStrength.id === 'hard'
                    ? 'text-amber-300'
                    : activeStrength.id === 'mild'
                      ? 'text-emerald-300'
                      : 'text-[#7dd3fc]'
              }`}
              title={`敵の強さ: ${activeStrength.shortDesc}`}
            >
              敵:{activeStrength.label}
            </span>
            <span className="text-slate-600">|</span>
            <span className="text-[#d4af6a]">n={spatialN.toFixed(1)}</span>
            {(state.arenaId === 'terraces' ||
              state.arenaId === 'woodland' ||
              state.arenaId === 'wilderness') && (
              <>
                <span className="text-slate-600">|</span>
                <span
                  className={
                    player.pos.y - enemy.pos.y > 0.35
                      ? 'text-[#34d399]'
                      : player.pos.y - enemy.pos.y < -0.35
                        ? 'text-amber-300'
                        : 'text-slate-300'
                  }
                >
                  標高 {player.pos.y >= 0 ? '+' : ''}
                  {player.pos.y.toFixed(1)}m
                </span>
              </>
            )}
            <span className="text-slate-600">|</span>
            <span className="text-[#faf6ea]">{formatClock(state.stats.elapsedSec)}</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300">{CAMERA_LABEL[cameraPreset]}</span>
            {state.mode === 'sandbox' && (
              <>
                <span className="text-slate-600">|</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setSandboxOpen((o) => !o);
                  }}
                  className="pointer-events-auto text-[#7dd3fc] hover:text-white font-sans cursor-pointer whitespace-nowrap"
                >
                  {sandboxOpen ? '設定 ▴' : '設定 ▾'}
                </button>
              </>
            )}
          </div>

          {/* Collapsible Sandbox Control Bar (sleek 2-row strip, keeps 3D arena unobstructed) */}
          {state.mode === 'sandbox' && sandboxOpen && (
            <div className="pointer-events-auto hud-panel rounded-md px-2 py-1.5 space-y-1 text-[10px]">
              {/* Row 1: Sandbox Rules, Enemy AI Behavior & Instant Volley Test */}
              <div className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSandboxPatch({ infiniteMana: !state.sandbox.infiniteMana });
                  }}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                    state.sandbox.infiniteMana
                      ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                      : 'bg-[#101624] border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  魔力∞
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSandboxPatch({ noRecast: !state.sandbox.noRecast });
                  }}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                    state.sandbox.noRecast
                      ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                      : 'bg-[#101624] border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  CTなし
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSandboxPatch({ immortal: !state.sandbox.immortal });
                  }}
                  className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                    state.sandbox.immortal
                      ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                      : 'bg-[#101624] border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  不死身
                </button>

                <span className="text-slate-600 px-0.5">|</span>
                <span className="text-slate-400 whitespace-nowrap">敵:</span>

                {(
                  [
                    { id: 'idle', label: '待機' },
                    { id: 'shield', label: '防壁' },
                    { id: 'attack', label: '通常AI' },
                    { id: 'dual', label: '連射AI' },
                  ] as Array<{ id: SandboxEnemyMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSandboxPatch({ enemyAiMode: m.id });
                    }}
                    className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                      state.sandbox.enemyAiMode === m.id
                        ? 'bg-[#2a2112] border-[#f5d782] text-[#fef3c7] font-semibold'
                        : 'bg-[#101624] border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}

                <span className="text-slate-600 px-0.5">|</span>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSandboxVolley('burst');
                  }}
                  className="px-1.5 py-0.5 rounded border border-amber-500/50 bg-[#251a12] hover:bg-[#352316] text-amber-200 cursor-pointer whitespace-nowrap"
                >
                  2連射
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSandboxVolley('dual');
                  }}
                  className="px-1.5 py-0.5 rounded border border-rose-500/60 bg-[#2b141a] hover:bg-[#3c1922] text-rose-200 cursor-pointer whitespace-nowrap"
                >
                  同時2連
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSandboxReset();
                  }}
                  className="px-1.5 py-0.5 rounded border border-slate-600 bg-[#141c2c] hover:bg-[#1e2940] text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  全回復
                </button>
              </div>

              {/* Row 2: Live Hot-Swap Stage, Enemy & ERI n */}
              <div className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-1 pt-1 border-t border-slate-700/50">
                {ARENA_SPECS.map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSandboxSwitch({ arenaId: ar.id });
                    }}
                    className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                      state.arenaId === ar.id
                        ? 'bg-[#1c263b] border-[#e8c36e] text-[#faf6ea] font-semibold'
                        : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {ar.shortName}
                  </button>
                ))}
                <span className="text-slate-600 px-0.5">|</span>
                {OPPONENT_ARCHETYPES.map((arch) => (
                  <button
                    key={arch.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSandboxSwitch({ archetypeId: arch.id });
                    }}
                    className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                      state.archetype.id === arch.id
                        ? 'bg-[#1c263b] border-[#f5d782] text-[#faf6ea] font-semibold'
                        : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {arch.id === 'ansant'
                      ? 'ルテシア'
                      : arch.id === 'ryusenika'
                        ? 'リューセニカ'
                        : arch.name}
                  </button>
                ))}
                <span className="text-slate-600 px-0.5">|</span>
                {SPATIAL_MODES.map((sm) => (
                  <button
                    key={sm.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSandboxSwitch({ spatialN: sm.n });
                    }}
                    className={`px-1.5 py-0.5 rounded border font-mono-num cursor-pointer whitespace-nowrap ${
                      Math.abs(state.spatialN - sm.n) < 0.05
                        ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                        : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    n={sm.n.toFixed(1)}
                  </button>
                ))}
                <span className="text-slate-600 px-0.5">|</span>
                {ENEMY_STRENGTHS.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSandboxSwitch({ strengthId: tier.id });
                    }}
                    className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                      state.strengthId === tier.id
                        ? 'bg-[#362511] border-[#f59e0b] text-[#fef3c7] font-semibold'
                        : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
                <span className="text-slate-600 px-0.5">|</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onReturnTitle();
                  }}
                  className="px-1.5 py-0.5 rounded border border-slate-600/80 bg-[#141c2c] hover:bg-[#1e2940] text-slate-300 cursor-pointer whitespace-nowrap"
                >
                  タイトル
                </button>
              </div>
            </div>
          )}

          {state.feedbackToast && (
            <div
              className="hud-panel rounded px-3 py-1 text-xs font-semibold text-center"
              style={{
                borderColor:
                  state.feedbackToast.tone === 'warn'
                    ? '#f87171'
                    : state.feedbackToast.tone === 'clash'
                      ? '#f5d782'
                      : '#38bdf8',
                color:
                  state.feedbackToast.tone === 'warn'
                    ? '#fecaca'
                    : state.feedbackToast.tone === 'clash'
                      ? '#fef3c7'
                      : '#e0f2fe',
              }}
            >
              {state.feedbackToast.text}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Enemy Vitality + Compact Utility Icons */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-start gap-2">
            <div className="w-[285px] sm:w-[312px] hud-panel rounded-md px-3 py-2">
              {isAdventure ? (
                <>
                  <div className="flex items-baseline justify-between mb-1">
                    <span className="text-xs font-bold text-[#2dd4bf] tracking-wide">
                      広域探索 · 冒険モード
                    </span>
                    <span className="text-xs font-mono-num text-[#faf6ea]">
                      討伐 <span className="text-[#f5d782] font-bold">{state.enemyDefeatedCount}</span>
                      <span className="text-slate-400"> 体</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num bg-[#0f1726] border border-slate-700/70 rounded px-2 py-1 mb-1.5">
                    <span className="text-slate-300">
                      周囲 <span className="text-[#2dd4bf] font-bold">{remainingEnemies}</span>/5体 · 視界{' '}
                      <span className="text-[#f5d782] font-bold">{visibleCount}</span>
                    </span>
                    <span className="text-[#6ee7b7]">回収 {state.lootCollectedCount}</span>
                  </div>
                  <div className="flex items-baseline justify-between mb-0.5">
                    <span className="text-[10px] text-[#7dd3fc] truncate pr-2">
                      [Space]照準: {enemy.name}
                    </span>
                    <span className="text-[11px] font-mono-num text-[#faf6ea] shrink-0">
                      {enemy.hp.toFixed(1)} / {enemy.maxHp} T
                    </span>
                  </div>
                  <div className="relative h-2 bg-slate-900 rounded-xs overflow-hidden border border-slate-700/70">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#fca5a5]/75"
                      style={{ width: `${enemyGhostPct}%` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 bg-[#ef4444]"
                      style={{ width: `${enemyHpPct}%` }}
                    />
                  </div>
                </>
              ) : isSkirmish ? (
                <>
                  <div className="flex items-baseline justify-between mb-1">
                    <span className="text-xs font-bold text-[#6ee7b7] tracking-wide">
                      森林・多人数戦
                    </span>
                    <span className="text-xs font-mono-num text-[#faf6ea]">
                      残存 <span className="text-[#f5d782] font-bold">{remainingEnemies}</span>
                      <span className="text-slate-400"> / {state.enemyTotalCount} 体</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num bg-[#0f1726] border border-slate-700/70 rounded px-2 py-1 mb-1.5">
                    <span className="text-slate-300">視界360° [B]対象</span>
                    <span
                      className={
                        visibleCount > 0 ? 'text-[#f5d782] font-bold' : 'text-slate-500'
                      }
                    >
                      {visibleCount} 体
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mb-0.5">
                    <span className="text-[10px] text-[#7dd3fc] truncate pr-2">
                      [Space]照準: {enemy.name}
                    </span>
                    <span className="text-[11px] font-mono-num text-[#faf6ea] shrink-0">
                      {enemy.hp.toFixed(1)} / {enemy.maxHp} T
                    </span>
                  </div>
                  <div className="relative h-2 bg-slate-900 rounded-xs overflow-hidden border border-slate-700/70">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#fca5a5]/75"
                      style={{ width: `${enemyGhostPct}%` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 bg-[#ef4444]"
                      style={{ width: `${enemyHpPct}%` }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-baseline justify-between mb-1">
                    <span className="text-xs font-bold text-[#fde68a] tracking-wide pr-2">
                      {enemy.name}
                    </span>
                    <span className="text-xs font-mono-num text-[#faf6ea] shrink-0">
                      {enemy.hp.toFixed(1)}
                      <span className="text-slate-400"> / {enemy.maxHp} T</span>
                    </span>
                  </div>
                  {/* Enemy HP Bar */}
                  <div className="relative h-2.5 bg-slate-900 rounded-xs overflow-hidden border border-slate-700/70">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#fca5a5]/75"
                      style={{ width: `${enemyGhostPct}%` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 bg-[#ef4444]"
                      style={{ width: `${enemyHpPct}%` }}
                    />
                  </div>

                  {/* Enemy Mana Bar & Adaptation H */}
                  <div className="flex items-baseline justify-between mt-1.5 mb-0.5 gap-2">
                    <span className="text-[10px] text-slate-300 whitespace-nowrap">
                      {state.archetype.title} ·{' '}
                      <span className="font-mono-num text-[#7dd3fc]">
                        {state.archetype.hLabel}
                        {activeStrength.duelHMult !== 1
                          ? ` ×${activeStrength.duelHMult.toFixed(2)}`
                          : ''}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono-num text-amber-200/90 shrink-0">
                      {enemy.mana.toFixed(1)} Ar
                    </span>
                  </div>
                  <div className="relative h-1.5 bg-slate-900 rounded-xs overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#d97706]"
                      style={{ width: `${enemyManaPct}%` }}
                    />
                  </div>
                </>
              )}

              {/* Enemy Active Defenses */}
              {(enemyShields.length > 0 || state.barriers.enemy) && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-1.5 border-t border-slate-700/50">
                  {enemyShields.slice(0, 3).map((sh) => {
                    const sp = ELEMENT_BY_ID[sh.element];
                    return (
                      <span
                        key={sh.id}
                        className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-900/90 border"
                        style={{ borderColor: sp.colorHex, color: sp.coreHex }}
                      >
                        盾:{sp.name} {sh.energy.toFixed(1)}R
                      </span>
                    );
                  })}
                  {state.barriers.enemy && (
                    <span
                      className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-900/90 border"
                      style={{
                        borderColor: ELEMENT_BY_ID[state.barriers.enemy.element].colorHex,
                        color: '#fde68a',
                      }}
                    >
                      結界:{ELEMENT_BY_ID[state.barriers.enemy.element].name}{' '}
                      {state.barriers.enemy.remainingSec.toFixed(1)}s
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Utility Square Buttons (3x2 grid, tabIndex=-1 + blur on click) */}
            <div ref={voicePopoverRef} className="pointer-events-auto relative flex flex-col gap-1">
              <div className="flex gap-1">
                <button
                  type="button"
                  tabIndex={-1}
                  title="カメラ切替 (F2)"
                  aria-label="カメラ切替"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleCamera();
                  }}
                  className="w-8 h-8 hud-panel rounded flex items-center justify-center text-slate-200 hover:border-[#f5d782] cursor-pointer"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  title="術式辞典 (F1)"
                  aria-label="術式辞典"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenGuide();
                  }}
                  className="w-8 h-8 hud-panel rounded flex items-center justify-center text-slate-200 hover:border-[#f5d782] cursor-pointer text-xs font-mono-num font-bold"
                >
                  ?
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  title="一時停止 (Tab)"
                  aria-label="一時停止"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePause();
                  }}
                  className="w-8 h-8 hud-panel rounded flex items-center justify-center text-slate-200 hover:border-[#f5d782] cursor-pointer"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1" />
                    <rect x="14" y="4" width="4" height="16" rx="1" />
                  </svg>
                </button>
              </div>
              <div className="flex gap-1 justify-end">
                <button
                  type="button"
                  tabIndex={-1}
                  data-voice-settings-btn="true"
                  title={`詠唱音声: ${voiceSnap.settings.enabled && !muted ? 'ON' : 'OFF'} (F4で切替 / クリックで設定)`}
                  aria-label="詠唱音声設定"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setVoiceMenuOpen((o) => !o);
                  }}
                  className={`w-8 h-8 hud-panel rounded flex items-center justify-center cursor-pointer transition-colors ${
                    voiceSnap.speaking
                      ? 'border-[#38bdf8] text-[#7dd3fc]'
                      : voiceSnap.settings.enabled && !muted
                        ? 'text-[#f5d782] hover:border-[#f5d782]'
                        : 'text-slate-500 hover:border-slate-500'
                  }`}
                >
                  {voiceSnap.settings.enabled && !muted ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 14a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z" />
                      <line x1="9" y1="9.5" x2="9" y2="11.5" />
                      <line x1="12.5" y1="8" x2="12.5" y2="13" />
                      <line x1="16" y1="9.5" x2="16" y2="11.5" />
                    </svg>
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="2" y1="2" x2="22" y2="22" />
                      <path d="M21 14a2 2 0 0 1-2 2h-1" />
                      <path d="M13 16H8l-4 4V5a2 2 0 0 1 2-2h1" />
                      <path d="M12 3h7a2 2 0 0 1 2 2v6" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  title={muted ? '音声オン (F3)' : 'ミュート (F3)'}
                  aria-label="音声切替"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMute();
                  }}
                  className="w-8 h-8 hud-panel rounded flex items-center justify-center text-slate-200 hover:border-[#f5d782] cursor-pointer"
                >
                  {muted ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M11 5L6 9H2v6h4l5 4V5z" />
                      <line x1="23" y1="9" x2="17" y2="15" />
                      <line x1="17" y1="9" x2="23" y2="15" />
                    </svg>
                  ) : (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M11 5L6 9H2v6h4l5 4V5z" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  title="リスタート"
                  aria-label="リスタート"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onRestart();
                  }}
                  className="w-8 h-8 hud-panel rounded flex items-center justify-center text-slate-200 hover:border-[#f5d782] cursor-pointer"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                </button>
              </div>

              {/* Compact Anchored Voice Chant Settings Popover */}
              {voiceMenuOpen && (
                <div className="absolute right-0 top-[74px] w-[264px] hud-panel rounded-md p-2.5 space-y-2 text-[11px] z-30">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/60">
                    <span className="font-semibold text-[#faf6ea] whitespace-nowrap">
                      自動詠唱音声 <span className="font-mono-num text-[10px] text-slate-400">F4</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onToggleVoice();
                        }}
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                          voiceSnap.settings.enabled
                            ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe]'
                            : 'bg-[#101624] border-slate-700 text-slate-400'
                        }`}
                      >
                        {voiceSnap.settings.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        tabIndex={-1}
                        disabled={!voiceSnap.supported || muted}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onTestVoiceChant();
                        }}
                        className="px-2 py-0.5 rounded border border-[#e8c36e]/60 bg-[#241d11] hover:bg-[#332817] text-[#fef3c7] text-[10px] cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        テスト再生
                      </button>
                    </div>
                  </div>

                  {!voiceSnap.supported ? (
                    <div className="text-[10px] text-amber-300 leading-relaxed">
                      このブラウザは音声再生 API に非対応です。
                    </div>
                  ) : (
                    <>
                      {/* Voice Engine Mode (VOICEVOX pre-rendered WAV vs Web Speech API) */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">音声方式</span>
                        <div className="flex gap-1">
                          {(
                            [
                              { id: 'voicevox', label: 'VOICEVOX' },
                              { id: 'webspeech', label: 'ブラウザTTS' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onUpdateVoiceSettings({ engine: opt.id });
                              }}
                              className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer whitespace-nowrap ${
                                voiceSnap.settings.engine === opt.id
                                  ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                                  : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Target Speaker Scope */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-400 whitespace-nowrap">詠唱対象</span>
                        <div className="flex gap-1">
                          {(
                            [
                              { id: 'both', label: '自分＋敵' },
                              { id: 'player', label: '自分のみ' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onUpdateVoiceSettings({ scope: opt.id });
                              }}
                              className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer whitespace-nowrap ${
                                voiceSnap.settings.scope === opt.id
                                  ? 'bg-[#1c263b] border-[#f5d782] text-[#faf6ea] font-semibold'
                                  : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {voiceSnap.settings.engine === 'voicevox' ? (
                        <>
                          {/* Player VOICEVOX Character */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">自分音声</span>
                            <div className="flex gap-1">
                              {VOICEVOX_CHARACTERS.map((ch) => (
                                <button
                                  key={ch.id}
                                  type="button"
                                  tabIndex={-1}
                                  onClick={(e) => {
                                    e.currentTarget.blur();
                                    onUpdateVoiceSettings({ playerVoice: ch.id });
                                  }}
                                  className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer whitespace-nowrap ${
                                    voiceSnap.settings.playerVoice === ch.id
                                      ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                                      : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {ch.shortLabel}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Enemy VOICEVOX Character */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">敵音声</span>
                            <div className="flex gap-1">
                              {VOICEVOX_CHARACTERS.map((ch) => (
                                <button
                                  key={ch.id}
                                  type="button"
                                  tabIndex={-1}
                                  onClick={(e) => {
                                    e.currentTarget.blur();
                                    onUpdateVoiceSettings({ enemyVoice: ch.id });
                                  }}
                                  className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer whitespace-nowrap ${
                                    voiceSnap.settings.enemyVoice === ch.id
                                      ? 'bg-[#2a1829] border-[#f472b6] text-[#fce7f3] font-semibold'
                                      : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {ch.shortLabel}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* VOICEVOX Playback Rate Fine-Tune */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">再生速度</span>
                            <div className="flex gap-1">
                              {[0.85, 1.0, 1.15, 1.3].map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  tabIndex={-1}
                                  onClick={(e) => {
                                    e.currentTarget.blur();
                                    onUpdateVoiceSettings({ voicevoxRate: r });
                                  }}
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-num cursor-pointer whitespace-nowrap ${
                                    Math.abs(voiceSnap.settings.voicevoxRate - r) < 0.04
                                      ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                                      : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {r === 1.0 ? '標準' : `${r.toFixed(2).replace(/0$/, '')}x`}
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          {/* Phonetic Reading Mode */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">読み上げ</span>
                            <div className="flex gap-1">
                              {(
                                [
                                  { id: 'latin', label: '英語ローマ字' },
                                  { id: 'katakana', label: 'カタカナ音韻' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  tabIndex={-1}
                                  onClick={(e) => {
                                    e.currentTarget.blur();
                                    onUpdateVoiceSettings({ pronunciation: opt.id });
                                  }}
                                  className={`px-2 py-0.5 rounded border text-[10px] cursor-pointer whitespace-nowrap ${
                                    voiceSnap.settings.pronunciation === opt.id
                                      ? 'bg-[#1c263b] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                                      : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Speaking Rate */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">詠唱速度</span>
                            <div className="flex gap-1">
                              {[1.0, 1.2, 1.35, 1.5].map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  tabIndex={-1}
                                  onClick={(e) => {
                                    e.currentTarget.blur();
                                    onUpdateVoiceSettings({ rate: r });
                                  }}
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-num cursor-pointer whitespace-nowrap ${
                                    Math.abs(voiceSnap.settings.rate - r) < 0.04
                                      ? 'bg-[#17304d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                                      : 'bg-[#0e1420] border-slate-700/70 text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {r.toFixed(r === 1.35 ? 2 : 1)}x
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Browser Voice Selector */}
                          {voiceSnap.voices.length > 0 && (
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-[10px] text-slate-400 whitespace-nowrap">声質</span>
                              <select
                                tabIndex={-1}
                                value={voiceSnap.settings.voiceUri ?? ''}
                                onChange={(e) => {
                                  onUpdateVoiceSettings({ voiceUri: e.target.value || null });
                                  e.currentTarget.blur();
                                }}
                                className="flex-1 min-w-0 bg-[#0e1420] border border-slate-700/80 rounded px-1.5 py-0.5 text-[10px] text-slate-200 truncate"
                              >
                                <option value="">自動選択</option>
                                {voiceSnap.voices.map((v) => (
                                  <option key={v.voiceURI} value={v.voiceURI}>
                                    {v.name} ({v.lang})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </>
                      )}

                      {voiceSnap.lastSpokenDisplay && (
                        <div className="pt-1 border-t border-slate-700/50 text-[10px] text-slate-400 truncate">
                          直前詠唱:{' '}
                          <span className="font-mono-num text-[#f5d782]">
                            {voiceSnap.lastSpokenDisplay}
                          </span>
                        </div>
                      )}

                      <div className="pt-1 border-t border-slate-700/50 text-[9px] text-slate-400 leading-snug">
                        {VOICEVOX_CREDIT_TEXT}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Compact 360° LOS Tactical Radar in Skirmish / Woodland / Adventure */}
          {(isMultiEnemy || state.arenaId === 'woodland' || state.arenaId === 'wilderness') && (() => {
            const isWildernessRadar = state.arenaId === 'wilderness' || isAdventure;
            const radarHalf = isWildernessRadar ? 62 : 45;
            const dotScale = isWildernessRadar ? 1.32 : 1.0;
            const viewBoxStr = isWildernessRadar
              ? `${(player.pos.x - radarHalf).toFixed(1)} ${(player.pos.z - radarHalf).toFixed(1)} ${radarHalf * 2} ${radarHalf * 2}`
              : '-45 -45 90 90';
            return (
              <div className="hud-panel rounded-md p-1.5 flex flex-col items-center">
                <svg
                  width={isWildernessRadar ? 116 : 132}
                  height={isWildernessRadar ? 116 : 132}
                  viewBox={viewBoxStr}
                  aria-label="360度戦術レーダー"
                  className="rounded bg-[#0a1019]"
                >
                  {/* Playable arena boundary & central courtyard / despawn horizon */}
                  <circle
                    cx="0"
                    cy="0"
                    r={isWildernessRadar ? 135 : 42}
                    fill="none"
                    stroke="rgba(212, 175, 106, 0.35)"
                    strokeWidth={0.9 * dotScale}
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="10.6"
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.22)"
                    strokeWidth={0.7 * dotScale}
                  />
                  {isWildernessRadar && (
                    <circle
                      cx={player.pos.x}
                      cy={player.pos.z}
                      r="58"
                      fill="none"
                      stroke="rgba(45, 212, 191, 0.2)"
                      strokeWidth="0.9"
                      strokeDasharray="2.5 2.0"
                    />
                  )}
                  {/* Buildings, walls, watchtower & playable trees */}
                  {getArenaObstacles(state.arenaId)
                    .filter(
                      (obs) =>
                        !isWildernessRadar ||
                        Math.hypot(obs.x - player.pos.x, obs.z - player.pos.z) <= 72,
                    )
                    .map((obs) => {
                      if (obs.shape === 'box') {
                        const hw = obs.halfW ?? obs.radius;
                        const hd = obs.halfD ?? obs.radius;
                        return (
                          <rect
                            key={obs.id}
                            x={obs.x - hw}
                            y={obs.z - hd}
                            width={hw * 2}
                            height={hd * 2}
                            fill={obs.style === 'tower' ? '#64748b' : '#475569'}
                            stroke="#94a3b8"
                            strokeWidth={0.45 * dotScale}
                          />
                        );
                      }
                      return (
                        <circle
                          key={obs.id}
                          cx={obs.x}
                          cy={obs.z}
                          r={Math.max(1.1, obs.radius * 1.15)}
                          fill={obs.style === 'tree' ? 'rgba(52, 211, 153, 0.45)' : '#64748b'}
                        />
                      );
                    })}
                  {/* 360° LOS rays to visible enemies */}
                  {state.enemies
                    .filter((e) => e.hp > 0 && visibleEnemyIds.includes(e.id))
                    .map((e) => (
                      <line
                        key={`los-${e.id}`}
                        x1={player.pos.x}
                        y1={player.pos.z}
                        x2={e.pos.x}
                        y2={e.pos.z}
                        stroke="rgba(245, 215, 130, 0.32)"
                        strokeWidth={0.7 * dotScale}
                        strokeDasharray="1.8 1.4"
                      />
                    ))}
                  {/* Adventure Heal Orbs */}
                  {state.lootDrops.map((drop) => (
                    <polygon
                      key={`loot-${drop.id}`}
                      points={`${drop.pos.x},${drop.pos.z - 2.3 * dotScale} ${drop.pos.x + 2.3 * dotScale},${drop.pos.z} ${drop.pos.x},${drop.pos.z + 2.3 * dotScale} ${drop.pos.x - 2.3 * dotScale},${drop.pos.z}`}
                      fill="#34d399"
                      stroke="#d1fae5"
                      strokeWidth={0.7 * dotScale}
                    />
                  ))}
                  {/* Enemies (Gold = 360° Visible [B] Target, Dim Hollow = Occluded behind cover) */}
                  {state.enemies
                    .filter((e) => e.hp > 0)
                    .map((e) => {
                      const vis = visibleEnemyIds.includes(e.id);
                      const foc = e.id === state.focusedEnemyId;
                      return (
                        <g key={e.id}>
                          {foc && (
                            <circle
                              cx={e.pos.x}
                              cy={e.pos.z}
                              r={3.2 * dotScale}
                              fill="none"
                              stroke="#38bdf8"
                              strokeWidth={0.85 * dotScale}
                            />
                          )}
                          <circle
                            cx={e.pos.x}
                            cy={e.pos.z}
                            r={(vis ? 2.1 : 1.7) * dotScale}
                            fill={vis ? '#f5d782' : 'none'}
                            stroke={vis ? '#fef08a' : '#64748b'}
                            strokeWidth={0.9 * dotScale}
                          />
                        </g>
                      );
                    })}
                  {/* Player Marker */}
                  <circle
                    cx={player.pos.x}
                    cy={player.pos.z}
                    r={2.4 * dotScale}
                    fill="#38bdf8"
                    stroke="#e0f2fe"
                    strokeWidth={0.8 * dotScale}
                  />
                </svg>
                <div className="w-full flex items-center justify-between text-[9px] font-mono-num text-slate-400 mt-1 px-0.5 gap-1">
                  <span className="text-[#f5d782]">●視界({visibleCount})</span>
                  {isWildernessRadar ? (
                    <span className="text-[#34d399]">◆回復({state.lootDrops.length})</span>
                  ) : (
                    <span>○遮蔽</span>
                  )}
                  <span className="text-[#38bdf8]">●自分</span>
                </div>
              </div>
            );
          })()}

          {/* Unobtrusive 2-line Combat Log */}
          {state.logs.length > 0 && (
            <div className="w-[275px] space-y-0.5 text-right pr-1">
              {state.logs.slice(0, 2).map((log) => (
                <div
                  key={log.id}
                  className="text-[10px] font-mono-num truncate hud-text-shadow"
                  style={{ color: log.accentHex }}
                >
                  {log.incantation} <span className="text-slate-300">— {log.detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM COLLAPSIBLE ARCANE KEYBOARD DOCK */}
      <div className="fixed bottom-2.5 inset-x-3 flex flex-col items-center pointer-events-none">
        <div className="pointer-events-auto flex flex-col items-center w-full max-w-[960px]">
          {/* Collapse Toggle Tab */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              setDockOpen((o) => !o);
            }}
            className="hud-panel-subtle rounded-t px-3 py-0.5 text-[10px] font-mono-num text-slate-300 hover:text-[#f5d782] border-b-0 cursor-pointer"
          >
            {dockOpen ? '▾ 術式コンソールを隠す' : '▴ 術式コンソールを表示 (WASD + 右手3×3)'}
          </button>

          {dockOpen && (
            <div className="w-full hud-panel rounded-md px-2.5 py-2 space-y-1.5">
              {/* Row A: Live Incantation Preview + Cast Triggers + Counter-Magic 1-4 */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-700/50">
                {/* Left: Incantation & CDE Readout */}
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {hasCharge && chargeElem ? (
                    <>
                      <span
                        className="px-2 py-0.5 rounded text-xs font-bold shrink-0 text-[#0b0f18]"
                        style={{ backgroundColor: chargeElem.colorHex }}
                      >
                        {chargeElem.name} {formatDegreeLabel(charge.ain)}
                      </span>
                      <span className="text-xs font-mono-num font-semibold text-[#faf6ea] truncate">
                        {previewChant}
                      </span>
                      <div className="hidden md:flex items-center gap-2 text-[11px] font-mono-num shrink-0">
                        <span
                          className={
                            previewCost > player.mana ? 'text-red-400 font-bold' : 'text-[#a5f3fc]'
                          }
                        >
                          C:{previewCost.toFixed(1)}Ar
                        </span>
                        <span className="text-[#f5d782]">E:{previewEnergy.toFixed(1)}R</span>
                        <span className="text-slate-300">D:{previewDamage.toFixed(1)}T</span>
                        {previewOverload && (
                          <span className="text-[10px] px-1 py-0.5 rounded bg-red-950/90 border border-red-500/70 text-red-200">
                            過負荷
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400 truncate">
                      <span className="font-mono-num text-[#38bdf8]">[WASD]</span> 移動 ·{' '}
                      <span className="font-mono-num text-[#d4af6a]">[右手3×3]</span> 連打チャージ
                      {closestThreat && (
                        <span className="ml-2 text-amber-300 font-semibold">
                          ⚠ 飛来: {ELEMENT_BY_ID[closestThreat.element].name}{' '}
                          {closestThreat.energy.toFixed(1)}R
                        </span>
                      )}
                    </span>
                  )}
                </div>

                {/* Center: Action Cast Triggers (Space=Attack, B=360° All Visible Enemies, Shift=Defense, Enter=Barrier) */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={!hasCharge}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCast('attack');
                    }}
                    className={`keycap-btn px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      hasCharge ? 'text-[#faf6ea] border-[#e8c36e]/60' : 'text-slate-500 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono-num text-[#d4af6a] mr-1">Space</span>攻撃
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={!hasCharge || visibleCount === 0}
                    title={
                      hasCharge && visibleCount > 0
                        ? `視界内360°の全敵(${visibleCount}体)へ全体攻撃 — 消費魔力 ${previewAoeCost.toFixed(1)}Ar`
                        : '遮蔽物に隠れていない360°視界内の全敵を同時攻撃'
                    }
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCast('attack_all');
                    }}
                    className={`keycap-btn px-2 py-1 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                      hasCharge && visibleCount > 0
                        ? previewAoeCost > player.mana
                          ? 'text-rose-200 border-rose-500/70 bg-[#2a131a]'
                          : 'text-[#fef3c7] border-[#f5d782] bg-[#2a2112]'
                        : 'text-slate-500 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono-num text-[#f5d782] mr-1">B</span>
                    全体({visibleCount})
                    {hasCharge && visibleCount > 0 && (
                      <span className="ml-1 font-mono-num text-[9px] text-[#7dd3fc]">
                        {previewAoeCost.toFixed(0)}Ar
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={!hasCharge}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCast('shield');
                    }}
                    className={`keycap-btn px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      hasCharge ? 'text-[#e0f2fe] border-[#38bdf8]/60' : 'text-slate-500 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono-num text-[#38bdf8] mr-1">Shift</span>防御
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={!hasCharge}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCast('barrier');
                    }}
                    className={`keycap-btn px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      hasCharge ? 'text-[#fef3c7] border-amber-400/60' : 'text-slate-500 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <span className="font-mono-num text-amber-300 mr-1">Enter</span>結界({charge.barrierFra}fra)
                  </button>
                </div>

                {/* Right: Immediate Counter-Arcane Arts (1-4) */}
                <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-slate-700/60">
                  {counterButtons.map((cb) => (
                    <button
                      key={cb.kind}
                      type="button"
                      tabIndex={-1}
                      disabled={!cb.affordable}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onCounter(cb.kind);
                      }}
                      title={`${cb.label} (${cb.sub})`}
                      className={`keycap-btn px-1.5 py-1 rounded text-[10px] font-mono-num flex items-center gap-1 cursor-pointer ${
                        cb.affordable
                          ? 'border-[#f5d782] text-[#faf6ea]'
                          : 'text-slate-500 opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <span className="text-[#d4af6a] font-bold">{cb.key}</span>
                      <span>{cb.label}</span>
                      {closestThreat && cb.valid && (
                        <span className={cb.affordable ? 'text-[#7dd3fc]' : 'text-red-400'}>
                          {cb.cost.toFixed(0)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row B: Left-Hand WASD/Aux/Modifiers + Right-Hand 3x3 Element Matrix */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Left Hand: WASD Indicator + Fine-Tuning & Modifiers */}
                <div className="flex items-center gap-2.5">
                  {/* Compact WASD visual cue */}
                  <div className="hidden sm:grid grid-cols-3 gap-0.5 text-[9px] font-mono-num text-center w-[66px]">
                    <span />
                    <span
                      className={`py-0.5 rounded border ${
                        state.playerMove.z < 0
                          ? 'bg-[#1a3352] border-[#38bdf8] text-[#e0f2fe]'
                          : 'bg-[#101624] border-slate-700/70 text-slate-400'
                      }`}
                    >
                      W
                    </span>
                    <span />
                    <span
                      className={`py-0.5 rounded border ${
                        state.playerMove.x < 0
                          ? 'bg-[#1a3352] border-[#38bdf8] text-[#e0f2fe]'
                          : 'bg-[#101624] border-slate-700/70 text-slate-400'
                      }`}
                    >
                      A
                    </span>
                    <span
                      className={`py-0.5 rounded border ${
                        state.playerMove.z > 0
                          ? 'bg-[#1a3352] border-[#38bdf8] text-[#e0f2fe]'
                          : 'bg-[#101624] border-slate-700/70 text-slate-400'
                      }`}
                    >
                      S
                    </span>
                    <span
                      className={`py-0.5 rounded border ${
                        state.playerMove.x > 0
                          ? 'bg-[#1a3352] border-[#38bdf8] text-[#e0f2fe]'
                          : 'bg-[#101624] border-slate-700/70 text-slate-400'
                      }`}
                    >
                      D
                    </span>
                  </div>

                  {/* Auxiliary + Modifiers in 2 neat rows */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                      {[
                        { code: 'KeyP', k: 'P', lbl: '+1分' },
                        { code: 'Semicolon', k: ';', lbl: '半度' },
                        { code: 'Slash', k: '/', lbl: '-1分' },
                        { code: 'KeyN', k: 'N', lbl: `${charge.barrierFra}fra` },
                        { code: 'Backspace', k: 'BS', lbl: '消' },
                      ].map((aux) => (
                        <button
                          key={aux.code}
                          type="button"
                          tabIndex={-1}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onChargeKey(aux.code);
                          }}
                          className="keycap-btn px-1.5 py-0.5 rounded text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer"
                        >
                          <span className="font-mono-num text-[#d4af6a] font-bold">{aux.k}</span>
                          <span className="text-[9px] text-slate-400">{aux.lbl}</span>
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { flag: 'legtha', spec: MODIFIER_SPECS.legtha },
                          { flag: 'maias', spec: MODIFIER_SPECS.maias },
                          { flag: 'esse', spec: MODIFIER_SPECS.esse },
                          { flag: 'emes', spec: MODIFIER_SPECS.emes },
                        ] as const
                      ).map(({ flag, spec }) => {
                        const active = charge.modifiers[flag];
                        return (
                          <button
                            key={flag}
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onChargeKey(spec.code);
                            }}
                            title={`${spec.word} (${spec.label}) +${spec.feAdd} Fe`}
                            className={`keycap-btn px-2 py-0.5 rounded text-[10px] flex items-center gap-1 cursor-pointer ${
                              active ? 'border-[#38bdf8] bg-[#162a42] text-[#e0f2fe]' : 'text-slate-300'
                            }`}
                          >
                            <span className="font-mono-num font-bold text-[#7dd3fc]">{spec.key}</span>
                            <span className="text-[9px]">{spec.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right Hand: 3x3 Element Matrix (U I O / J K L / M < >) */}
                <div className="grid grid-cols-3 gap-1">
                  {ELEMENTS.map((el) => {
                    const isSelected = charge.element === el.id;
                    const isSuggested = suggestedCounters.includes(el.id);
                    return (
                      <button
                        key={el.id}
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onChargeKey(el.code);
                        }}
                        title={`${el.name} (${el.root}) — ${el.roleHint}`}
                        className="keycap-btn relative px-2 py-0.5 rounded min-w-[74px] flex items-center justify-between gap-1.5 leading-tight cursor-pointer"
                        style={{
                          borderColor: isSelected
                            ? el.colorHex
                            : isSuggested
                              ? '#f5d782'
                              : undefined,
                          backgroundColor: isSelected ? 'rgba(30, 41, 59, 0.98)' : undefined,
                        }}
                      >
                        <div className="flex items-center gap-1">
                          <span
                            className="text-[10px] font-mono-num font-bold w-3 text-center"
                            style={{ color: el.colorHex }}
                          >
                            {el.key}
                          </span>
                          <span className="text-[11px] font-bold text-[#faf6ea]">{el.name}</span>
                        </div>
                        <div className="flex items-center gap-0.5">
                          {isSelected ? (
                            [1, 2, 3, 4, 5].map((d) => (
                              <span
                                key={d}
                                className="w-1 h-1.5 rounded-xs"
                                style={{
                                  backgroundColor:
                                    d <= chargeDeg ? el.colorHex : 'rgba(148,163,184,0.28)',
                                }}
                              />
                            ))
                          ) : isSuggested ? (
                            <span className="text-[8px] font-mono-num text-[#f5d782]">強</span>
                          ) : el.isHomeBump ? (
                            <span
                              className="w-2.5 h-0.5 rounded-full opacity-80"
                              style={{ backgroundColor: el.colorHex }}
                            />
                          ) : (
                            <span className="text-[8px] font-mono-num text-slate-500">
                              {el.f1.toFixed(1)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
