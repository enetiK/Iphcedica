'use strict';

const assert = require('assert');
const { extractSpellsFromText } = require('../src/spell-parser');

function approx(actual, expected, tol = 0.02) {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `Expected ${expected} ± ${tol}, but got ${actual}`
  );
}

// 1. 基底法基本: Selotte salis (水2度自分防御: C=3.73, E=7.41)
{
  const res = extractSpellsFromText('Selotte salis');
  assert.strictEqual(res.length, 1);
  assert.strictEqual(res[0].errors.length, 0);
  assert.strictEqual(res[0].attr.name, '水');
  approx(res[0].cde.cost, 3.73);
  approx(res[0].cde.energy, 7.41);
}

// 2. 0度1分下限: Arith ozete rito (0.5 S)
{
  const res = extractSpellsFromText('Arith ozete rito');
  assert.strictEqual(res.length, 1);
  assert.strictEqual(res[0].cde.aIn, 0.5);
  assert.strictEqual(res[0].degreeLabel, '0度1分');
}

// 3. 高次強度詞: Aro Selodis rito (8.0 S, C=29.02, D=121.09)
{
  const res = extractSpellsFromText('Aro Selodis rito');
  assert.strictEqual(res.length, 1);
  assert.strictEqual(res[0].cde.aIn, 8.0);
  approx(res[0].cde.cost, 29.02);
  approx(res[0].cde.damage, 121.09);
}

// 4. 倍数度法 + 細度詞 (案B): Leyzema Selotte ozete salis (11.5 S, F1=0.8, C=112.44)
{
  const res = extractSpellsFromText('Leyzema Selotte ozete salis');
  assert.strictEqual(res.length, 1);
  assert.strictEqual(res[0].cde.aIn, 11.5);
  approx(res[0].cde.cost, 112.44);
}

// 5. 一般修飾詞: Ary_Tellen rito Maias (Fe=2.0, C=21.98)
{
  const res = extractSpellsFromText('Ary_Tellen rito Maias');
  assert.strictEqual(res.length, 1);
  assert.strictEqual(res[0].fBreakdown.fe, 2.0);
  approx(res[0].cde.cost, 21.98);
}

// 6. 結界＋括弧オプション＋禁術: Selotte froistia Teleddis (6人, 1fra) (F=21.60, C=100.56)
{
  const res = extractSpellsFromText('Selotte froistia Teleddis (6人, 1fra)');
  assert.strictEqual(res.length, 1);
  approx(res[0].fBreakdown.fTotal, 21.6);
  approx(res[0].cde.cost, 100.56);
  assert.ok(res[0].forbiddenReasons.length > 0);
}

// 7. 系統不一致エラー: Aramos meis (炎に第一後句)
{
  const res = extractSpellsFromText('Aramos meis');
  assert.strictEqual(res.length, 1);
  assert.ok(res[0].errors.length > 0);
}

// 8. 日本語会話文中の埋め込み抽出 & 非誤爆テスト
{
  const res = extractSpellsFromText('敵の攻撃に対して `Selotte salis` を展開！');
  assert.strictEqual(res.length, 1);
  assert.strictEqual(res[0].canonical, 'Selotte salis');

  const noMatch = extractSpellsFromText('今日はいい天気ですね。Aramosは炎1度の前句です。');
  assert.strictEqual(noMatch.length, 0);
}

console.log('All Iphcedica parser & CDE tests passed!');
