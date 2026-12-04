import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Info,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
  User as UserIcon,
} from 'lucide-react';
import { MONITORING_STATIONS, useApp } from '../AppContext';
import { decodeJwtPayload } from '../api';

export function LungsIcon({ size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v7" />
      <path d="M12 10 9.2 12.2" />
      <path d="M12 10 14.8 12.2" />
      <path d="M9.5 7.5C6.5 8 4 11.4 4 15.8c0 2.7 1.6 4.7 3.8 4.7 1.6 0 2.7-.9 2.7-2.4V9.8c0-1.3-.4-2.4-1-2.3Z" />
      <path d="M14.5 7.5c3 .5 5.5 3.9 5.5 8.3 0 2.7-1.6 4.7-3.8 4.7-1.6 0-2.7-.9-2.7-2.4V9.8c0-1.3.4-2.4 1-2.3Z" />
    </svg>
  );
}

export function Header() {
  const {
    activeView,
    navigateTo,
    openRolePortal,
    authToken,
    currentUser,
    isAuthenticated,
    isPhysician,
    isPatient,
    logout,
    envData,
    envLoading,
    autoRefresh,
    setAutoRefresh,
    lastSyncedAt,
    syncLiveEnvironment,
    setAuthModal,
    setProfileModalOpen,
    setSosModalOpen,
  } = useApp();

  const [popoverOpen, setPopoverOpen] = useState(false);
  const popRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Role-differentiated navigation
  const navItems = isPhysician
    ? [
        { id: 'overview', label: 'Overview', icon: Compass },
        { id: 'physician', label: 'Physician Console', icon: Stethoscope },
        { id: 'patient', label: 'Triage Assessment', icon: Activity },
        { id: 'research', label: 'Research & EDA', icon: BarChart3 },
      ]
    : isPatient
    ? [
        { id: 'overview', label: 'Overview', icon: Compass },
        { id: 'patient', label: 'My Assessment', icon: Activity },
        { id: 'research', label: 'Research & EDA', icon: BarChart3 },
      ]
    : [
        { id: 'overview', label: 'Overview', icon: Compass },
        { id: 'patient', label: 'Patient Portal', icon: Activity, gateRole: 'User' },
        { id: 'physician', label: 'Physician Console', icon: Stethoscope, gateRole: 'Admin', locked: true },
        { id: 'research', label: 'Research & EDA', icon: BarChart3 },
      ];

  const displayName = currentUser?.name || currentUser?.full_name || 'Guest';

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => navigateTo('overview')}
            title="HridyaVayu Clinical Decision Support"
          >
            <span className="brand-mark">
              <LungsIcon size={20} />
            </span>
            <span>
              <span className="brand-title">
                HridyaVayu <span className="brand-devanagari">हृदयवायु</span>
              </span>
              <span className="brand-sub">GINA 2026 Respiratory CDS</span>
            </span>
          </button>

          <nav className="primary-nav" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-tab ${activeView === item.id ? 'active' : ''}`}
                  onClick={() => {
                    if (item.gateRole) {
                      openRolePortal(item.id, item.gateRole);
                    } else {
                      navigateTo(item.id, item.id === 'patient' ? 1 : undefined);
                    }
                  }}
                >
                  <Icon size={15} strokeWidth={2} />
                  <span>{item.label}</span>
                  {item.locked && <Lock size={11} style={{ opacity: 0.65 }} />}
                </button>
              );
            })}
          </nav>

          <div className="header-right" ref={popRef}>
            <button
              type="button"
              className="telemetry-pill"
              onClick={() => setPopoverOpen((v) => !v)}
              aria-expanded={popoverOpen}
              title="Switch monitoring station or GPS telemetry"
            >
              <span className={`live-dot ${envData.isFallback ? 'fallback' : ''}`} />
              <MapPin size={13} />
              <span>{envData.stationLabel}</span>
              <span className="mono" style={{ color: 'var(--ink-primary)' }}>
                AQI {Math.round(envData.AQI)}
              </span>
              <ChevronDown size={13} />
            </button>

            {popoverOpen && (
              <div className="station-popover">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.55rem' }}>
                  <strong style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--ink-muted)' }}>
                    Monitoring Station
                  </strong>
                  {lastSyncedAt && (
                    <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-muted)' }}>
                      {lastSyncedAt}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginBottom: '0.65rem' }}>
                  {MONITORING_STATIONS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      className={`station-opt ${envData.stationId === st.id ? 'active' : ''}`}
                      onClick={() => {
                        syncLiveEnvironment({ stationId: st.id, lat: st.lat, lon: st.lon, stationLabel: st.label });
                        setPopoverOpen(false);
                      }}
                    >
                      <span>{st.label}</span>
                      {envData.stationId === st.id && <Check size={14} />}
                    </button>
                  ))}
                </div>

                <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%' }}
                    disabled={envLoading}
                    onClick={() => {
                      syncLiveEnvironment({ useGps: true });
                      setPopoverOpen(false);
                    }}
                  >
                    <RefreshCw size={13} />
                    <span>{envLoading ? 'Syncing...' : 'Sync Browser GPS'}</span>
                  </button>

                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--ink-secondary)', cursor: 'pointer', padding: '0.15rem 0.25rem' }}>
                    <span>Auto-refresh (60s)</span>
                    <input
                      type="checkbox"
                      checked={autoRefresh}
                      onChange={(e) => setAutoRefresh(e.target.checked)}
                    />
                  </label>
                </div>
              </div>
            )}

            <button
              type="button"
              className="sos-trigger-btn"
              onClick={() => setSosModalOpen(true)}
              title="Emergency Respiratory SOS Protocol"
            >
              <ShieldAlert size={14} strokeWidth={2.2} />
              <span>SOS 112</span>
            </button>

            {isAuthenticated ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setProfileModalOpen(true)}
                  title={(() => {
                    const p = decodeJwtPayload(authToken);
                    const mins = p?.exp ? Math.max(1, Math.round((p.exp * 1000 - Date.now()) / 60000)) : 60;
                    return `Edit Profile • JWT HS256 (${currentUser?.role}) • ${mins}m remaining`;
                  })()}
                >
                  <UserIcon size={14} />
                  <span>{displayName.split(' ')[0]}</span>
                  <span className={`status-badge ${isPhysician ? 'low' : 'neutral'}`} style={{ padding: '0.06rem 0.4rem', fontSize: '0.64rem' }}>
                    {isPhysician ? 'Physician' : 'Patient'}
                  </span>
                  <span className="mono" style={{ fontSize: '0.62rem', color: '#059669', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                    <KeyRound size={10} />JWT
                  </span>
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={logout} aria-label="Sign out" title="Sign out & clear JWT">
                  <LogOut size={15} />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setAuthModal({ open: true, mode: 'login', role: 'User', redirectView: null })}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setAuthModal({ open: true, mode: 'signup', role: 'User', redirectView: null })}
                >
                  Register
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="clinical-notice-bar">
        <span>
          {isPhysician
            ? 'Clinician Mode Active — Cohort triage, patient record inspection, and GINA directive tools enabled.'
            : isPatient
            ? 'Patient Mode Active — Personal GINA screening, inhaler adherence, and environmental protection active.'
            : 'Assistive clinical decision support aligned with GINA 2026 guidelines. Sign in as Patient or Physician for personalized workflows.'}
        </span>
      </div>
    </>
  );
}

export function Footer() {
  const { navigateTo, openRolePortal, isPhysician, setPrivacyModalOpen, healthInfo } = useApp();

  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-top">
          <div>
            <h3 style={{ color: '#ffffff', fontSize: '1.15rem', marginBottom: '0.5rem' }}>
              HridyaVayu <span style={{ color: '#a1a1aa', fontWeight: 400, fontSize: '0.9rem' }}>हृदयवायु</span>
            </h3>
            <p style={{ fontSize: '0.84rem', color: '#a1a1aa', maxWidth: '46ch', lineHeight: 1.6 }}>
              Connected asthma exacerbation prediction combining European CAMS atmospheric dispersion telemetry, standardized GINA clinical intake, and a 6-model stacking ensemble with entropy-gated safety guardrails.
            </p>
            <div style={{ display: 'flex', gap: '0.65rem', marginTop: '1rem', flexWrap: 'wrap', fontSize: '0.74rem', color: '#d4d4d8' }}>
              <span className="mono">API: {healthInfo?.status === 'healthy' ? 'Connected' : 'Standby'}</span>
              <span>•</span>
              <span>Models: {healthInfo?.models_loaded ? '6-Model Stacking Loaded' : 'Heuristic Fallback'}</span>
            </div>
          </div>

          <div className="footer-links">
            <div className="footer-col">
              <h4>Clinical Portals</h4>
              <button type="button" onClick={() => navigateTo('overview')}>System Overview</button>
              <button type="button" onClick={() => openRolePortal('patient', 'User')}>
                {isPhysician ? 'Triage Assessment' : 'Patient Assessment'}
              </button>
              <button type="button" onClick={() => openRolePortal('physician', 'Admin')}>
                Physician Console
              </button>
              <button type="button" onClick={() => navigateTo('research')}>Research Analytics</button>
            </div>
            <div className="footer-col">
              <h4>Governance & Privacy</h4>
              <button type="button" onClick={() => setPrivacyModalOpen(true)}>Data Export & Erasure</button>
              <span>GINA 2026 Step-5 Rails</span>
              <span>Open-Meteo CAMS Telemetry</span>
              <span>SHAP Feature Attribution</span>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <span>2026 HridyaVayu Respiratory Decision Support</span>
          <span>For clinical decision support and academic research only. Emergency: 112 / 108.</span>
        </div>
      </div>
    </footer>
  );
}

export function ToastContainer() {
  const { toasts } = useApp();
  if (!toasts.length) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast-item ${t.type}`}>
          {t.type === 'success' && <CheckCircle2 size={16} />}
          {t.type === 'error' && <AlertCircle size={16} />}
          {t.type === 'info' && <Info size={16} />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}
