// The Directory Durable Object (phase-4-online §2.4): one instance. A thin wrapper: every rule is in src/server/directory.
import { DurableObject } from 'cloudflare:workers';
import type { Mode } from '../../engine/index';
import { createDirectory, type CreateReq, type Directory, type JoinReq, type MeReq } from '../directory/directory';
import type { ActiveGame } from '../directory/active';
import type { ResultRecord } from '../../shared/results';
import type { HelloReq } from '../directory/identity';
import type { AdminOp } from '../directory/leaderboardAdmin';
import type { Env } from './env';
import { sqliteStore } from './store';

const random = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export class DirectoryDO extends DurableObject<Env> {
  private readonly dir: Directory;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const store = sqliteStore(ctx.storage);
    this.dir = createDirectory({ store, clock: { now: () => Date.now() }, random });
  }

  // RPC methods: the Worker and the Room DOs call these (structured-clone arguments, plain data only).
  hello(req: HelloReq & { ip?: string }) {
    return this.dir.hello(req);
  }
  create(req: CreateReq) {
    return this.dir.create(req);
  }
  checkJoin(req: JoinReq) {
    return this.dir.checkJoin(req);
  }
  me(req: MeReq) {
    return this.dir.me(req);
  }
  setActive(playerId: string, game: { code: string; mode: Mode | null; phase: 'lobby' | 'game'; rematch?: true } | null, from: string) {
    this.dir.setActive(playerId, game, from);
  }
  setEnded(playerId: string, code: string, from: string) {
    this.dir.setEnded(playerId, code, from);
  }
  rematchCode() {
    return this.dir.rematchCode();
  }
  cancelCreate(playerId: string, code: string, previous: ActiveGame | null) {
    this.dir.cancelCreate(playerId, code, previous);
  }
  freeCode(code: string) {
    this.dir.freeCode(code);
  }
  recordResult(r: ResultRecord, names: { playerId: string; name: string }[]) {
    this.dir.recordResult(r, names);
  }
  leaderboard() {
    return this.dir.leaderboard();
  }
  /** `adminId` comes from the Worker's own env, never from the request. */
  lbAdmin(caller: { playerId: string; tokenHash: string; adminId: string | null }, op: AdminOp) {
    return this.dir.admin(caller, op);
  }
}
