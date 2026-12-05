'use strict';

/**
 * 魔術言語 Iphcedica 語彙・力学データベース
 * 準拠仕様:
 *  - 基底法基礎 ver 2.0 (前句45語, 後句60語)
 *  - 強度調整論 ver 2.0 (細度詞3語, 高次強度詞7語, 倍数詞4語)
 *  - 基本修飾詞一覧 ver 2.0 (攻撃6語, 防御3語, 結界9語)
 *  - コスト理論 ver 2.0 (F = F1 * F2 * F3 * Fe * Fs * F0)
 *  - 属性相性・エネルギー論 ver 2.0
 */

const ATTRIBUTES = [
  {
    id: 'fire',
    name: '炎',
    en: 'Fire',
    system: '第二後句・熱系列',
    suffixGroup: 2,
    f1: 1.0,
    color: 0xf43f5e,
    affinity: '強位: 対氷 / 弱位: 対水',
    words: { base: 'Aro', d05: 'Arith', d1: 'Aramos', d2: 'Areze', d3: 'Ary_Tellen' }
  },
  {
    id: 'ice',
    name: '氷',
    en: 'Ice',
    system: '第二後句・熱系列',
    suffixGroup: 2,
    f1: 1.0,
    color: 0x38bdf8,
    affinity: '強位: 対水 / 弱位: 対炎',
    words: { base: 'Iste', d05: 'Isa', d1: 'Isiras', d2: 'Izein', d3: 'Ize_Mize' }
  },
  {
    id: 'wind',
    name: '風',
    en: 'Wind',
    system: '第二後句・地系列',
    suffixGroup: 2,
    f1: 1.0,
    color: 0x10b981,
    affinity: '強位: 対水 / 弱位: 対土',
    words: { base: 'Elen', d05: 'Elitto', d1: 'Elun', d2: 'Elasti', d3: 'En_Sadia' }
  },
  {
    id: 'earth',
    name: '土',
    en: 'Earth',
    system: '第二後句・地系列',
    suffixGroup: 2,
    f1: 1.0,
    color: 0xf59e0b,
    affinity: '強位: 対風 / 弱位: 対水',
    words: { base: 'Olti', d05: 'Olato', d1: 'Ogamis', d2: 'Ogriye', d3: 'Olte_Gaia' }
  },
  {
    id: 'water',
    name: '水',
    en: 'Water',
    system: '第一後句・中心特異点',
    suffixGroup: 1,
    f1: 0.8,
    color: 0x0ea5e9,
    affinity: '強位: 対炎・対土 / 弱位: 対氷・対風・対雷',
    words: { base: 'Sela', d05: 'Selis', d1: 'Selan', d2: 'Selotte', d3: 'Sei_Lames' },
    aliases: { d3: ['Sel_Lames'] }
  },
  {
    id: 'thunder',
    name: '雷',
    en: 'Thunder',
    system: '第一後句・対水強位',
    suffixGroup: 1,
    f1: 1.5,
    color: 0xeab308,
    affinity: '強位: 対水（他7属性とは通常接触）',
    words: { base: 'Volgo', d05: 'Venth', d1: 'Viasto', d2: 'Venze', d3: 'Vai_Lectus' }
  },
  {
    id: 'light',
    name: '光',
    en: 'Light',
    system: '第三後句・相克関係',
    suffixGroup: 3,
    f1: 1.2,
    color: 0xfde047,
    affinity: '相克: 対闇（拮抗共鳴増幅）',
    words: { base: 'Frei', d05: 'Metlei', d1: 'Granrei', d2: 'Ailei', d3: 'Lei_Sadiei' }
  },
  {
    id: 'dark',
    name: '闇',
    en: 'Dark',
    system: '第三後句・相克関係',
    suffixGroup: 3,
    f1: 1.2,
    color: 0xa855f7,
    affinity: '相克: 対光（拮抗共鳴増幅）',
    words: { base: 'Uras', d05: 'Urande', d1: 'Uritto', d2: 'Urola', d3: 'Uru_Vadme' }
  },
  {
    id: 'force',
    name: '原力',
    en: 'Force',
    system: '第四後句・強弱独立',
    suffixGroup: 4,
    f1: 1.0,
    color: 0xcbd5e1,
    affinity: '独立（1度以上の他属性接触で1/3に減衰）',
    words: { base: 'Tanti', d05: 'Tasto', d1: 'Teila', d2: 'Tolonze', d3: 'Tante_Meila' },
    aliases: { base: ['ta'] }
  }
];

// 倍数詞 (4語) - 案B: A_in = m * A_base + ΔA_sub
const MULTIPLIERS = [
  { word: 'Figise', factor: 2, label: '×2倍' },
  { word: 'Leyzema', factor: 3, label: '×3倍' },
  { word: 'Figisetta', factor: 4, label: '×4倍' },
  { word: 'Moltegraze', factor: 5, label: '×5倍' }
];

// 細度詞 (3語) - 1分 = 0.500 S
const SUB_DEGREES = [
  { word: 'ozete', deltaS: -0.5, label: '-1分 (-0.5 S)' },
  { word: 'miles', deltaS: 0.5, label: '+1分 (+0.5 S)' },
  { word: 'istia', deltaS: 1.0, label: '+2分 (+1.0 S)' }
];

// 高次強度詞 (4度〜10度: 7語)
const HIGH_ORDER_WORDS = [
  { word: 'Selodis', degree: 4, aIn: 8.0 },
  { word: 'Majaria', degree: 5, aIn: 10.0 },
  { word: 'Alsenta', degree: 6, aIn: 12.0 },
  { word: 'Lostenstia', degree: 7, aIn: 14.0 },
  { word: 'Adiflaytens', degree: 8, aIn: 16.0 },
  { word: 'Wistengraze', degree: 9, aIn: 18.0 },
  { word: 'rizetoforze', degree: 10, aIn: 20.0 }
];

// 目的語セレクタ度数一般語 (参考表示用)
const GENERAL_SELECTORS = [
  { minDeg: 0, maxDeg: 0.5, word: 'Iente', label: '半度帯' },
  { minDeg: 0.75, maxDeg: 1.5, word: 'Edute', label: '1度帯' },
  { minDeg: 1.75, maxDeg: 2.5, word: 'Hicte', label: '2度帯' },
  { minDeg: 2.75, maxDeg: 3.5, word: 'Dilissete', label: '3度帯' }
];

// 後句60語 (系統1〜4 × 効果3種 × 対象5種)
// effect: 'attack' | 'defense' | 'barrier'
// target: 'self' | 'ally_all' | 'enemy_one' | 'enemy_all' | 'field_all'
const SUFFIXES = [
  // 第一後句 (水・雷)
  { word: 'mei_tellis', group: 1, effect: 'attack', target: 'self', rare: true },
  { word: 'mei_teses', group: 1, effect: 'attack', target: 'ally_all', rare: true },
  { word: 'meis', group: 1, effect: 'attack', target: 'enemy_one', rare: false },
  { word: 'meze', group: 1, effect: 'attack', target: 'enemy_all', rare: false },
  { word: 'mei_toladis', group: 1, effect: 'attack', target: 'field_all', rare: true },
  { word: 'salis', group: 1, effect: 'defense', target: 'self', rare: false },
  { word: 'salize', group: 1, effect: 'defense', target: 'ally_all', rare: false },
  { word: 'sale_mefia', group: 1, effect: 'defense', target: 'enemy_one', rare: true },
  { word: 'sale_mesten', group: 1, effect: 'defense', target: 'enemy_all', rare: true },
  { word: 'sale_toladis', group: 1, effect: 'defense', target: 'field_all', rare: true },
  { word: 'gralis', group: 1, effect: 'barrier', target: 'self', rare: false },
  { word: 'graze', group: 1, effect: 'barrier', target: 'ally_all', rare: false },

  // 第二後句 (炎・氷・土・風)
  { word: 'rite_tellis', group: 2, effect: 'attack', target: 'self', rare: true },
  { word: 'rite_teses', group: 2, effect: 'attack', target: 'ally_all', rare: true },
  { word: 'rito', group: 2, effect: 'attack', target: 'enemy_one', rare: false },
  { word: 'rize', group: 2, effect: 'attack', target: 'enemy_all', rare: false },
  { word: 'rite_toladis', group: 2, effect: 'attack', target: 'field_all', rare: true },
  { word: 'elis', group: 2, effect: 'defense', target: 'self', rare: false },
  { word: 'elize', group: 2, effect: 'defense', target: 'ally_all', rare: false },
  { word: 'elle_mefia', group: 2, effect: 'defense', target: 'enemy_one', rare: true },
  { word: 'elle_mesten', group: 2, effect: 'defense', target: 'enemy_all', rare: true },
  { word: 'elle_toladis', group: 2, effect: 'defense', target: 'field_all', rare: true },
  { word: 'Elulis', group: 2, effect: 'barrier', target: 'self', rare: false },
  { word: 'Eluze', group: 2, effect: 'barrier', target: 'ally_all', rare: false },

  // 第三後句 (光・闇)
  { word: 'wilo_tellis', group: 3, effect: 'attack', target: 'self', rare: true },
  { word: 'wilo_teses', group: 3, effect: 'attack', target: 'ally_all', rare: true },
  { word: 'wente', group: 3, effect: 'attack', target: 'enemy_one', rare: false },
  { word: 'weze', group: 3, effect: 'attack', target: 'enemy_all', rare: false },
  { word: 'wilo_toladis', group: 3, effect: 'attack', target: 'field_all', rare: true },
  { word: 'tholis', group: 3, effect: 'defense', target: 'self', rare: false },
  { word: 'tholeze', group: 3, effect: 'defense', target: 'ally_all', rare: false },
  { word: 'thole_mefia', group: 3, effect: 'defense', target: 'enemy_one', rare: true },
  { word: 'thole_mesten', group: 3, effect: 'defense', target: 'enemy_all', rare: true },
  { word: 'thole_toladis', group: 3, effect: 'defense', target: 'field_all', rare: true },
  { word: 'jelis', group: 3, effect: 'barrier', target: 'self', rare: false },
  { word: 'jeze', group: 3, effect: 'barrier', target: 'ally_all', rare: false },

  // 第四後句 (原力)
  { word: 'anfraze_tellis', group: 4, effect: 'attack', target: 'self', rare: true },
  { word: 'anfraze_teses', group: 4, effect: 'attack', target: 'ally_all', rare: true },
  { word: 'fralotto', group: 4, effect: 'attack', target: 'enemy_one', rare: false },
  { word: 'fraloze', group: 4, effect: 'attack', target: 'enemy_all', rare: false },
  { word: 'anfraze_toladis', group: 4, effect: 'attack', target: 'field_all', rare: true },
  { word: 'sasti', group: 4, effect: 'defense', target: 'self', rare: false },
  { word: 'saseze', group: 4, effect: 'defense', target: 'ally_all', rare: false },
  { word: 'sas_mefia', group: 4, effect: 'defense', target: 'enemy_one', rare: true },
  { word: 'sas_mesten', group: 4, effect: 'defense', target: 'enemy_all', rare: true },
  { word: 'sas_toladis', group: 4, effect: 'defense', target: 'field_all', rare: true },
  { word: 'pialis', group: 4, effect: 'barrier', target: 'self', rare: false },
  { word: 'pieze', group: 4, effect: 'barrier', target: 'ally_all', rare: false },

  // 全系統共通結界後句 (group: 0 = 全系統対応)
  { word: 'qualen', group: 0, effect: 'barrier', target: 'enemy_one', rare: false },
  { word: 'quaze', group: 0, effect: 'barrier', target: 'enemy_all', rare: false },
  { word: 'froistia', group: 0, effect: 'barrier', target: 'field_all', rare: false }
];

const EFFECT_LABELS = {
  attack: '攻撃',
  defense: '防御',
  barrier: '結界'
};

const TARGET_LABELS = {
  self: '自分',
  ally_all: '味方全体',
  enemy_one: '敵1人',
  enemy_all: '敵全体',
  field_all: '場全体'
};

// 一般修飾詞・結界修飾詞 (全18語)
const MODIFIERS = [
  // 攻撃系 (6語)
  { word: 'Legtha', category: 'attack', fe: 0.4, label: '高速化', desc: '弾速・発現速度を上昇させ回避や対抗詠唱の猶予を削る' },
  { word: 'Milarito', category: 'attack', fe: 0.1, label: '遅延・滞空', desc: '弾速を意図的に落とし防御タイミングを外す' },
  { word: 'Ruzen', category: 'attack', fe: 0.7, label: '自動索敵・誘導', desc: '遮蔽や死角を回り込み標的の魔力反応へ向かう' },
  { word: 'Maias', category: 'attack', fe: 1.0, label: '完全追尾 (必中)', desc: '回避を完全に無効化し直撃位相 (G=π/2) へ収束させる' },
  { word: 'Frostic', category: 'attack', fe: 0.5, label: '視認性低下', desc: '発光・音響・魔力波長を半減させるステルス化' },
  { word: 'Fros_aden', category: 'attack', fe: 2.5, label: '完全不可視化', desc: '視覚・魔力知覚を完全に遮断し防御行動を封じる' },

  // 防御系 (3語)
  { word: 'Esse', category: 'defense', fe: 0.4, label: '即時展開', desc: '着弾寸前の割り込みで高速障壁を展開する' },
  { word: 'Ezore', category: 'defense', fe: 0.5, label: '全方位・広角展開', desc: '周囲360度へ障壁を展開し背後からの誘導弾を防ぐ' },
  { word: 'Emes', category: 'defense', fe: 0.6, label: '貫通減衰・衝撃吸収', desc: '突破された残存エネルギーの指向性を散らし被害を緩和' },

  // 結界機能拡張系 (3語)
  { word: 'Oltes', category: 'barrier', fe: 0.3, label: '魔力感知・ステルス看破', desc: '結界内の Frostic 等の隠蔽術式を検知する' },
  { word: 'Ostem', category: 'barrier', fe: 0.5, label: '物理質量遮断・移動封鎖', desc: '非術物体や人間の通過を物理的に阻止する' },
  { word: 'Olsene', category: 'barrier', fe: 0.8, label: '指向性透過', desc: '味方の攻撃のみを無減衰で通過させる一方通行フィルタ' },

  // 結界彼我識別改変系 (4語・froistia専用・禁術)
  { word: 'Meddico', category: 'barrier_froistia', fe: 3.0, forbidden: true, label: '全員防御化【禁術】', desc: '敵・味方全員に継続防御結界として作用する' },
  { word: 'Leddisen', category: 'barrier_froistia', fe: 3.0, forbidden: true, label: '全員妨害化【禁術】', desc: '敵・味方全員に行使妨害結界として作用する' },
  { word: 'Teleddis', category: 'barrier_froistia', fe: 3.5, forbidden: true, label: '独裁防衛【禁術】', desc: '自分のみ防御・他全員に行使妨害として作用する' },
  { word: 'Gramostico', category: 'barrier_froistia', fe: 5.5, forbidden: true, label: '彼我完全逆転【重度禁術】', desc: '敵に防御・味方に行使妨害として作用する叛逆術式' },

  // 結界空間面展開系 (2語)
  { word: 'Anrize', category: 'barrier_area', fe: 0.0, label: '空間面防御展開', desc: '個体ではなく空間自体に防御結界を展開（F2が面積依存へ移行）' },
  { word: 'Ezerize', category: 'barrier_area', fe: 0.0, label: '空間面妨害展開', desc: '個体ではなく空間自体に妨害結界を展開（F2が面積依存へ移行）' }
];

module.exports = {
  ATTRIBUTES,
  MULTIPLIERS,
  SUB_DEGREES,
  HIGH_ORDER_WORDS,
  GENERAL_SELECTORS,
  SUFFIXES,
  EFFECT_LABELS,
  TARGET_LABELS,
  MODIFIERS
};
