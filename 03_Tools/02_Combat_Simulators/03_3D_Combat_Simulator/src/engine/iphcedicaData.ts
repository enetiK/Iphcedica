export type ElementId =
  | 'force'
  | 'light'
  | 'dark'
  | 'lightning'
  | 'wind'
  | 'earth'
  | 'water'
  | 'fire'
  | 'ice';

export type SuffixGroup = 1 | 2 | 3 | 4;
export type SpellKind = 'attack' | 'attack_all' | 'shield' | 'barrier';
export type CounterKind = 'noi' | 'rutesia' | 'mittis' | 'zelis';

export interface ElementSpec {
  code: string;
  key: string;
  id: ElementId;
  name: string;
  root: string;
  f1: number;
  group: SuffixGroup;
  /** [half(1.0S), deg1(2.0S), deg2(4.0S), deg3(6.0S)] */
  prefixes: [string, string, string, string];
  rutesiaValid: boolean;
  isHomeBump?: boolean;
  colorHex: string;
  emissiveHex: string;
  coreHex: string;
  roleHint: string;
}

/**
 * Right-Hand 3x3 Element Matrix:
 *   Row 1: [U:氷] [I:風] [O:光]
 *   Row 2: [J*:水] [K:雷] [L:原力]
 *   Row 3: [M:炎] [<:土] [>:闇]
 */
export const ELEMENTS: readonly ElementSpec[] = [
  {
    code: 'KeyU',
    key: 'U',
    id: 'ice',
    name: '氷',
    root: 'Iste',
    f1: 1.0,
    group: 2,
    prefixes: ['Isa', 'Isiras', 'Izein', 'Ize_Mize'],
    rutesiaValid: true,
    colorHex: '#67e8f9',
    emissiveHex: '#0891b2',
    coreHex: '#ecfeff',
    roleHint: '熱系列(氷>水 / 炎>氷)',
  },
  {
    code: 'KeyI',
    key: 'I',
    id: 'wind',
    name: '風',
    root: 'Elen',
    f1: 1.0,
    group: 2,
    prefixes: ['Elitto', 'Elun', 'Elasti', 'En_Sadia'],
    rutesiaValid: true,
    colorHex: '#34d399',
    emissiveHex: '#059669',
    coreHex: '#d1fae5',
    roleHint: '地系列(風>水 / 土>風)',
  },
  {
    code: 'KeyO',
    key: 'O',
    id: 'light',
    name: '光',
    root: 'Frei',
    f1: 1.2,
    group: 3,
    prefixes: ['Metlei', 'Granrei', 'Ailei', 'Lei_Sadiei'],
    rutesiaValid: false,
    colorHex: '#f5d782',
    emissiveHex: '#e6b84c',
    coreHex: '#fff9e0',
    roleHint: '相克(対闇・拮抗増幅)',
  },
  {
    code: 'KeyJ',
    key: 'J',
    id: 'water',
    name: '水',
    root: 'Sela',
    f1: 0.8,
    group: 1,
    prefixes: ['Selis', 'Selan', 'Selotte', 'Sei_Lames'],
    rutesiaValid: true,
    isHomeBump: true,
    colorHex: '#38bdf8',
    emissiveHex: '#0284c7',
    coreHex: '#e0f2fe',
    roleHint: '中心特異点・低負荷(水>炎・土)',
  },
  {
    code: 'KeyK',
    key: 'K',
    id: 'lightning',
    name: '雷',
    root: 'Volgo',
    f1: 1.5,
    group: 1,
    prefixes: ['Venth', 'Viasto', 'Venze', 'Vai_Lectus'],
    rutesiaValid: false,
    colorHex: '#fbbf24',
    emissiveHex: '#d97706',
    coreHex: '#fef3c7',
    roleHint: '対水強位(雷>水)・高負荷',
  },
  {
    code: 'KeyL',
    key: 'L',
    id: 'force',
    name: '原力',
    root: 'Tanti',
    f1: 1.0,
    group: 4,
    prefixes: ['Tasto', 'Teila', 'Tolonze', 'Tante_Meila'],
    rutesiaValid: false,
    colorHex: '#d4dce8',
    emissiveHex: '#9cb0cc',
    coreHex: '#ffffff',
    roleHint: '独立・1度以上接触で1/3減衰',
  },
  {
    code: 'KeyM',
    key: 'M',
    id: 'fire',
    name: '炎',
    root: 'Aro',
    f1: 1.0,
    group: 2,
    prefixes: ['Arith', 'Aramos', 'Areze', 'Ary_Tellen'],
    rutesiaValid: true,
    colorHex: '#f97316',
    emissiveHex: '#c2410c',
    coreHex: '#ffedd5',
    roleHint: '熱系列(炎>氷 / 水>炎)',
  },
  {
    code: 'Comma',
    key: '<',
    id: 'earth',
    name: '土',
    root: 'Olti',
    f1: 1.0,
    group: 2,
    prefixes: ['Olato', 'Ogamis', 'Ogriye', 'Olte_Gaia'],
    rutesiaValid: true,
    colorHex: '#d98245',
    emissiveHex: '#9a4d1a',
    coreHex: '#fde0c2',
    roleHint: '地系列(土>風 / 水>土)',
  },
  {
    code: 'Period',
    key: '>',
    id: 'dark',
    name: '闇',
    root: 'Uras',
    f1: 1.2,
    group: 3,
    prefixes: ['Urande', 'Uritto', 'Urola', 'Uru_Vadme'],
    rutesiaValid: false,
    colorHex: '#a855f7',
    emissiveHex: '#6b21a8',
    coreHex: '#e9d5ff',
    roleHint: '相克(対光・拮抗増幅)',
  },
] as const;

export const ELEMENT_BY_ID: Record<ElementId, ElementSpec> = Object.fromEntries(
  ELEMENTS.map((e) => [e.id, e]),
) as Record<ElementId, ElementSpec>;

export const ELEMENT_BY_CODE: Record<string, ElementSpec> = Object.fromEntries(
  ELEMENTS.map((e) => [e.code, e]),
);

/** Suffix table indexed by group (1..4) and action kind (incl. canonical -ze all-enemy attack) */
export const SUFFIX_TABLE: Record<SuffixGroup, Record<SpellKind, string>> = {
  1: { attack: 'meis', attack_all: 'meze', shield: 'salis', barrier: 'gralis' },
  2: { attack: 'rito', attack_all: 'rize', shield: 'elis', barrier: 'Elulis' },
  3: { attack: 'wente', attack_all: 'weze', shield: 'tholis', barrier: 'jelis' },
  4: { attack: 'fralotto', attack_all: 'fraloze', shield: 'sasti', barrier: 'pialis' },
};

/** High-order intensity words (4度〜10度) */
export const HIGH_ORDER_WORDS: Record<number, string> = {
  4: 'Selodis',
  5: 'Majaria',
  6: 'Alsenta',
  7: 'Lostenstia',
  8: 'Adiflaytens',
  9: 'Wistengraze',
  10: 'rizetoforze',
};

export interface ModifierFlags {
  legtha: boolean; // Z: attack speed x1.6, Gas +10 deg, Fe +0.4
  maias: boolean;  // X: attack homing, speed x1.15, Gas +35 deg, Fe +1.0
  esse: boolean;   // C: def/bar delay 0.0s, recast x0.5, Fe +0.5
  emes: boolean;   // V: def/bar penetration Gds +45 deg, Fe +0.8
}

export const DEFAULT_MODIFIERS: ModifierFlags = {
  legtha: false,
  maias: false,
  esse: false,
  emes: false,
};

export const MODIFIER_SPECS = {
  legtha: { code: 'KeyZ', key: 'Z', word: 'Legtha', label: '高速', target: 'attack' as const, feAdd: 0.4, speedMult: 1.6, gasDeg: 10 },
  maias: { code: 'KeyX', key: 'X', word: 'Maias', label: '追尾', target: 'attack' as const, feAdd: 1.0, speedMult: 1.15, gasDeg: 35 },
  esse: { code: 'KeyC', key: 'C', word: 'Esse', label: '即時', target: 'def_bar' as const, feAdd: 0.5, recastMult: 0.5 },
  emes: { code: 'KeyV', key: 'V', word: 'Emes', label: '減衰', target: 'def_bar' as const, feAdd: 0.8, gdsDeg: 45 },
} as const;

export interface OpponentArchetype {
  id: 'standard' | 'ansant' | 'ryusenika';
  name: string;
  title: string;
  summary: string;
  hp: number;
  mana: number;
  manaRegen: number;
  defaultH: number;
  elementH?: Partial<Record<ElementId, number>>;
  hLabel: string;
  gapDeg: number;
  gdpDeg: number;
  primaryColor: string;
  accentColor: string;
}

export function getElementH(archetype: OpponentArchetype, element: ElementId): number {
  return archetype.elementH?.[element] ?? archetype.defaultH;
}

export const OPPONENT_ARCHETYPES: readonly OpponentArchetype[] = [
  {
    id: 'standard',
    name: '一般術師',
    title: '標準魔術師',
    summary: '全属性適応 H=1.0 の基礎的な決闘者。1〜2度の基本術式と水盾を堅実に運用する。',
    hp: 100,
    mana: 150,
    manaRegen: 4.2,
    defaultH: 1.0,
    hLabel: 'H=1.0',
    gapDeg: 90,
    gdpDeg: 15,
    primaryColor: '#2563eb',
    accentColor: '#38bdf8',
  },
  {
    id: 'ansant',
    name: 'アンサント・ルテシア',
    title: '千年帝国を終わらせた者',
    summary: '炎H=1.41・他H=1.23の猛威と転換法(Rutesia)を振るう伝説の術師。高火力炎術で防壁を焼き砕く。',
    hp: 210,
    mana: 200,
    manaRegen: 5.1,
    defaultH: 1.23,
    elementH: { fire: 1.41 },
    hLabel: '炎H=1.41 / 他1.23',
    gapDeg: 112,
    gdpDeg: 26,
    primaryColor: '#b91c1c',
    accentColor: '#f97316',
  },
  {
    id: 'ryusenika',
    name: 'リューセニカ・イゼロード',
    title: '最後の天才',
    summary: '全属性H=1.61という規格外の空間適応を誇る究極の天才。光闇増幅・雷・全反転(Zelis)を自在に操る。',
    hp: 240,
    mana: 220,
    manaRegen: 5.8,
    defaultH: 1.61,
    hLabel: '全H=1.61',
    gapDeg: 124,
    gdpDeg: 34,
    primaryColor: '#6d28d9',
    accentColor: '#67e8f9',
  },
] as const;

export type EnemyStrengthId = 'mild' | 'normal' | 'hard' | 'fierce';

export interface EnemyStrengthSpec {
  id: EnemyStrengthId;
  label: string;
  shortDesc: string;
  duelHpMult: number;
  duelManaMult: number;
  duelManaRegenMult: number;
  duelHMult: number;
  duelGapAddDeg: number;
  duelGdpAddDeg: number;
  squadHpMult: number;
  squadManaMult: number;
  squadManaRegenMult: number;
  squadHAdd: number;
  squadSpeedMult: number;
  aiCooldownMult: number;
  fireIntervalMult: number;
  telegraphMult: number;
  leadBonus: number;
  maxConcurrentCastsBonus: number;
  aggressionScore: 0 | 1 | 2 | 3;
}

export const DEFAULT_ENEMY_STRENGTH: EnemyStrengthId = 'normal';

export const ENEMY_STRENGTHS: readonly EnemyStrengthSpec[] = [
  {
    id: 'mild',
    label: '穏健',
    shortDesc: 'HP×0.8 / 攻撃・迎撃ゆるめ',
    duelHpMult: 0.8,
    duelManaMult: 0.9,
    duelManaRegenMult: 0.85,
    duelHMult: 0.9,
    duelGapAddDeg: -6,
    duelGdpAddDeg: -3,
    squadHpMult: 0.78,
    squadManaMult: 0.85,
    squadManaRegenMult: 0.85,
    squadHAdd: -0.06,
    squadSpeedMult: 0.9,
    aiCooldownMult: 1.35,
    fireIntervalMult: 1.28,
    telegraphMult: 1.2,
    leadBonus: -0.18,
    maxConcurrentCastsBonus: -1,
    aggressionScore: 0,
  },
  {
    id: 'normal',
    label: '標準',
    shortDesc: '手応えある新標準 AI・火力強化',
    duelHpMult: 1.0,
    duelManaMult: 1.0,
    duelManaRegenMult: 1.05,
    duelHMult: 1.0,
    duelGapAddDeg: 4,
    duelGdpAddDeg: 2,
    squadHpMult: 1.0,
    squadManaMult: 1.0,
    squadManaRegenMult: 1.0,
    squadHAdd: 0,
    squadSpeedMult: 1.0,
    aiCooldownMult: 1.0,
    fireIntervalMult: 1.0,
    telegraphMult: 1.0,
    leadBonus: 0,
    maxConcurrentCastsBonus: 0,
    aggressionScore: 1,
  },
  {
    id: 'hard',
    label: '強敵',
    shortDesc: 'HP×1.25 / H強化 / 連携・迎撃増',
    duelHpMult: 1.25,
    duelManaMult: 1.2,
    duelManaRegenMult: 1.25,
    duelHMult: 1.1,
    duelGapAddDeg: 8,
    duelGdpAddDeg: 5,
    squadHpMult: 1.3,
    squadManaMult: 1.2,
    squadManaRegenMult: 1.25,
    squadHAdd: 0.08,
    squadSpeedMult: 1.12,
    aiCooldownMult: 0.78,
    fireIntervalMult: 0.8,
    telegraphMult: 0.84,
    leadBonus: 0.14,
    maxConcurrentCastsBonus: 1,
    aggressionScore: 2,
  },
  {
    id: 'fierce',
    label: '苛烈',
    shortDesc: 'HP×1.5 / H高補正 / 高頻度連撃',
    duelHpMult: 1.5,
    duelManaMult: 1.45,
    duelManaRegenMult: 1.45,
    duelHMult: 1.22,
    duelGapAddDeg: 14,
    duelGdpAddDeg: 8,
    squadHpMult: 1.6,
    squadManaMult: 1.45,
    squadManaRegenMult: 1.45,
    squadHAdd: 0.14,
    squadSpeedMult: 1.22,
    aiCooldownMult: 0.6,
    fireIntervalMult: 0.64,
    telegraphMult: 0.72,
    leadBonus: 0.24,
    maxConcurrentCastsBonus: 2,
    aggressionScore: 3,
  },
] as const;

export function getEnemyStrengthSpec(id: EnemyStrengthId = DEFAULT_ENEMY_STRENGTH): EnemyStrengthSpec {
  return ENEMY_STRENGTHS.find((s) => s.id === id) ?? ENEMY_STRENGTHS[1];
}

export type SkirmishEnemyRole = 'scout' | 'acolyte' | 'warden';

export interface SkirmishEnemyTemplate {
  role: SkirmishEnemyRole;
  name: string;
  hp: number;
  mana: number;
  manaRegen: number;
  hValue: number;
  gapDeg: number;
  gdpDeg: number;
  moveSpeed: number;
  preferredRange: number;
  fireIntervalMin: number;
  fireIntervalMax: number;
  elements: readonly ElementId[];
  canShield: boolean;
  primaryColor: string;
  accentColor: string;
}

export const SKIRMISH_ENEMY_TEMPLATES: Record<SkirmishEnemyRole, SkirmishEnemyTemplate> = {
  scout: {
    role: 'scout',
    name: '森林斥候',
    hp: 32,
    mana: 95,
    manaRegen: 4.2,
    hValue: 0.82,
    gapDeg: 84,
    gdpDeg: 10,
    moveSpeed: 3.9,
    preferredRange: 17.0,
    fireIntervalMin: 2.2,
    fireIntervalMax: 3.5,
    elements: ['wind', 'fire', 'ice'],
    canShield: false,
    primaryColor: '#2d6a4f',
    accentColor: '#34d399',
  },
  acolyte: {
    role: 'acolyte',
    name: '見習い術師',
    hp: 40,
    mana: 115,
    manaRegen: 4.6,
    hValue: 0.88,
    gapDeg: 88,
    gdpDeg: 12,
    moveSpeed: 3.2,
    preferredRange: 19.0,
    fireIntervalMin: 2.4,
    fireIntervalMax: 3.8,
    elements: ['water', 'fire', 'earth', 'ice'],
    canShield: false,
    primaryColor: '#3b5998',
    accentColor: '#7dd3fc',
  },
  warden: {
    role: 'warden',
    name: '集落衛士',
    hp: 56,
    mana: 130,
    manaRegen: 5.0,
    hValue: 0.94,
    gapDeg: 92,
    gdpDeg: 16,
    moveSpeed: 2.8,
    preferredRange: 15.5,
    fireIntervalMin: 2.5,
    fireIntervalMax: 4.0,
    elements: ['earth', 'fire', 'lightning'],
    canShield: true,
    primaryColor: '#92400e',
    accentColor: '#f59e0b',
  },
};

export type SpatialModeId = 'stealth' | 'standard' | 'siege';

export interface SpatialModeSpec {
  id: SpatialModeId;
  n: number;
  label: string;
  shortLabel: string;
  description: string;
}

export const SPATIAL_MODES: readonly SpatialModeSpec[] = [
  {
    id: 'stealth',
    n: 0.5,
    label: '低干渉空間 (n = 0.5)',
    shortLabel: 'n=0.5 隠密',
    description: '1度3分(3.5S)が最適相殺盾。物理衝撃が抑えられ低魔力戦が優位。',
  },
  {
    id: 'standard',
    n: 1.0,
    label: '一般空間 (n = 1.0)',
    shortLabel: 'n=1.0 標準',
    description: '1度制圧・2度相殺盾・3度必殺刃の三極が一致する標準戦闘空間。',
  },
  {
    id: 'siege',
    n: 2.0,
    label: '高干渉空間 (n = 2.0)',
    shortLabel: 'n=2.0 攻城',
    description: 'エネルギーが3乗に比例し、2度2分(5.0S)盾や4度領域が猛威を振るう。',
  },
] as const;
