// 02b Join landing (spec §4.3, Q5): what an SMS invite link shows. In Safari: the code, Copy code, how to open the
// installed app (and how to install it). In the installed app: a stub until the live join arrives (Task 9.4).
import { useState } from 'react';
import type { LandingMode } from '../../logic/joinLanding';
import './join-landing.css';

export interface JoinLandingProps {
  code: string;
  mode: LandingMode;
  onMenu(): void;
}

export function JoinLanding({ code, mode, onMenu }: JoinLandingProps) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => setCopied(false));
  };
  if (mode === 'app') {
    return (
      <div className="jl">
        <h1 className="jl-title">Join {code}</h1>
        <p className="jl-text">Joining online games is coming soon.</p>
        <button type="button" className="jl-button" onClick={onMenu}>
          Main menu
        </button>
      </div>
    );
  }
  return (
    <div className="jl">
      <p className="jl-label">Your game code</p>
      <p className="jl-code" aria-label={`Game code ${code.split('').join(' ')}`}>
        {code}
      </p>
      <button type="button" className="jl-button" onClick={copy}>
        {copied ? 'Copied' : 'Copy code'}
      </button>
      <p className="jl-text">Open Sporbles from your Home Screen and tap Join a game.</p>
      <div className="jl-steps">
        <p className="jl-label">Not installed yet?</p>
        <ol>
          <li>Tap the Share button in Safari.</li>
          <li>Choose Add to Home Screen.</li>
          <li>Open Sporbles from your Home Screen.</li>
        </ol>
      </div>
    </div>
  );
}
