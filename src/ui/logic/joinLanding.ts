// Task 0.2 (Q5, spec §4.3): an SMS invite opens Safari, not the installed app, so /join/CODE needs a landing page. Pure.
export type LandingMode = 'safari' | 'app';

/** /join/KQWZ → the code, uppercased. Any 4 letters are accepted (Q6: the join modal does too). */
export function joinLanding(path: string, standalone: boolean): { code: string; mode: LandingMode } | null {
  const m = /^\/join\/([A-Za-z]{4})\/?$/.exec(path);
  return m ? { code: m[1]!.toUpperCase(), mode: standalone ? 'app' : 'safari' } : null;
}

/**
 * §6.B.2 (Blake, 2026-12-05): everyone has the app installed, so the invite is code-first with no link
 * (an iOS link opens Safari, not the app; Q5). The text is composed on the phone; the server never sees a number.
 */
export function inviteSms(code: string): string {
  return 'sms:&body=' + encodeURIComponent(`Join my Sporbles game! Code: ${code}. Open Sporbles and tap Join a game.`);
}
