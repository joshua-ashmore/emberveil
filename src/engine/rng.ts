// Seeded RNG (mulberry32). Its state lives inside WorldState, so a saved game
// replays identically and a seed reproduces a whole world history — vital for debugging.

export class Rng {
  private holder: { rngState: number };

  constructor(holder: { rngState: number }) {
    this.holder = holder;
  }

  next(): number {
    let t = (this.holder.rngState = (this.holder.rngState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Inclusive on both ends. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(arr: readonly T[]): T | undefined {
    return arr.length ? arr[Math.floor(this.next() * arr.length)] : undefined;
  }
}
