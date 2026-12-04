import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  MapPin,
  RefreshCw,
  Satellite,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { MONITORING_STATIONS, useApp } from '../AppContext';
import { LungsIcon } from '../components/Layout';
import { api } from '../api';

const SLIDES = [
  { src: 'web_ui/assets/slideshow/slide_1.png', title: 'Asthma Impact and Early Detection Dashboard' },
  { src: 'web_ui/assets/slideshow/slide_2.png', title: 'Indian Urban PM2.5 Trends' },
  { src: 'web_ui/assets/slideshow/slide_3.png', title: "India's Rising Asthma Burden" },
  { src: 'web_ui/assets/slideshow/slide_4.png', title: 'Urban Asthma Risk: Pollutant Insights' },
  { src: 'web_ui/assets/slideshow/slide_5.png', title: 'Winter Air Pollution and Asthma Risk' },
];

const FAQS = [
  {
    q: 'How does HridyaVayu predict asthma exacerbation risk?',
    a: 'The backend fuses 7 live atmospheric variables from Open-Meteo European CAMS (AQI, PM2.5, NO2, SO2, CO2, temperature, humidity) with 5 standardized GINA screening inputs and 15 engineered interaction features. A 6-model stacking ensemble (XGBoost, LightGBM, Random Forest, Gradient Boosting, Extra Trees, MLP) blended by a Logistic Regression meta-learner produces calibrated probabilities.',
  },
  {
    q: 'What is Shannon entropy-gated clinical safety?',
    a: 'When model prediction entropy H(P) >= 1.0 or when acute clinical red flags are reported (daily symptoms or frequent nocturnal breathlessness), deterministic GINA Step-5 safety guardrails enforce an upgrade-only safety override so high-risk patients are never under-triaged.',
  },
  {
    q: 'Does HridyaVayu diagnose asthma or alter prescriptions?',
    a: 'No. It is an assistive clinical decision support and environmental risk-planning tool. Medication regimens must always follow your physician-prescribed Asthma Action Plan. For emergencies, dial 112 or 108.',
  },
  {
    q: 'How does the smart inhaler canister tracker work?',
    a: 'Each logged actuation is persisted in SQLite per patient profile against a standard 200-dose metered-dose canister capacity. You can log doses as you take them or recalibrate when starting a new canister.',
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

  return (
    <div>
      {/* Hero Split */}
      <section className="hero-panel">
        <div>
          <div className="hero-eyebrow">
            <Activity size={15} />
            <span>Asthma Exacerbation Risk Stratification</span>
          </div>

          <h1 className="hero-headline">
            Proactive respiratory triage <span>before airway constriction begins.</span>
          </h1>

          <p className="hero-copy">
            HridyaVayu correlates live satellite atmospheric telemetry with standardized GINA screening criteria using a 6-model stacking ensemble and deterministic clinical safety guardrails.
          </p>

          <div className="hero-actions">
            {isPhysician ? (
              <>
                <button type="button" className="btn btn-primary" onClick={() => navigateTo('physician')}>
                  <Stethoscope size={15} />
                  <span>Open Physician Console</span>
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => navigateTo('patient', 1)}>
                  <span>Assess a Patient</span>
                  <ArrowRight size={15} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => (isPatient ? navigateTo('patient', 1) : openRolePortal('patient', 'User'))}
                >
                  <span>{isPatient ? 'Start My Assessment' : 'Patient Portal'}</span>
                  <ArrowRight size={16} />
                </button>

                {isPatient ? (
                  <button type="button" className="btn btn-secondary" onClick={() => setProfileModalOpen(true)}>
                    <span>My Clinical Profile</span>
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary" onClick={() => openRolePortal('physician', 'Admin')}>
                    <Stethoscope size={15} />
                    <span>Physician Console</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => syncLiveEnvironment({ useGps: true })}
              disabled={envLoading}
            >
              <RefreshCw size={15} />
              <span>{envLoading ? 'Syncing GPS...' : 'Sync My GPS'}</span>
            </button>
          </div>

          {isPatient && (
            <div
              className="card-subtle"
              style={{
                padding: '0.68rem 0.95rem',
                marginBottom: '1.15rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap',
                fontSize: '0.8rem',
              }}
            >
              <span>
                Signed in as <strong>{currentUser?.name}</strong> • Canister:{' '}
                <strong className="mono">{Math.max(0, 200 - dosesUsed)}/200</strong> left • Alerts:{' '}
                <strong className="mono">{userAlerts.length}</strong>
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigateTo('patient', 3)}>
                Inhaler & Alerts
              </button>
            </div>
          )}

          {liveStats.latest && (
            <div
              className="card-subtle"
              style={{
                padding: '0.62rem 0.9rem',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap',
                fontSize: '0.8rem',
              }}
            >
              <span>
                Latest assessment: <strong>{liveStats.latest.patient_name}</strong>{' '}
                <span className="mono">({Number(liveStats.latest.score || 0).toFixed(2)})</span>
              </span>
              <span className={`status-badge ${liveStats.latest.risk_level === 'High' ? 'high' : liveStats.latest.risk_level === 'Medium' ? 'medium' : 'low'}`}>
                {liveStats.latest.risk_level} Risk
              </span>
            </div>
          )}

          <div className="hero-meta-strip">
            <div className="hero-meta-item">
              <strong>{liveStats.total !== null ? liveStats.total : '—'}</strong>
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
          </div>
        </div>

        {/* Live Dynamic Atmospheric Station Panel */}
        <div className="station-card">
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

          <div className="station-visual">
            <img src="web_ui/assets/connected_care_nebulizer_showcase.png" alt="Connected respiratory care monitoring device" />
          </div>

          <div className="station-metrics-row">
            <div className="station-metric">
              <div className="station-metric-label">US AQI</div>
              <div className="station-metric-val">{Math.round(envData.AQI)}</div>
            </div>
            <div className="station-metric">
              <div className="station-metric-label">PM2.5</div>
              <div className="station-metric-val">
                {envData.PM25.toFixed(1)} <span style={{ fontSize: '0.68rem', fontWeight: 400 }}>ug/m3</span>
              </div>
            </div>
            <div className="station-metric">
              <div className="station-metric-label">Temp / RH</div>
              <div className="station-metric-val">
                {Math.round(envData.Temperature)}°C / {Math.round(envData.Humidity)}%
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
              onClick={() => navigateTo('patient', 2)}
            >
              <span>Inspect 7 sensors</span>
              <ArrowRight size={12} />
            </button>
          </div>
        </div>

        {/* Full-Width India Night Satellite + Live 6-City Comparison Band */}
        {cityCompare.length > 0 && (
          <div className="hero-compare-band">
            <div className="india-space-map">
              <img
                src="web_ui/assets/india_night_space_map.jpg"
                alt="India night city lights seen from outer space"
              />
              <div className="space-map-overlay">
                <span className="space-map-tag">India Air Shed • Night Satellite View</span>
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
                          {Math.round(c.temp)}°C • PM2.5 {c.pm25.toFixed(0)} ug/m3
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

      {/* 4 Architecture Pillars */}
      <section className="pillars-grid">
        <div className="pillar-box">
          <div className="pillar-icon-wrap"><Layers size={18} /></div>
          <h3>6-Model Stacking</h3>
          <p>XGBoost, LightGBM, Random Forest, Gradient Boosting, Extra Trees, and MLP blended by Logistic Regression.</p>
        </div>
        <div className="pillar-box">
          <div className="pillar-icon-wrap"><Satellite size={18} /></div>
          <h3>Live Satellite Feed</h3>
          <p>Continuous Open-Meteo CAMS readings for AQI, PM2.5, NO2, SO2, temperature, and humidity.</p>
        </div>
        <div className="pillar-box">
          <div className="pillar-icon-wrap"><ShieldCheck size={18} /></div>
          <h3>Entropy Safety Rails</h3>
          <p>Shannon entropy gating combined with GINA Step-5 rules prevents dangerous false negatives.</p>
        </div>
        <div className="pillar-box">
          <div className="pillar-icon-wrap"><LungsIcon size={18} /></div>
          <h3>Inhaler & SOS Loop</h3>
          <p>SQLite-backed 200-dose canister tracking, alert logs, and rapid emergency distress dispatch.</p>
        </div>
      </section>

      {/* India Epidemiological Context + Interactive Slideshow */}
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
            <h2 style={{ fontSize: '1.35rem', marginBottom: '0.65rem' }}>Addressing India&apos;s Urban Asthma Burden</h2>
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
            <span>Explore Dataset & Validation Benchmarks</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="faq-section">
        <div className="section-header" style={{ textAlign: 'center', display: 'block' }}>
          <h2>Clinical & Technical Questions</h2>
          <p>How predictions, safety overrides, and environmental telemetry work together.</p>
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
    </div>
  );
}
