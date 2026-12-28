// "Latest request wins": an older, slower answer never replaces a newer one (leaderboard §5, §11.1). Pure.

export interface LatestGate {
  /** Starts a request. The returned check is true only until a newer request starts or `cancel` is called. */
  begin(): () => boolean;
  /** Drops every answer still on its way (the screen was left). */
  cancel(): void;
}

export function latestGate(): LatestGate {
  let latest = 0;
  return {
    begin() {
      const mine = ++latest;
      return () => mine === latest;
    },
    cancel() {
      latest++;
    },
  };
}
