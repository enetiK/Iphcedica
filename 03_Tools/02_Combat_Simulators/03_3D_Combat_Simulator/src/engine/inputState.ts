import {
  DEFAULT_MODIFIERS,
  ELEMENT_BY_CODE,
  ElementId,
  ModifierFlags,
} from './iphcedicaData';

export interface ChargeState {
  element: ElementId | null;
  lastElement: ElementId;
  ain: number;
  barrierFra: 1 | 2 | 3;
  modifiers: ModifierFlags;
}

export const INITIAL_CHARGE_STATE: ChargeState = {
  element: null,
  lastElement: 'water',
  ain: 0,
  barrierFra: 1,
  modifiers: { ...DEFAULT_MODIFIERS },
};

export const MIN_AIN = 0.5;  // 0度1分
export const MAX_AIN = 11.0; // 5度2分

/**
 * Easy Mode v2.2 Tap-Accumulation & Auxiliary Key State Machine
 */
export function applyChargeKey(state: ChargeState, code: string): { next: ChargeState; changed: boolean } {
  // Home row A-L: element tap accumulation (1度 -> 2度 -> 3度 -> 4度 -> 5度 max)
  const elemSpec = ELEMENT_BY_CODE[code];
  if (elemSpec) {
    if (state.element !== elemSpec.id) {
      return {
        changed: true,
        next: {
          ...state,
          element: elemSpec.id,
          lastElement: elemSpec.id,
          ain: 2.0,
        },
      };
    }
    const deg = state.ain < 2.0 ? 0 : Math.floor(state.ain / 2.0);
    const nextAin = deg < 5 ? (deg + 1) * 2.0 : state.ain;
    return {
      changed: nextAin !== state.ain,
      next: {
        ...state,
        ain: nextAin,
      },
    };
  }

  // ; (Semicolon): Half-degree toggle (1.0 S <-> 2.0 S)
  if (code === 'Semicolon') {
    if (!state.element) {
      return {
        changed: true,
        next: {
          ...state,
          element: state.lastElement,
          ain: 1.0,
        },
      };
    }
    const nextAin = Math.abs(state.ain - 1.0) < 1e-6 ? 2.0 : 1.0;
    return {
      changed: true,
      next: {
        ...state,
        ain: nextAin,
      },
    };
  }

  // / (Slash): -1分 (ozete, -0.5 S, floor 0.5 S)
  if (code === 'Slash') {
    if (!state.element) return { next: state, changed: false };
    const nextAin = Math.max(MIN_AIN, Math.round((state.ain - 0.5) * 2) / 2);
    return {
      changed: nextAin !== state.ain,
      next: { ...state, ain: nextAin },
    };
  }

  // P: +1分 (miles, +0.5 S; press twice for +2分 istia, cap 11.0 S)
  if (code === 'KeyP') {
    if (!state.element) return { next: state, changed: false };
    const nextAin = Math.min(MAX_AIN, Math.round((state.ain + 0.5) * 2) / 2);
    return {
      changed: nextAin !== state.ain,
      next: { ...state, ain: nextAin },
    };
  }

  // N: cycle barrier duration fra (1 -> 2 -> 3 -> 1)
  if (code === 'KeyN') {
    const nextFra = (state.barrierFra === 3 ? 1 : state.barrierFra + 1) as 1 | 2 | 3;
    return {
      changed: true,
      next: { ...state, barrierFra: nextFra },
    };
  }

  // Z, X, C, V: Modifier toggles
  if (code === 'KeyZ') {
    return {
      changed: true,
      next: { ...state, modifiers: { ...state.modifiers, legtha: !state.modifiers.legtha } },
    };
  }
  if (code === 'KeyX') {
    return {
      changed: true,
      next: { ...state, modifiers: { ...state.modifiers, maias: !state.modifiers.maias } },
    };
  }
  if (code === 'KeyC') {
    return {
      changed: true,
      next: { ...state, modifiers: { ...state.modifiers, esse: !state.modifiers.esse } },
    };
  }
  if (code === 'KeyV') {
    return {
      changed: true,
      next: { ...state, modifiers: { ...state.modifiers, emes: !state.modifiers.emes } },
    };
  }

  // Backspace / Escape: Clear charge & modifiers
  if (code === 'Backspace' || code === 'Escape') {
    const hadAnything =
      state.element !== null ||
      state.ain > 0 ||
      state.modifiers.legtha ||
      state.modifiers.maias ||
      state.modifiers.esse ||
      state.modifiers.emes;
    return {
      changed: hadAnything,
      next: {
        ...state,
        element: null,
        ain: 0,
        modifiers: { ...DEFAULT_MODIFIERS },
      },
    };
  }

  return { next: state, changed: false };
}

export function resetAfterCast(state: ChargeState): ChargeState {
  return {
    ...state,
    element: null,
    ain: 0,
    modifiers: { ...DEFAULT_MODIFIERS },
  };
}
