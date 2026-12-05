import { OpponentArchetype } from './iphcedicaData';

export type SpeechScope = 'both' | 'player';
export type SpeechPronunciation = 'katakana' | 'latin';
export type VoiceEngineMode = 'voicevox' | 'webspeech';
export type VoicevoxCharacterId = 'no7' | 'typet' | 'zundamon';

export interface VoicevoxCharacterSpec {
  id: VoicevoxCharacterId;
  label: string;
  shortLabel: string;
  credit: string;
  folder: string;
}

export const VOICEVOX_CHARACTERS: readonly VoicevoxCharacterSpec[] = [
  {
    id: 'no7',
    label: 'No.7',
    shortLabel: 'No.7',
    credit: 'VOICEVOX:No.7',
    folder: 'no7',
  },
  {
    id: 'typet',
    label: 'ナースロボ＿タイプＴ',
    shortLabel: 'タイプＴ',
    credit: 'VOICEVOX:ナースロボ＿タイプＴ',
    folder: 'typet',
  },
  {
    id: 'zundamon',
    label: 'ずんだもん',
    shortLabel: 'ずんだもん',
    credit: 'VOICEVOX:ずんだもん',
    folder: 'zundamon',
  },
] as const;

export const VOICEVOX_CREDIT_TEXT =
  'VOICEVOX:No.7 / VOICEVOX:ナースロボ＿タイプＴ / VOICEVOX:ずんだもん';

export interface VoiceSettings {
  enabled: boolean;
  engine: VoiceEngineMode;
  playerVoice: VoicevoxCharacterId;
  enemyVoice: VoicevoxCharacterId;
  voicevoxRate: number; // 0.85 .. 1.35 (1.0 = pre-synthesized 1.30x speed, ~0.10s gap)
  scope: SpeechScope;
  pronunciation: SpeechPronunciation;
  rate: number; // 0.95 .. 1.50 (Web Speech API fallback rate)
  voiceUri: string | null;
}

export interface SpeechChantRequest {
  side: 'player' | 'enemy';
  archetypeId: OpponentArchetype['id'];
  incantation: string;
  secondaryIncantation?: string;
}

export interface SpeakerVocalProfile {
  pitch: number;
  rateMult: number;
  volume: number;
}

export interface VoiceOptionInfo {
  voiceURI: string;
  name: string;
  lang: string;
}

export interface SpeechEngineSnapshot {
  supported: boolean;
  voicevoxSupported: boolean;
  webSpeechSupported: boolean;
  settings: VoiceSettings;
  speaking: boolean;
  activeSide: 'player' | 'enemy' | null;
  lastSpokenDisplay: string;
  voices: VoiceOptionInfo[];
}

const STORAGE_KEY = 'iphcedica_voice_settings_v4';

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  enabled: true,
  engine: 'voicevox',
  playerVoice: 'no7',
  enemyVoice: 'zundamon',
  voicevoxRate: 1.0,
  scope: 'both',
  pronunciation: 'latin',
  rate: 1.2,
  voiceUri: null,
};

/**
 * Exact 80-word filename table matching 03_Tools/Voice/iphcedica_spell_words.json
 * and bundled under ./src/assets/voice/{no7,typet}/.
 */
export const VOICEVOX_WORD_FILES: Readonly<Record<string, string>> = {
  // Prefixes (36)
  Isa: '01_Isa.wav',
  Isiras: '02_Isiras.wav',
  Izein: '03_Izein.wav',
  Ize_Mize: '04_Ize_Mize.wav',
  Elitto: '05_Elitto.wav',
  Elun: '06_Elun.wav',
  Elasti: '07_Elasti.wav',
  En_Sadia: '08_En_Sadia.wav',
  Metlei: '09_Metlei.wav',
  Granrei: '10_Granrei.wav',
  Ailei: '11_Ailei.wav',
  Lei_Sadiei: '12_Lei_Sadiei.wav',
  Selis: '13_Selis.wav',
  Selan: '14_Selan.wav',
  Selotte: '15_Selotte.wav',
  Sei_Lames: '16_Sei_Lames.wav',
  Venth: '17_Venth.wav',
  Viasto: '18_Viasto.wav',
  Venze: '19_Venze.wav',
  Vai_Lectus: '20_Vai_Lectus.wav',
  Tasto: '21_Tasto.wav',
  Teila: '22_Teila.wav',
  Tolonze: '23_Tolonze.wav',
  Tante_Meila: '24_Tante_Meila.wav',
  Arith: '25_Arith.wav',
  Aramos: '26_Aramos.wav',
  Areze: '27_Areze.wav',
  Ary_Tellen: '28_Ary_Tellen.wav',
  Olato: '29_Olato.wav',
  Ogamis: '30_Ogamis.wav',
  Ogriye: '31_Ogriye.wav',
  Olte_Gaia: '32_Olte_Gaia.wav',
  Urande: '33_Urande.wav',
  Uritto: '34_Uritto.wav',
  Urola: '35_Urola.wav',
  Uru_Vadme: '36_Uru_Vadme.wav',

  // Element roots for high-order 4°..10° (9)
  Iste: '37_Iste.wav',
  Elen: '38_Elen.wav',
  Frei: '39_Frei.wav',
  Sela: '40_Sela.wav',
  Volgo: '41_Volgo.wav',
  Tanti: '42_Tanti.wav',
  Aro: '43_Aro.wav',
  Olti: '44_Olti.wav',
  Uras: '45_Uras.wav',

  // High-order intensity words (7)
  Selodis: '46_Selodis.wav',
  Majaria: '47_Majaria.wav',
  Alsenta: '48_Alsenta.wav',
  Lostenstia: '49_Lostenstia.wav',
  Adiflaytens: '50_Adiflaytens.wav',
  Wistengraze: '51_Wistengraze.wav',
  rizetoforze: '52_rizetoforze.wav',

  // Sub-degree modifiers (3)
  ozete: '53_ozete.wav',
  miles: '54_miles.wav',
  istia: '55_istia.wav',

  // Suffixes (16)
  meis: '56_meis.wav',
  meze: '57_meze.wav',
  salis: '58_salis.wav',
  gralis: '59_gralis.wav',
  rito: '60_rito.wav',
  rize: '61_rize.wav',
  elis: '62_elis.wav',
  Elulis: '63_Elulis.wav',
  wente: '64_wente.wav',
  weze: '65_weze.wav',
  tholis: '66_tholis.wav',
  jelis: '67_jelis.wav',
  fralotto: '68_fralotto.wav',
  fraloze: '69_fraloze.wav',
  sasti: '70_sasti.wav',
  pialis: '71_pialis.wav',

  // General modifiers (4)
  Legtha: '72_Legtha.wav',
  Maias: '73_Maias.wav',
  Esse: '74_Esse.wav',
  Emes: '75_Emes.wav',

  // Counter-arcane arts + pronoun isse (5)
  Noi: '76_Noi.wav',
  Rutesia: '77_Rutesia.wav',
  Mittis: '78_Mittis.wav',
  Zelis: '79_Zelis.wav',
  isse: '80_isse.wav',
};

const VOICEVOX_WORD_LOWER: Readonly<Record<string, string>> = (() => {
  const map: Record<string, string> = {};
  for (const [word, file] of Object.entries(VOICEVOX_WORD_FILES)) {
    const low = word.toLowerCase();
    if (!map[low]) map[low] = file;
  }
  // Legacy / alias spellings
  map.sel_lames = VOICEVOX_WORD_FILES.Sei_Lames;
  return map;
})();

const COUNTER_VERBS_LOWER = new Set(['noi', 'rutesia', 'mittis', 'zelis']);

/**
 * Resolve an incantation string (and optional dual-cast secondary incantation)
 * into sequential relative WAV URLs for the chosen VOICEVOX character.
 * Maps lowercase pronoun "iste" (legacy) and "isse" (revised) to 80_isse.wav,
 * while preserving capitalized Ice root "Iste" -> 37_Iste.wav.
 */
export function resolveIncantationAudioUrls(
  incantation: string,
  characterId: VoicevoxCharacterId,
  secondaryIncantation?: string,
): string[][] {
  const folder =
    VOICEVOX_CHARACTERS.find((c) => c.id === characterId)?.folder ?? VOICEVOX_CHARACTERS[0].folder;
  const basePath = `./src/assets/voice/${folder}`;

  const resolvePhrase = (raw: string): string[] => {
    const cleaned = raw
      .replace(/【[^】]*】/g, ' ')
      .replace(/[＋+()]/g, ' ')
      .trim();
    if (!cleaned) return [];
    const tokens = cleaned.split(/\s+/);
    const urls: string[] = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const low = tok.toLowerCase();
      let file: string | undefined;

      if (low === 'isse') {
        file = VOICEVOX_WORD_FILES.isse;
      } else if (low === 'iste') {
        const prevLow = i > 0 ? tokens[i - 1].toLowerCase() : '';
        const isCounterPronoun = tok === 'iste' || COUNTER_VERBS_LOWER.has(prevLow);
        file = isCounterPronoun ? VOICEVOX_WORD_FILES.isse : VOICEVOX_WORD_FILES.Iste;
      } else {
        file = VOICEVOX_WORD_FILES[tok] ?? VOICEVOX_WORD_LOWER[low];
      }

      if (file) {
        urls.push(`${basePath}/${file}`);
      }
    }
    return urls;
  };

  const groups: string[][] = [];
  const first = resolvePhrase(incantation);
  if (first.length > 0) groups.push(first);
  if (secondaryIncantation) {
    const second = resolvePhrase(secondaryIncantation);
    if (second.length > 0) groups.push(second);
  }
  return groups;
}

/**
 * Canonical Iphcedica -> Katakana phonetic lexicon (case-insensitive lookup).
 * Covers all 9 element roots, 36 prefixes (incl. 3° underscore compounds),
 * 16 suffixes, 3 sub-degree modifiers, 7 high-order words (4°..10°),
 * 4 general modifiers, 4 counter-arcane arts, pronoun isse/iste, and 4 multiplicative words.
 */
export const IPHCEDICA_KATAKANA_LEXICON: Readonly<Record<string, string>> = {
  // Element roots
  aro: 'アロ',
  iste: 'イステ',
  isse: 'イッセ',
  elen: 'エレン',
  olti: 'オルティ',
  uras: 'ウラス',
  sela: 'セラ',
  volgo: 'ヴォルゴ',
  frei: 'フレイ',
  tanti: 'タンティ',

  // Fire prefixes
  arith: 'アリス',
  aramos: 'アラモス',
  areze: 'アレゼ',
  ary_tellen: 'アリーテレン',
  ary: 'アリー',
  tellen: 'テレン',

  // Ice prefixes
  isa: 'イサ',
  isiras: 'イシラス',
  izein: 'イゼイン',
  ize_mize: 'イゼミゼ',
  ize: 'イゼ',
  mize: 'ミゼ',

  // Wind prefixes
  elitto: 'エリット',
  elun: 'エルン',
  elasti: 'エラスティ',
  en_sadia: 'エンサディア',
  en: 'エン',
  sadia: 'サディア',

  // Earth prefixes
  olato: 'オラト',
  ogamis: 'オガミス',
  ogriye: 'オグリエ',
  olte_gaia: 'オルテガイア',
  olte: 'オルテ',
  gaia: 'ガイア',

  // Dark prefixes
  urande: 'ウランデ',
  uritto: 'ウリット',
  urola: 'ウロラ',
  uru_vadme: 'ウルヴァドメ',
  uru: 'ウル',
  vadme: 'ヴァドメ',

  // Water prefixes
  selis: 'セリス',
  selan: 'セラン',
  selotte: 'セロッテ',
  sei_lames: 'セイラメス',
  sel_lames: 'セイラメス',
  sei: 'セイ',
  lames: 'ラメス',

  // Lightning prefixes
  venth: 'ヴェンス',
  viasto: 'ヴィアスト',
  venze: 'ヴェンゼ',
  vai_lectus: 'ヴァイレクタス',
  vai: 'ヴァイ',
  lectus: 'レクタス',

  // Light prefixes
  metlei: 'メトレイ',
  granrei: 'グランレイ',
  ailei: 'アイレイ',
  lei_sadiei: 'レイサディエイ',
  lei: 'レイ',
  sadiei: 'サディエイ',

  // Force prefixes
  tasto: 'タスト',
  teila: 'テイラ',
  tolonze: 'トロンゼ',
  tante_meila: 'タンテメイラ',
  tante: 'タンテ',
  meila: 'メイラ',

  // Sub-degree modifiers
  ozete: 'オゼテ',
  miles: 'ミレス',
  istia: 'イスティア',

  // High-order intensity words (4°..10°)
  selodis: 'セロディス',
  majaria: 'マジャリア',
  alsenta: 'アルセンタ',
  lostenstia: 'ロステンスティア',
  adiflaytens: 'アディフレイテンス',
  wistengraze: 'ウィステングレイズ',
  rizetoforze: 'リゼトフォルゼ',

  // Multiplicative degree words
  figise: 'フィギセ',
  leyzema: 'レイゼマ',
  figisetta: 'フィギセッタ',
  moltegraze: 'モルテグレイズ',

  // Suffixes (Groups 1..4)
  meis: 'メイス',
  meze: 'メゼ',
  salis: 'サリス',
  gralis: 'グラリス',
  rito: 'リト',
  rize: 'リゼ',
  elis: 'エリス',
  elulis: 'エルリス',
  wente: 'ウェンテ',
  weze: 'ウェゼ',
  tholis: 'ソリス',
  jelis: 'ジェリス',
  fralotto: 'フラロット',
  fraloze: 'フラロゼ',
  sasti: 'サスティ',
  pialis: 'ピアリス',

  // General modifiers
  legtha: 'レグサ',
  maias: 'マイアス',
  esse: 'エッセ',
  emes: 'エメス',

  // Counter-arcane arts
  noi: 'ノイ',
  rutesia: 'ルテシア',
  mittis: 'ミッティス',
  zelis: 'ゼリス',
};

/**
 * Convert an Iphcedica incantation string (e.g. "Ary_Tellen miles rito Legtha")
 * into a clean speech string for Japanese TTS (katakana) or Latin-script TTS.
 */
export function convertIncantationToSpeech(
  incantation: string,
  pronunciation: SpeechPronunciation,
  secondaryIncantation?: string,
): string {
  const convertSingle = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (pronunciation === 'latin') {
      return trimmed.replace(/_/g, ' ').replace(/\s+/g, ' ');
    }
    const tokens = trimmed.split(/\s+/);
    const spokenTokens = tokens.map((token) => {
      const lower = token.toLowerCase();
      if (IPHCEDICA_KATAKANA_LEXICON[lower]) {
        return IPHCEDICA_KATAKANA_LEXICON[lower];
      }
      if (lower.includes('_')) {
        return lower
          .split('_')
          .map((part) => IPHCEDICA_KATAKANA_LEXICON[part] ?? part)
          .join('');
      }
      return token;
    });
    return spokenTokens.join('、');
  };

  const first = convertSingle(incantation);
  if (!secondaryIncantation) return first;
  const second = convertSingle(secondaryIncantation);
  if (!second) return first;
  return pronunciation === 'katakana' ? `${first}、${second}` : `${first}, ${second}`;
}

/** Distinct vocal profile (pitch, rate multiplier, volume) per caster */
export function getSpeakerProfile(
  side: 'player' | 'enemy',
  archetypeId: OpponentArchetype['id'],
): SpeakerVocalProfile {
  if (side === 'player') {
    return { pitch: 1.0, rateMult: 1.0, volume: 0.96 };
  }
  if (archetypeId === 'ansant') {
    return { pitch: 0.76, rateMult: 1.06, volume: 0.88 };
  }
  if (archetypeId === 'ryusenika') {
    return { pitch: 1.18, rateMult: 1.12, volume: 0.88 };
  }
  return { pitch: 1.05, rateMult: 0.96, volume: 0.82 };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isValidVoicevoxChar(val: unknown): val is VoicevoxCharacterId {
  return val === 'no7' || val === 'typet' || val === 'zundamon';
}

function loadSavedSettings(): VoiceSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_VOICE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_VOICE_SETTINGS.enabled,
      engine:
        parsed.engine === 'voicevox' || parsed.engine === 'webspeech'
          ? parsed.engine
          : DEFAULT_VOICE_SETTINGS.engine,
      playerVoice: isValidVoicevoxChar(parsed.playerVoice)
        ? parsed.playerVoice
        : DEFAULT_VOICE_SETTINGS.playerVoice,
      enemyVoice: isValidVoicevoxChar(parsed.enemyVoice)
        ? parsed.enemyVoice
        : DEFAULT_VOICE_SETTINGS.enemyVoice,
      voicevoxRate:
        typeof parsed.voicevoxRate === 'number' && Number.isFinite(parsed.voicevoxRate)
          ? clamp(parsed.voicevoxRate, 0.8, 1.45)
          : DEFAULT_VOICE_SETTINGS.voicevoxRate,
      scope:
        parsed.scope === 'player' || parsed.scope === 'both'
          ? parsed.scope
          : DEFAULT_VOICE_SETTINGS.scope,
      pronunciation:
        parsed.pronunciation === 'latin' || parsed.pronunciation === 'katakana'
          ? parsed.pronunciation
          : DEFAULT_VOICE_SETTINGS.pronunciation,
      rate:
        typeof parsed.rate === 'number' && Number.isFinite(parsed.rate)
          ? clamp(parsed.rate, 0.85, 1.6)
          : DEFAULT_VOICE_SETTINGS.rate,
      voiceUri:
        typeof parsed.voiceUri === 'string' && parsed.voiceUri.length > 0 ? parsed.voiceUri : null,
    };
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

class ArcaneSpeechChantEngine {
  private settings: VoiceSettings = loadSavedSettings();
  private masterMuted = false;
  private voices: SpeechSynthesisVoice[] = [];
  private speaking = false;
  private activeSide: 'player' | 'enemy' | null = null;
  private lastSpokenDisplay = '';
  private speakToken = 0;
  private listeners = new Set<() => void>();
  private initialized = false;

  // Web Audio API state for gap-accurate VOICEVOX sequential playback
  private audioCtx: AudioContext | null = null;
  private bufferCache = new Map<string, Promise<AudioBuffer | null>>();
  private activeNodes: AudioBufferSourceNode[] = [];

  private getSynth(): SpeechSynthesis | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    return window.speechSynthesis;
  }

  private getAudioContextCtor(): (new () => AudioContext) | null {
    if (typeof window === 'undefined') return null;
    const w = window as Window & { webkitAudioContext?: new () => AudioContext };
    return window.AudioContext ?? w.webkitAudioContext ?? null;
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.audioCtx) return this.audioCtx;
    const Ctor = this.getAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.audioCtx = new Ctor();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  public isVoicevoxSupported(): boolean {
    return this.getAudioContextCtor() !== null && typeof fetch === 'function';
  }

  public isWebSpeechSupported(): boolean {
    return this.getSynth() !== null && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  public isSupported(): boolean {
    return this.isVoicevoxSupported() || this.isWebSpeechSupported();
  }

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;
    const synth = this.getSynth();
    if (!synth) return;

    const refreshVoices = () => {
      try {
        const list = synth.getVoices();
        if (list.length > 0) {
          this.voices = list;
          this.emit();
        }
      } catch {
        // Ignore restricted browser environments
      }
    };

    refreshVoices();
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', refreshVoices);
    } else {
      synth.onvoiceschanged = refreshVoices;
    }
  }

  public subscribe(listener: () => void): () => void {
    this.ensureInitialized();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private persist(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota errors
    }
  }

  public getSnapshot(): SpeechEngineSnapshot {
    this.ensureInitialized();
    const targetPrefix = this.settings.pronunciation === 'katakana' ? 'ja' : 'en';
    const matching = this.voices
      .filter((v) => v.lang.toLowerCase().startsWith(targetPrefix))
      .map((v) => ({ voiceURI: v.voiceURI, name: v.name, lang: v.lang }));
    const fallback =
      matching.length > 0
        ? matching
        : this.voices.slice(0, 12).map((v) => ({ voiceURI: v.voiceURI, name: v.name, lang: v.lang }));

    return {
      supported: this.isSupported(),
      voicevoxSupported: this.isVoicevoxSupported(),
      webSpeechSupported: this.isWebSpeechSupported(),
      settings: { ...this.settings },
      speaking: this.speaking,
      activeSide: this.activeSide,
      lastSpokenDisplay: this.lastSpokenDisplay,
      voices: fallback,
    };
  }

  public updateSettings(patch: Partial<VoiceSettings>): void {
    const prevPronunciation = this.settings.pronunciation;
    this.settings = { ...this.settings, ...patch };
    if (patch.pronunciation && patch.pronunciation !== prevPronunciation && patch.voiceUri === undefined) {
      this.settings.voiceUri = null;
    }
    if (!this.settings.enabled) {
      this.stop();
    }
    this.persist();
    this.emit();
  }

  public toggleEnabled(): boolean {
    const next = !this.settings.enabled;
    this.updateSettings({ enabled: next });
    return next;
  }

  public setMasterMuted(muted: boolean): void {
    this.masterMuted = muted;
    if (muted) {
      this.stop();
    }
  }

  private stopVoicevoxNodes(): void {
    for (const node of this.activeNodes) {
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
  }

  private loadAudioBuffer(url: string, ctx: AudioContext): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(url);
    if (cached) return cached;

    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .catch(() => {
        this.bufferCache.delete(url);
        return null;
      });

    this.bufferCache.set(url, promise);
    return promise;
  }

  private resolveVoice(langPrefix: string): SpeechSynthesisVoice | null {
    const synth = this.getSynth();
    if (this.voices.length === 0 && synth) {
      try {
        this.voices = synth.getVoices();
      } catch {
        this.voices = [];
      }
    }
    if (this.voices.length === 0) return null;

    if (this.settings.voiceUri) {
      const exact = this.voices.find((v) => v.voiceURI === this.settings.voiceUri);
      if (exact) return exact;
    }

    const candidates = this.voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
    if (candidates.length === 0) return null;
    const preferred =
      candidates.find((v) => /google|nanami|haruka|kyoko|otoya|samantha|natural/i.test(v.name)) ??
      candidates.find((v) => v.default) ??
      candidates[0];
    return preferred ?? null;
  }

  private speakViaVoicevox(req: SpeechChantRequest): boolean {
    const ctx = this.ensureAudioContext();
    if (!ctx) return false;

    const charId = req.side === 'player' ? this.settings.playerVoice : this.settings.enemyVoice;
    const urlGroups = resolveIncantationAudioUrls(req.incantation, charId, req.secondaryIncantation);
    if (urlGroups.length === 0) return false;

    this.stopVoicevoxNodes();
    const synth = this.getSynth();
    if (synth && (synth.speaking || synth.pending)) {
      try {
        synth.cancel();
      } catch {
        // Ignore cleanup errors
      }
    }

    const token = ++this.speakToken;
    this.speaking = true;
    this.activeSide = req.side;
    this.lastSpokenDisplay = req.secondaryIncantation
      ? `${req.incantation} / ${req.secondaryIncantation}`
      : req.incantation;
    this.emit();

    const rate = clamp(this.settings.voicevoxRate, 0.8, 1.45);
    const gainValue = req.side === 'player' ? 0.95 : 0.78;

    void (async () => {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const loadedGroups = await Promise.all(
          urlGroups.map((urls) => Promise.all(urls.map((u) => this.loadAudioBuffer(u, ctx)))),
        );
        if (this.speakToken !== token || this.masterMuted || !this.settings.enabled) return;

        const validGroups = loadedGroups
          .map((g) => g.filter((b): b is AudioBuffer => b !== null))
          .filter((g) => g.length > 0);

        if (validGroups.length === 0) {
          // Graceful fallback to Web Speech API if WAV assets failed to fetch
          if (this.speakToken === token) {
            this.speaking = false;
            this.activeSide = null;
            this.emit();
            this.speakViaWebSpeech(req);
          }
          return;
        }

        const gain = ctx.createGain();
        gain.gain.value = gainValue;
        gain.connect(ctx.destination);

        let cursor = ctx.currentTime + 0.008;
        const nodes: AudioBufferSourceNode[] = [];

        for (let gIdx = 0; gIdx < validGroups.length; gIdx++) {
          if (gIdx > 0) cursor += 0.08; // slight phrase breath for dual-cast
          for (const buf of validGroups[gIdx]) {
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.playbackRate.value = rate;
            src.connect(gain);
            src.start(cursor);
            cursor += buf.duration / rate;
            nodes.push(src);
          }
        }

        this.activeNodes = nodes;
        const lastNode = nodes[nodes.length - 1];
        if (lastNode) {
          lastNode.onended = () => {
            if (this.speakToken !== token) return;
            this.activeNodes = [];
            this.speaking = false;
            this.activeSide = null;
            this.emit();
          };
        }
      } catch {
        if (this.speakToken !== token) return;
        this.speaking = false;
        this.activeSide = null;
        this.emit();
      }
    })();

    return true;
  }

  private speakViaWebSpeech(req: SpeechChantRequest): boolean {
    const synth = this.getSynth();
    if (!synth || !this.isWebSpeechSupported()) return false;

    const spokenText = convertIncantationToSpeech(
      req.incantation,
      this.settings.pronunciation,
      req.secondaryIncantation,
    );
    if (!spokenText) return false;

    try {
      this.stopVoicevoxNodes();
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }
      if (synth.paused) {
        synth.resume();
      }

      const utter = new SpeechSynthesisUtterance(spokenText);
      const isJa = this.settings.pronunciation === 'katakana';
      utter.lang = isJa ? 'ja-JP' : 'en-US';
      const voice = this.resolveVoice(isJa ? 'ja' : 'en');
      if (voice) {
        utter.voice = voice;
      }

      const profile = getSpeakerProfile(req.side, req.archetypeId);
      utter.rate = clamp(this.settings.rate * profile.rateMult, 0.7, 2.0);
      utter.pitch = clamp(profile.pitch, 0.5, 1.8);
      utter.volume = profile.volume;

      const token = ++this.speakToken;
      this.speaking = true;
      this.activeSide = req.side;
      this.lastSpokenDisplay = req.secondaryIncantation
        ? `${req.incantation} / ${req.secondaryIncantation}`
        : req.incantation;
      this.emit();

      const finalize = () => {
        if (this.speakToken !== token) return;
        this.speaking = false;
        this.activeSide = null;
        this.emit();
      };
      utter.onend = finalize;
      utter.onerror = finalize;

      synth.speak(utter);
      return true;
    } catch {
      return false;
    }
  }

  public speakChant(req: SpeechChantRequest): boolean {
    this.ensureInitialized();
    if (this.masterMuted || !this.settings.enabled) return false;
    if (req.side === 'enemy' && this.settings.scope === 'player') return false;

    // Never let enemy chatter interrupt an active player or ongoing enemy incantation
    if (req.side === 'enemy' && this.speaking) {
      return false;
    }

    if (this.settings.engine === 'voicevox' && this.isVoicevoxSupported()) {
      return this.speakViaVoicevox(req);
    }
    return this.speakViaWebSpeech(req);
  }

  public playTestChant(side: 'player' | 'enemy' = 'player'): boolean {
    if (this.masterMuted) return false;
    if (!this.settings.enabled) {
      this.settings.enabled = true;
      this.persist();
      this.emit();
    }
    return this.speakChant({
      side,
      archetypeId: 'standard',
      incantation: side === 'player' ? 'Ary_Tellen miles rito Legtha' : 'Rutesia isse',
    });
  }

  public stop(): void {
    this.speakToken += 1;
    this.stopVoicevoxNodes();
    const synth = this.getSynth();
    const changed = this.speaking || this.activeSide !== null;
    this.speaking = false;
    this.activeSide = null;
    if (synth) {
      try {
        synth.cancel();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (changed) {
      this.emit();
    }
  }
}

export const speechChantEngine = new ArcaneSpeechChantEngine();
