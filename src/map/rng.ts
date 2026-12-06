// =============================================================================
// Deterministic Seeded PRNG (Mulberry32)
// =============================================================================
// Reproducible across map generation, object placement, and combat/adventure rolls.

export interface WeightedOption<T> {
  item: T;
  weight: number;
}

/**
 * Fast, deterministic 32-bit seeded PRNG (Mulberry32).
 * Single uint32 state aligns directly with `GameState.rngState`.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number) {
    // Mix initial seed via MurmurHash3 finalizer so sequential seeds (1, 2, 3...)
    // produce completely uncorrelated streams.
    let s = (Math.floor(seed) >>> 0) || 0x9e3779b9;
    s = Math.imul(s ^ (s >>> 16), 0x85ebca6b);
    s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35);
    this.state = (s ^ (s >>> 16)) >>> 0;
    if (this.state === 0) {
      this.state = 0x6d2b79f5;
    }
  }

  /** Restore a SeededRng directly from a saved internal `rngState`. */
  static fromState(state: number): SeededRng {
    const rng = new SeededRng(1);
    rng.state = (state >>> 0) || 0x6d2b79f5;
    return rng;
  }

  /** Current internal 32-bit state (serializable into `GameState.rngState`). */
  getState(): number {
    return this.state >>> 0;
  }

  setState(state: number): void {
    this.state = (state >>> 0) || 0x6d2b79f5;
  }

  /** Next unsigned 32-bit integer in [0, 2^32 - 1]. */
  nextUint32(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Next uniform float in [0, 1). */
  next(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Uniform float in [min, max). Defaults to [0, 1). */
  float(min = 0, max = 1): number {
    if (max <= min) return min;
    return min + this.next() * (max - min);
  }

  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    if (hi <= lo) return lo;
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Returns true with the given probability in [0, 1]. */
  chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.next() < probability;
  }

  /** Pick a single element uniformly at random from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRng.pick called with an empty array');
    }
    return items[Math.floor(this.next() * items.length)];
  }

  /**
   * Pick an item according to positive weights.
   * Supports either `{ item, weight }[]` or parallel `(items, weights)` arrays.
   */
  weightedChoice<T>(options: readonly WeightedOption<T>[]): T;
  weightedChoice<T>(items: readonly T[], weights: readonly number[]): T;
  weightedChoice<T>(
    itemsOrOptions: readonly T[] | readonly WeightedOption<T>[],
    weights?: readonly number[],
  ): T {
    if (itemsOrOptions.length === 0) {
      throw new Error('SeededRng.weightedChoice called with an empty array');
    }

    if (weights !== undefined) {
      const items = itemsOrOptions as readonly T[];
      let total = 0;
      for (let i = 0; i < items.length; i++) {
        const w = weights[i] ?? 0;
        if (w > 0) total += w;
      }
      if (total <= 0) return items[0];
      let roll = this.next() * total;
      for (let i = 0; i < items.length; i++) {
        const w = weights[i] ?? 0;
        if (w <= 0) continue;
        roll -= w;
        if (roll < 0) return items[i];
      }
      return items[items.length - 1];
    }

    const options = itemsOrOptions as readonly WeightedOption<T>[];
    let total = 0;
    for (let i = 0; i < options.length; i++) {
      if (options[i].weight > 0) total += options[i].weight;
    }
    if (total <= 0) return options[0].item;
    let roll = this.next() * total;
    for (let i = 0; i < options.length; i++) {
      const w = options[i].weight;
      if (w <= 0) continue;
      roll -= w;
      if (roll < 0) return options[i].item;
    }
    return options[options.length - 1].item;
  }

  /** Alias for `weightedChoice`. */
  weightedPick<T>(options: readonly WeightedOption<T>[]): T {
    return this.weightedChoice(options);
  }

  /** Fisher-Yates in-place shuffle, returning the same array. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }

  /** Return a newly allocated shuffled copy without mutating the input. */
  shuffled<T>(items: readonly T[]): T[] {
    return this.shuffle([...items]);
  }

  /** Spawn an independent deterministic child RNG stream. */
  fork(salt = 0): SeededRng {
    const mixed = (this.nextUint32() ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
    return new SeededRng(mixed);
  }
}
