// Game screens never scroll or bounce (Blake, 2026-12-05). While one is up, the root element gets `sp-fixed`,
// and app.css pins the document and turns off iOS overscroll (rubber-band). Pure, apart from the class toggle.
import type { ScreenId } from './screens';

const FIXED: readonly ScreenId[] = [
  '09-game-board',
  '10-card-choices',
  '11-seven-split',
  '12-kills-and-home',
  '13-discard-and-fold',
  '14-pass-phase',
  '15-chat',
  '16-game-info',
  '17-collusion',
  '18-eliminations',
  // Dev builds: the new-game route shows the game board.
  'new',
];

export const isFixedScreen = (id: ScreenId): boolean => FIXED.includes(id);

export function setFixedScreen(root: { classList: { toggle(c: string, on: boolean): unknown } }, id: ScreenId): void {
  root.classList.toggle('sp-fixed', isFixedScreen(id));
}
