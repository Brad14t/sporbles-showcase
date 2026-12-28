import { describe, it } from 'vitest';
import { GAMES, games, TITLE } from './helpers/autoplay';

describe('dev autoplay (phase-3-ui §8)', () => {
  it(`${TITLE} — n=7`, () => games('n=7', GAMES, 1000), 600_000);
});
