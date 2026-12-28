// When the admin players list is fetched (leaderboard L1, v1.1 §11.1). Pure, so a test can cover it without a DOM.
import type { Profile } from './profile';

/** The key the fetch effect depends on: only the Leaderboard screen, only a confirmed ID. Null = don't fetch. A new key refetches. */
export function adminListKey(screen: string, profile: Profile): string | null {
  return screen === '21-leaderboard' && profile.confirmed ? profile.playerId : null;
}
