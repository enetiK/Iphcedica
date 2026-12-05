import { ElementId } from './iphcedicaData';
import { VfxEventType } from './battleSim';

const ELEMENT_BASE_HZ: Record<ElementId, number> = {
  force: 392.0,     // G4
  light: 523.25,    // C5
  dark: 196.0,      // G3
  lightning: 587.33,// D5
  wind: 440.0,      // A4
  earth: 220.0,     // A3
  water: 329.63,    // E4
  fire: 293.66,     // D4
  ice: 493.88,      // B4
};

class ArcaneSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playChargeTick(element: ElementId, ain: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const safeAin = Number.isFinite(ain) ? Math.max(0, Math.min(10, ain)) : 2.0;
    const base = ELEMENT_BASE_HZ[element] ?? 330;
    const freq = Math.max(80, base * (0.85 + safeAin * 0.08));
    if (!Number.isFinite(freq) || !Number.isFinite(now)) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = element === 'lightning' || element === 'fire' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.08);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playVfxEvent(type: VfxEventType, element: ElementId, intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const base = ELEMENT_BASE_HZ[element] ?? 330;
    const vol = Math.min(0.16, 0.06 + intensity * 0.04);

    if (type === 'cast') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base * 0.8, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.6, now + 0.18);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
      return;
    }

    if (type === 'aoe_cast') {
      // Sweeping 360-degree resonant triad for all-visible-enemies (-ze) cast
      const ratios = [0.75, 1.0, 1.5];
      ratios.forEach((ratio, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        osc.type = idx === 1 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(base * ratio * 0.85, now);
        osc.frequency.exponentialRampToValueAtTime(base * ratio * 1.45, now + 0.34);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2200, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(vol * 0.55, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.connect(filter).connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.4);
      });
      return;
    }

    if (type === 'shield_deploy' || type === 'barrier_deploy') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(base, now);
      osc2.frequency.setValueAtTime(base * 1.5, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol * 0.85, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.34);
      osc2.stop(now + 0.34);
      return;
    }

    if (type === 'counter_noi' || type === 'counter_rutesia' || type === 'counter_mittis' || type === 'counter_zelis') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'counter_zelis' ? 'sawtooth' : 'sine';
      const startFreq = type === 'counter_zelis' ? 240 : 880;
      const endFreq = type === 'counter_zelis' ? 920 : 280;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.25);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol * 1.1, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
      return;
    }

    // Impact / clash / body_hit
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type === 'body_hit' ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(type === 'body_hit' ? 140 : base * 0.7, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.26);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol * 1.25, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playOutcome(victory: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = victory ? [392, 493.88, 587.33, 783.99] : [293.66, 261.63, 220, 174.61];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.12;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }
}

export const soundEngine = new ArcaneSoundEngine();
