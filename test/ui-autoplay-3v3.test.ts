import { describe, it } from 'vitest';
import { GAMES, games, TITLE } from './helpers/autoplay';

describe('dev autoplay (phase-3-ui §8)', () => {
  it(`${TITLE} — n=6&mode=3v3`, () => games('n=6&mode=3v3', GAMES, 1000), 600_000);
});
