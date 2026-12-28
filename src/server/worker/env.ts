// What the Worker is bound to (wrangler.jsonc). Only src/server/worker imports Cloudflare APIs (phase-4 plan, Global Constraints).
import type { DirectoryDO } from './DirectoryDO';
import type { RoomDO } from './RoomDO';

export interface Env {
  ROOM: DurableObjectNamespace<RoomDO>;
  DIRECTORY: DurableObjectNamespace<DirectoryDO>;
  /** "1" only in .dev.vars: near-end starts and open hands (plan, Global Constraints). */
  DEV_STARTS?: string;
  /** Leaderboard L1: Blake's Player ID, a Cloudflare secret (never in the repo). Unset = every admin call is refused. */
  ADMIN_PLAYER_ID?: string;
}

/** The one Directory instance (§2.4). */
export const DIRECTORY_NAME = 'main';
/** The WebSocket subprotocols: `tock1`, then `auth.<playerId>.<token>` (a browser WebSocket cannot set headers). */
export const WS_PROTOCOL = 'tock1';
