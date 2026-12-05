'use strict';

const {
  ATTRIBUTES,
  MULTIPLIERS,
  SUB_DEGREES,
  HIGH_ORDER_WORDS,
  GENERAL_SELECTORS,
  SUFFIXES,
  EFFECT_LABELS,
  TARGET_LABELS,
  MODIFIERS
} = require('./spell-data');
const { calculateCDE, formatDegreeLabel, getTacticalAssessment } = require('./cde-calculator');

// 高速ルックアップ用マップ（小文字キー）
const MULTIPLIER_MAP = new Map(MULTIPLIERS.map((m) => [m.word.toLowerCase(), m]));
const SUB_DEGREE_MAP = new Map(SUB_DEGREES.map((s) => [s.word.toLowerCase(), s]));
const HIGH_ORDER_MAP = new Map(HIGH_ORDER_WORDS.map((h) => [h.word.toLowerCase(), h]));
const SUFFIX_MAP = new Map(SUFFIXES.map((s) => [s.word.toLowerCase(), s]));
const MODIFIER_MAP = new Map(MODIFIERS.map((m) => [m.word.toLowerCase(), m]));

// 前句マップ: word.toLowerCase() -> { attr, stage: 'base'|'d05'|'d1'|'d2'|'d3', aBase, canonicalWord }
const PREFIX_MAP = new Map();
const STAGE_A_IN = { base: 0, d05: 1.0, d1: 2.0, d2: 4.0, d3: 6.0 };

for (const attr of ATTRIBUTES) {
  for (const [stage, word] of Object.entries(attr.words)) {
    PREFIX_MAP.set(word.toLowerCase(), {
      attr,
      stage,
      aBase: STAGE_A_IN[stage],
      canonicalWord: word
    });
  }
  if (attr.aliases) {
    for (const [stage, aliasList] of Object.entries(attr.aliases)) {
      for (const alias of aliasList) {
        PREFIX_MAP.set(alias.toLowerCase(), {
          attr,
          stage,
          aBase: STAGE_A_IN[stage],
          canonicalWord: attr.words[stage]
        });
      }
    }
  }
}

/**
 * テキストを「スペース区切りの術式候補チャンク」とトークンに分解し、術式を抽出する
 */
function extractSpellsFromText(text, defaults = {}) {
  const defaultNAlly = Number(defaults.nAlly) || 1;
  const defaultNEnemy = Number(defaults.nEnemy) || 1;
  const defaultNTotal = Number(defaults.nTotal) || 1;
  const defaultFral = Number(defaults.fral) || 1;

  // バッククォート等をスペースに置換してトークン化しやすくする
  const normalized = text.replace(/[`「」『』"']/g, ' ');

  // 連続する英字・アンダースコア・空白の塊ごとにスキャンする（間に日本語や句読点が入ったら区切る）
  // ただし、直後に続く (3人, 2fra) のようなオプション括弧も読めるようにインデックスを保持する
  const results = [];
  const seenCanonical = new Set();

  // 英字単語トークンを位置付きで抽出
  const tokenRegex = /[A-Za-z_]+/g;
  const tokens = [];
  let match;
  while ((match = tokenRegex.exec(normalized)) !== null) {
    tokens.push({
      raw: match[0],
      lower: match[0].toLowerCase(),
      start: match.index,
      end: match.index + match[0].length
    });
  }

  let i = 0;
  while (i < tokens.length) {
    const parsed = tryParseAt(tokens, i, normalized);
    if (parsed) {
      // 後続オプション括弧の確認: 例 (3人, 2fra, n=1.5)
      const tailPos = tokens[parsed.endIndex].end;
      const afterText = normalized.slice(tailPos, tailPos + 60);
      const optMatch = afterText.match(/^\s*[（(]([^）)]+)[）)]/);
      const opts = parseInlineOptions(optMatch ? optMatch[1] : '');

      const enriched = evaluateSpell(parsed, opts, {
        defaultNAlly,
        defaultNEnemy,
        defaultNTotal,
        defaultFral
      });

      const dedupKey = `${enriched.canonical}|${opts.people || ''}|${opts.fral || ''}|${opts.n || ''}`;
      if (!seenCanonical.has(dedupKey)) {
        seenCanonical.add(dedupKey);
        results.push(enriched);
      }
      i = parsed.endIndex + 1;
    } else {
      i += 1;
    }
  }

  return results;
}

/**
 * トークン配列の index から術式が開始できるか試行する
 */
function tryParseAt(tokens, startIdx, sourceText) {
  let idx = startIdx;

  // トークン間が空白のみであることを確認するヘルパー
  const isAdjacent = (prevIdx, nextIdx) => {
    if (nextIdx >= tokens.length) return false;
    const between = sourceText.slice(tokens[prevIdx].end, tokens[nextIdx].start);
    return /^[ \t]+$/.test(between);
  };

  // 1. 任意の倍数詞
  let multiplier = null;
  if (MULTIPLIER_MAP.has(tokens[idx].lower)) {
    multiplier = MULTIPLIER_MAP.get(tokens[idx].lower);
    if (!isAdjacent(idx, idx + 1)) return null;
    idx += 1;
  }

  // 2. 必須: 前句（基底法前句 または 属性原格 + 高次強度詞）
  const prefixEntry = PREFIX_MAP.get(tokens[idx].lower);
  if (!prefixEntry) return null;

  let highOrder = null;
  let aBase = prefixEntry.aBase;
  let prefixCanonical = prefixEntry.canonicalWord;
  let legacyBaseOnly = false;

  if (prefixEntry.stage === 'base') {
    if (!isAdjacent(idx, idx + 1)) return null;
    const nextLower = tokens[idx + 1].lower;
    if (HIGH_ORDER_MAP.has(nextLower)) {
      highOrder = HIGH_ORDER_MAP.get(nextLower);
      aBase = highOrder.aIn;
      prefixCanonical = `${prefixEntry.canonicalWord} ${highOrder.word}`;
      idx += 1;
    } else {
      // 原格の後ろに高次強度詞がない場合は、後句が続くか確認して旧仕様警告用にする
      legacyBaseOnly = true;
    }
  }

  if (!isAdjacent(idx, idx + 1)) return null;
  idx += 1;

  // 3. 任意の細度詞
  let subDegree = null;
  if (SUB_DEGREE_MAP.has(tokens[idx].lower)) {
    subDegree = SUB_DEGREE_MAP.get(tokens[idx].lower);
    if (!isAdjacent(idx, idx + 1)) return null;
    idx += 1;
  }

  // 4. 必須: 後句
  const suffix = SUFFIX_MAP.get(tokens[idx].lower);
  if (!suffix) return null;

  let endIndex = idx;

  // 5. 任意の一般修飾詞・結界修飾詞（続く限り取得）
  const modifiers = [];
  while (isAdjacent(endIndex, endIndex + 1)) {
    const nextToken = tokens[endIndex + 1];
    if (MODIFIER_MAP.has(nextToken.lower)) {
      modifiers.push(MODIFIER_MAP.get(nextToken.lower));
      endIndex += 1;
    } else {
      break;
    }
  }

  return {
    multiplier,
    prefixEntry,
    highOrder,
    aBase,
    prefixCanonical,
    legacyBaseOnly,
    subDegree,
    suffix,
    modifiers,
    endIndex
  };
}

/**
 * 術式直後の括弧内オプションを解析例: "4人, 2fra, n=1.5"
 */
function parseInlineOptions(optStr) {
  if (!optStr) return {};
  const opts = {};
  const peopleMatch = optStr.match(/(\d+)\s*人/);
  if (peopleMatch) opts.people = Math.max(1, parseInt(peopleMatch[1], 10));

  const fralMatch = optStr.match(/(\d+(?:\.\d+)?)\s*(?:fra|fral|フラリス)/i);
  if (fralMatch) opts.fral = Math.max(0.1, parseFloat(fralMatch[1]));

  const nMatch = optStr.match(/n\s*=\s*(\d+(?:\.\d+)?)/i);
  if (nMatch) opts.n = Math.max(0.1, parseFloat(nMatch[1]));

  return opts;
}

/**
 * 解析済み術式の力学計算・バリデーション・説明生成
 */
function evaluateSpell(parsed, opts, defaults) {
  const {
    multiplier,
    prefixEntry,
    highOrder,
    aBase,
    prefixCanonical,
    legacyBaseOnly,
    subDegree,
    suffix,
    modifiers
  } = parsed;

  const attr = prefixEntry.attr;
  const errors = [];
  const warnings = [];
  const forbiddenReasons = [];

  // 正規詠唱文の組み立て
  const parts = [];
  if (multiplier) parts.push(multiplier.word);
  parts.push(prefixCanonical);
  if (subDegree) parts.push(subDegree.word);
  parts.push(suffix.word);
  for (const mod of modifiers) parts.push(mod.word);
  const canonical = parts.join(' ');

  // 原格単体チェック
  if (legacyBaseOnly) {
    errors.push(
      `属性原格 \`${prefixEntry.canonicalWord}\` 単体での詠唱は ver 2.0 で廃止されました。半度前句 \`${attr.words.d05}\`（0度1分は \`${attr.words.d05} ozete\`）または高次強度詞（\`Selodis\` 等）を使用してください。`
    );
  }

  // 系統一致チェック
  if (suffix.group !== 0 && suffix.group !== attr.suffixGroup) {
    errors.push(
      `系統不一致: **${attr.name}属性**（第${attr.suffixGroup}後句）に対して第${suffix.group}後句 \`${suffix.word}\` は接続できません。`
    );
  }

  // 入力魔力量 A_in (案B: m * A_base + ΔA_sub)
  const mFactor = multiplier ? multiplier.factor : 1;
  const deltaSub = subDegree ? subDegree.deltaS : 0;
  const aIn = mFactor * aBase + deltaSub;

  if (!legacyBaseOnly && aIn < 0.5 - 1e-9) {
    errors.push(`出力下限エラー: 入力魔力量が下限 0度1分 (0.500 S) 未満 (${aIn.toFixed(2)} S) になっています。`);
  }

  // 修飾詞チェック & F_e 計算
  let feSum = 0;
  const seenMods = new Set();
  for (const mod of modifiers) {
    if (seenMods.has(mod.word)) {
      warnings.push(`修飾詞 \`${mod.word}\` が重複しています。`);
    }
    seenMods.add(mod.word);
    feSum += mod.fe;

    // カテゴリ整合性チェック
    if (mod.category === 'attack' && suffix.effect !== 'attack') {
      warnings.push(`攻撃修飾詞 \`${mod.word}\` は攻撃後句にのみ適用されます（現在は${EFFECT_LABELS[suffix.effect]}）。`);
    } else if (mod.category === 'defense' && suffix.effect !== 'defense') {
      warnings.push(`防御修飾詞 \`${mod.word}\` は防御後句にのみ適用されます（現在は${EFFECT_LABELS[suffix.effect]}）。`);
    } else if ((mod.category === 'barrier' || mod.category === 'barrier_area') && suffix.effect !== 'barrier') {
      warnings.push(`結界修飾詞 \`${mod.word}\` は結界後句にのみ適用されます（現在は${EFFECT_LABELS[suffix.effect]}）。`);
    } else if (mod.category === 'barrier_froistia' && suffix.word !== 'froistia') {
      warnings.push(`彼我識別改変修飾詞 \`${mod.word}\` は場全体結界 \`froistia\` 専用です。`);
    }

    if (mod.forbidden) {
      forbiddenReasons.push(`結界修飾詞 \`${mod.word}\` (${mod.label})`);
    }
  }

  // 高次強度詞の禁術判定
  const isMultiTarget = ['ally_all', 'enemy_all', 'field_all'].includes(suffix.target);
  if (highOrder) {
    if (highOrder.degree === 5 && suffix.word === 'froistia') {
      forbiddenReasons.push(`5度 \`${highOrder.word}\` × \`froistia\` 併用`);
    } else if (highOrder.degree === 6 && isMultiTarget) {
      forbiddenReasons.push(`6度 \`${highOrder.word}\` × 複数対象`);
    } else if (highOrder.degree >= 7) {
      forbiddenReasons.push(`${highOrder.degree}度 \`${highOrder.word}\`（7度以上全面禁術）`);
    }
  }

  // 6項積 F = F1 * F2 * F3 * Fe * Fs * F0
  const f1 = attr.f1;

  let nTarget = 1;
  if (suffix.target === 'ally_all') nTarget = opts.people ?? defaults.defaultNAlly;
  else if (suffix.target === 'enemy_all') nTarget = opts.people ?? defaults.defaultNEnemy;
  else if (suffix.target === 'field_all') nTarget = opts.people ?? defaults.defaultNTotal;
  const f2 = nTarget * 1.0;

  const fral = suffix.effect === 'barrier' ? (opts.fral ?? defaults.defaultFral) : 1.0;
  const f3 = suffix.effect === 'barrier' ? fral * 1.0 : 1.0;

  const fe = 1 + feSum;
  const fs = 1.0;
  const f0 = 1.0;
  const fTotal = f1 * f2 * f3 * fe * fs * f0;

  const nSpace = opts.n ?? 1.0;
  const cde = calculateCDE({ aIn, f: fTotal, gRad: Math.PI / 2, h: 1.0, n: nSpace });
  const degreeLabel = formatDegreeLabel(aIn);
  const tactical = getTacticalAssessment(aIn, nSpace);

  // 結界の役割自動分岐
  let barrierRole = null;
  if (suffix.effect === 'barrier') {
    if (suffix.target === 'self' || suffix.target === 'ally_all') {
      barrierRole = '対味方結界（継続防御）: 味方へ飛来した敵術に対し、着弾時に衝突相殺判定を行う';
    } else if (suffix.target === 'enemy_one' || suffix.target === 'enemy_all') {
      barrierRole = '対敵結界（行使妨害）: 結界内の敵が発するすべての術に対し、発現時に衝突判定を強制し閾値以下を封殺する';
    } else {
      barrierRole = '場全体結界（環境支配）: 標準では味方に継続防御・敵に行使妨害として作用する複合フィールド';
    }
  }

  // 二捨三入セレクタ目安
  const degFloat = aIn / 2.0;
  const selMatch = GENERAL_SELECTORS.find((g) => degFloat >= g.minDeg && degFloat <= g.maxDeg);

  return {
    canonical,
    attr,
    multiplier,
    highOrder,
    subDegree,
    suffix,
    modifiers,
    effectLabel: EFFECT_LABELS[suffix.effect],
    targetLabel: TARGET_LABELS[suffix.target],
    barrierRole,
    degreeLabel,
    selectorHint: selMatch ? `${selMatch.word} (${selMatch.label})` : `${Math.round(degFloat)}度帯`,
    fBreakdown: { f1, f2, f3, fe, fs, f0, fTotal, nTarget, fral, isMultiTarget },
    nSpace,
    cde,
    tactical,
    errors,
    warnings,
    forbiddenReasons
  };
}

module.exports = {
  extractSpellsFromText
};
