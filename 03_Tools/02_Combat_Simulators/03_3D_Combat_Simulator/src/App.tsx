import { useCallback, useEffect, useRef, useState } from 'react';
import { BattleHud } from './components/BattleHud';
import { GuideModal, OutcomeModal, PauseModal } from './components/Modals';
import { TitleOverlay } from './components/TitleOverlay';
import { ArenaId } from './engine/arenaTerrain';
import {
  BattleState,
  GameMode,
  SandboxConfig,
  createBattleState,
  executeCast,
  executeCounterMagic,
  resetSandboxCombatants,
  setPlayerMoveInput,
  switchSandboxSetup,
  triggerEnemyTestVolley,
} from './engine/battleSim';
import { applyChargeKey } from './engine/inputState';
import {
  CounterKind,
  DEFAULT_ENEMY_STRENGTH,
  EnemyStrengthId,
  OpponentArchetype,
  SpellKind,
} from './engine/iphcedicaData';
import { soundEngine } from './engine/sound';
import {
  SpeechEngineSnapshot,
  VoiceSettings,
  speechChantEngine,
} from './engine/speechChant';
import {
  BattlefieldScene,
  CameraPreset,
  ProjectedCallout,
  ProjectedEnemyBadge,
  ProjectedTelegraph,
} from './scene/BattlefieldScene';

const EMPTY_TELEGRAPH: ProjectedTelegraph = {
  visible: false,
  x: 0,
  y: 0,
  incantation: '',
  elementName: '',
  color: '#f5d782',
  progress: 0,
};

const CAMERA_CYCLE: CameraPreset[] = ['shoulder', 'broadside', 'overhead'];
const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);

function isAutostartRequested(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [selectedArchetype, setSelectedArchetype] = useState<OpponentArchetype['id']>('standard');
  const [selectedArenaId, setSelectedArenaId] = useState<ArenaId>('sanctuary');
  const [selectedSpatialN, setSelectedSpatialN] = useState<number>(1.0);
  const [selectedStrength, setSelectedStrength] = useState<EnemyStrengthId>(DEFAULT_ENEMY_STRENGTH);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('shoulder');
  const [muted, setMuted] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [voiceSnap, setVoiceSnap] = useState<SpeechEngineSnapshot>(() =>
    speechChantEngine.getSnapshot(),
  );

  useEffect(() => {
    const unsub = speechChantEngine.subscribe(() => {
      setVoiceSnap(speechChantEngine.getSnapshot());
    });
    return () => {
      unsub();
      speechChantEngine.stop();
    };
  }, []);

  // Authoritative simulation state mutated in 3D loop; React syncs via throttled version counter
  const stateRef = useRef<BattleState>(
    createBattleState('standard', 1.0, isAutostartRequested() ? 'playing' : 'title', 'sanctuary'),
  );
  const [, setHudTick] = useState<number>(0);
  const [telegraph, setTelegraph] = useState<ProjectedTelegraph>(EMPTY_TELEGRAPH);
  const [callouts, setCallouts] = useState<ProjectedCallout[]>([]);
  const [enemyBadges, setEnemyBadges] = useState<ProjectedEnemyBadge[]>([]);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BattlefieldScene | null>(null);
  const guideOpenRef = useRef<boolean>(false);
  guideOpenRef.current = guideOpen;

  // Held WASD movement keys
  const heldMoveKeysRef = useRef<Set<string>>(new Set());

  const applyHeldMovement = useCallback(() => {
    const held = heldMoveKeysRef.current;
    const x = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
    const z = (held.has('KeyS') ? 1 : 0) - (held.has('KeyW') ? 1 : 0);
    setPlayerMoveInput(stateRef.current, x, z);
  }, []);

  const clearHeldMovement = useCallback(() => {
    heldMoveKeysRef.current.clear();
    setPlayerMoveInput(stateRef.current, 0, 0);
  }, []);

  const syncHudNow = useCallback(() => {
    setHudTick((t) => (t + 1) % 1000000);
  }, []);

  const syncBodyStateAttr = useCallback(() => {
    const phase = stateRef.current.phase;
    const mapped = phase === 'victory' || phase === 'defeat' ? 'gameover' : phase;
    document.body.dataset.state = mapped;
  }, []);

  // Mount Three.js BattlefieldScene ONCE inside isolated canvas ref
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    syncBodyStateAttr();

    const controller = new BattlefieldScene(container, stateRef, {
      onHudSync: () => {
        syncBodyStateAttr();
        setHudTick((t) => (t + 1) % 1000000);
      },
      onProjectedUpdate: (nextTelegraph, nextCallouts, nextEnemyBadges) => {
        setTelegraph(nextTelegraph);
        setCallouts(nextCallouts);
        setEnemyBadges(nextEnemyBadges);
      },
    });
    sceneRef.current = controller;

    return () => {
      controller.dispose();
      sceneRef.current = null;
    };
  }, [syncBodyStateAttr]);

  // Actions
  const startMatch = useCallback(
    (
      archId?: OpponentArchetype['id'],
      spN?: number,
      arId?: ArenaId,
      mode: GameMode = 'duel',
      strengthId?: EnemyStrengthId,
    ) => {
      const nextArch = archId ?? selectedArchetype;
      const nextN = spN ?? selectedSpatialN;
      const nextArena = arId ?? selectedArenaId;
      const nextStrength = strengthId ?? selectedStrength;
      heldMoveKeysRef.current.clear();
      speechChantEngine.stop();
      speechChantEngine.ensureInitialized();
      stateRef.current = createBattleState(nextArch, nextN, 'playing', nextArena, mode, nextStrength);
      setGuideOpen(false);
      setTelegraph(EMPTY_TELEGRAPH);
      setCallouts([]);
      setEnemyBadges([]);
      syncBodyStateAttr();
      syncHudNow();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      soundEngine.playChargeTick('water', 2.0);
    },
    [selectedArchetype, selectedSpatialN, selectedArenaId, selectedStrength, syncBodyStateAttr, syncHudNow],
  );

  const handleSandboxPatch = useCallback(
    (patch: Partial<SandboxConfig>) => {
      const st = stateRef.current;
      st.sandbox = { ...st.sandbox, ...patch };
      if (patch.infiniteMana) {
        st.player.mana = st.player.maxMana;
        st.enemy.mana = st.enemy.maxMana;
      }
      if (patch.noRecast) {
        st.player.recastTimer = 0;
      }
      if (patch.enemyAiMode === 'idle') {
        st.enemyTelegraph = null;
        st.enemyPendingBurst = null;
      }
      syncHudNow();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [syncHudNow],
  );

  const handleSandboxReset = useCallback(() => {
    resetSandboxCombatants(stateRef.current);
    syncHudNow();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [syncHudNow]);

  const flushPendingChants = useCallback(() => {
    const pending = stateRef.current.pendingChants;
    if (pending.length === 0) return;
    const batch = pending.splice(0);
    for (const ch of batch) {
      speechChantEngine.speakChant(ch);
    }
  }, []);

  const handleSandboxVolley = useCallback(
    (volley: 'single' | 'burst' | 'dual') => {
      triggerEnemyTestVolley(stateRef.current, volley);
      flushPendingChants();
      syncHudNow();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [flushPendingChants, syncHudNow],
  );

  const handleSandboxSwitch = useCallback(
    (next: {
      archetypeId?: OpponentArchetype['id'];
      arenaId?: ArenaId;
      spatialN?: number;
      strengthId?: EnemyStrengthId;
    }) => {
      if (next.archetypeId) setSelectedArchetype(next.archetypeId);
      if (next.arenaId) setSelectedArenaId(next.arenaId);
      if (typeof next.spatialN === 'number') setSelectedSpatialN(next.spatialN);
      if (next.strengthId) setSelectedStrength(next.strengthId);
      switchSandboxSetup(stateRef.current, next);
      speechChantEngine.stop();
      syncHudNow();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [syncHudNow],
  );

  const returnToTitle = useCallback(() => {
    heldMoveKeysRef.current.clear();
    speechChantEngine.stop();
    stateRef.current = createBattleState(
      selectedArchetype,
      selectedSpatialN,
      'title',
      selectedArenaId,
      'duel',
      selectedStrength,
    );
    setGuideOpen(false);
    setTelegraph(EMPTY_TELEGRAPH);
    setCallouts([]);
    setEnemyBadges([]);
    syncBodyStateAttr();
    syncHudNow();
  }, [selectedArchetype, selectedSpatialN, selectedArenaId, selectedStrength, syncBodyStateAttr, syncHudNow]);

  const handleSelectArchetype = useCallback(
    (id: OpponentArchetype['id']) => {
      setSelectedArchetype(id);
      if (stateRef.current.phase === 'title') {
        stateRef.current = createBattleState(id, selectedSpatialN, 'title', selectedArenaId, 'duel', selectedStrength);
        syncHudNow();
      }
    },
    [selectedSpatialN, selectedArenaId, selectedStrength, syncHudNow],
  );

  const handleSelectArena = useCallback(
    (id: ArenaId) => {
      setSelectedArenaId(id);
      if (stateRef.current.phase === 'title') {
        stateRef.current = createBattleState(selectedArchetype, selectedSpatialN, 'title', id, 'duel', selectedStrength);
        syncHudNow();
      }
    },
    [selectedArchetype, selectedSpatialN, selectedStrength, syncHudNow],
  );

  const handleSelectSpatialN = useCallback(
    (n: number) => {
      setSelectedSpatialN(n);
      if (stateRef.current.phase === 'title') {
        stateRef.current = createBattleState(selectedArchetype, n, 'title', selectedArenaId, 'duel', selectedStrength);
        syncHudNow();
      }
    },
    [selectedArchetype, selectedArenaId, selectedStrength, syncHudNow],
  );

  const handleSelectStrength = useCallback(
    (id: EnemyStrengthId) => {
      setSelectedStrength(id);
      if (stateRef.current.phase === 'title') {
        stateRef.current = createBattleState(selectedArchetype, selectedSpatialN, 'title', selectedArenaId, 'duel', id);
        syncHudNow();
      }
    },
    [selectedArchetype, selectedSpatialN, selectedArenaId, syncHudNow],
  );

  const handleTogglePause = useCallback(() => {
    const st = stateRef.current;
    if (st.phase === 'playing') {
      clearHeldMovement();
      speechChantEngine.stop();
      st.phase = 'paused';
      syncBodyStateAttr();
      syncHudNow();
    } else if (st.phase === 'paused') {
      st.phase = 'playing';
      syncBodyStateAttr();
      syncHudNow();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }
  }, [clearHeldMovement, syncBodyStateAttr, syncHudNow]);

  const handleCycleCamera = useCallback(() => {
    setCameraPreset((prev) => {
      const next = CAMERA_CYCLE[(CAMERA_CYCLE.indexOf(prev) + 1) % CAMERA_CYCLE.length];
      if (sceneRef.current) {
        sceneRef.current.cameraPreset = next;
      }
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.muted = next;
      speechChantEngine.setMasterMuted(next);
      return next;
    });
  }, []);

  const handleToggleVoice = useCallback(() => {
    speechChantEngine.toggleEnabled();
  }, []);

  const handleUpdateVoiceSettings = useCallback((patch: Partial<VoiceSettings>) => {
    speechChantEngine.updateSettings(patch);
  }, []);

  const handleTestVoiceChant = useCallback(() => {
    speechChantEngine.playTestChant();
  }, []);

  const handleChargeKey = useCallback(
    (code: string) => {
      const st = stateRef.current;
      if (st.phase !== 'playing') return;
      const res = applyChargeKey(st.charge, code);
      if (res.changed) {
        st.charge = res.next;
        if (res.next.element && res.next.ain > 0) {
          soundEngine.playChargeTick(res.next.element, res.next.ain);
        }
        syncHudNow();
      }
    },
    [syncHudNow],
  );

  const handleCast = useCallback(
    (kind: SpellKind) => {
      const st = stateRef.current;
      if (st.phase !== 'playing') return;
      if (!st.charge.element || st.charge.ain <= 0) return;
      executeCast(
        st,
        'player',
        st.charge.element,
        st.charge.ain,
        kind,
        st.charge.modifiers,
        st.charge.barrierFra,
      );
      flushPendingChants();
      syncHudNow();
    },
    [flushPendingChants, syncHudNow],
  );

  const handleCounter = useCallback(
    (counter: CounterKind) => {
      const st = stateRef.current;
      if (st.phase !== 'playing') return;
      executeCounterMagic(st, 'player', counter);
      flushPendingChants();
      syncHudNow();
    },
    [flushPendingChants, syncHudNow],
  );

  // Capture-phase physical-code (e.code) keyboard controller:
  // WASD movement + Right-hand 3x3 elements (U/I/O, J/K/;, M/,//)
  // Space = Attack, Left/Right Shift = Shield (Defense), Enter = Barrier (結界)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const code = e.code;
      const st = stateRef.current;

      // Global Reference toggle (F1)
      if (code === 'F1') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        clearHeldMovement();
        setGuideOpen((o) => !o);
        return;
      }

      if (guideOpenRef.current) {
        if (code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setGuideOpen(false);
        }
        return;
      }

      // Global Camera (F2) & Mute (F3)
      if (code === 'F2') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        handleCycleCamera();
        return;
      }
      if (code === 'F3') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        handleToggleMute();
        return;
      }
      if (code === 'F4') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        handleToggleVoice();
        return;
      }

      // Title screen: Enter or Space starts match immediately
      if (st.phase === 'title') {
        if (!e.repeat && (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')) {
          e.preventDefault();
          e.stopPropagation();
          startMatch();
        }
        return;
      }

      // Paused screen: Tab or Escape resumes
      if (st.phase === 'paused') {
        if (!e.repeat && (code === 'Tab' || code === 'Escape')) {
          e.preventDefault();
          e.stopPropagation();
          handleTogglePause();
        }
        return;
      }

      // Victory / Defeat screen: Enter or Space replays current mode & arena
      if (st.phase === 'victory' || st.phase === 'defeat') {
        if (!e.repeat && (code === 'Enter' || code === 'NumpadEnter' || code === 'Space')) {
          e.preventDefault();
          e.stopPropagation();
          startMatch(undefined, undefined, st.arenaId, st.mode);
        }
        return;
      }

      // WASD continuous movement (allowed to hold)
      if (MOVE_CODES.has(code)) {
        e.preventDefault();
        e.stopPropagation();
        if (!heldMoveKeysRef.current.has(code)) {
          heldMoveKeysRef.current.add(code);
          applyHeldMovement();
        }
        return;
      }

      // Ignore key auto-repeat for all discrete spell/cast/counter triggers
      if (e.repeat) return;

      if (code === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        handleTogglePause();
        return;
      }

      // Immediate Counter-Arcane Arts (Digit1 - Digit4)
      if (code === 'Digit1') {
        e.preventDefault();
        e.stopPropagation();
        handleCounter('noi');
        return;
      }
      if (code === 'Digit2') {
        e.preventDefault();
        e.stopPropagation();
        handleCounter('rutesia');
        return;
      }
      if (code === 'Digit3') {
        e.preventDefault();
        e.stopPropagation();
        handleCounter('mittis');
        return;
      }
      if (code === 'Digit4') {
        e.preventDefault();
        e.stopPropagation();
        handleCounter('zelis');
        return;
      }

      // Cast Triggers: Space = Attack, B = 360° Visible All-Enemies Attack (-ze), Left/Right Shift = Shield, Enter = Timed Barrier
      if (code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        handleCast('attack');
        return;
      }
      if (code === 'KeyB') {
        e.preventDefault();
        e.stopPropagation();
        handleCast('attack_all');
        return;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        e.stopPropagation();
        handleCast('shield');
        return;
      }
      if (code === 'Enter' || code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        handleCast('barrier');
        return;
      }

      // Escape: clear charge if charging, otherwise pause
      if (code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const hadCharge =
          st.charge.element !== null ||
          st.charge.modifiers.legtha ||
          st.charge.modifiers.maias ||
          st.charge.modifiers.esse ||
          st.charge.modifiers.emes;
        if (hadCharge) {
          handleChargeKey('Escape');
        } else {
          handleTogglePause();
        }
        return;
      }

      // Right-hand 3x3 elements (U/I/O, J/K/L, M/</>), Fine-tuning (P/;//), Barrier (N), Modifiers (Z/X/C/V), Backspace
      if (code === 'Slash') {
        e.preventDefault();
      }
      const chargeRes = applyChargeKey(st.charge, code);
      if (chargeRes.changed) {
        e.preventDefault();
        e.stopPropagation();
        st.charge = chargeRes.next;
        if (chargeRes.next.element && chargeRes.next.ain > 0) {
          soundEngine.playChargeTick(chargeRes.next.element, chargeRes.next.ain);
        }
        syncHudNow();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (MOVE_CODES.has(e.code)) {
        heldMoveKeysRef.current.delete(e.code);
        applyHeldMovement();
      }
    };

    const onWindowBlur = () => {
      clearHeldMovement();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        clearHeldMovement();
        speechChantEngine.stop();
        if (stateRef.current.phase === 'playing') {
          stateRef.current.phase = 'paused';
          syncBodyStateAttr();
          syncHudNow();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    applyHeldMovement,
    clearHeldMovement,
    handleCast,
    handleChargeKey,
    handleCounter,
    handleCycleCamera,
    handleToggleMute,
    handleTogglePause,
    handleToggleVoice,
    startMatch,
    syncBodyStateAttr,
    syncHudNow,
  ]);

  const currentState = stateRef.current;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b0f18]">
      {/* Isolated WebGL Canvas Container — zero React children inside */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* Title Screen */}
      {currentState.phase === 'title' && (
        <TitleOverlay
          selectedArchetype={selectedArchetype}
          selectedArenaId={selectedArenaId}
          selectedSpatialN={selectedSpatialN}
          selectedStrength={selectedStrength}
          onSelectArchetype={handleSelectArchetype}
          onSelectArena={handleSelectArena}
          onSelectSpatialN={handleSelectSpatialN}
          onSelectStrength={handleSelectStrength}
          onStart={() => startMatch(undefined, undefined, undefined, 'duel')}
          onStartSkirmish={() => {
            setSelectedArenaId('woodland');
            startMatch(undefined, undefined, 'woodland', 'skirmish');
          }}
          onStartAdventure={() => {
            setSelectedArenaId('wilderness');
            startMatch(undefined, undefined, 'wilderness', 'adventure');
          }}
          onStartSandbox={() => startMatch(undefined, undefined, undefined, 'sandbox')}
          onOpenGuide={() => setGuideOpen(true)}
        />
      )}

      {/* Active Playing / Paused HUD */}
      {(currentState.phase === 'playing' || currentState.phase === 'paused') && (
        <BattleHud
          state={currentState}
          telegraph={telegraph}
          callouts={callouts}
          enemyBadges={enemyBadges}
          cameraPreset={cameraPreset}
          muted={muted}
          voiceSnap={voiceSnap}
          onChargeKey={handleChargeKey}
          onCast={handleCast}
          onCounter={handleCounter}
          onCycleCamera={handleCycleCamera}
          onToggleMute={handleToggleMute}
          onToggleVoice={handleToggleVoice}
          onUpdateVoiceSettings={handleUpdateVoiceSettings}
          onTestVoiceChant={handleTestVoiceChant}
          onTogglePause={handleTogglePause}
          onOpenGuide={() => setGuideOpen(true)}
          onRestart={() =>
            startMatch(undefined, undefined, currentState.arenaId, currentState.mode, currentState.strengthId)
          }
          onSandboxPatch={handleSandboxPatch}
          onSandboxReset={handleSandboxReset}
          onSandboxVolley={handleSandboxVolley}
          onSandboxSwitch={handleSandboxSwitch}
          onReturnTitle={returnToTitle}
        />
      )}

      {/* Pause Modal */}
      {currentState.phase === 'paused' && !guideOpen && (
        <PauseModal
          onResume={handleTogglePause}
          onRestart={() =>
            startMatch(undefined, undefined, currentState.arenaId, currentState.mode, currentState.strengthId)
          }
          onOpenGuide={() => setGuideOpen(true)}
          onReturnTitle={returnToTitle}
        />
      )}

      {/* Victory / Defeat Modal */}
      {(currentState.phase === 'victory' || currentState.phase === 'defeat') && !guideOpen && (
        <OutcomeModal
          state={currentState}
          onPlayAgain={() =>
            startMatch(undefined, undefined, currentState.arenaId, currentState.mode, currentState.strengthId)
          }
          onReturnTitle={returnToTitle}
        />
      )}

      {/* Grimoire Reference Modal */}
      {guideOpen && <GuideModal onClose={() => setGuideOpen(false)} />}
    </div>
  );
}
