import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart2,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  KeyRound,
  Layers,
  MapPin,
  RefreshCw,
  Satellite,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Wind,
} from 'lucide-react';
import { MONITORING_STATIONS, useApp } from '../AppContext';
import { api } from '../api';
import heroDeviceImg from '../assets/connected_care_showcase.jpg';
import indiaNightMapImg from '../assets/india_night_space_map.jpg';

const SLIDES = [
  { src: 'web_ui/assets/slideshow/slide_1.png', title: 'Asthma Impact and Early Detection Dashboard' },
  { src: 'web_ui/assets/slideshow/slide_2.png', title: 'Indian Urban PM2.5 Trends' },
  { src: 'web_ui/assets/slideshow/slide_3.png', title: "India's Rising Asthma Burden" },
  { src: 'web_ui/assets/slideshow/slide_4.png', title: 'Urban Asthma Risk: Pollutant Insights' },
  { src: 'web_ui/assets/slideshow/slide_5.png', title: 'Winter Air Pollution and Asthma Risk' },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    icon: Wind,
    title: 'Multimodal Telemetry & GINA Intake',
    desc: 'Ingests 7 real-time Open-Meteo CAMS atmospheric streams (AQI, PM2.5, NO2, SO2, CO2, Temp, RH) alongside 5 standardized GINA clinical screening inputs into a normalized 27-feature vector.',
    tag: '27 Engineered Features',
  },
  {
    step: '02',
    icon: Cpu,
    title: '6-Model Stacking + Entropy Gate',
    desc: 'XGBoost, LightGBM, Random Forest, Gradient Boosting, Extra Trees, and MLP generate calibrated probabilities fused by a Logistic Regression meta-learner with Shannon entropy H(P) safety gating.',
    tag: '75.0% Acc • 0.849 AUC',
  },
  {
    step: '03',
    icon: ShieldCheck,
    title: 'Proactive Care, SOS & Surveillance',
    desc: 'Delivers actionable GINA directives, 200-dose smart inhaler adherence tracking, instant SOS 112 dispatch, an Asthma Info AI Chatbot, and a dedicated Physician Console.',
    tag: 'GINA Step-5 Guardrails',
  },
];

const FAQS = [
  {
    q: 'How does HridyaVayu predict asthma exacerbation risk?',
    a: 'The platform fuses 7 live atmospheric variables from Open-Meteo European CAMS (AQI, PM2.5, NO2, SO2, CO2, temperature, humidity) with 5 standardized GINA screening inputs and 15 engineered interaction features. A 6-model stacking ensemble (XGBoost, LightGBM, Random Forest, Gradient Boosting, Extra Trees, MLP) blended by a Logistic Regression meta-learner produces calibrated risk probabilities.',
  },
  {
    q: 'What is Shannon entropy-gated clinical safety?',
    a: 'When model prediction entropy H(P) >= 1.0 or when acute clinical red flags are reported (daily symptoms or frequent nocturnal breathlessness), deterministic GINA Step-5 safety guardrails enforce an upgrade-only safety override so high-risk patients are never under-triaged.',
  },
  {
    q: 'How is patient & physician data secured?',
    a: 'HridyaVayu protects accounts with encrypted password storage, private session verification, strict separation between Patient and Physician portals, and per-user data ownership controls on every clinical endpoint.',
  },
  {
    q: 'Does HridyaVayu diagnose asthma or alter prescriptions?',
    a: 'No. It is an assistive clinical decision support and environmental risk-planning tool. Medication regimens must always follow your physician-prescribed Asthma Action Plan. For emergencies, dial 112 or 108.',
  },
];

function getAqiBadgeClass(aqi) {
  if (aqi >= 150) return 'high';
  if (aqi >= 80) return 'medium';
  return 'low';
}

function getAqiCategory(aqi) {
  if (aqi >= 200) return 'Very Unhealthy';
  if (aqi >= 150) return 'Unhealthy';
  if (aqi >= 100) return 'Moderate-High';
  if (aqi >= 50) return 'Moderate';
  return 'Good';
}

function getAirwayAdvisory(aqi, pm25) {
  if (aqi >= 150 || pm25 >= 55) {
    return {
      level: 'high',
      tag: 'Elevated Flare-Up Hazard',
      outdoor: 'Limit prolonged outdoor exertion, wear a fitted N95 mask outdoors, and keep windows closed during peak haze.',
      clinical: 'Keep your GINA SABA/MART reliever within reach and run a 60-second triage check if chest tightness appears.',
    };
  }
  if (aqi >= 80 || pm25 >= 25) {
    return {
      level: 'medium',
      tag: 'Moderate Trigger Caution',
      outdoor: 'Sensitive airways may react to traffic PM2.5/NO2; prefer shaded morning hours and avoid high-exhaust roads.',
      clinical: 'Stay consistent with daily controller therapy and log any evening wheezing or peak-flow dip.',
    };
  }
  return {
    level: 'low',
    tag: 'Low Airway Exposure',
    outdoor: 'Ambient particulate load is currently favorable for normal outdoor movement and light cardio.',
    clinical: 'Continue baseline GINA controller routine and keep weekly environmental logs synced for trend tracking.',
  };
}

const CITY_MAP_COORDS = {
  delhi: { left: '41.5%', top: '29%' },
  lucknow: { left: '53.5%', top: '36%' },
  kolkata: { left: '72.5%', top: '49%' },
  mumbai: { left: '29.5%', top: '57.5%' },
  bengaluru: { left: '36.5%', top: '76.5%' },
  chennai: { left: '55.5%', top: '79%' },
};

export default function OverviewView() {
  const {
    navigateTo,
    openRolePortal,
    currentUser,
    isAuthenticated,
    isPhysician,
    isPatient,
    dosesUsed,
    userAlerts,
    setProfileModalOpen,
    envData,
    envLoading,
    syncLiveEnvironment,
    setLightbox,
    addToast,
  } = useApp();
  const [slideIdx, setSlideIdx] = useState(0);
  const [slidePaused, setSlidePaused] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  const [liveStats, setLiveStats] = useState({ total: null, distribution: null, latest: null });
  const [cityCompare, setCityCompare] = useState([]);
  const [comparingCities, setComparingCities] = useState(false);

  useEffect(() => {
    Promise.all([
      api.getRiskStats().catch(() => null),
      isAuthenticated ? api.getRecentPredictions().catch(() => null) : Promise.resolve(null),
    ]).then(([st, rec]) => {
      setLiveStats({
        total: st?.success ? st.total : null,
        distribution: st?.success ? st.distribution : null,
        latest: rec?.success && rec.items?.length ? rec.items[0] : null,
      });
    });
  }, [isAuthenticated]);

  useEffect(() => {
    if (slidePaused) return undefined;
    const id = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % SLIDES.length);
    }, 5000);
    return () => clearInterval(id);
  }, [slidePaused]);

  const handleStationChange = (e) => {
    const val = e.target.value;
    if (val === 'gps-sync' || val === 'gps') {
      syncLiveEnvironment({ useGps: true });
      return;
    }
    const station = MONITORING_STATIONS.find((s) => s.id === val);
    if (station) {
      syncLiveEnvironment({ stationId: station.id, lat: station.lat, lon: station.lon, stationLabel: station.label });
    }
  };

  const handleCompareCities = async () => {
    if (cityCompare.length > 0) {
      setCityCompare([]);
      return;
    }
    setComparingCities(true);
    try {
      const results = await Promise.all(
        MONITORING_STATIONS.map(async (st) => {
          const res = await api.getLiveAqi(st.lat, st.lon).catch(() => null);
          const d = res?.data;
          return {
            ...st,
            aqi: Number(d?.AQI ?? d?.air_quality ?? 0),
            pm25: Number(d?.['PM2.5'] ?? d?.pm25 ?? 0),
            temp: Number(d?.Temperature ?? d?.temperature ?? 0),
            fallback: Boolean(d?.fallback),
          };
        })
      );
      setCityCompare(results.sort((a, b) => b.aqi - a.aqi));
    } catch {
      addToast('Could not fetch multi-city station comparison.', 'error');
    } finally {
      setComparingCities(false);
    }
  };

  const openChatbotFromHero = () => {
    const fab = document.querySelector('.hv-chat-fab');
    if (fab) fab.click();
  };

  const currentStationId =
    envData.stationId === 'gps'
      ? 'gps'
      : MONITORING_STATIONS.find((s) => s.id === envData.stationId || s.label === envData.stationLabel)?.id || 'delhi';

  const whoBars = [
    {
      label: 'PM2.5 vs WHO 24h Guideline (15 ug/m3)',
      value: `${envData.PM25.toFixed(1)} ug/m3`,
      ratio: Math.min(100, (envData.PM25 / 150) * 100),
      color: envData.PM25 > 75 ? 'var(--status-high)' : envData.PM25 > 35 ? 'var(--status-med)' : 'var(--brand-teal)',
    },
    {
      label: 'NO2 vs WHO 24h Guideline (25 ug/m3)',
      value: `${envData.NO2.toFixed(1)} ug/m3`,
      ratio: Math.min(100, (envData.NO2 / 120) * 100),
      color: envData.NO2 > 60 ? 'var(--status-high)' : envData.NO2 > 25 ? 'var(--status-med)' : 'var(--brand-teal)',
    },
  ];

  const advisory = getAirwayAdvisory(envData.AQI, envData.PM25);

  return (
    <div className="landing-flow">
      {/* ==================== 1. FLAGSHIP ATMOSPHERIC HERO ==================== */}
      <section className="hero-panel hero-editorial">
        <div className="hero-left-col">
          <div className="hero-eyebrow-pill">
            <span className="hero-pulse-dot" />
            <span>GINA 2026 Respiratory AI &bull; 6-Model Stacking Ensemble</span>
          </div>

          <h1 className="hero-headline hero-headline-light">
            Proactive respiratory triage{' '}
            <span className="hero-headline-accent">before airway constriction begins.</span>
          </h1>

          <p className="hero-copy hero-copy-light">
            HridyaVayu fuses live European CAMS atmospheric satellite telemetry with standardized GINA clinical intake, a 6-model stacking ensemble, entropy-gated safety guardrails, and role-separated clinical surveillance.
          </p>

          <div className="hero-actions">
            {isPhysician ? (
              <>
                <button type="button" className="btn btn-hero-bright" onClick={() => navigateTo('physician')}>
                  <Stethoscope size={15} />
                  <span>Open Physician Console</span>
                </button>
                <button type="button" className="btn btn-hero-glass" onClick={() => navigateTo('patient', 1)}>
                  <span>Assess a Patient</span>
                  <ArrowRight size={15} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-hero-bright"
                  onClick={() => (isPatient ? navigateTo('patient', 1) : openRolePortal('patient', 'User'))}
                >
                  <span>{isPatient ? 'Start My Assessment' : 'Launch Patient Portal'}</span>
                  <ArrowRight size={16} />
                </button>

                {isPatient ? (
                  <button type="button" className="btn btn-hero-glass" onClick={() => setProfileModalOpen(true)}>
                    <span>My Clinical Profile</span>
                  </button>
                ) : (
                  <button type="button" className="btn btn-hero-glass" onClick={() => openRolePortal('physician', 'Admin')}>
                    <Stethoscope size={15} />
                    <span>Physician Console</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              className="btn btn-hero-subtle"
              onClick={() => syncLiveEnvironment({ useGps: true })}
              disabled={envLoading}
            >
              <RefreshCw size={14} />
              <span>{envLoading ? 'Syncing GPS...' : 'Sync GPS'}</span>
            </button>

            <button type="button" className="btn btn-hero-subtle" onClick={openChatbotFromHero}>
              <Bot size={14} />
              <span>Ask Asthma AI</span>
            </button>
          </div>

          {isPatient && (
            <div className="hero-glass-banner">
              <span>
                Signed in as <strong>{currentUser?.name}</strong> &bull; Canister:{' '}
                <strong className="mono">{Math.max(0, 200 - dosesUsed)}/200</strong> left &bull; Alerts:{' '}
                <strong className="mono">{userAlerts.length}</strong>
              </span>
              <button type="button" className="btn btn-hero-glass btn-sm" onClick={() => navigateTo('patient', 3)}>
                Inhaler &amp; Alerts
              </button>
            </div>
          )}

          {liveStats.latest && (
            <div className="hero-glass-banner">
              <span>
                Latest assessment: <strong>{liveStats.latest.patient_name}</strong>{' '}
                <span className="mono">({Number(liveStats.latest.score || 0).toFixed(2)})</span>
              </span>
              <span className={`status-badge ${liveStats.latest.risk_level === 'High' ? 'high' : liveStats.latest.risk_level === 'Medium' ? 'medium' : 'low'}`}>
                {liveStats.latest.risk_level} Risk
              </span>
            </div>
          )}

          <div className="hero-meta-strip hero-meta-strip-4">
            <div className="hero-meta-item">
              <strong>{liveStats.total !== null ? liveStats.total : '115+'}</strong>
              <span>Assessments Logged</span>
            </div>
            <div className="hero-meta-item">
              <strong>6 + LR</strong>
              <span>Stacking Ensemble</span>
            </div>
            <div className="hero-meta-item">
              <strong>82.2%</strong>
              <span>High-Risk Recall</span>
            </div>
            <div className="hero-meta-item">
              <strong>24/7</strong>
              <span>Asthma AI &amp; SOS 112</span>
            </div>
          </div>

          {/* Live Airway Protection Advisory filling bottom-left hero space cleanly */}
          <div className="hero-advisory-card">
            <div className="hero-advisory-head">
              <div className="hero-advisory-title">
                <ShieldCheck size={15} />
                <span>Live Airway Advisory &bull; {envData.stationLabel}</span>
              </div>
              <span className={`hero-advisory-pill ${advisory.level}`}>
                {advisory.tag}
              </span>
            </div>

            <div className="hero-advisory-grid">
              <div className="hero-advisory-item">
                <strong>Outdoor &amp; Airway Shield</strong>
                <p>{advisory.outdoor}</p>
              </div>
              <div className="hero-advisory-item">
                <strong>GINA Reliever Protocol</strong>
                <p>{advisory.clinical}</p>
              </div>
            </div>

            <div className="hero-advisory-foot">
              <span><span className="hero-mini-dot" /> 6-Model Ensemble Ready</span>
              <span><span className="hero-mini-dot" /> Entropy Gate H(P) Armed</span>
              <span><span className="hero-mini-dot" /> {envData.isFallback ? 'Baseline Telemetry' : 'Open-Meteo CAMS Synced'}</span>
            </div>
          </div>
        </div>

        {/* Right: Elevated Live Atmospheric Station Card */}
        <div className="station-card station-card-elevated">
          <div className="station-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <MapPin size={15} color="var(--brand-teal)" />
              <select
                className="select"
                style={{ padding: '0.32rem 0.65rem', fontSize: '0.82rem', width: 'auto', fontWeight: 600 }}
                value={currentStationId}
                onChange={handleStationChange}
                aria-label="Select atmospheric monitoring station"
              >
                {envData.stationId === 'gps' && (
                  <option value="gps">{envData.stationLabel}</option>
                )}
                {MONITORING_STATIONS.map((st) => (
                  <option key={st.id} value={st.id}>{st.label}</option>
                ))}
                <option value="gps-sync">Use My Browser GPS</option>
              </select>
            </div>

            <span className={`status-badge ${getAqiBadgeClass(envData.AQI)}`}>
              {getAqiCategory(envData.AQI)}
            </span>
          </div>

          <div className="station-visual station-visual-framed">
            <img
              src={heroDeviceImg}
              alt="Connected respiratory care monitoring device"
              loading="eager"
              decoding="async"
            />
            <div className="station-visual-chip">
              <span className={`live-dot ${envData.isFallback ? 'fallback' : ''}`} />
              <span>{envData.isFallback ? 'Baseline Telemetry' : 'Open-Meteo CAMS Live'}</span>
            </div>
          </div>

          <div className="station-metrics-row">
            <div className="station-metric">
              <div className="station-metric-label">US AQI</div>
              <div className="station-metric-val">{Math.round(envData.AQI)}</div>
            </div>
            <div className="station-metric">
              <div className="station-metric-label">PM2.5</div>
              <div className="station-metric-val">
                {envData.PM25.toFixed(1)} <span style={{ fontSize: '0.66rem', fontWeight: 400 }}>ug/m3</span>
              </div>
            </div>
            <div className="station-metric">
              <div className="station-metric-label">Temp / RH</div>
              <div className="station-metric-val">
                {Math.round(envData.Temperature)}&deg;C / {Math.round(envData.Humidity)}%
              </div>
            </div>
          </div>

          {/* WHO Threshold Comparison Bars */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {whoBars.map((b) => (
              <div key={b.label} className="who-bar-row">
                <div className="who-bar-head">
                  <span>{b.label}</span>
                  <strong className="mono">{b.value}</strong>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.max(4, b.ratio)}%`, background: b.color }} />
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCompareCities}
              disabled={comparingCities}
            >
              <BarChart2 size={13} />
              <span>{comparingCities ? 'Fetching 6 cities...' : cityCompare.length ? 'Hide City Compare' : 'Compare 6 Cities Live'}</span>
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.2rem 0.5rem' }}
              onClick={() => (isAuthenticated ? navigateTo('patient', 2) : openRolePortal('patient', 'User'))}
            >
              <span>Inspect 7 sensors</span>
              <ArrowRight size={12} />
            </button>
          </div>
        </div>

        {/* Full-Width India Night Satellite + Live 6-City Comparison Band */}
        {cityCompare.length > 0 && (
          <div className="hero-compare-band hero-compare-light">
            <div className="india-space-map">
              <img
                src={indiaNightMapImg}
                alt="India night city lights seen from outer space"
                loading="lazy"
              />
              <div className="space-map-overlay">
                <span className="space-map-tag">India Air Shed &bull; Night Satellite View</span>
                <span className="space-map-tag mono">CAMS Live Sync</span>
              </div>
              {cityCompare.map((c) => {
                const pos = CITY_MAP_COORDS[c.id];
                if (!pos) return null;
                const dotColor = c.aqi >= 150 ? '#ef4444' : c.aqi >= 80 ? '#f59e0b' : '#22c55e';
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`map-city-pin ${envData.stationId === c.id ? 'active' : ''}`}
                    style={{ left: pos.left, top: pos.top }}
                    onClick={() => syncLiveEnvironment({ stationId: c.id, lat: c.lat, lon: c.lon, stationLabel: c.label })}
                    title={`${c.label}: AQI ${Math.round(c.aqi)}, PM2.5 ${c.pm25.toFixed(1)} ug/m3`}
                  >
                    <span className="map-pin-dot" style={{ background: dotColor }} />
                    <span>{c.label.split('-')[0]}</span>
                    <span className="mono">{Math.round(c.aqi)}</span>
                  </button>
                );
              })}
            </div>

            <div className="city-compare-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <div>
                  <h3 style={{ fontSize: '1rem' }}>Live 6-City Air Quality Comparison</h3>
                  <p style={{ fontSize: '0.76rem', color: 'var(--ink-secondary)' }}>
                    Select any station on the map or list to set active telemetry.
                  </p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCityCompare([])}>
                  Close
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {cityCompare.map((c) => {
                  const badgeCls = getAqiBadgeClass(c.aqi);
                  const barColor = c.aqi >= 150 ? 'var(--status-high)' : c.aqi >= 80 ? 'var(--status-med)' : 'var(--brand-teal)';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`city-compare-row ${envData.stationId === c.id ? 'active' : ''}`}
                      onClick={() => syncLiveEnvironment({ stationId: c.id, lat: c.lat, lon: c.lon, stationLabel: c.label })}
                    >
                      <div>
                        <strong style={{ fontSize: '0.85rem', display: 'block', color: 'var(--ink-primary)' }}>{c.label}</strong>
                        <span className="mono" style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>
                          {Math.round(c.temp)}&deg;C &bull; PM2.5 {c.pm25.toFixed(0)} ug/m3
                        </span>
                      </div>

                      <div style={{ textAlign: 'center' }}>
                        <span className={`status-badge ${badgeCls}`}>{getAqiCategory(c.aqi)}</span>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '0.2rem' }}>
                          <span style={{ color: 'var(--ink-muted)' }}>AQI</span>
                          <strong className="mono">{Math.round(c.aqi)}</strong>
                        </div>
                        <div className="progress-track" style={{ height: '5px' }}>
                          <div className="progress-fill" style={{ width: `${Math.min(100, (c.aqi / 300) * 100)}%`, background: barColor }} />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ==================== 2. 3-STEP CLINICAL PIPELINE ==================== */}
      <section className="pipeline-section">
        <div className="landing-section-head">
          <span className="section-kicker">End-to-End Architecture</span>
          <h2>How HridyaVayu Anticipates Flare-Ups</h2>
          <p>From real-time satellite dispersion sensors to entropy-verified clinical decision support in under a second.</p>
        </div>

        <div className="pipeline-grid">
          {PIPELINE_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="pipeline-card">
                <div className="pipeline-card-top">
                  <span className="pipeline-num mono">{item.step}</span>
                  <span className="pipeline-tag">{item.tag}</span>
                </div>
                <div className="pipeline-icon">
                  <Icon size={20} />
                </div>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ==================== 3. FOUR ARCHITECTURE PILLARS ==================== */}
      <section className="pillars-grid">
        <div className="pillar-box pillar-elevated">
          <div className="pillar-top-row">
            <div className="pillar-icon-wrap"><Layers size={18} /></div>
            <span className="pillar-chip mono">0.849 AUC</span>
          </div>
          <h3>6-Model Stacking</h3>
          <p>XGBoost, LightGBM, Random Forest, Gradient Boosting, Extra Trees, and MLP blended by Logistic Regression.</p>
        </div>
        <div className="pillar-box pillar-elevated">
          <div className="pillar-top-row">
            <div className="pillar-icon-wrap"><Satellite size={18} /></div>
            <span className="pillar-chip mono">Live CAMS</span>
          </div>
          <h3>Live Satellite Feed</h3>
          <p>Continuous Open-Meteo CAMS readings for AQI, PM2.5, NO2, SO2, temperature, and relative humidity.</p>
        </div>
        <div className="pillar-box pillar-elevated">
          <div className="pillar-top-row">
            <div className="pillar-icon-wrap"><ShieldCheck size={18} /></div>
            <span className="pillar-chip mono">H(P) &ge; 1.0</span>
          </div>
          <h3>Entropy Safety Rails</h3>
          <p>Shannon entropy uncertainty gating paired with GINA Step-5 rules prevents dangerous false negatives.</p>
        </div>
        <div className="pillar-box pillar-elevated">
          <div className="pillar-top-row">
            <div className="pillar-icon-wrap"><Bot size={18} /></div>
            <span className="pillar-chip mono">Care &amp; AI</span>
          </div>
          <h3>Inhaler, SOS &amp; Asthma AI</h3>
          <p>200-dose smart inhaler adherence tracking, instant SOS 112 escalation, and an educational Asthma Info Assistant.</p>
        </div>
      </section>

      {/* ==================== 4. DUAL-ROLE WORKFLOW SHOWCASE ==================== */}
      <section className="dual-role-section">
        <div className="role-showcase-card role-card-patient">
          <div className="role-card-badge">
            <Activity size={14} />
            <span>Patient Companion Portal</span>
          </div>
          <h3>Personal Risk Screening &amp; Daily Airway Protection</h3>
          <p>Designed for patients and families navigating high-pollution urban corridors with clear, actionable guidance.</p>
          <ul className="role-checklist">
            <li><CheckCircle2 size={15} /><span>3-step guided GINA intake + GPS/manual sensor calibration</span></li>
            <li><CheckCircle2 size={15} /><span>Real-time 6-model ensemble probability &amp; care directives</span></li>
            <li><CheckCircle2 size={15} /><span>200-dose smart inhaler canister tracker &amp; SOS 112 alert</span></li>
          </ul>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => (isPatient ? navigateTo('patient', 1) : openRolePortal('patient', 'User'))}
          >
            <span>Open Patient Portal</span>
            <ArrowRight size={15} />
          </button>
        </div>

        <div className="role-showcase-card role-card-physician">
          <div className="role-card-badge role-badge-doc">
            <Stethoscope size={14} />
            <span>Physician Surveillance Console</span>
          </div>
          <h3>Cohort Triage, Longitudinal Telemetry &amp; Benchmarks</h3>
          <p>Dedicated clinician cockpit with cohort surveillance and real-time triage analytics for rapid respiratory oversight.</p>
          <ul className="role-checklist">
            <li><CheckCircle2 size={15} /><span>Live patient risk triage stream with model-by-model breakdown</span></li>
            <li><CheckCircle2 size={15} /><span>Sensor telemetry audit logs &amp; elevated-risk alert feed</span></li>
            <li><CheckCircle2 size={15} /><span>6-model + Meta-LR validation accuracy &amp; F1 benchmark matrix</span></li>
          </ul>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => (isPhysician ? navigateTo('physician') : openRolePortal('physician', 'Admin'))}
          >
            <span>Open Physician Console</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </section>

      {/* ==================== 5. INDIA EPIDEMIOLOGICAL CONTEXT + SLIDESHOW ==================== */}
      <section className="epidemiology-split">
        <div
          className="slideshow-stage"
          onMouseEnter={() => setSlidePaused(true)}
          onMouseLeave={() => setSlidePaused(false)}
        >
          <img
            src={SLIDES[slideIdx].src}
            alt={SLIDES[slideIdx].title}
            onClick={() => setLightbox({ open: true, src: SLIDES[slideIdx].src, title: SLIDES[slideIdx].title })}
          />

          <div className="slideshow-bar">
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSlideIdx((prev) => (prev - 1 + SLIDES.length) % SLIDES.length)}
                aria-label="Previous slide"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSlideIdx((prev) => (prev + 1) % SLIDES.length)}
                aria-label="Next slide"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="slideshow-dots">
              {SLIDES.map((s, i) => (
                <button
                  key={s.src}
                  type="button"
                  className={`dot-btn ${i === slideIdx ? 'active' : ''}`}
                  onClick={() => setSlideIdx(i)}
                  aria-label={`View slide ${i + 1}`}
                />
              ))}
            </div>

            <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--ink-secondary)', fontWeight: 600 }}>
              {slideIdx + 1} / {SLIDES.length}
            </span>
          </div>
        </div>

        <div className="epidemiology-body">
          <div>
            <span className="status-badge high" style={{ marginBottom: '0.75rem' }}>Epidemiological Context</span>
            <h2 style={{ fontSize: '1.42rem', marginBottom: '0.65rem' }}>Addressing India&apos;s Urban Asthma Burden</h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', lineHeight: 1.65 }}>
              According to The Lancet Global Health, India accounts for 42.4% of global asthma deaths despite representing 11.1% of global cases. Winter inversion events in northern cities push ambient PM2.5 above 250–450 ug/m3, triggering acute airway inflammation hours before symptoms peak.
            </p>
          </div>

          <div className="epidemiology-stats">
            <div className="epi-stat"><strong>42.4%</strong><span>Global Asthma Deaths in India</span></div>
            <div className="epi-stat"><strong>34.3M+</strong><span>Affected Citizens</span></div>
            <div className="epi-stat"><strong>20–30x</strong><span>Winter Peak vs WHO PM2.5 Limit</span></div>
            <div className="epi-stat"><strong>3,402</strong><span>External Cohort Records Validated</span></div>
          </div>

          <button type="button" className="btn btn-secondary" onClick={() => navigateTo('research')}>
            <span>Explore Dataset &amp; Validation Benchmarks</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </section>

      {/* ==================== 6. FAQ SECTION ==================== */}
      <section className="faq-section">
        <div className="landing-section-head">
          <span className="section-kicker">Clinical &amp; Technical FAQ</span>
          <h2>Common Questions</h2>
          <p>How predictions, entropy safety overrides, account privacy, and atmospheric telemetry work together.</p>
        </div>

        {FAQS.map((item, idx) => {
          const isOpen = openFaq === idx;
          return (
            <div key={item.q} className="faq-item">
              <button
                type="button"
                className="faq-trigger"
                onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                aria-expanded={isOpen}
              >
                <span>{item.q}</span>
                <ChevronDown
                  size={17}
                  style={{
                    transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.2s ease',
                    flexShrink: 0,
                  }}
                />
              </button>
              {isOpen && <div className="faq-answer">{item.a}</div>}
            </div>
          );
        })}
      </section>

      {/* ==================== 7. BOTTOM CAPSTONE CTA BAND ==================== */}
      <section className="cta-banner">
        <div className="cta-banner-copy">
          <div className="cta-kicker">
            <Sparkles size={14} />
            <span>Interactive Capstone Demonstration</span>
          </div>
          <h2>Experience Proactive Asthma Risk Triage Live</h2>
          <p>
            Run a live 6-model stacking assessment, inspect SHAP &amp; ROC analytics, or test our educational Asthma Info Assistant in the corner.
          </p>
        </div>
        <div className="cta-banner-actions">
          <button
            type="button"
            className="btn btn-hero-bright"
            onClick={() => (isPatient ? navigateTo('patient', 1) : openRolePortal('patient', 'User'))}
          >
            <span>Try Risk Assessment</span>
            <ArrowRight size={15} />
          </button>
          <button type="button" className="btn btn-hero-glass" onClick={() => navigateTo('research')}>
            <span>View Research &amp; EDA</span>
          </button>
        </div>
      </section>
    </div>
  );
}
