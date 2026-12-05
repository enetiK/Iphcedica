'use strict';

/**
 * Lingua Magica Iphcedica — CDE理論 (ver 3.1) & コスト理論 (ver 2.0) 厳密演算モジュール
 * 05_Website/cde-engine.js の計算ロジックと完全同一の数式を使用。
 */

const TAU = 2 * Math.PI; // 6.283185307179586
const A0 = 1.0;          // 基準魔力量 [S] (半度相当)
const D0 = 1.0;          // 基準ダメージ定数 [T]
const A_MAX = TAU * A0;  // 空間飽和魔力量 [S]

/**
 * CDE理論 ver 3.1 順方向計算
 * @param {Object} params
 * @param {number} params.aIn - 入力魔力量 A_in [S]
 * @param {number} [params.f=1.0] - 術固有負荷 F [Ar/S]
 * @param {number} [params.gRad=Math.PI/2] - ダメージ補正位相 G [rad]
 * @param {number} [params.h=1.0] - 術師固定値 H [R/S^2]
 * @param {number} [params.n=1.0] - 空間干渉係数 n (> 0)
 */
function calculateCDE({ aIn, f = 1.0, gRad = Math.PI / 2, h = 1.0, n = 1.0 }) {
  const safeAIn = Math.max(0, Number(aIn) || 0);
  const safeF = Math.max(0.01, Number(f) || 1.0);
  const safeG = Math.max(0, Math.min(Math.PI / 2, gRad ?? Math.PI / 2));
  const safeH = Math.max(0.01, Number(h) || 1.0);
  const safeN = Math.max(0.1, Number(n) || 1.0);

  // (1) 出力魔力量 A_out
  const ratio4 = Math.pow(safeAIn / A_MAX, 4);
  const aOut = safeAIn / Math.pow(1 + ratio4, 0.25);
  const transmission = safeAIn > 0 ? aOut / safeAIn : 1.0;

  // (2) 実体化係数 K = 1 - exp(-τ * (A_out / A0)^(n+1))
  const k = safeAIn === 0 ? 0 : 1 - Math.exp(-TAU * Math.pow(aOut / A0, safeN + 1));

  // (3) コスト C = A_in * F * (1 + (A_in / A_MAX)^4)
  const overload = 1 + ratio4;
  const cost = safeAIn * safeF * overload;

  // (4) ダメージ D = D0 * K * exp(A_out / A0 - 1) * sin(G)
  const damage = safeAIn === 0 ? 0 : D0 * k * Math.exp(aOut / A0 - 1) * Math.sin(safeG);

  // (5) エネルギー E = (H / (n + 1)) * A_out^(n + 1)
  const energy = (safeH / (safeN + 1)) * Math.pow(aOut, safeN + 1);

  const dPerC = cost > 0 ? damage / cost : 0;
  const cPerD = damage > 0 ? cost / damage : Infinity;
  const ePerC = cost > 0 ? energy / cost : 0;
  const dPerE = energy > 0 ? damage / energy : 0;

  return {
    aIn: safeAIn,
    aOut,
    transmission,
    k,
    overload,
    cost,
    damage,
    energy,
    dPerC,
    cPerD,
    ePerC,
    dPerE,
    saturationRatio: aOut / A_MAX
  };
}

/**
 * 入力魔力量 A_in [S] から度数・分表記を返す (1度 = 2.0 S, 1分 = 0.500 S)
 */
function formatDegreeLabel(aIn) {
  const totalBu = Math.round(aIn / 0.5);
  const deg = Math.floor(totalBu / 4);
  const bu = totalBu % 4;
  if (deg === 0 && bu === 2) return '半度 (0度2分)';
  return `${deg}度${bu}分`;
}

/**
 * 戦術評価（現在の入力魔力量がどの極値帯にあるかを判定）
 */
function getTacticalAssessment(aIn, n = 1.0) {
  const ePerCPeak = TAU * Math.pow(n / 5, 0.25);

  if (aIn < 0.75) {
    return {
      badge: '極小牽制・下限領域',
      desc: '過負荷ゼロの最小出力帯。0度1分 (0.500 S) 以下では実体化係数 K の低下（事象霧散 Fizzle）に注意。'
    };
  }
  if (aIn >= 0.75 && aIn < 1.5) {
    return {
      badge: '半度・空間観測帯 (1.0 S付近)',
      desc: 'K ≈ 99.8% を達成しつつ負荷最小。未知の結界内で空間干渉係数 n = H/E - 1 を測定する観測術の基本帯域。'
    };
  }
  if (aIn >= 1.5 && aIn < 2.8) {
    return {
      badge: '★ 1度制圧帯 (D/E 最小点付近)',
      desc: '殺傷/物理比 (D/E) が最小となる非致死制圧の最適解 (2.0 S)。過負荷はわずか ×1.01。'
    };
  }
  if (aIn >= 2.8 && aIn < 5.0) {
    return {
      badge: '★ 2度相殺盾帯 (E/C 最大帯)',
      desc: `エネルギー効率 (E/C) が最大化する防衛・相殺の極値帯 (n=${n.toFixed(1)} で理論頂点 ${ePerCPeak.toFixed(2)} S)。`
    };
  }
  if (aIn >= 5.0 && aIn < 7.2) {
    return {
      badge: '★ 3度必殺刃帯 (D/C 極大帯)',
      desc: '出力飽和と過負荷4乗則が均衡し、殺傷効率 (D/C) が頂点 (6.0 S で 5.816) に達する決着帯。'
    };
  }
  return {
    badge: '⚠ 高次強度詞・過負荷禁忌帯 (4度以上)',
    desc: '実効出力が τ (6.283 S) へ飽和する一方で、4乗則によりコスト C が急激に暴走する領域。'
  };
}

module.exports = {
  TAU,
  A0,
  D0,
  A_MAX,
  calculateCDE,
  formatDegreeLabel,
  getTacticalAssessment
};
