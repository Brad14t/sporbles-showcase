// §5.4: server deadlines are in the server's clock; the phone's clock may differ. The offset is measured from the
// `serverNow` that comes with every batch, snapshot and deadline message.

/** serverNow − localNow, at the moment the message arrived (ignores the trip time: a deadline is seconds long). */
export function offset(serverNow: number, localNow: number): number {
  return serverNow - localNow;
}

/** A server deadline in this phone's clock: `serverDeadline − offset`. */
export function localDeadline(serverDeadline: number, off: number): number {
  return serverDeadline - off;
}
