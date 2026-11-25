// Ambient sound, generated in the browser — no audio files. Off by default; turned on by the player
// (browsers only allow sound to start from a click or key press).
//   wind (rising in storms), rain, fire crackle near flames, a low rumble underground,
//   bells for weddings and funerals, thuds for blows, soft footsteps.

export interface Mood {
  outdoors: boolean;
  underground: boolean;
  weather: string;
  fireNear: boolean;
}

export class Sound {
  enabled = false;
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private wind?: GainNode;
  private rain?: GainNode;
  private rumble?: GainNode;
  private crackle = 0;
  private fireNear = false;

  /** Must be called from a click or key press the first time. */
  setEnabled(on: boolean) {
    this.enabled = on;
    if (on && !this.ctx) this.start();
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.2);
      if (on) void this.ctx.resume();
    }
  }

  private start() {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.02 * white) / 1.02;
      data[i] = white * 0.5 + brown * 3;
    }
    this.wind = this.loop('lowpass', 380);
    this.rain = this.loop('highpass', 1600);
    this.rumble = this.loop('lowpass', 110);
    this.crackle = window.setInterval(() => {
      if (this.enabled && this.fireNear && Math.random() < 0.55) this.burst(2200, 0.05, 0.02 + Math.random() * 0.03);
    }, 120);
  }

  private loop(type: BiquadFilterType, freq: number): GainNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master!);
    src.start();
    return g;
  }

  private burst(freq: number, gain: number, dur: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private tone(freq: number, gain: number, dur: number, type: OscillatorType = 'sine', when = 0) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime + when;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Set the background to match where you are. */
  mood(m: Mood) {
    this.fireNear = m.fireNear;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const wind = !m.outdoors ? 0 : m.weather === 'storm' ? 0.22 : m.weather === 'snow' ? 0.1 : 0.05;
    const rain = !m.outdoors ? 0 : m.weather === 'storm' ? 0.1 : m.weather === 'rain' ? 0.05 : 0;
    this.wind!.gain.setTargetAtTime(wind, t, 1.2);
    this.rain!.gain.setTargetAtTime(rain, t, 1.2);
    this.rumble!.gain.setTargetAtTime(m.underground ? 0.12 : 0, t, 1.2);
  }

  play(name: string) {
    if (!this.enabled || !this.ctx) return;
    switch (name) {
      case 'bell':
        for (const [mult, g] of [[1, 0.18], [2, 0.08], [2.76, 0.06], [5.4, 0.03]] as const) this.tone(196 * mult, g, 3.5);
        break;
      case 'hit':
        this.tone(140, 0.25, 0.12, 'triangle');
        this.burst(900, 0.12, 0.06);
        break;
      case 'hurt':
        this.tone(80, 0.35, 0.22, 'triangle');
        this.burst(500, 0.15, 0.1);
        break;
      case 'step':
        this.burst(1400, 0.012, 0.03);
        break;
    }
  }
}
