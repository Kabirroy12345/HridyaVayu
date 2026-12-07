import React, { useEffect, useState, useCallback } from 'react';
import { ArrowRight } from 'lucide-react';
import { HridyaVayuLogo } from './BrandLogo';

const TOTAL_DURATION_MS = 5000;
const EXIT_TRANSITION_MS = 550;

export function SplashIntro({ onComplete }) {
  const [exiting, setExiting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);

  const triggerExit = useCallback(() => {
    setExiting((prev) => {
      if (prev) return prev;
      return true;
    });
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const startTime = Date.now();
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(1, Math.ceil((TOTAL_DURATION_MS - elapsed) / 1000));
      setSecondsLeft(remaining);
    }, 200);

    const fadeTimer = window.setTimeout(() => {
      triggerExit();
    }, TOTAL_DURATION_MS - EXIT_TRANSITION_MS);

    const onKeyDown = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearInterval(tick);
      window.clearTimeout(fadeTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [triggerExit]);

  useEffect(() => {
    if (!exiting) return undefined;
    const doneTimer = window.setTimeout(() => {
      onComplete?.();
    }, EXIT_TRANSITION_MS);
    return () => window.clearTimeout(doneTimer);
  }, [exiting, onComplete]);

  return (
    <div
      className={`hv-splash ${exiting ? 'hv-splash-exit' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="HridyaVayu Welcome Intro"
    >
      <div className="hv-splash-grid" aria-hidden="true" />
      <div className="hv-splash-glow hv-splash-glow-1" aria-hidden="true" />
      <div className="hv-splash-glow hv-splash-glow-2" aria-hidden="true" />

      <button
        type="button"
        className="hv-splash-skip"
        onClick={triggerExit}
      >
        Skip Intro <ArrowRight size={14} />
      </button>

      <div className="hv-splash-stage">
        <div className="hv-splash-emblem-wrap">
          <span className="hv-splash-ring hv-splash-ring-1" aria-hidden="true" />
          <span className="hv-splash-ring hv-splash-ring-2" aria-hidden="true" />
          <span className="hv-splash-ring hv-splash-ring-3" aria-hidden="true" />
          <div className="hv-splash-logo-shell">
            <HridyaVayuLogo size={126} />
          </div>
        </div>

        <div className="hv-splash-eyebrow">
          <span className="live-dot" /> GINA 2026 RESPIRATORY AI PLATFORM
        </div>

        <h1 className="hv-splash-title">
          HridyaVayu <span className="hv-splash-devanagari">हृदयवायु</span>
        </h1>

        <p className="hv-splash-tagline">
          Proactive respiratory triage &amp; live atmospheric intelligence before airway constriction begins.
        </p>

        <svg
          className="hv-splash-ecg"
          viewBox="0 0 360 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            className="hv-splash-ecg-track"
            d="M4 24 H112 L132 24 L144 10 L160 38 L176 6 L190 32 L202 24 H356"
            stroke="rgba(153, 246, 228, 0.22)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            className="hv-splash-ecg-pulse"
            d="M4 24 H112 L132 24 L144 10 L160 38 L176 6 L190 32 L202 24 H356"
            stroke="url(#hv-splash-ecg-grad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <defs>
            <linearGradient id="hv-splash-ecg-grad" x1="4" y1="24" x2="356" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5eead4" stopOpacity="0.15" />
              <stop offset="45%" stopColor="#fde68a" />
              <stop offset="70%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#5eead4" stopOpacity="0.2" />
            </linearGradient>
          </defs>
        </svg>

        <div className="hv-splash-progress-wrap">
          <div className="hv-splash-progress-track">
            <div className="hv-splash-progress-fill" />
          </div>
          <div className="hv-splash-meta">
            <span>Initializing clinical ensemble &amp; CAMS telemetry</span>
            <span className="hv-splash-timer">Launching in {secondsLeft}s</span>
          </div>
        </div>

        <div className="hv-splash-pills">
          <span>6-Model Stacking Ensemble</span>
          <span>Live Open-Meteo CAMS</span>
          <span>Asthma Info AI Assistant</span>
        </div>
      </div>
    </div>
  );
}
