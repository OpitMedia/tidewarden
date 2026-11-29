// The tide: one long breath that raises and lowers the whole sea.
import { TIDE } from './config.js';

const smooth = (t) => t * t * (3 - 2 * t);

export class Tide {
  constructor(startSeconds = 0) {
    this.t = startSeconds % TIDE.period;
    this.level = this.levelAt(this.t);
  }

  levelAt(t) {
    const p = (t % TIDE.period) / TIDE.period;
    if (p < TIDE.lowUntil) return TIDE.low;
    if (p < TIDE.floodUntil) {
      const k = smooth((p - TIDE.lowUntil) / (TIDE.floodUntil - TIDE.lowUntil));
      return TIDE.low + (TIDE.high - TIDE.low) * k;
    }
    if (p < TIDE.highUntil) return TIDE.high;
    const k = smooth((p - TIDE.highUntil) / (1 - TIDE.highUntil));
    return TIDE.high - (TIDE.high - TIDE.low) * k;
  }

  update(dt) {
    this.t = (this.t + dt) % TIDE.period;
    this.level = this.levelAt(this.t);
  }

  get phase() {
    const p = this.t / TIDE.period;
    if (p < TIDE.lowUntil) return { name: 'LOW TIDE', next: 'FLOOD', until: (TIDE.lowUntil - p) * TIDE.period };
    if (p < TIDE.floodUntil) return { name: 'FLOOD', next: 'HIGH TIDE', until: (TIDE.floodUntil - p) * TIDE.period };
    if (p < TIDE.highUntil) return { name: 'HIGH TIDE', next: 'EBB', until: (TIDE.highUntil - p) * TIDE.period };
    return { name: 'EBB', next: 'LOW TIDE', until: (1 - p) * TIDE.period };
  }

  get rising() {
    const p = this.t / TIDE.period;
    return p >= TIDE.lowUntil && p < TIDE.highUntil;
  }

  get breath() {
    // 0 at low slack, 1 at high slack
    return (this.level - TIDE.low) / (TIDE.high - TIDE.low);
  }
}
