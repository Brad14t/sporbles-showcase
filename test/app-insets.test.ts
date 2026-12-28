import { describe, expect, it } from 'vitest';
import { forcedInsets } from '../src/app/insets';

describe('dev: forced safe-area insets (phase-3-ui §2.3)', () => {
  it('dev: ?insets forces the iPhone 16 insets (59 px top, 34 px bottom), since desktop WebKit has no notch', () => {
    expect(forcedInsets('?insets')).toEqual({ top: 59, bottom: 34 });
    expect(forcedInsets('?insets=1&x=2')).toEqual({ top: 59, bottom: 34 });
    expect(forcedInsets('?insets=47,21')).toEqual({ top: 47, bottom: 21 });
    expect(forcedInsets('')).toBeNull();
    expect(forcedInsets('?insets=abc')).toEqual({ top: 59, bottom: 34 });
  });
});
