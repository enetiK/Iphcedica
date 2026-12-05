'use strict';

require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const { extractSpellsFromText } = require('./spell-parser');

const TOKEN = process.env.DISCORD_TOKEN;
if (!TOKEN || TOKEN === 'your_discord_bot_token_here') {
  console.error('[Error] .env に有効な DISCORD_TOKEN が設定されていません。');
  process.exit(1);
}

const TARGET_CHANNELS = (process.env.TARGET_CHANNEL_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const DEFAULTS = {
  nAlly: Number(process.env.DEFAULT_N_ALLY) || 1,
  nEnemy: Number(process.env.DEFAULT_N_ENEMY) || 1,
  nTotal: Number(process.env.DEFAULT_N_TOTAL) || 1,
  fral: Number(process.env.DEFAULT_DURATION_FRAL) || 1
};

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

client.once('ready', () => {
  console.log(`Iphcedica Spell Bot が起動しました: ${client.user.tag}`);
  if (TARGET_CHANNELS.length > 0) {
    console.log(`監視チャンネル制限: ${TARGET_CHANNELS.join(', ')}`);
  } else {
    console.log('監視チャンネル: 全チャンネル対象');
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (TARGET_CHANNELS.length > 0 && !TARGET_CHANNELS.includes(message.channelId)) {
    return;
  }

  const spells = extractSpellsFromText(message.content, DEFAULTS);
  if (spells.length === 0) return;

  const embeds = spells.slice(0, 5).map((spell) => buildSpellEmbed(spell));

  try {
    await message.reply({
      embeds,
      allowedMentions: { repliedUser: false }
    });
  } catch (err) {
    console.error('返信送信エラー:', err);
  }
});

function buildSpellEmbed(spell) {
  const hasErrors = spell.errors.length > 0;
  const embed = new EmbedBuilder()
    .setTitle(hasErrors ? `⚠️ ${spell.canonical}` : `✨ ${spell.canonical}`)
    .setColor(hasErrors ? 0xef4444 : spell.attr.color);

  if (hasErrors) {
    embed.setDescription(spell.errors.join('\n'));
    return embed;
  }

  const rareNote = spell.suffix.rare ? ' *(まれな対象指定)*' : '';
  const descLines = [
    `**${spell.attr.name}属性** (${spell.attr.system}) ／ **${spell.degreeLabel}** ／ **${spell.targetLabel}への${spell.effectLabel}**${rareNote}`
  ];
  if (spell.barrierRole) {
    descLines.push(`> ${spell.barrierRole}`);
  }
  embed.setDescription(descLines.join('\n'));

  const { cde, fBreakdown, nSpace } = spell;
  const { f1, f2, f3, fe, fs, f0, fTotal, nTarget, fral, isMultiTarget } = fBreakdown;

  // CDE理論パラメータ
  const cdeText = [
    `入力 \`A_in\`: **${cde.aIn.toFixed(2)} S** → 出力 \`A_out\`: **${cde.aOut.toFixed(3)} S** (伝達率 ${(cde.transmission * 100).toFixed(1)}%)`,
    `実体化 \`K\`: **${(cde.k * 100).toFixed(2)}%** ／ 過負荷倍率: **×${cde.overload.toFixed(2)}**`,
    `💰 コスト \`C\`: **${cde.cost.toFixed(2)} Ar**`,
    `💥 威力 \`D\`: **${cde.damage.toFixed(2)} T** ／ ⚡ 力 \`E\`: **${cde.energy.toFixed(2)} R**`,
    `効率指標: \`D/C=${cde.dPerC.toFixed(3)}\` | \`E/C=${cde.ePerC.toFixed(3)}\` | \`D/E=${cde.dPerE.toFixed(3)}\``
  ].join('\n');

  embed.addFields({
    name: `📊 CDE理論パラメータ (n=${nSpace}, G=π/2, H=1.0)`,
    value: cdeText
  });

  // 負荷 F の内訳
  const targetNote = isMultiTarget ? ` *(仮定: ${nTarget}人)*` : '';
  const fralNote = spell.suffix.effect === 'barrier' ? ` *(仮定: ${fral} fra)*` : '';
  const fText = [
    `\`F = ${f1.toFixed(1)}(F1) × ${f2.toFixed(1)}(F2) × ${f3.toFixed(1)}(F3) × ${fe.toFixed(2)}(Fe) × ${fs.toFixed(1)}(Fs) × ${f0.toFixed(1)}(F0)\` = **${fTotal.toFixed(2)} Ar/S**`,
    isMultiTarget || spell.suffix.effect === 'barrier'
      ? `計算条件:${targetNote}${fralNote} *(例: \`(${spell.canonical} (4人, 2fra))\` のように指定可)*`
      : null
  ]
    .filter(Boolean)
    .join('\n');

  embed.addFields({
    name: '⚖️ 術固有負荷 F (コスト理論 ver 2.0)',
    value: fText
  });

  // 強度調整・修飾詞
  const modLines = [];
  if (spell.multiplier) {
    modLines.push(`• 倍数詞 \`${spell.multiplier.word}\`: ${spell.multiplier.label} (案B 乗算優先)`);
  }
  if (spell.highOrder) {
    modLines.push(`• 高次強度詞 \`${spell.highOrder.word}\`: ${spell.highOrder.degree}度 (${spell.highOrder.aIn.toFixed(1)} S)`);
  }
  if (spell.subDegree) {
    modLines.push(`• 細度詞 \`${spell.subDegree.word}\`: ${spell.subDegree.label}`);
  }
  for (const mod of spell.modifiers) {
    modLines.push(`• \`${mod.word}\` (+${mod.fe.toFixed(1)}): **${mod.label}** — ${mod.desc}`);
  }
  if (modLines.length > 0) {
    embed.addFields({
      name: '🔧 修飾詞・強度調整',
      value: modLines.join('\n')
    });
  }

  // 戦術評価・相性
  embed.addFields({
    name: `🎯 ${spell.tactical.badge}`,
    value: `${spell.tactical.desc}\n**属性相性**: ${spell.attr.affinity} ／ **対応一般セレクタ**: \`${spell.selectorHint}\``
  });

  if (spell.forbiddenReasons.length > 0) {
    embed.addFields({
      name: '🚫 魔術協会法典 禁術指定',
      value: spell.forbiddenReasons.map((r) => `• ${r}`).join('\n')
    });
  }

  if (spell.warnings.length > 0) {
    embed.addFields({
      name: '⚠️ 構文・適用上の注意',
      value: spell.warnings.map((w) => `• ${w}`).join('\n')
    });
  }

  embed.setFooter({ text: 'Lingua Magica Iphcedica | CDE ver 3.1・基底法 ver 2.0・コスト ver 2.0 準拠' });
  return embed;
}

client.login(TOKEN);
