// The words on screen 23 Notice, as the build had them before the patch (docs/design/CHANGES-patch-2.md §1). Only `rematch` is new (Q17b).
export const NOTICE_WORDS = {
  updating: { title: 'Updating...', text: "A newer version of Sporbles is loading. You'll be back in your seat in a moment.", button: 'Back to main menu' },
  ended: { title: 'Game ended', button: 'Back to main menu' },
  cantJoin: { title: "Can't join", button: 'Back to main menu' },
  connecting: (code: string) => ({ title: 'Connecting...', text: `Joining game ${code}.`, button: 'Cancel' }),
  rematch: { title: 'Rematch', text: "Starts when everyone's back, or after 30 seconds if at least 2 people are back.", button: 'Leave rematch' },
} as const;
