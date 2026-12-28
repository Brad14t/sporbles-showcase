import { describe, expect, it } from 'vitest';
import { deviceTurn, portraitFrame } from '../src/app/orientation';

// iPhone 16 viewport: 393×852 portrait, 852×393 landscape.
describe('always portrait on iOS (phase-3-ui §2.3)', () => {
  it('orientation: iOS window.orientation gives the device turn', () => {
    expect(deviceTurn({ orientation: 0 })).toBe(0);
    expect(deviceTurn({ orientation: 90 })).toBe(90); // turned counter-clockwise: the phone's top is on the left
    expect(deviceTurn({ orientation: -90 })).toBe(-90); // turned clockwise: the phone's top is on the right
    expect(deviceTurn({ orientation: 180 })).toBe(0); // upside down: iOS doesn't rotate web apps
  });

  it('orientation: falls back to screen.orientation.angle, then to the viewport shape', () => {
    expect(deviceTurn({ screen: { orientation: { angle: 90 } } })).toBe(90);
    expect(deviceTurn({ screen: { orientation: { angle: 270 } } })).toBe(-90);
    expect(deviceTurn({ innerWidth: 852, innerHeight: 393 })).toBe(90);
    expect(deviceTurn({ innerWidth: 393, innerHeight: 852 })).toBe(0);
  });

  it('orientation: upright needs no counter-rotation', () => {
    expect(portraitFrame(0, 393, 852)).toBeNull();
  });

  it('orientation: turned counter-clockwise, the app rotates back and fills the screen in portrait size', () => {
    const f = portraitFrame(90, 852, 393)!;
    expect(f).toEqual({ width: 393, height: 852, transform: 'translateY(393px) rotate(-90deg)', safeTop: 'left', safeBottom: 'right' });
    // The app's top-left corner (0,0) lands at the screen's bottom-left; its top edge runs along the left side.
    expect(apply(f, 0, 0)).toEqual([0, 393]);
    expect(apply(f, 393, 0)).toEqual([0, 0]);
    expect(apply(f, 393, 852)).toEqual([852, 0]);
  });

  it('orientation: turned clockwise, the app rotates the other way', () => {
    const f = portraitFrame(-90, 852, 393)!;
    expect(f).toEqual({ width: 393, height: 852, transform: 'translateX(852px) rotate(90deg)', safeTop: 'right', safeBottom: 'left' });
    expect(apply(f, 0, 0)).toEqual([852, 0]);
    expect(apply(f, 0, 852)).toEqual([0, 0]);
    expect(apply(f, 393, 852)).toEqual([0, 393]);
  });
});

/** Where the app point (x, y) lands on screen under the frame's transform (origin top-left). */
function apply(f: { transform: string }, x: number, y: number): [number, number] {
  const tx = Number(/translateX\((-?\d+)px\)/.exec(f.transform)?.[1] ?? 0);
  const ty = Number(/translateY\((-?\d+)px\)/.exec(f.transform)?.[1] ?? 0);
  const deg = Number(/rotate\((-?\d+)deg\)/.exec(f.transform)![1]);
  const r = (deg * Math.PI) / 180;
  const rx = Math.round(x * Math.cos(r) - y * Math.sin(r));
  const ry = Math.round(x * Math.sin(r) + y * Math.cos(r));
  return [rx + tx + 0, ry + ty + 0];
}
