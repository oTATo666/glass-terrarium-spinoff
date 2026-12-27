/**
 * 零包体程序化琉璃故障音效引擎（Web Audio API）。
 * - 零外部音频文件；
 * - 噪声缓冲采用确定性 xorshift32 生成（严格遵守零 Math.random() / Date.now() 门禁）；
 * - 浏览器首次交互自动解锁 AudioContext；Node / 测试环境安全降级无报错。
 */

const COMBO_FREQS = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66] as const;

export class SoundSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private rngState = 0x9e3779b9;

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
  }

  unlock(): void {
    if (this.muted) return;
    const audioCtx = this.ensureContext();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
  }

  /** 1) 卡牌悬浮玻璃轻叩 */
  playCardHover(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.045);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** 2) 青色空投共鸣波 */
  playDropBeam(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.16);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(190, now);
    sub.frequency.exponentialRampToValueAtTime(72, now + 0.18);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    sub.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.21);
    sub.stop(now + 0.21);
  }

  /** 3) 老板娘剪刀金属 SNIP! */
  playLandladySnip(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2400, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.09);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.Q.setValueAtTime(4.5, now);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    this.playNoiseBurst(ctx, now, 0.08, 3200, 0.08);
  }

  /** 4) 母巢低频生物共鸣 */
  playHivePulse(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(82, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.34);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(9, now);
    lfoGain.gain.setValueAtTime(16, now);
    lfo.connect(lfoGain).connect(osc.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    lfo.start(now);
    osc.start(now);
    lfo.stop(now + 0.4);
    osc.stop(now + 0.4);
  }

  /** 5) 假广告故障杂音 */
  playFakeAdGlitch(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.setValueAtTime(920, now + 0.035);
    osc.frequency.setValueAtTime(220, now + 0.07);
    osc.frequency.setValueAtTime(1320, now + 0.105);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
    this.playNoiseBurst(ctx, now + 0.02, 0.09, 1800, 0.06);
  }

  /** 6) 穹顶玻璃爆裂声 */
  playGlassShatter(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(ctx, now, 0.2, 4200, 0.14);
    for (let i = 0; i < 4; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = 1800 + i * 470;
      const start = now + i * 0.022;
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, start + 0.12);
      gain.gain.setValueAtTime(0.065, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.14);
    }
  }

  /** 7) 红笔划墨声 */
  playRedactionSlash(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    const buffer = this.ensureNoiseBuffer(ctx);
    if (!buffer) return;
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.14);
    filter.Q.setValueAtTime(2.5, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(now);
    source.stop(now + 0.19);
  }

  /** 8) Balatro 式递增连击音阶（反制/抹除/夺舍） */
  playCounterCombo(comboStep: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const idx = Math.max(0, Math.min(COMBO_FREQS.length - 1, Math.floor(comboStep)));
    const freq = COMBO_FREQS[idx];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.04, now + 0.12);
    harm.type = 'sine';
    harm.frequency.setValueAtTime(freq * 1.5, now);
    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    harm.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    harm.start(now);
    osc.stop(now + 0.23);
    harm.stop(now + 0.23);
  }

  /** 9) 恶魔左轮转轮洗膛咔哒声（6 段金属棘轮） */
  playRevolverSpin(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 6; i += 1) {
      const start = now + i * 0.026;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'square';
      const freq = 1900 + i * 160;
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, start + 0.018);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, start);
      filter.Q.setValueAtTime(6, start);
      gain.gain.setValueAtTime(0.065, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.022);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.025);
    }
  }

  /** 10) 恶魔左轮空包弹撞针咔嗒声 */
  playRevolverDryClick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(3600, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.032);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.042);
    this.playNoiseBurst(ctx, now, 0.024, 3400, 0.09);
  }

  /** 11) 恶魔左轮实弹爆鸣（锯短枪管更厚重） */
  playRevolverBoom(sawedOff = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(sawedOff ? 165 : 145, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + (sawedOff ? 0.28 : 0.21));
    subGain.gain.setValueAtTime(sawedOff ? 0.3 : 0.22, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (sawedOff ? 0.32 : 0.24));
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + (sawedOff ? 0.34 : 0.25));

    const source = ctx.createBufferSource();
    const buffer = this.ensureNoiseBuffer(ctx);
    if (!buffer) return;
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(sawedOff ? 1100 : 1400, now);
    filter.Q.setValueAtTime(1.2, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(sawedOff ? 0.26 : 0.19, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (sawedOff ? 0.24 : 0.18));
    source.connect(filter).connect(nGain).connect(ctx.destination);
    source.start(now);
    source.stop(now + (sawedOff ? 0.25 : 0.19));
  }

  /** 12) 恶魔左轮放大镜偷看清脆提示音 */
  playRevolverPeek(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [freq, delay] of [
      [1320, 0],
      [1980, 0.055],
    ] as const) {
      const start = now + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.19);
    }
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const ctor = window.AudioContext;
    if (!ctor) return null;
    try {
      this.ctx = new ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      let x = this.rngState;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      this.rngState = x >>> 0;
      data[i] = (this.rngState / 0xffffffff) * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    cutoffHz: number,
    peakGain: number,
  ): void {
    const buffer = this.ensureNoiseBuffer(ctx);
    if (!buffer) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(startTime);
    source.stop(startTime + duration + 0.01);
  }
}

export const soundSynth = new SoundSynth();
