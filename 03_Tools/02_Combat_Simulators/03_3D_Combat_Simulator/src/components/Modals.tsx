import React from 'react';
import { BattleState } from '../engine/battleSim';
import { ELEMENTS, getEnemyStrengthSpec } from '../engine/iphcedicaData';
import { VOICEVOX_CREDIT_TEXT } from '../engine/speechChant';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onOpenGuide: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onRestart,
  onOpenGuide,
  onReturnTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 9, 16, 0.76)' }}
    >
      <div className="hud-panel rounded-lg w-full max-w-[360px] p-6 text-center space-y-4">
        <div>
          <div className="text-[11px] font-mono-num tracking-[0.25em] text-[#d4af6a] uppercase">
            PAUSED
          </div>
          <h2 className="font-display text-2xl font-bold text-[#faf6ea] mt-1">一時停止</h2>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 rounded-md font-bold text-sm text-[#0b0f18] bg-[#e8c36e] hover:bg-[#f5d782] transition-colors cursor-pointer"
          >
            決闘を再開 [Tab]
          </button>
          <button
            type="button"
            onClick={onOpenGuide}
            className="w-full py-2 px-4 rounded-md text-xs font-semibold text-slate-200 bg-[#161e2e] hover:bg-[#1f2a40] border border-slate-600/70 transition-colors cursor-pointer"
          >
            術式辞典・相性表 [F1]
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2 px-4 rounded-md text-xs font-semibold text-slate-200 bg-[#161e2e] hover:bg-[#1f2a40] border border-slate-600/70 transition-colors cursor-pointer"
          >
            最初からやり直す
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2 px-4 rounded-md text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
          >
            タイトル画面へ戻る
          </button>
        </div>
      </div>
    </div>
  );
};

interface OutcomeModalProps {
  state: BattleState;
  onPlayAgain: () => void;
  onReturnTitle: () => void;
}

export const OutcomeModal: React.FC<OutcomeModalProps> = ({
  state,
  onPlayAgain,
  onReturnTitle,
}) => {
  const isVictory = state.phase === 'victory';
  const isSkirmish = state.mode === 'skirmish';
  const isAdventure = state.mode === 'adventure';
  const { stats } = state;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 9, 16, 0.8)' }}
    >
      <div className="hud-panel rounded-lg w-full max-w-[440px] p-6 space-y-5">
        <div className="text-center">
          <div
            className="text-xs font-mono-num tracking-[0.28em] uppercase"
            style={{ color: isVictory ? '#f5d782' : '#f87171' }}
          >
            {isAdventure
              ? 'ADVENTURE END'
              : isSkirmish
                ? isVictory
                  ? 'SKIRMISH VICTORY'
                  : 'SKIRMISH DEFEAT'
                : isVictory
                  ? 'DUEL VICTORY'
                  : 'DUEL DEFEAT'}
          </div>
          <h2 className="font-display text-3xl font-bold text-[#faf6ea] mt-1">
            {isAdventure
              ? '広域探索 · 冒険終了'
              : isSkirmish
                ? isVictory
                  ? '森林掃討戦 勝利'
                  : '森林掃討戦 敗北'
                : isVictory
                  ? '決闘勝利'
                  : '魔術決闘敗北'}
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            {isAdventure
              ? `討伐数: ${state.enemyDefeatedCount} 体 · オーブ回収: ${state.lootCollectedCount} 個 · 強さ:${getEnemyStrengthSpec(state.strengthId).label} · 空間干渉 n=${state.spatialN.toFixed(1)}`
              : isSkirmish
                ? `撃破数: ${state.enemyDefeatedCount} / ${state.enemyTotalCount} 体 · 強さ:${getEnemyStrengthSpec(state.strengthId).label} · 空間干渉 n=${state.spatialN.toFixed(1)}`
                : `対戦相手: ${state.archetype.name} (${state.archetype.title}) · 強さ:${getEnemyStrengthSpec(state.strengthId).label} · 空間干渉 n=${state.spatialN.toFixed(1)}`}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 bg-[#0e1422] border border-slate-700/60 rounded-md p-3.5 text-xs">
          <div>
            <div className="text-slate-400 text-[10px]">戦闘時間</div>
            <div className="font-mono-num text-sm font-bold text-[#faf6ea]">
              {stats.elapsedSec.toFixed(1)} s
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[10px]">総詠唱回数</div>
            <div className="font-mono-num text-sm font-bold text-[#faf6ea]">
              {stats.spellsCast} 回
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[10px]">与ダメージ (D)</div>
            <div className="font-mono-num text-sm font-bold text-[#38bdf8]">
              {stats.damageDealt.toFixed(1)} T
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[10px]">被ダメージ (D)</div>
            <div className="font-mono-num text-sm font-bold text-[#f87171]">
              {stats.damageTaken.toFixed(1)} T
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[10px]">相殺勝利 / 対抗魔術</div>
            <div className="font-mono-num text-sm font-bold text-[#f5d782]">
              {stats.clashesWon} / {stats.countersExecuted}
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[10px]">消費魔力 (C)</div>
            <div className="font-mono-num text-sm font-bold text-[#a5f3fc]">
              {stats.manaSpent.toFixed(1)} Ar
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 py-2.5 px-4 rounded-md font-bold text-sm text-[#0b0f18] bg-[#e8c36e] hover:bg-[#f5d782] transition-colors cursor-pointer"
          >
            もう一度戦う
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-2.5 rounded-md text-xs font-semibold text-slate-200 bg-[#161e2e] hover:bg-[#1f2a40] border border-slate-600/70 transition-colors cursor-pointer"
          >
            タイトルへ
          </button>
        </div>
      </div>
    </div>
  );
};

interface GuideModalProps {
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 9, 16, 0.84)' }}
    >
      <div className="hud-panel rounded-lg w-full max-w-[740px] max-h-[86vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-700/60 pb-2.5">
          <div>
            <div className="text-[10px] font-mono-num tracking-[0.22em] text-[#d4af6a] uppercase">
              IPHCEDICA GRIMOIRE REFERENCE
            </div>
            <h2 className="font-display text-xl font-bold text-[#faf6ea]">
              イフセディカ魔術体系・操作辞典
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded text-xs font-semibold bg-[#1a2438] hover:bg-[#24324d] text-slate-200 border border-slate-600 cursor-pointer"
          >
            閉じる [Esc]
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          {/* Affinity Rules */}
          <div className="bg-[#0e1422] border border-slate-700/60 rounded p-3 space-y-1.5">
            <div className="font-bold text-[#f5d782]">5大エネルギー衝突則 (属性相性 v2.0)</div>
            <ul className="space-y-1 text-slate-300 leading-relaxed">
              <li>
                <span className="text-[#38bdf8] font-semibold">強弱1:2相殺</span>: 熱系列(水&gt;炎&gt;氷&gt;水)・地系列(水&gt;土&gt;風&gt;水)・雷&gt;水。強位は半分のエネルギーで相殺可能。
              </li>
              <li>
                <span className="text-[#f5d782] font-semibold">光闇相克増幅</span>: 光vs闇は勝者の残余Eが最大2倍に共鳴増幅。+1分(Pキー)ずらしが極めて強力。
              </li>
              <li>
                <span className="text-slate-200 font-semibold">同属性減衰</span>: 同一属性衝突は残余Eが最大1/2に線形減衰。
              </li>
              <li>
                <span className="text-slate-200 font-semibold">原力τ構造減衰</span>: 原力[L]は1度以上の接触で残余Eが約1/3へ減衰。
              </li>
            </ul>
          </div>

          {/* CDE & Counter Magic */}
          <div className="bg-[#0e1422] border border-slate-700/60 rounded p-3 space-y-1.5">
            <div className="font-bold text-[#f5d782]">CDE最適3極 & 即時対抗魔術 [1–4]</div>
            <ul className="space-y-1 text-slate-300 leading-relaxed">
              <li>
                <span className="text-[#7dd3fc] font-semibold">1度(2S)</span>: 制圧・最軽量連射 ·{' '}
                <span className="text-[#7dd3fc] font-semibold">2度(4S)</span>: 最適相殺盾 ·{' '}
                <span className="text-[#f97316] font-semibold">3度(6S)</span>: 決戦必殺刃。4度以上は過負荷領域。
              </li>
              <li>
                <span className="font-mono-num text-[#d4af6a]">[1] Noi</span>: 否定解体。低〜中強度(3.0S未満)で最安。
              </li>
              <li>
                <span className="font-mono-num text-[#34d399]">[2] Rutesia</span>: 基礎5属性(水炎氷土風)限定の対消滅。1.139倍で高強度に最安。
              </li>
              <li>
                <span className="font-mono-num text-[#c084fc]">[3] Mittis</span>: 半反転(1.50倍) ·{' '}
                <span className="font-mono-num text-[#f5d782]">[4] Zelis</span>: 完全反転逆流(3.00倍)。
              </li>
            </ul>
          </div>
        </div>

        {/* Right-Hand 3x3 Elements & Movement Reference */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          <div className="bg-[#0e1422] border border-slate-700/60 rounded p-3">
            <div className="font-bold text-[#f5d782] mb-2">
              右手 3×3 属性キー配列 (連打で1度〜5度チャージ)
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
              {ELEMENTS.map((el) => (
                <div
                  key={el.id}
                  className="rounded bg-[#131b2c] border border-slate-700/70 p-1.5"
                >
                  <div className="font-mono-num font-bold" style={{ color: el.colorHex }}>
                    [{el.key}] {el.name}
                  </div>
                  <div className="text-[9px] font-mono-num text-slate-400">
                    {el.root} · F1={el.f1}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0e1422] border border-slate-700/60 rounded p-3 space-y-1.5">
            <div className="font-bold text-[#f5d782]">移動・発動・補助キー一覧</div>
            <ul className="space-y-1 text-slate-300 leading-relaxed font-mono-num text-[11px]">
              <li>
                <span className="text-[#38bdf8] font-bold">[W A S D]</span> 戦場内を3D移動・回避
              </li>
              <li>
                <span className="text-[#f5d782] font-bold">[Space]</span> 単体攻撃 ·{' '}
                <span className="text-[#fde047] font-bold">[B]</span> 敵全体攻撃(視界360°・遮蔽物外の全敵へ -ze 同時発動)
              </li>
              <li>
                <span className="text-[#38bdf8] font-bold">[左右Shift]</span> 防御展開 ·{' '}
                <span className="text-amber-300 font-bold">[Enter]</span> 結界展開
              </li>
              <li>
                <span className="text-[#d4af6a]">[P]</span> +1分 (2回で+2分) ·{' '}
                <span className="text-[#d4af6a]">[;]</span> 半度 ·{' '}
                <span className="text-[#d4af6a]">[/]</span> -1分 ·{' '}
                <span className="text-[#d4af6a]">[N]</span> 結界fra切替
              </li>
              <li>
                <span className="text-[#7dd3fc]">[Z]</span> Legtha(高速) ·{' '}
                <span className="text-[#7dd3fc]">[X]</span> Maias(追尾) ·{' '}
                <span className="text-[#7dd3fc]">[C]</span> Esse(即時) ·{' '}
                <span className="text-[#7dd3fc]">[V]</span> Emes(減衰)
              </li>
              <li>
                <span className="text-slate-400">[F1] 辞典 · [F2] 視点 · [F3] 効果音 · [F4] 詠唱音声 · [Tab] 一時停止</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Voice Synthesis Credit Notice */}
        <div className="bg-[#0e1422] border border-slate-700/60 rounded p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[#d4af6a]">音声合成クレジット</span>
          <span className="font-mono-num text-slate-200">{VOICEVOX_CREDIT_TEXT}</span>
        </div>
      </div>
    </div>
  );
};
