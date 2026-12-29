/**
 * What the server holds against one player. Pure: no sockets, no timers.
 *
 * The server already runs all movement, hits and cooldowns itself, so a changed
 * page cannot move faster or shoot more often. What a page still decides is
 * when it sends its moves and where it looks. Those are watched here, and each
 * check answers with a sentence for the ban list once it is sure, or null.
 *
 * Every check counts many separate events before it is sure, because one fast
 * flick, one burst after a stall or one unlucky shot proves nothing. The code
 * is public, so none of this depends on being a secret: a cheat that paces its
 * moves, eases its aim and tells bait from players gets past it.
 */
import { forward } from '../../shared/geometry.ts';
import type { InputCmd, Vec3 } from '../../shared/types.ts';

const DEG = Math.PI / 180;

// ---- pace: moves arriving faster than the game runs
/** Moves per second that are forgiven. A real page makes 60, by its own clock. */
export const PACE_RATE = 66;
/** Moves held up on the way arrive together after a silence, so a silent minute is remembered. */
const PACE_BANK = 3600;
/** Without a silence, only this much is: the slack in PACE_RATE must not add up to a licence. */
const PACE_SLACK = 120;
const SILENCE_MS = 1000;
/** This far ahead of the clock is a strike: three seconds of moves that there was no time to make. */
export const PACE_OVER = 180;
export const PACE_STRIKES = 4;
const PACE_WINDOW_MS = 180_000;

// ---- shots that leave from where the player is not looking
/**
 * A shot must lie on the way from the view before it to the view after it. This much beside it is forgiven,
 * and more when the view turned far in between, since a hand does not turn in a straight line.
 */
const OFF_SLACK = 2 * DEG;
const OFF_BEND = 0.3;
const OFF_MOST = 15 * DEG;
export const OFF_STRIKES = 5;

// ---- aim that jumps onto a hidden player and stops dead
const VIEWS = 14;
/** After the jump the aim may still follow its target this much in a step. A hand that is slowing down turns more. */
const FOLLOW = 1.5 * DEG;
/** The last step of the turn. A hand slows down before it stops; this is 480 degrees a second, then nothing. */
const SNAP_LAST = 8 * DEG;
/** The last two steps together. */
const SNAP_PAIR = 15 * DEG;
/** How near the middle of the target it ends, as a share of the target's half width. */
const SNAP_CENTRE = 0.5;
/** Pages drawing fewer than about 25 frames a second turn in jumps, so they are not judged. */
const SLOW_PAGE = 2.2;
/** A message with this many moves comes from a frame that took 50 ms or more. */
const HITCH = 3;
export const SNAP_STRIKES = 6;

// ---- bait
export const BAIT_STRIKES = 4;
/** An honest player would have to be this lucky. */
export const BAIT_CHANCE = 1e-6;

const angle = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

/** The chance of `k` or more out of `n`, each with chance `p`. */
export function atLeast(n: number, k: number, p: number): number {
  if (k <= 0) return 1;
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let sum = 0;
  for (let i = k; i <= n; i++) {
    let c = 1;
    for (let j = 0; j < i; j++) c *= (n - j) / (j + 1);
    sum += c * p ** i * (1 - p) ** (n - i);
  }
  return Math.min(1, sum);
}

/** The view nearest to `dir` on the way from one view to the next, and how far from it that is. */
function nearest(dir: Vec3, yaw0: number, pitch0: number, yaw1: number, pitch1: number): { off: number; yaw: number; pitch: number } {
  let best = { off: Infinity, yaw: yaw0, pitch: pitch0 };
  // A page counts its yaw from -PI to PI, so a small turn past that seam looks like a nearly full one.
  const turn = yaw1 - yaw0, short = turn - Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
  for (let i = 0; i <= 16; i++) {
    const k = i / 16;
    const yaw = yaw0 + short * k, pitch = pitch0 + (pitch1 - pitch0) * k;
    const off = angle(dir, forward(yaw, pitch));
    if (off < best.off) best = { off, yaw, pitch };
  }
  return best;
}

export class Suspect {
  // Counts, for the log and the tests.
  shots = 0;
  offShots = 0;
  judgedHits = 0;
  snaps = 0;
  objects = 0;
  baits = 0;
  paceStrikes = 0;

  private ahead = 0;
  private paceAt = -1;
  private paceTimes: number[] = [];
  /** Yaw and pitch of the last moves received, oldest first, each with how many moves its message held. */
  private views: number[] = [];
  /** Moves per message, averaged: about 1 at 60 frames a second, 3 at 20. */
  private perMsg = 1;
  private seen = new Set<string>();
  private odds = 0;

  /** Their socket is new, or they stand somewhere new: what they looked at and sent before says nothing now. */
  forgetView(): void {
    this.views.length = 0;
    this.ahead = 0;
    this.paceAt = -1;
  }

  /** Moves that just arrived, none seen before. */
  input(now: number, cmds: readonly InputCmd[]): string | null {
    if (!cmds.length) return null;
    this.perMsg += (cmds.length - this.perMsg) * 0.05;
    for (const c of cmds) this.views.push(c.yaw, c.pitch, cmds.length);
    if (this.views.length > VIEWS * 3) this.views.splice(0, this.views.length - VIEWS * 3);
    return this.pace(now, cmds.length);
  }

  private pace(now: number, n: number): string | null {
    if (this.paceAt >= 0) {
      const gap = now - this.paceAt;
      this.ahead = Math.max(Math.min(this.ahead, gap >= SILENCE_MS ? -PACE_BANK : -PACE_SLACK), this.ahead - (gap / 1000) * PACE_RATE);
    }
    this.paceAt = now;
    this.ahead += n;
    if (this.ahead <= PACE_OVER) return null;
    this.ahead = 0;
    this.paceStrikes++;
    this.paceTimes = this.paceTimes.filter((t) => now - t <= PACE_WINDOW_MS);
    this.paceTimes.push(now);
    if (this.paceTimes.length < PACE_STRIKES) return null;
    return `Speed hack: sent moves faster than the game runs, ${this.paceTimes.length} times within ${Math.max(1, Math.round((now - this.paceTimes[0]!) / 1000))} seconds`;
  }

  private offShot(): string | null {
    this.offShots++;
    if (this.offShots < OFF_STRIKES || this.offShots * 4 < this.shots) return null;
    return `Aimbot: ${this.offShots} of ${this.shots} shots went where the player was not looking`;
  }

  /**
   * A shot, now that `next`, the first move after it, is here. Returns where the shot really goes: one that
   * was not on the way from the view before it to the view after it is fired from the nearest view that was.
   */
  settle(yaw: number, pitch: number, next: InputCmd): { yaw: number; pitch: number; verdict: string | null } {
    this.shots++;
    const n = this.views.length;
    if (n < 3) return { yaw, pitch, verdict: null };
    const viewYaw = this.views[n - 3]!, viewPitch = this.views[n - 2]!;
    const span = angle(forward(viewYaw, viewPitch), forward(next.yaw, next.pitch));
    const near = nearest(forward(yaw, pitch), viewYaw, viewPitch, next.yaw, next.pitch);
    if (near.off <= Math.min(OFF_MOST, OFF_SLACK + span * OFF_BEND)) return { yaw, pitch, verdict: null };
    return { yaw: near.yaw, pitch: near.pitch, verdict: this.offShot() };
  }

  /**
   * The shot from `origin` along `yaw` and `pitch` struck a hidden player, or bait. `centre` is the middle of
   * what it struck and `halfWidth` half of its narrowest side.
   */
  struck(origin: Vec3, yaw: number, pitch: number, centre: Vec3, halfWidth: number): string | null {
    if (this.perMsg > SLOW_PAGE) return null;
    this.judgedHits++;
    const dirs: Vec3[] = [], lumps: number[] = [];
    for (let i = Math.max(0, this.views.length - (VIEWS - 2) * 3); i < this.views.length; i += 3) {
      dirs.push(forward(this.views[i]!, this.views[i + 1]!));
      lumps.push(this.views[i + 2]!);
    }
    const dir = forward(yaw, pitch);
    dirs.push(dir);
    lumps.push(1);
    // The last big step, with nothing after it but holding still or following the target.
    let last = 0, pair = 0, after = 0;
    for (let i = dirs.length - 1; i > 0; i--) {
      const turn = angle(dirs[i - 1]!, dirs[i]!);
      if (turn < SNAP_LAST) {
        after += turn;
        if (turn > FOLLOW || after > FOLLOW * 2) break;
        continue;
      }
      // After a hitch a page sends several moves at once, and its view jumps then or just after, however the hand moved.
      if (Math.max(lumps[i]!, lumps[i - 1]!, lumps[i - 2] ?? 0) >= HITCH) {
        this.judgedHits--;
        return null;
      }
      last = turn;
      pair = turn + (i > 1 ? angle(dirs[i - 2]!, dirs[i - 1]!) : 0);
      break;
    }
    if (last < SNAP_LAST || pair < SNAP_PAIR) return null;
    const to: Vec3 = [centre[0] - origin[0], centre[1] - origin[1], centre[2] - origin[2]];
    const far = Math.hypot(to[0], to[1], to[2]);
    if (far < 1e-6) return null;
    const miss = angle(dir, [to[0] / far, to[1] / far, to[2] / far]);
    if (miss > Math.atan2(halfWidth, far) * SNAP_CENTRE) return null;
    this.snaps++;
    // One target takes several hits, and the aim only jumps for the first.
    if (this.snaps < SNAP_STRIKES || this.snaps * 5 < this.judgedHits) return null;
    return `Aimbot: the aim jumped onto the middle of a hidden player and stopped dead for ${this.snaps} of ${this.judgedHits} hits`;
  }

  /**
   * They shot an ordinary object. `key` names it, so the same one counts once. `bait` says it was one the
   * server had passed off as a player, and `odds` is the share of objects that were bait just then.
   */
  stamp(key: string, bait: boolean, odds: number): string | null {
    if (this.seen.has(key)) return null;
    this.seen.add(key);
    this.objects++;
    this.odds = Math.max(this.odds, odds);
    if (!bait) return null;
    this.baits++;
    if (this.baits < BAIT_STRIKES || atLeast(this.objects, this.baits, this.odds) >= BAIT_CHANCE) return null;
    return `Wallhack: shot ${this.baits} hidden baits among the ${this.objects} objects they shot. Only a cheat shows where the bait is`;
  }
}
