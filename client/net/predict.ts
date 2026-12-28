/**
 * Client-side prediction. The local player is simulated at once with the same
 * step the server runs; each snapshot rewinds to the server's state and
 * replays the commands the server has not applied yet.
 */
import type { CollisionWorld } from '../../shared/physics/contract.ts';
import type { InputCmd, MoveParams, MoveState, Vec3 } from '../../shared/types.ts';

export type MoveInput = Omit<InputCmd, 'seq'>;

/** About two seconds of commands; older ones are given up on. */
const MAX_PENDING = 120;
/** A correction longer than this is a respawn: jump there, do not glide. */
const SNAP_DISTANCE = 1.5;
/** How fast a small correction is blended away, per second. */
const ERROR_DECAY = 10;

function clone(s: MoveState): MoveState {
  return { pos: [s.pos[0], s.pos[1], s.pos[2]], vel: [s.vel[0], s.vel[1], s.vel[2]], grounded: s.grounded };
}

export class Predictor {
  /** State after the newest simulated step. */
  state: MoveState = { pos: [0, 0, 0], vel: [0, 0, 0], grounded: false };
  private prev: MoveState = clone(this.state);
  private pending: InputCmd[] = [];
  private seq = 0;
  /** What is left of past corrections, added to the drawn position only. */
  private err: Vec3 = [0, 0, 0];
  private synced = false;

  /** False until the first server state of a round has arrived. */
  get ready(): boolean {
    return this.synced;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  /** Forgets the position (new round, respawn); the sequence carries on. */
  reset(): void {
    this.synced = false;
    this.pending = [];
    this.err = [0, 0, 0];
  }

  /** Simulates one fixed step and returns the command to send. */
  step(world: CollisionWorld, input: MoveInput, params: MoveParams): InputCmd {
    const cmd: InputCmd = { seq: ++this.seq, ...input };
    this.prev = clone(this.state);
    world.step(this.state, cmd, params);
    this.pending.push(cmd);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    return cmd;
  }

  /** Applies the server's state as of command `ack`. */
  reconcile(world: CollisionWorld, move: MoveState, ack: number, params: MoveParams): void {
    // After a reconnect the server may be ahead of a fresh counter.
    if (ack > this.seq) this.seq = ack;
    let drop = 0;
    while (drop < this.pending.length && this.pending[drop]!.seq <= ack) drop++;
    if (drop) this.pending.splice(0, drop);

    const old = this.state.pos;
    this.state = clone(move);
    for (const cmd of this.pending) world.step(this.state, cmd, params);

    const dx = this.state.pos[0] - old[0], dy = this.state.pos[1] - old[1], dz = this.state.pos[2] - old[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (!this.synced || d2 > SNAP_DISTANCE * SNAP_DISTANCE) {
      this.synced = true;
      this.prev = clone(this.state);
      this.err = [0, 0, 0];
    } else if (d2 > 1e-12) {
      // Keep what is on screen where it is, and let the difference fade.
      this.prev.pos = [this.prev.pos[0] + dx, this.prev.pos[1] + dy, this.prev.pos[2] + dz];
      this.err = [this.err[0] - dx, this.err[1] - dy, this.err[2] - dz];
    }
  }

  /** Call once per drawn frame. */
  decay(dt: number): void {
    const k = Math.exp(-dt * ERROR_DECAY);
    const e = this.err;
    e[0] *= k; e[1] *= k; e[2] *= k;
    if (e[0] * e[0] + e[1] * e[1] + e[2] * e[2] < 1e-8) e[0] = e[1] = e[2] = 0;
  }

  /** Drawn position: `alpha` is how far the frame is between the last two steps. */
  view(alpha: number): Vec3 {
    const a = this.prev.pos, b = this.state.pos, e = this.err;
    return [a[0] + (b[0] - a[0]) * alpha + e[0], a[1] + (b[1] - a[1]) * alpha + e[1], a[2] + (b[2] - a[2]) * alpha + e[2]];
  }
}
