'use strict';

const fs = require('fs');
const path = require('path');

function parseArgs(argv) {
  const args = {
    input: path.join(__dirname, 'iphcedica_spell_words.json'),
    out: path.join(__dirname, 'No.7'),
    speaker: 29,
    api: 'http://127.0.0.1:50021',
    speedScale: 1.30,
    pitchScale: null,
    intonationScale: null,
    volumeScale: null,
    prePhonemeLength: 0.02,
    postPhonemeLength: 0.08,
    samplesOnly: false,
    skipSamples: false
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--input' || a === '-i') args.input = path.resolve(process.cwd(), next());
    else if (a === '--out' || a === '-o') args.out = path.isAbsolute(argv[i + 1]) ? next() : path.join(__dirname, next());
    else if (a === '--speaker' || a === '-s') args.speaker = Number(next());
    else if (a === '--api') args.api = next().replace(/\/+$/, '');
    else if (a === '--speed') args.speedScale = Number(next());
    else if (a === '--pitch') args.pitchScale = Number(next());
    else if (a === '--intonation') args.intonationScale = Number(next());
    else if (a === '--volume') args.volumeScale = Number(next());
    else if (a === '--pre-sec') args.prePhonemeLength = Number(next());
    else if (a === '--post-sec') args.postPhonemeLength = Number(next());
    else if (a === '--samples-only') args.samplesOnly = true;
    else if (a === '--skip-samples') args.skipSamples = true;
  }
  return args;
}

function sanitizeFilePart(str) {
  return String(str).replace(/[<>:"/\\|?*]/g, '_');
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}: ${body}`);
  }
  return res.json();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!Number.isInteger(opts.speaker)) {
    throw new Error(`Invalid speaker ID: ${opts.speaker}`);
  }

  const raw = fs.readFileSync(opts.input, 'utf8');
  const lexicon = JSON.parse(raw);
  const words = Array.isArray(lexicon.words) ? lexicon.words : [];
  if (words.length === 0) {
    throw new Error(`No words found in ${opts.input}`);
  }

  // Verify VOICEVOX Engine connectivity & inspect speaker info
  const verRes = await fetch(`${opts.api}/version`);
  if (!verRes.ok) {
    throw new Error(`VOICEVOX API unreachable at ${opts.api} (HTTP ${verRes.status})`);
  }
  const version = (await verRes.text()).trim();
  console.log(`VOICEVOX Engine version: ${version} (${opts.api})`);

  let speakerLabel = `ID:${opts.speaker}`;
  try {
    const speakers = await fetchJson(`${opts.api}/speakers`);
    for (const sp of speakers) {
      for (const st of sp.styles || []) {
        if (st.id === opts.speaker) {
          speakerLabel = `${sp.name} (${st.name}, ID:${st.id})`;
        }
      }
    }
  } catch {
    // Non-fatal if /speakers fails
  }
  console.log(`Target speaker: ${speakerLabel}`);
  console.log(`Output directory: ${opts.out}`);

  fs.mkdirSync(opts.out, { recursive: true });

  async function synthesizeToWav(text, labelForErr) {
    // Ignore underscore / nakaguro delimiters when chanting
    const normalizedText = String(text).replace(/[_・]/g, '');
    const queryUrl = `${opts.api}/audio_query?text=${encodeURIComponent(normalizedText)}&speaker=${opts.speaker}`;
    const query = await fetchJson(queryUrl, { method: 'POST' });

    if (opts.speedScale != null) query.speedScale = opts.speedScale;
    if (opts.pitchScale != null) query.pitchScale = opts.pitchScale;
    if (opts.intonationScale != null) query.intonationScale = opts.intonationScale;
    if (opts.volumeScale != null) query.volumeScale = opts.volumeScale;
    if (opts.prePhonemeLength != null) query.prePhonemeLength = opts.prePhonemeLength;
    if (opts.postPhonemeLength != null) query.postPhonemeLength = opts.postPhonemeLength;

    const synthUrl = `${opts.api}/synthesis?speaker=${opts.speaker}`;
    const synthRes = await fetch(synthUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(query)
    });
    if (!synthRes.ok) {
      const errBody = await synthRes.text().catch(() => '');
      throw new Error(`Synthesis failed for ${labelForErr} (${text}): HTTP ${synthRes.status} ${errBody}`);
    }

    const wavBuf = Buffer.from(await synthRes.arrayBuffer());
    if (wavBuf.length < 44 || wavBuf.subarray(0, 4).toString('ascii') !== 'RIFF') {
      throw new Error(`Invalid WAV payload for ${labelForErr} (${wavBuf.length} bytes)`);
    }
    return wavBuf;
  }

  let generatedWords = 0;
  if (!opts.samplesOnly) {
    const padWidth = Math.max(2, String(words.length).length);
    for (let idx = 0; idx < words.length; idx++) {
      const item = words[idx];
      const seq = item.id != null ? item.id : idx + 1;
      const text = item.katakana;
      if (!text) {
        throw new Error(`Missing katakana field at index ${idx} (word=${item.word})`);
      }

      const wavBuf = await synthesizeToWav(text, `[${seq}] ${item.word}`);
      const numStr = String(seq).padStart(padWidth, '0');
      const filename = `${numStr}_${sanitizeFilePart(item.word)}.wav`;
      const outPath = path.join(opts.out, filename);
      fs.writeFileSync(outPath, wavBuf);
      generatedWords++;

      if (generatedWords % 20 === 0 || generatedWords === words.length) {
        console.log(`Progress: ${generatedWords}/${words.length} (${filename} - "${text}", ${wavBuf.length} bytes)`);
      }
    }
    console.log(`DONE(words): Generated ${generatedWords} WAV files in ${opts.out}`);
  }

  const samples = Array.isArray(lexicon.samples) ? lexicon.samples : [];
  let generatedSamples = 0;
  if (!opts.skipSamples && samples.length > 0) {
    const samplesDir = path.join(opts.out, 'Samples');
    fs.mkdirSync(samplesDir, { recursive: true });
    const samplePad = Math.max(2, String(samples.length).length);

    for (let idx = 0; idx < samples.length; idx++) {
      const sample = samples[idx];
      const seq = sample.id != null ? sample.id : idx + 1;
      const text = sample.katakana;
      const baseName = sample.name || String(sample.incantation || `sample_${seq}`).replace(/\s+/g, '_');
      if (!text) {
        throw new Error(`Missing katakana field in sample index ${idx}`);
      }

      const wavBuf = await synthesizeToWav(text, `[sample ${seq}] ${baseName}`);
      const numStr = String(seq).padStart(samplePad, '0');
      const filename = `${numStr}_${sanitizeFilePart(baseName)}.wav`;
      const outPath = path.join(samplesDir, filename);
      fs.writeFileSync(outPath, wavBuf);
      generatedSamples++;
      console.log(`Sample ${generatedSamples}/${samples.length}: ${filename} - "${text}" (${wavBuf.length} bytes)`);
    }
    console.log(`DONE(samples): Generated ${generatedSamples} sample WAV files in ${samplesDir}`);
  }
}

main().catch(err => {
  console.error('ERROR:', err.message || err);
  process.exit(1);
});
