// Catches render errors so the standalone app never shows a blank screen (phase-3-ui §2.2).
// The saved game is untouched; Main Menu offers Rejoin again if it still replays.
import { Component, type ReactNode } from 'react';

export function CrashScreen({ onRestart }: { onRestart: () => void }) {
  return (
    <div className="crash" role="alert">
      <h1 className="crash-title">Something went wrong</h1>
      <p className="crash-text">Your game is saved</p>
      <button type="button" className="crash-button" onClick={onRestart}>
        Back to Main Menu
      </button>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(_: unknown): { failed: boolean } {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // A full reload starts again at Main Menu with a clean screen stack.
    return <CrashScreen onRestart={() => window.location.replace('/')} />;
  }
}
