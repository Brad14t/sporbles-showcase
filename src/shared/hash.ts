// SHA-256 of the device token, lower-case hex. The server stores only this (phase-4-online §3, §9).
// Same code on the Worker and on the phone (crypto.subtle is in both).
export async function hashToken(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
