// Ambient sound and music, generated in the browser — no audio files. Off by default; turned on by the
// player (browsers only allow sound to start from a click or key press).
//   footsteps that change with the ground: grass, a dirt road, boards, stone, snow, a splash
//   birdsong by day (busy in spring, sparse in winter), an owl or two at night
//   music: a few bars at a time, made up as it goes — a lute in town, a flute in the wilds, a slow
//   drone and bell underground, a jig in the inn, drums when there's a fight
//   wind (rising in storms), rain, fire crackle near flames, a low rumble underground,
//   bells for weddings and funerals, thuds for blows, soft footsteps.
//   Indoors: the weather muffled by the walls, the hearth, the murmur and clink of a full taproom,
//   the ring of the anvil at the forge.

export interface Mood {
  outdoors: boolean;
  underground: boolean;
  weather: string;
  fireNear: boolean;
  indoors?: boolean;
  crowd?: number; // people talking nearby, indoors
  anvil?: boolean; // the smith at work
  season?: string;
  daytime?: boolean;
  music?: Tune;
}

export type Tune = 'town' | 'wild' | 'dungeon' | 'inn' | 'fight' | 'none';

/** A tune: a scale, a pace, a voice, and how busy it is. */
interface TuneDef {
  root: number; // Hz
  scale: number[]; // semitones above the root
  beat: number; // seconds
  voice: OscillatorType;
  busy: number; // chance of a note on each beat
  drone?: number; // semitones above root for a held note, if any
  drum?: boolean;
  length: number; // note length in beats
  vibrato?: boolean;
}
const TUNES: Record<Exclude<Tune, 'none'>, TuneDef> = {
  town: { root: 146.83, scale: [0, 2, 3, 5, 7, 9, 10, 12, 14, 15], beat: 0.42, voice: 'triangle', busy: 0.62, length: 1.6 }, // D dorian, plucked
  wild: { root: 220, scale: [0, 3, 5, 7, 10, 12, 15, 17], beat: 0.6, voice: 'sine', busy: 0.38, length: 2.4, vibrato: true }, // A minor pentatonic, a flute
  dungeon: { root: 73.42, scale: [0, 1, 5, 7, 8, 12, 13], beat: 1.1, voice: 'sine', busy: 0.22, drone: 0, length: 4 }, // low, phrygian, a bell now and then
  inn: { root: 196, scale: [0, 2, 4, 5, 7, 9, 11, 12, 14], beat: 0.26, voice: 'triangle', busy: 0.78, length: 0.9 }, // G major, a jig
  fight: { root: 110, scale: [0, 2, 3, 5, 7, 8, 12], beat: 0.24, voice: 'sawtooth', busy: 0.5, drum: true, length: 0.8 }, // A minor, driving
};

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
  private crowd = 0;
  private anvil = false;
  private outdoors = false;
  private season = 'spring';
  private daytime = true;
  private music?: GainNode;
  private tune: Tune = 'none';
  private musicOn = true;
  private beatAt = 0;
  private degree = 3;
  private droneOsc?: OscillatorNode;

  /** Music can be turned off on its own, keeping the ambience. */
  setMusic(on: boolean) {
    this.musicOn = on;
    if (this.ctx && this.music) this.music.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.4);
  }
  get musicEnabled() {
    return this.musicOn;
  }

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
    // A room full of people: low murmuring voices, now and then a cup set down or a laugh.
    window.setInterval(() => {
      if (!this.enabled || this.crowd <= 0) return;
      if (Math.random() < Math.min(0.8, 0.18 * this.crowd)) this.burst(280 + Math.random() * 420, 0.018, 0.15 + Math.random() * 0.3);
      if (this.crowd >= 3 && Math.random() < 0.05) this.tone(2300 + Math.random() * 600, 0.025, 0.12, 'triangle');
      if (this.crowd >= 4 && Math.random() < 0.02) for (let k = 0; k < 3; k++) this.tone(320 + k * 25, 0.02, 0.1, 'sine', k * 0.12);
    }, 200);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicOn ? 0.55 : 0;
    this.music.connect(this.master);
    // Birds by day, an owl by night — outdoors only, and few in winter.
    window.setInterval(() => {
      if (!this.enabled || !this.outdoors) return;
      if (this.daytime) {
        const busy = { spring: 0.5, summer: 0.4, autumn: 0.2, winter: 0.06 }[this.season] ?? 0.3;
        if (Math.random() < busy) this.chirp();
      } else if (Math.random() < 0.06) this.owl();
    }, 1400);
    // The music: one beat at a time, a little ahead of the clock.
    window.setInterval(() => this.musicTick(), 100);
    // Hammer on anvil.
    window.setInterval(() => {
      if (!this.enabled || !this.anvil || Math.random() < 0.3) return;
      this.tone(1760, 0.07, 0.5, 'triangle');
      this.tone(3520, 0.03, 0.3, 'sine');
      this.burst(900, 0.05, 0.04);
    }, 900);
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

  private chirp() {
    const ctx = this.ctx!;
    const base = 2600 + Math.random() * 1800;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t = ctx.currentTime + i * (0.09 + Math.random() * 0.05);
      o.type = 'sine';
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.025, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 0.1);
    }
  }

  private owl() {
    for (const [when, f] of [[0, 392], [0.5, 370], [0.75, 392]] as const) this.tone(f, 0.05, 0.4, 'sine', when);
  }

  /** Schedule the next beat of the tune, if it's due. */
  private musicTick() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || !this.musicOn || this.tune === 'none') return;
    const def = TUNES[this.tune];
    if (this.beatAt < ctx.currentTime) this.beatAt = ctx.currentTime + 0.05;
    while (this.beatAt < ctx.currentTime + 0.3) {
      const t = this.beatAt;
      if (def.drum) {
        const beatNo = Math.round(t / def.beat);
        if (beatNo % 2 === 0) this.drum(t, 70, 0.35);
        else if (Math.random() < 0.5) this.drum(t, 180, 0.12);
      }
      if (Math.random() < def.busy) {
        // A wandering line: mostly steps, now and then a leap, drawn back toward the middle.
        const mid = Math.floor(def.scale.length / 2);
        const step = Math.random() < 0.75 ? (Math.random() < 0.5 ? -1 : 1) : Math.random() < 0.5 ? -2 : 2;
        this.degree = Math.max(0, Math.min(def.scale.length - 1, this.degree + step + (this.degree > mid + 2 ? -1 : this.degree < mid - 2 ? 1 : 0)));
        const f = def.root * 2 ** (def.scale[this.degree] / 12);
        this.note(f, t, def.beat * def.length, def.voice, def.vibrato);
        if (this.tune === 'dungeon' && Math.random() < 0.3) this.note(f * 4, t, 3, 'sine'); // a far-off bell
        if ((this.tune === 'town' || this.tune === 'inn') && Math.random() < 0.25) this.note(def.root * 2 ** (def.scale[Math.max(0, this.degree - 2)] / 12) / 2, t, def.beat * 2, 'triangle'); // a bass note under it
      }
      this.beatAt += def.beat;
    }
  }

  private note(freq: number, t: number, dur: number, type: OscillatorType, vibrato = false) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    if (vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5;
      depth.gain.value = freq * 0.008;
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.1);
    }
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = type === 'sawtooth' ? 900 : 2400;
    const g = ctx.createGain();
    const peak = type === 'sawtooth' ? 0.035 : type === 'sine' ? 0.07 : 0.06;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + (type === 'sine' ? 0.08 : 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.music!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private drum(t: number, freq: number, gain: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + 0.12);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.music!);
    o.start(t);
    o.stop(t + 0.2);
  }

  private setTune(t: Tune) {
    if (t === this.tune || !this.ctx) return void (this.tune = t);
    this.tune = t;
    this.degree = 3;
    this.droneOsc?.stop(this.ctx.currentTime + 1);
    this.droneOsc = undefined;
    const def = t === 'none' ? undefined : TUNES[t];
    if (def?.drone !== undefined) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = def.root * 2 ** (def.drone / 12);
      g.gain.value = 0.0001;
      g.gain.setTargetAtTime(0.05, this.ctx.currentTime, 2);
      o.connect(g).connect(this.music!);
      o.start();
      this.droneOsc = o;
    }
  }

  /** Set the background to match where you are. */
  mood(m: Mood) {
    this.fireNear = m.fireNear;
    this.crowd = m.indoors ? (m.crowd ?? 0) : 0;
    this.anvil = !!m.anvil;
    this.outdoors = m.outdoors && !m.indoors && !m.underground;
    this.season = m.season ?? this.season;
    this.daytime = m.daytime ?? true;
    if (!this.ctx) return void (this.tune = m.music ?? 'none');
    this.setTune(m.music ?? 'none');
    const t = this.ctx.currentTime;
    const walls = m.indoors ? 0.25 : 1; // the weather, through the walls
    const wind = (!m.outdoors ? 0 : m.weather === 'storm' ? 0.22 : m.weather === 'snow' ? 0.1 : 0.05) * walls;
    const rain = (!m.outdoors ? 0 : m.weather === 'storm' ? 0.1 : m.weather === 'rain' ? 0.05 : 0) * (m.indoors ? 0.5 : 1);
    this.wind!.gain.setTargetAtTime(wind, t, 1.2);
    this.rain!.gain.setTargetAtTime(rain, t, 1.2);
    this.rumble!.gain.setTargetAtTime(m.underground ? 0.12 : 0, t, 1.2);
  }

  play(name: string) {
    if (!this.enabled || !this.ctx) return;
    switch (name) {
      case 'splash':
        this.burst(700, 0.09, 0.22);
        this.burst(2400, 0.04, 0.12);
        break;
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
      case 'step:path':
        this.burst(1400, 0.012, 0.03);
        break;
      case 'step:grass':
        this.burst(3200, 0.008, 0.05);
        break;
      case 'step:wood':
        this.tone(180 + Math.random() * 30, 0.03, 0.06, 'triangle');
        this.burst(900, 0.01, 0.03);
        break;
      case 'step:stone':
        this.burst(2200, 0.016, 0.025);
        this.tone(1200 + Math.random() * 200, 0.006, 0.12, 'sine', 0.02); // the echo of a hall
        break;
      case 'step:snow':
        this.burst(600, 0.02, 0.09);
        break;
      case 'step:water':
        this.burst(1800, 0.03, 0.14);
        this.burst(700, 0.02, 0.18);
        break;
    }
  }
}
