/** Estimates of server time. No DOM, so it can be tested in Node. */

const KEEP = 8;

/**
 * True server time, from ping round trips. Used for cooldowns and the round
 * clock. The sample with the shortest round trip is trusted most, because its
 * two legs can differ the least.
 */
export class ServerClock {
  private offset = 0;
  private samples: { rtt: number; offset: number }[] = [];
  /** Smoothed round trip in ms, for the ping display. */
  rtt = 0;
  synced = false;

  constructor(private readonly local: () => number = () => performance.now()) {}

  localNow(): number {
    return this.local();
  }

  /** First rough estimate, from the welcome message. */
  welcome(serverNow: number): void {
    this.samples = [];
    this.offset = serverNow - this.local();
    this.synced = true;
  }

  pong(sentAt: number, serverNow: number): void {
    const t = this.local();
    const rtt = Math.max(0, t - sentAt);
    this.samples.push({ rtt, offset: serverNow + rtt / 2 - t });
    if (this.samples.length > KEEP) this.samples.shift();
    let best = this.samples[0]!;
    for (const s of this.samples) if (s.rtt < best.rtt) best = s;
    this.offset = best.offset;
    this.rtt = this.rtt === 0 ? rtt : this.rtt + (rtt - this.rtt) * 0.3;
    this.synced = true;
  }

  now(): number {
    return this.local() + this.offset;
  }
}

/**
 * The time of the snapshot stream as it arrives here: server time minus the
 * trip to this client. Other players are drawn INTERP_MS behind this, so the
 * buffer holds the same amount whatever the latency is.
 */
export class StreamClock {
  private offset: number | null = null;

  constructor(private readonly local: () => number = () => performance.now()) {}

  reset(): void {
    this.offset = null;
  }

  /** Call for every snapshot with its server time. */
  sample(serverTime: number): void {
    const s = serverTime - this.local();
    if (this.offset === null || Math.abs(s - this.offset) > 250) this.offset = s;
    else this.offset += (s - this.offset) * 0.1;
  }

  /** Null until a snapshot has arrived. */
  now(): number | null {
    return this.offset === null ? null : this.local() + this.offset;
  }
}
