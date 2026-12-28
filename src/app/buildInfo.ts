// later.md (Settings version, 2026-12-11): the build label shown in 03 Settings. Pure; vite.config.ts reads the
// environment and git at build time and passes the results in as __APP_VERSION__ / __APP_COMMIT__.

/** "1.0.0 · abc1234", or just the version when no commit is known. */
export function versionLabel(version: string, commit: string | null): string {
  return commit ? `${version} · ${commit}` : version;
}

/** Workers Builds' commit first, then local git; null when neither answers. */
export function shortCommit(env: Record<string, string | undefined>, git: () => string): string | null {
  const fromEnv = env.WORKERS_CI_COMMIT_SHA?.trim();
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    const sha = git().trim();
    return sha ? sha.slice(0, 7) : null;
  } catch {
    return null;
  }
}
