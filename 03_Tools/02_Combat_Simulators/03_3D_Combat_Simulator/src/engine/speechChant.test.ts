import assert from 'node:assert/strict';
import test from 'node:test';
import { CounterKind, DEFAULT_MODIFIERS, ELEMENTS, SpellKind } from './iphcedicaData';
import { buildIncantation, getCounterIncantation } from './iphcedicaMath';
import {
  DEFAULT_VOICE_SETTINGS,
  VOICEVOX_CHARACTERS,
  VOICEVOX_CREDIT_TEXT,
  VOICEVOX_WORD_FILES,
  convertIncantationToSpeech,
  getSpeakerProfile,
  resolveIncantationAudioUrls,
} from './speechChant';

test('Default voice settings enable VOICEVOX engine with No.7 (player) and Zundamon (enemy)', () => {
  assert.equal(DEFAULT_VOICE_SETTINGS.engine, 'voicevox');
  assert.equal(DEFAULT_VOICE_SETTINGS.playerVoice, 'no7');
  assert.equal(DEFAULT_VOICE_SETTINGS.enemyVoice, 'zundamon');
  assert.equal(DEFAULT_VOICE_SETTINGS.pronunciation, 'latin');
  assert.equal(DEFAULT_VOICE_SETTINGS.enabled, true);
  assert.equal(VOICEVOX_CHARACTERS.length, 3);
  assert.ok(VOICEVOX_CREDIT_TEXT.includes('VOICEVOX:No.7'));
  assert.ok(VOICEVOX_CREDIT_TEXT.includes('VOICEVOX:ナースロボ＿タイプＴ'));
  assert.ok(VOICEVOX_CREDIT_TEXT.includes('VOICEVOX:ずんだもん'));
  assert.equal(Object.keys(VOICEVOX_WORD_FILES).length, 80);
});

test('Every canonical Iphcedica incantation resolves cleanly to VOICEVOX WAV URLs and katakana', () => {
  const ainSamples = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 6.0, 8.0, 10.0, 12.0, 16.0, 20.0];
  const kinds: SpellKind[] = ['attack', 'attack_all', 'shield', 'barrier'];

  for (const el of ELEMENTS) {
    for (const ain of ainSamples) {
      for (const kind of kinds) {
        const mods =
          kind === 'attack' || kind === 'attack_all'
            ? { ...DEFAULT_MODIFIERS, legtha: true, maias: true }
            : { ...DEFAULT_MODIFIERS, esse: true, emes: true };
        const incantation = buildIncantation(el.id, ain, kind, mods);
        const katakana = convertIncantationToSpeech(incantation, 'katakana');

        assert.ok(katakana.length > 0, `Empty katakana for ${incantation}`);
        assert.equal(
          /[A-Za-z_]/.test(katakana),
          false,
          `Untranslated Latin or underscore in "${incantation}" -> "${katakana}"`,
        );

        const latin = convertIncantationToSpeech(incantation, 'latin');
        assert.equal(latin.includes('_'), false, `Underscore leaked in latin output: "${latin}"`);

        const tokenCount = incantation.trim().split(/\s+/).length;
        const groups = resolveIncantationAudioUrls(incantation, 'no7');
        assert.equal(groups.length, 1);
        assert.equal(
          groups[0].length,
          tokenCount,
          `Missing VOICEVOX WAV mapping in "${incantation}" -> ${JSON.stringify(groups[0])}`,
        );
      }
    }
  }
});

test('VOICEVOX resolver distinguishes Ice root Iste (37_Iste.wav) from pronoun isse/iste (80_isse.wav)', () => {
  const iceHigh = resolveIncantationAudioUrls('Iste Selodis rito', 'no7');
  assert.deepEqual(iceHigh, [
    [
      './src/assets/voice/no7/37_Iste.wav',
      './src/assets/voice/no7/46_Selodis.wav',
      './src/assets/voice/no7/60_rito.wav',
    ],
  ]);

  const legacyCounter = resolveIncantationAudioUrls('Rutesia iste', 'typet');
  assert.deepEqual(legacyCounter, [
    [
      './src/assets/voice/typet/77_Rutesia.wav',
      './src/assets/voice/typet/80_isse.wav',
    ],
  ]);

  const zundamonCounter = resolveIncantationAudioUrls('Noi isse', 'zundamon');
  assert.deepEqual(zundamonCounter, [
    [
      './src/assets/voice/zundamon/76_Noi.wav',
      './src/assets/voice/zundamon/80_isse.wav',
    ],
  ]);

  const revisedCounter = resolveIncantationAudioUrls('Noi isse', 'no7');
  assert.deepEqual(revisedCounter, [
    [
      './src/assets/voice/no7/76_Noi.wav',
      './src/assets/voice/no7/80_isse.wav',
    ],
  ]);
});

test('Counter-arcane incantations and Ansant simultaneous dual-cast convert accurately', () => {
  const counters: CounterKind[] = ['noi', 'rutesia', 'mittis', 'zelis'];
  const expected: Record<CounterKind, string> = {
    noi: 'ノイ、イステ',
    rutesia: 'ルテシア、イステ',
    mittis: 'ミッティス、イステ',
    zelis: 'ゼリス、イステ',
  };

  for (const c of counters) {
    const chant = getCounterIncantation(c);
    assert.equal(convertIncantationToSpeech(chant, 'katakana'), expected[c]);
  }

  const dualKatakana = convertIncantationToSpeech('Areze rito Legtha', 'katakana', 'Elun rito');
  assert.equal(dualKatakana, 'アレゼ、リト、レグサ、エルン、リト');

  const dualLatin = convertIncantationToSpeech('Ary_Tellen rito', 'latin', 'En_Sadia rito');
  assert.equal(dualLatin, 'Ary Tellen rito, En Sadia rito');

  const dualAudio = resolveIncantationAudioUrls('Areze rito Legtha', 'typet', 'Elun rito');
  assert.equal(dualAudio.length, 2);
  assert.equal(dualAudio[0].length, 3);
  assert.equal(dualAudio[1].length, 2);
});

test('Speaker vocal profiles differentiate Player, Standard, Ansant Rutesia, and Ryusenika', () => {
  const player = getSpeakerProfile('player', 'standard');
  const ansant = getSpeakerProfile('enemy', 'ansant');
  const ryusenika = getSpeakerProfile('enemy', 'ryusenika');

  assert.equal(player.pitch, 1.0);
  assert.ok(ansant.pitch < player.pitch, 'Ansant Rutesia should have a deeper voice pitch');
  assert.ok(ryusenika.pitch > player.pitch, 'Ryusenika should have a higher, faster voice profile');
  assert.ok(ryusenika.rateMult > player.rateMult);
});
