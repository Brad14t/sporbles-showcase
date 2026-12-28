// later.md (Settings version, 2026-12-11): Settings shows the real build (package.json version + short commit),
// so on the 4–8 player device test every phone can be checked against the same build.
import { describe, expect, it } from 'vitest';
import { shortCommit, versionLabel } from '../src/app/buildInfo';

describe('build info', () => {
  it('labels the version with the short commit', () => {
    expect(versionLabel('1.0.0', 'abc1234')).toBe('1.0.0 · abc1234');
  });

  it('labels the version alone when no commit is known', () => {
    expect(versionLabel('1.0.0', null)).toBe('1.0.0');
  });

  it('takes the commit from the Workers Builds environment first, cut to 7', () => {
    const git = () => { throw new Error('not called'); };
    expect(shortCommit({ WORKERS_CI_COMMIT_SHA: '0123456789abcdef' }, git)).toBe('0123456');
  });

  it('falls back to git when the environment has none', () => {
    expect(shortCommit({}, () => 'fedcba9876\n')).toBe('fedcba9');
  });

  it('gives null when neither is available', () => {
    expect(shortCommit({}, () => { throw new Error('no git'); })).toBeNull();
    expect(shortCommit({}, () => '')).toBeNull();
  });
});
