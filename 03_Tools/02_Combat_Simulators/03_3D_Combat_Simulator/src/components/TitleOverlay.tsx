import React from 'react';
import { ARENA_SPECS, ArenaId } from '../engine/arenaTerrain';
import {
  ENEMY_STRENGTHS,
  EnemyStrengthId,
  OPPONENT_ARCHETYPES,
  OpponentArchetype,
  SPATIAL_MODES,
  SpatialModeSpec,
  getEnemyStrengthSpec,
} from '../engine/iphcedicaData';
import { VOICEVOX_CREDIT_TEXT } from '../engine/speechChant';

interface TitleOverlayProps {
  selectedArchetype: OpponentArchetype['id'];
  selectedArenaId: ArenaId;
  selectedSpatialN: number;
  selectedStrength: EnemyStrengthId;
  onSelectArchetype: (id: OpponentArchetype['id']) => void;
  onSelectArena: (id: ArenaId) => void;
  onSelectSpatialN: (n: number) => void;
  onSelectStrength: (id: EnemyStrengthId) => void;
  onStart: () => void;
  onStartSkirmish: () => void;
  onStartAdventure: () => void;
  onStartSandbox: () => void;
  onOpenGuide: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  selectedArchetype,
  selectedArenaId,
  selectedSpatialN,
  selectedStrength,
  onSelectArchetype,
  onSelectArena,
  onSelectSpatialN,
  onSelectStrength,
  onStart,
  onStartSkirmish,
  onStartAdventure,
  onStartSandbox,
  onOpenGuide,
}) => {
  const activeArch =
    OPPONENT_ARCHETYPES.find((a) => a.id === selectedArchetype) ?? OPPONENT_ARCHETYPES[0];
  const activeArena =
    ARENA_SPECS.find((a) => a.id === selectedArenaId) ?? ARENA_SPECS[0];
  const activeSpatial: SpatialModeSpec =
    SPATIAL_MODES.find((m) => Math.abs(m.n - selectedSpatialN) < 0.05) ?? SPATIAL_MODES[1];
  const activeStrength = getEnemyStrengthSpec(selectedStrength);
  const effectiveDuelHp = Math.round(activeArch.hp * activeStrength.duelHpMult);
  const effectiveDuelMana = Math.round(activeArch.mana * activeStrength.duelManaMult);

  return (
    <div className="fixed inset-0 z-30 pointer-events-none select-none flex flex-col justify-between p-5 md:p-8">
      {/* Subtle left-edge readability scrim — leaves right/center 3D sanctuary fully open */}
      <div
        className="fixed inset-y-0 left-0 w-full max-w-[580px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8,11,19,0.88) 0%, rgba(8,11,19,0.58) 65%, rgba(8,11,19,0) 100%)',
        }}
      />

      {/* Top Left: Bespoke Astrolabe Emblem + Title + Duel Configuration */}
      <div className="relative z-10 max-w-[540px] pointer-events-auto">
        <div className="flex items-center gap-3.5 mb-1">
          <svg
            width="40"
            height="40"
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle cx="24" cy="24" r="20" stroke="#d4af6a" strokeWidth="1.4" opacity="0.85" />
            <circle cx="24" cy="24" r="14" stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="3 3" />
            <polygon
              points="24,5 28.5,19.5 43,24 28.5,28.5 24,43 19.5,28.5 5,24 19.5,19.5"
              stroke="#f5d782"
              strokeWidth="1.3"
              fill="rgba(245, 215, 130, 0.12)"
            />
            <circle cx="24" cy="24" r="3.2" fill="#38bdf8" />
          </svg>
          <div>
            <div className="text-[11px] tracking-[0.26em] text-[#d4af6a] uppercase font-mono-num">
              CDE v3.1 / ERI v2.0 / IPHCEDICA
            </div>
            <h1 className="font-display text-4xl font-bold tracking-[0.14em] text-[#faf6ea] hud-text-shadow leading-none mt-0.5">
              IPHCEDICA
            </h1>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[#cbd5e1] tracking-wide hud-text-shadow mb-3">
          3D 魔術戦場 — WASD移動 × 右手3×3詠唱リアルタイム決闘
        </p>

        {/* Duel Configuration Panel */}
        <div className="hud-panel rounded-lg p-2.5 sm:p-3 space-y-2 max-h-[calc(100vh-118px)] overflow-y-auto">
          {/* 1. Opponent Selector */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold tracking-wider text-[#d4af6a]">
                対戦術師
              </span>
              <span className="text-[11px] font-mono-num text-[#e2e8f0]">
                {activeArch.hLabel}
                {activeStrength.duelHMult !== 1 ? ` ×${activeStrength.duelHMult.toFixed(2)}` : ''} · HP{' '}
                {effectiveDuelHp}T · {effectiveDuelMana}Ar
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {OPPONENT_ARCHETYPES.map((arch) => {
                const selected = arch.id === selectedArchetype;
                return (
                  <button
                    key={arch.id}
                    type="button"
                    onClick={() => onSelectArchetype(arch.id)}
                    className={`text-left px-2 py-1.5 rounded border transition-colors cursor-pointer flex flex-col justify-between ${
                      selected
                        ? 'bg-[#1c263b] border-[#f5d782] text-[#faf6ea]'
                        : 'bg-[#101624] border-slate-700/70 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-start gap-1.5">
                      <span
                        className="inline-block w-2 h-2 rounded-xs shrink-0 mt-1"
                        style={{ backgroundColor: arch.accentColor }}
                      />
                      <span className="text-[11px] font-bold leading-tight">{arch.name}</span>
                    </div>
                    <div className="mt-1">
                      <div className="text-[9px] text-slate-400 leading-tight">{arch.title}</div>
                      <div className="text-[9px] font-mono-num text-[#7dd3fc] mt-0.5">
                        {arch.hLabel}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-300/90 mt-1.5 leading-snug">
              {activeArch.summary}
            </p>
          </div>

          {/* 2. Battlefield / Terrain Selector */}
          <div className="pt-2 border-t border-slate-700/50">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold tracking-wider text-[#d4af6a]">
                戦場ステージ
              </span>
              <span className="text-[11px] font-mono-num text-[#f5d782]">
                {activeArena.tag}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {ARENA_SPECS.map((arena) => {
                const selected = arena.id === selectedArenaId;
                return (
                  <button
                    key={arena.id}
                    type="button"
                    onClick={() => onSelectArena(arena.id)}
                    className={`text-left px-2 py-1.5 rounded border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#1c263b] border-[#e8c36e] text-[#faf6ea]'
                        : 'bg-[#101624] border-slate-700/70 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="text-[11px] font-bold truncate">{arena.shortName}</div>
                    <div className="text-[9px] text-slate-400 truncate mt-0.5">{arena.tag}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1 leading-snug">
              {activeArena.description}
            </p>
          </div>

          {/* 3. ERI Spatial Interference n Selector */}
          <div className="pt-1.5 border-t border-slate-700/50">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold tracking-wider text-[#d4af6a]">
                空間干渉係数 n (ERI)
              </span>
              <span className="text-[11px] font-mono-num text-[#7dd3fc]">
                {activeSpatial.label}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {SPATIAL_MODES.map((mode) => {
                const selected = Math.abs(mode.n - selectedSpatialN) < 0.05;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onSelectSpatialN(mode.n)}
                    className={`px-2 py-1 rounded border text-[11px] font-mono-num transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#1a293d] border-[#38bdf8] text-[#e0f2fe] font-semibold'
                        : 'bg-[#101624] border-slate-700/70 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {mode.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Enemy Strength Selector (Applies to Duel, Skirmish, Adventure, Sandbox) */}
          <div className="pt-1.5 border-t border-slate-700/50">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold tracking-wider text-[#d4af6a]">
                敵の強さ <span className="text-[10px] font-normal text-slate-400">(全モード)</span>
              </span>
              <span className="text-[10px] font-mono-num text-[#fcd34d]">
                {activeStrength.shortDesc}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {ENEMY_STRENGTHS.map((tier) => {
                const selected = tier.id === selectedStrength;
                const activeTone =
                  tier.id === 'mild'
                    ? 'bg-[#12332a] border-[#34d399] text-[#d1fae5]'
                    : tier.id === 'normal'
                      ? 'bg-[#1a293d] border-[#38bdf8] text-[#e0f2fe]'
                      : tier.id === 'hard'
                        ? 'bg-[#362511] border-[#f59e0b] text-[#fef3c7]'
                        : 'bg-[#3b151e] border-[#f43f5e] text-[#ffe4e6]';
                return (
                  <button
                    key={tier.id}
                    type="button"
                    data-strength={tier.id}
                    onClick={() => onSelectStrength(tier.id)}
                    className={`px-1.5 py-1 rounded border text-[11px] font-semibold transition-colors cursor-pointer ${
                      selected
                        ? activeTone
                        : 'bg-[#101624] border-slate-700/70 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Start CTA + Multi-Enemy Skirmish + Sandbox + Reference */}
          <div className="pt-1.5 space-y-1.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="flex-1 py-2.5 px-3 rounded-md font-bold text-xs sm:text-sm tracking-wider text-[#0b0f18] bg-[#e8c36e] hover:bg-[#f5d782] active:translate-y-px transition-all cursor-pointer shadow-lg flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <span>決闘を開始</span>
                <span className="text-[11px] font-mono-num opacity-75">Enter</span>
              </button>
              <button
                type="button"
                data-skirmish="true"
                onClick={onStartSkirmish}
                className="flex-1 py-2.5 px-3 rounded-md font-bold text-xs sm:text-sm tracking-wide text-[#ecfdf5] bg-[#164e3f] hover:bg-[#1d6652] border border-[#34d399]/75 active:translate-y-px transition-all cursor-pointer shadow-lg flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <span>森林・多人数戦</span>
                <span className="text-[10px] font-mono-num text-[#6ee7b7]">10体</span>
              </button>
              <button
                type="button"
                data-adventure="true"
                onClick={onStartAdventure}
                className="flex-1 py-2.5 px-3 rounded-md font-bold text-xs sm:text-sm tracking-wide text-[#f0fdfa] bg-[#115e59] hover:bg-[#0f766e] border border-[#2dd4bf]/80 active:translate-y-px transition-all cursor-pointer shadow-lg flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <span>冒険モード</span>
                <span className="text-[10px] font-mono-num text-[#99f6e4]">無限</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-sandbox="true"
                onClick={onStartSandbox}
                className="flex-1 px-3 py-1.5 rounded-md text-xs font-semibold text-[#bae6fd] bg-[#132238] hover:bg-[#1a3050] border border-[#38bdf8]/60 transition-colors cursor-pointer whitespace-nowrap"
              >
                サンドボックス
              </button>
              <button
                type="button"
                onClick={onOpenGuide}
                className="flex-1 px-3 py-1.5 rounded-md text-xs font-medium text-[#e2e8f0] bg-[#161e2e] hover:bg-[#1f2a40] border border-slate-600/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                術式辞典 [F1]
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Safe Margin: Flat Single-Line Key Hint + VOICEVOX Credits */}
      <div className="relative z-10 space-y-1 text-[11px] text-slate-300/90 font-mono-num hud-text-shadow">
        <div className="flex items-center justify-between gap-4">
          <div className="truncate">
            [WASD] 移動 · [右手3×3] 属性 · [Space] 単体攻撃 · [B] 敵全体(視界360°) · [Shift] 防御 · [Enter] 結界
          </div>
          <div className="shrink-0 text-[#d4af6a]">[F2] 視点 · [F4] 詠唱音声 · [Tab] 一時停止</div>
        </div>
        <div className="flex items-center justify-between gap-4 text-[10px] text-slate-400/95">
          <div>詠唱音声クレジット: {VOICEVOX_CREDIT_TEXT}</div>
          <div className="shrink-0">自分: No.7 / 敵: ずんだもん (設定から変更可)</div>
        </div>
      </div>
    </div>
  );
};
