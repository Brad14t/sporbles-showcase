// Stand-in for screens built in later steps of the Phase 3 plan, so no button leads to a dead end.
import type { ScreenId } from '../../app/screens';

export function NotBuilt({ screen, onBack }: { screen: ScreenId; onBack(): void }) {
  return (
    <div className="crash">
      <h1 className="crash-title">Not built yet</h1>
      <p className="crash-text">Screen {screen.slice(0, 2)} arrives in a later build.</p>
      <button type="button" className="crash-button" onClick={onBack}>
        Back
      </button>
    </div>
  );
}
