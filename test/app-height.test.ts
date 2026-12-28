import { describe, expect, it } from 'vitest';
import { appHeight } from '../src/app/appHeight';
import { forcedBubbles } from '../src/app/insets';
import { boardScale } from '../src/ui/logic/boardLayout';

describe('09 fits the iPhone screen (Blake, 2026-12-05: bubbles overlapped the turn bar)', () => {
  it('phase-3-ui §2.3: the home-screen app uses the full screen height even when iOS reports a shorter page', () => {
    // iPhone 16 home-screen app: the page came out about 59 pt short (the screenshot: hand box ending at 758 pt).
    expect(appHeight({ standalone: true, innerWidth: 393, innerHeight: 793, screenWidth: 393, screenHeight: 852 })).toBe(852);
    expect(appHeight({ standalone: true, innerWidth: 393, innerHeight: 852, screenWidth: 393, screenHeight: 852 })).toBe(852);
    // Not the home-screen app (desktop WebKit checks, Safari tab): the page's own height.
    expect(appHeight({ standalone: false, innerWidth: 393, innerHeight: 800, screenWidth: 1920, screenHeight: 1080 })).toBeNull();
    // Sideways: the portrait guard handles it; no override.
    expect(appHeight({ standalone: true, innerWidth: 852, innerHeight: 393, screenWidth: 393, screenHeight: 852 })).toBeNull();
  });

  it('DESIGN-SPEC §6.F: the board keeps 385 pt when there is room and scales down (never up) when the column is short', () => {
    expect(boardScale(385)).toBe(1);
    expect(boardScale(500)).toBe(1);
    expect(boardScale(350)).toBeCloseTo(350 / 385);
    expect(boardScale(100)).toBe(0.7); // floor: the board never shrinks below 70 %
  });

  it('dev: ?bubbles=3 shows three sample message bubbles (geometry checks); absent otherwise', () => {
    expect(forcedBubbles('?insets&bubbles=3')).toBe(3);
    expect(forcedBubbles('?bubbles')).toBe(3);
    expect(forcedBubbles('?bubbles=2')).toBe(2);
    expect(forcedBubbles('?insets')).toBe(0);
  });
});
