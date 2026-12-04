import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import {
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { MONITORING_STATIONS, useApp } from '../AppContext';
import { api } from '../api';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

const CLINICAL_PRESETS = {
  baseline: {
    label: 'Moderate Baseline',
    symptomsFreq: 'Frequently (Weekly)',
    nightDiff: 'Occasionally',
    exposure: 'Yes, often',
    triggers: 'Dust, Air pollution (smoke, chemicals etc.)',
    weatherSens: 'Hot and humid weather',
  },
  severe: {
    label: 'Acute Flare-Up',
    symptomsFreq: 'Daily',
    nightDiff: 'Frequently',
    exposure: 'Yes, often',
    triggers: 'Dust, Air pollution (smoke, chemicals etc.)',
    weatherSens: 'Sudden temperature drops',
  },
  controlled: {
    label: 'Well Controlled',
    symptomsFreq: 'Less than once a month',
    nightDiff: 'Never',
    exposure: 'No',
    triggers: 'No specific triggers',
    weatherSens: 'No specific weather-related triggers',
  },
};

const ENV_SCENARIOS = [
  { label: 'Clean Morning', AQI: 35, PM25: 10, NO2: 12, SO2: 6, CO2: 395, Temperature: 22, Humidity: 48 },
  { label: 'Urban Commute', AQI: 135, PM25: 52, NO2: 38, SO2: 18, CO2: 430, Temperature: 28, Humidity: 62 },
  { label: 'Winter Smog Spike', AQI: 285, PM25: 145, NO2: 72, SO2: 46, CO2: 560, Temperature: 16, Humidity: 78 },
];

function RiskGauge({ score, level }) {
  const clamped = Math.max(0, Math.min(1, Number(score || 0)));
  const angle = -90 + clamped * 180;
  const rad = (angle * Math.PI) / 180;
  const cx = 110;
  const cy = 105;
  const r = 78;
  const nx = cx + r * Math.sin(rad);
  const ny = cy - r * Math.cos(rad);
  const strokeColor =
    level === 'High' ? '#b91c1c' : level === 'Medium' ? '#a16207' : '#0d5c55';

  return (
    <svg viewBox="0 0 220 128" style={{ width: '210px', height: '122px', overflow: 'visible' }} aria-label={`Risk gauge ${clamped.toFixed(2)}`}>
      {/* Background arc segments: Low (0-0.35), Medium (0.35-0.65), High (0.65-1.0) */}
      <path d="M 32 105 A 78 78 0 0 1 73.5 36.1" fill="none" stroke="#bbf7d0" strokeWidth="12" strokeLinecap="round" />
      <path d="M 78 33.8 A 78 78 0 0 1 142 33.8" fill="none" stroke="#fde68a" strokeWidth="12" />
      <path d="M 146.5 36.1 A 78 78 0 0 1 188 105" fill="none" stroke="#fecaca" strokeWidth="12" strokeLinecap="round" />

      {/* Active needle */}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={strokeColor} strokeWidth="3.2" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="5.5" fill={strokeColor} />
      <text x={cx} y={cy - 18} textAnchor="middle" className="mono" style={{ fontSize: '24px', fontWeight: 700, fill: '#17191c' }}>
        {clamped.toFixed(2)}
      </text>
      <text x="26" y="122" textAnchor="middle" style={{ fontSize: '10px', fill: '#727782' }}>0.0</text>
      <text x="194" y="122" textAnchor="middle" style={{ fontSize: '10px', fill: '#727782' }}>1.0</text>
    </svg>
  );
}

export default function PatientPortalView() {
  const {
    patientStep,
    setPatientStep,
    navigateTo,
    currentUser,
    isPhysician,
    activeUserId,
    envData,
    setEnvData,
    envLoading,
    syncLiveEnvironment,
    dosesUsed,
    setDosesUsed,
    sensorHistory,
    refreshPatientTelemetry,
    selectedPatientForAssess,
    setSelectedPatientForAssess,
    addToast,
    setSosModalOpen,
    setDoctorSummaryModal,
  } = useApp();

  const [patientName, setPatientName] = useState(
    selectedPatientForAssess || currentUser?.name || currentUser?.full_name || 'Alex Rivera'
  );
  const [symptomsFreq, setSymptomsFreq] = useState('Frequently (Weekly)');
  const [nightDiff, setNightDiff] = useState('Occasionally');
  const [exposure, setExposure] = useState('Yes, often');
  const [triggers, setTriggers] = useState('Dust, Air pollution (smoke, chemicals etc.)');
  const [weatherSens, setWeatherSens] = useState('Hot and humid weather');
  const [hydratedQuiz, setHydratedQuiz] = useState(false);

  const [envInputMode, setEnvInputMode] = useState('live');
  const [predicting, setPredicting] = useState(false);
  const [result, setResult] = useState(null);
  const [cleanAirCompare, setCleanAirCompare] = useState(null);
  const [comparingClean, setComparingClean] = useState(false);
  const [confirmResetCanister, setConfirmResetCanister] = useState(false);

  useEffect(() => {
    if (selectedPatientForAssess) {
      setPatientName(selectedPatientForAssess);
      setSelectedPatientForAssess(null);
    } else if (currentUser?.name || currentUser?.full_name) {
      setPatientName(currentUser.name || currentUser.full_name);
    }
  }, [currentUser, selectedPatientForAssess, setSelectedPatientForAssess]);

  // Hydrate previously saved quiz answers from SQLite QuizResponse table
  useEffect(() => {
    api.getQuizResponses(activeUserId)
      .then((res) => {
        const list = res?.responses || [];
        if (!list.length) return;
        let matched = false;
        // Responses are ordered newest first
        const seen = new Set();
        for (const item of list) {
          const q = (item.question || '').toLowerCase();
          if (q.includes('frequency') && !seen.has('freq')) {
            setSymptomsFreq(item.answer);
            seen.add('freq');
            matched = true;
          } else if (q.includes('night') && !seen.has('night')) {
            setNightDiff(item.answer);
            seen.add('night');
            matched = true;
          } else if (q.includes('exposure') && !seen.has('exp')) {
            setExposure(item.answer);
            seen.add('exp');
            matched = true;
          } else if (q.includes('trigger') && !seen.has('trig')) {
            setTriggers(item.answer);
            seen.add('trig');
            matched = true;
          } else if (q.includes('weather') && !seen.has('wea')) {
            setWeatherSens(item.answer);
            seen.add('wea');
            matched = true;
          }
        }
        setHydratedQuiz(matched);
      })
      .catch(() => {});
  }, [activeUserId]);

  const applyPreset = (key) => {
    const p = CLINICAL_PRESETS[key];
    if (!p) return;
    setSymptomsFreq(p.symptomsFreq);
    setNightDiff(p.nightDiff);
    setExposure(p.exposure);
    setTriggers(p.triggers);
    setWeatherSens(p.weatherSens);
    setHydratedQuiz(false);
    if (key === 'severe') {
      setEnvData((prev) => ({ ...prev, AQI: 215, PM25: 112, NO2: 64, SO2: 42, CO2: 520, Temperature: 31, Humidity: 76, mode: 'manual' }));
    } else if (key === 'controlled') {
      setEnvData((prev) => ({ ...prev, AQI: 38, PM25: 12.5, NO2: 14, SO2: 7, CO2: 395, Temperature: 23, Humidity: 46, mode: 'manual' }));
    }
    addToast(`Loaded "${p.label}" clinical profile.`, 'info');
  };

  const handleStep1Submit = async (e) => {
    e.preventDefault();
    try {
      await api.submitQuiz({
        user_id: activeUserId,
        responses: [
          { question: 'Asthma Symptoms Frequency', answer: symptomsFreq },
          { question: 'Night Breathing Difficulty', answer: nightDiff },
          { question: 'Triggers', answer: triggers },
          { question: 'Poor Air Quality Exposure', answer: exposure },
          { question: 'Weather Sensitivity', answer: weatherSens },
        ],
      });
    } catch {
      // Non-blocking save
    }
    setPatientStep(2);
  };

  const updateManualField = (field, value) => {
    const num = parseFloat(value);
    setEnvData((prev) => ({
      ...prev,
      [field]: Number.isFinite(num) ? num : 0,
      mode: 'manual',
    }));
  };

  const handleSaveManualSensor = async () => {
    try {
      await api.uploadSensorData({
        user_id: activeUserId,
        air_quality: Math.round(envData.AQI),
        pm25: envData.PM25,
        no2_level: envData.NO2,
        so2_level: envData.SO2,
        co2_level: envData.CO2,
        temperature: envData.Temperature,
        humidity: envData.Humidity,
      });
      refreshPatientTelemetry(activeUserId);
      addToast('Environmental sensor reading saved to database.', 'success');
    } catch (err) {
      addToast(`Failed to save reading: ${err.message}`, 'error');
    }
  };

  const handleRunPrediction = async () => {
    setPredicting(true);
    setCleanAirCompare(null);
    try {
      const res = await api.predictRisk({
        patient_name: patientName,
        user_id: activeUserId,
        AQI: envData.AQI,
        'PM2.5': envData.PM25,
        'SO2 level': envData.SO2,
        'NO2 level': envData.NO2,
        'CO2 level': envData.CO2,
        Humidity: envData.Humidity,
        Temperature: envData.Temperature,
        'Asthma Symptoms Frequency': symptomsFreq,
        'Night Breathing Difficulty': nightDiff,
        Triggers: triggers,
        'Poor Air Quality Exposure': exposure,
        'Weather Sensitivity': weatherSens,
      });
      if (res?.success) {
        setResult(res);
        setPatientStep(3);
        refreshPatientTelemetry(activeUserId);
      } else {
        addToast(res?.error || 'Prediction failed', 'error');
      }
    } catch (err) {
      addToast(`Prediction error: ${err.message}`, 'error');
    } finally {
      setPredicting(false);
    }
  };

  const handleCleanAirComparison = async () => {
    setComparingClean(true);
    try {
      const res = await api.predictRisk({
        patient_name: `${patientName} (Clean Air Sim)`,
        user_id: activeUserId,
        AQI: 35,
        'PM2.5': 10.0,
        'SO2 level': 6.0,
        'NO2 level': 12.0,
        'CO2 level': 400.0,
        Humidity: 48.0,
        Temperature: 23.0,
        'Asthma Symptoms Frequency': symptomsFreq,
        'Night Breathing Difficulty': nightDiff,
        Triggers: triggers,
        'Poor Air Quality Exposure': 'No',
        'Weather Sensitivity': weatherSens,
      });
      if (res?.success) {
        setCleanAirCompare(res);
      }
    } catch (err) {
      addToast(`Comparison failed: ${err.message}`, 'error');
    } finally {
      setComparingClean(false);
    }
  };

  const handleLogDose = async () => {
    try {
      const res = await api.logInhalerDose(activeUserId);
      if (res?.success) {
        setDosesUsed(Number(res.total_doses));
        addToast(`Dose logged (${res.total_doses} used of 200).`, 'success');
      }
    } catch (err) {
      addToast(`Could not log dose: ${err.message}`, 'error');
    }
  };

  const handleResetCanister = async () => {
    try {
      const res = await api.resetInhaler(activeUserId);
      if (res?.success) {
        setDosesUsed(0);
        setConfirmResetCanister(false);
        addToast('New 200-dose canister calibrated.', 'success');
      }
    } catch (err) {
      addToast(`Could not reset canister: ${err.message}`, 'error');
    }
  };

  const historyChartData = useMemo(() => {
    const ordered = [...sensorHistory].slice(0, 12).reverse();
    return {
      labels: ordered.map((r) => {
        const ts = r.timestamp || '';
        return ts.includes('T') ? ts.split('T')[1].slice(0, 5) : ts.slice(-8, -3) || `#${r.id}`;
      }),
      datasets: [
        {
          label: 'AQI',
          data: ordered.map((r) => r.air_quality ?? r.AQI ?? 0),
          borderColor: '#0d5c55',
          backgroundColor: 'rgba(13, 92, 85, 0.12)',
          tension: 0.3,
        },
        {
          label: 'PM2.5 (ug/m3)',
          data: ordered.map((r) => r.pm25 ?? r['PM2.5'] ?? 0),
          borderColor: '#9a5822',
          backgroundColor: 'rgba(154, 88, 34, 0.12)',
          tension: 0.3,
        },
      ],
    };
  }, [sensorHistory]);

  const ginaPreviewFlag = symptomsFreq === 'Daily' || nightDiff === 'Frequently';
  const riskBadgeClass = result?.risk_level === 'High' ? 'high' : result?.risk_level === 'Medium' ? 'medium' : 'low';
  const remainingDoses = Math.max(0, 200 - dosesUsed);
  const canisterPct = Math.round((remainingDoses / 200) * 100);

  const modelRows = result?.model_breakdown
    ? [
        { name: 'XGBoost', val: result.model_breakdown.xgboost, color: '#0d5c55' },
        { name: 'LightGBM', val: result.model_breakdown.lightgbm, color: '#147a73' },
        { name: 'Random Forest', val: result.model_breakdown.random_forest, color: '#1d4ed8' },
        { name: 'Gradient Boosting', val: result.model_breakdown.gradient_boosting, color: '#4338ca' },
        { name: 'Extra Trees', val: result.model_breakdown.extra_trees, color: '#6d28d9' },
        { name: 'MLP Neural Net', val: result.model_breakdown.mlp_neural_net, color: '#9a5822' },
        { name: 'Meta-Learner (LogReg)', val: result.model_breakdown.meta_learner_stacking, color: '#17191c', bold: true },
      ]
    : [];

  return (
    <div>
      {isPhysician && (
        <div
          className="card-subtle"
          style={{
            marginBottom: '1.1rem',
            background: 'var(--brand-teal-soft)',
            borderColor: 'var(--brand-teal-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            fontSize: '0.82rem',
          }}
        >
          <span>
            <strong>Clinician Triage Mode:</strong> Evaluating patient <strong>{patientName}</strong> on behalf of {currentUser?.name}.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigateTo('physician')}>
            Return to Physician Console
          </button>
        </div>
      )}

      <div className="section-header">
        <div>
          <h2>{isPhysician ? 'Clinician-Assisted Patient Assessment' : 'My Respiratory Assessment & Care Plan'}</h2>
          <p>Three-step GINA screening, atmospheric telemetry ingestion, and ensemble risk stratification.</p>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDoctorSummaryModal({ open: true, patient: { patient_name: patientName, user_id: activeUserId, score: result?.risk_score, risk_level: result?.risk_level, aqi: envData.AQI } })}
        >
          <FileText size={14} />
          <span>Consultation Summary</span>
        </button>
      </div>

      {/* Stepper */}
      <div className="stepper">
        {[
          { num: 1, title: 'Clinical Screening', sub: 'GINA intake criteria' },
          { num: 2, title: 'Environmental Telemetry', sub: 'CAMS GPS or manual' },
          { num: 3, title: 'Risk & Care Plan', sub: 'Ensemble + Inhaler loop' },
        ].map((s) => {
          const isActive = patientStep === s.num;
          const isCompleted = patientStep > s.num;
          return (
            <button
              key={s.num}
              type="button"
              className={`step-btn ${isActive ? 'active' : ''} ${isCompleted ? 'completed' : ''}`}
              onClick={() => setPatientStep(s.num)}
            >
              <span className="step-num">{isCompleted ? <Check size={14} /> : s.num}</span>
              <span>
                <span className="step-label">{s.title}</span>
                <span className="step-sub">{s.sub}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* STEP 1 */}
      {patientStep === 1 && (
        <div className="card">
          <div className="section-header" style={{ marginBottom: '1.1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.12rem' }}>Step 1: Standardized GINA Screening</h3>
              <p>
                {hydratedQuiz
                  ? `Loaded saved screening answers for User #${activeUserId}. Edit any field or apply a clinical preset.`
                  : 'Responses are persisted to the patient clinical database before inference.'}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {Object.entries(CLINICAL_PRESETS).map(([key, p]) => (
                <button key={key} type="button" className="btn btn-secondary btn-sm" onClick={() => applyPreset(key)}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {ginaPreviewFlag && (
            <div className="card-subtle" style={{ marginBottom: '1.1rem', background: 'var(--status-high-bg)', borderColor: 'var(--status-high-border)', fontSize: '0.81rem', color: '#7f1d1d' }}>
              <strong>Clinical Safety Preview:</strong> Daily symptoms or frequent nocturnal dyspnea trigger deterministic GINA Step-5 high-risk escalation regardless of outdoor AQI.
            </div>
          )}

          <form onSubmit={handleStep1Submit}>
            <div className="field-grid" style={{ marginBottom: '1.35rem' }}>
              <div className="field">
                <label className="field-label">Patient Name</label>
                <input type="text" className="input" value={patientName} onChange={(e) => setPatientName(e.target.value)} required />
              </div>

              <div className="field">
                <label className="field-label">Asthma Symptoms Frequency</label>
                <select className="select" value={symptomsFreq} onChange={(e) => setSymptomsFreq(e.target.value)}>
                  <option value="Daily">Daily (Severe uncontrolled)</option>
                  <option value="Frequently (Weekly)">Frequently / Weekly (Partly controlled)</option>
                  <option value="1-2 times a month">1-2 times a month (Mild intermittent)</option>
                  <option value="Less than once a month">Less than once a month (Well controlled)</option>
                </select>
              </div>

              <div className="field">
                <label className="field-label">Nocturnal Dyspnea / Night Waking</label>
                <select className="select" value={nightDiff} onChange={(e) => setNightDiff(e.target.value)}>
                  <option value="Frequently">Frequently (Multiple times per week)</option>
                  <option value="Occasionally">Occasionally (1-2 times per month)</option>
                  <option value="Rarely">Rarely</option>
                  <option value="Never">Never</option>
                </select>
              </div>

              <div className="field">
                <label className="field-label">Poor Air Quality Exposure</label>
                <select className="select" value={exposure} onChange={(e) => setExposure(e.target.value)}>
                  <option value="Yes, often">Yes, frequent urban or traffic exposure</option>
                  <option value="Occasionally">Occasionally</option>
                  <option value="No">No, mostly clean indoor environments</option>
                </select>
              </div>

              <div className="field">
                <label className="field-label">Identified Environmental Triggers</label>
                <select className="select" value={triggers} onChange={(e) => setTriggers(e.target.value)}>
                  <option value="Dust, Air pollution (smoke, chemicals etc.)">Dust, smoke & chemical emissions</option>
                  <option value="Pollen, Seasonal Allergens">Pollen & seasonal allergens</option>
                  <option value="Cold Air, Exercise">Cold air & strenuous exertion</option>
                  <option value="No specific triggers">No specific triggers identified</option>
                </select>
              </div>

              <div className="field">
                <label className="field-label">Weather & Meteorological Sensitivity</label>
                <select className="select" value={weatherSens} onChange={(e) => setWeatherSens(e.target.value)}>
                  <option value="Hot and humid weather">Hot and humid weather</option>
                  <option value="Sudden temperature drops">Sudden temperature drops / Cold air</option>
                  <option value="High humidity and rain">High humidity and heavy rainfall</option>
                  <option value="No specific weather-related triggers">No weather sensitivity</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary">
                <span>Continue to Environmental Telemetry</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* STEP 2 */}
      {patientStep === 2 && (
        <div className="card">
          <div className="section-header" style={{ marginBottom: '1.1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.12rem' }}>Step 2: Environmental Telemetry Ingestion</h3>
              <p>Sync live Open-Meteo satellite telemetry or adjust manual simulation sliders.</p>
            </div>

            <div className="primary-nav">
              <button type="button" className={`nav-tab ${envInputMode === 'live' ? 'active' : ''}`} onClick={() => setEnvInputMode('live')}>
                <MapPin size={14} /><span>Live Station / GPS</span>
              </button>
              <button type="button" className={`nav-tab ${envInputMode === 'manual' ? 'active' : ''}`} onClick={() => setEnvInputMode('manual')}>
                <Sliders size={14} /><span>Manual Simulation</span>
              </button>
            </div>
          </div>

          {envInputMode === 'live' ? (
            <div className="card-subtle" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.2rem' }}>
              <div>
                <strong style={{ fontSize: '0.87rem', display: 'block' }}>
                  Active Feed: {envData.stationLabel} ({envData.isFallback ? 'Simulated Fallback' : 'Live Open-Meteo CAMS'})
                </strong>
                <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)' }}>
                  Coords: {envData.lat.toFixed(4)}, {envData.lon.toFixed(4)}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <select
                  className="select"
                  style={{ width: 'auto', padding: '0.42rem 0.72rem' }}
                  value={envData.stationId === 'gps' ? 'gps' : MONITORING_STATIONS.find((s) => s.id === envData.stationId || s.label === envData.stationLabel)?.id || 'delhi'}
                  onChange={(e) => {
                    if (e.target.value === 'gps') {
                      syncLiveEnvironment({ useGps: true });
                      return;
                    }
                    const st = MONITORING_STATIONS.find((s) => s.id === e.target.value);
                    if (st) syncLiveEnvironment({ stationId: st.id, lat: st.lat, lon: st.lon, stationLabel: st.label });
                  }}
                >
                  {envData.stationId === 'gps' && <option value="gps">{envData.stationLabel}</option>}
                  {MONITORING_STATIONS.map((st) => (
                    <option key={st.id} value={st.id}>{st.label}</option>
                  ))}
                </select>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => syncLiveEnvironment({ useGps: true })} disabled={envLoading}>
                  <RefreshCw size={14} /><span>{envLoading ? 'Syncing...' : 'Sync Browser GPS'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="card-subtle" style={{ marginBottom: '1.2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.85rem' }}>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {ENV_SCENARIOS.map((sc) => (
                    <button
                      key={sc.label}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEnvData((prev) => ({ ...prev, ...sc, stationLabel: sc.label, mode: 'manual' }))}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleSaveManualSensor}>
                  Save Reading to DB
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.8rem' }}>
                {[
                  { label: 'AQI Index', field: 'AQI', min: 0, max: 500, step: 1 },
                  { label: 'PM2.5 (ug/m3)', field: 'PM25', min: 0, max: 350, step: 0.5 },
                  { label: 'NO2 (ug/m3)', field: 'NO2', min: 0, max: 200, step: 0.5 },
                  { label: 'SO2 (ug/m3)', field: 'SO2', min: 0, max: 150, step: 0.5 },
                  { label: 'CO2 (ppm)', field: 'CO2', min: 350, max: 1500, step: 5 },
                  { label: 'Temp (°C)', field: 'Temperature', min: -10, max: 50, step: 0.5 },
                  { label: 'Humidity (%)', field: 'Humidity', min: 0, max: 100, step: 1 },
                ].map((ctl) => (
                  <div key={ctl.field} className="field">
                    <label className="field-label">
                      <span>{ctl.label}</span>
                      <span className="mono">{Number(envData[ctl.field]).toFixed(ctl.step < 1 ? 1 : 0)}</span>
                    </label>
                    <input
                      type="range"
                      className="range-slider"
                      min={ctl.min}
                      max={ctl.max}
                      step={ctl.step}
                      value={envData[ctl.field]}
                      onChange={(e) => updateManualField(ctl.field, e.target.value)}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="dials-grid">
            <div className="dial-card"><div className="dial-title">US AQI</div><div className="dial-number">{Math.round(envData.AQI)}</div><div className="dial-unit">Air Quality Index</div></div>
            <div className="dial-card"><div className="dial-title">PM2.5</div><div className="dial-number">{envData.PM25.toFixed(1)}</div><div className="dial-unit">ug/m3</div></div>
            <div className="dial-card"><div className="dial-title">Nitrogen Dioxide</div><div className="dial-number">{envData.NO2.toFixed(1)}</div><div className="dial-unit">ug/m3</div></div>
            <div className="dial-card"><div className="dial-title">Sulphur Dioxide</div><div className="dial-number">{envData.SO2.toFixed(1)}</div><div className="dial-unit">ug/m3</div></div>
            <div className="dial-card"><div className="dial-title">Temperature</div><div className="dial-number">{envData.Temperature.toFixed(1)}</div><div className="dial-unit">°C</div></div>
            <div className="dial-card"><div className="dial-title">Humidity</div><div className="dial-number">{envData.Humidity.toFixed(1)}</div><div className="dial-unit">% Relative</div></div>
            <div className="dial-card"><div className="dial-title">Carbon Dioxide</div><div className="dial-number">{envData.CO2.toFixed(0)}</div><div className="dial-unit">ppm</div></div>
            <div className="dial-card">
              <div className="dial-title">Sync Mode</div>
              <div className="dial-number" style={{ fontSize: '1rem', color: 'var(--brand-teal)', marginTop: '0.4rem' }}>
                {envData.mode === 'manual' ? 'MANUAL SIM' : envData.isFallback ? 'FALLBACK' : 'LIVE CAMS'}
              </div>
              <div className="dial-unit">{sensorHistory.length} DB readings</div>
            </div>
          </div>

          {sensorHistory.length > 1 && (
            <div className="card-subtle" style={{ marginBottom: '1.25rem', background: '#ffffff' }}>
              <h4 style={{ fontSize: '0.88rem', marginBottom: '0.7rem' }}>Recent Patient Sensor Trend (SQLite SensorData)</h4>
              <div style={{ height: '190px' }}>
                <Line data={historyChartData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }} />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setPatientStep(1)}>
              <ArrowLeft size={15} /><span>Back to Screening</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={handleRunPrediction} disabled={predicting}>
              <span>{predicting ? 'Running 6-Model Inference...' : 'Run Risk Assessment'}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3 */}
      {patientStep === 3 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {!result ? (
            <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
              <p style={{ color: 'var(--ink-secondary)', marginBottom: '1rem' }}>
                No assessment run in this session yet. Complete steps 1 and 2 to generate a calibrated risk prediction.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => setPatientStep(1)}>Start Step 1 Screening</button>
            </div>
          ) : (
            <div className="card">
              <div className="section-header" style={{ marginBottom: '1.1rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.18rem' }}>Step 3: Risk Stratification & Care Plan</h3>
                  <p>{result.model_architecture}</p>
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleCleanAirComparison} disabled={comparingClean}>
                    {comparingClean ? 'Simulating...' : 'Compare Clean Air (AQI 35)'}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPatientStep(1)}>
                    <RotateCcw size={14} /><span>New Assessment</span>
                  </button>
                </div>
              </div>

              {result.heuristic_override && (
                <div className="card-subtle" style={{ marginBottom: '1.15rem', background: 'var(--status-high-bg)', borderColor: 'var(--status-high-border)', display: 'flex', gap: '0.65rem', alignItems: 'flex-start' }}>
                  <AlertTriangle size={18} color="var(--status-high)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong style={{ fontSize: '0.85rem', color: 'var(--status-high)', display: 'block' }}>GINA Clinical Safety Guardrail Engaged</strong>
                    <span style={{ fontSize: '0.8rem', color: '#7f1d1d' }}>
                      Reported severe symptoms or elevated prediction entropy triggered deterministic escalation to prevent false-negative under-triage.
                    </span>
                  </div>
                </div>
              )}

              {cleanAirCompare && (
                <div className="card-subtle" style={{ marginBottom: '1.15rem', background: 'var(--brand-teal-soft)', borderColor: 'var(--brand-teal-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div style={{ fontSize: '0.83rem' }}>
                    <strong>What-If Clean Indoor Air (AQI 35, PM2.5 10 ug/m3):</strong> Risk shifts from{' '}
                    <span className="mono">{Number(result.risk_score).toFixed(2)}</span> to{' '}
                    <span className="mono" style={{ fontWeight: 700 }}>{Number(cleanAirCompare.risk_score).toFixed(2)}</span> ({cleanAirCompare.risk_level})
                  </div>
                  <span className="mono status-badge neutral">
                    Delta {(cleanAirCompare.risk_score - result.risk_score).toFixed(2)}
                  </span>
                </div>
              )}

              <div className="results-grid">
                <div className="score-panel">
                  <span className={`status-badge ${riskBadgeClass}`} style={{ marginBottom: '0.5rem' }}>{result.risk_level} Risk</span>
                  <RiskGauge score={result.risk_score} level={result.risk_level} />
                  <div style={{ fontWeight: 700, fontSize: '0.96rem', marginTop: '0.25rem' }}>{result.patient_name}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginBottom: '0.75rem' }}>Calibrated Multimodal Probability</div>
                  <div className="mono" style={{ fontSize: '0.77rem', color: 'var(--ink-secondary)', display: 'flex', gap: '0.75rem' }}>
                    <span>Conf: {Math.round((result.confidence || 0) * 100)}%</span>
                    <span>•</span>
                    <span>Entropy H(P): {Number(result.uncertainty_entropy || 0).toFixed(2)}</span>
                  </div>
                </div>

                <div className="card-subtle" style={{ background: '#ffffff' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <h4 style={{ fontSize: '0.91rem' }}>6-Model Stacking Breakdown</h4>
                    <span className="status-badge neutral">{result.meta_learner}</span>
                  </div>
                  {modelRows.map((m) => {
                    const val = Number(m.val || 0);
                    return (
                      <div key={m.name} className="model-bar-row">
                        <div className="model-bar-head">
                          <span style={{ fontWeight: m.bold ? 700 : 500 }}>{m.name}</span>
                          <span className="mono" style={{ fontWeight: 600 }}>{val.toFixed(2)}</span>
                        </div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(5, val * 100))}%`, background: m.color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {Array.isArray(result.factors) && result.factors.length > 0 && (
                <div style={{ marginBottom: '1.2rem' }}>
                  <h4 style={{ fontSize: '0.91rem', marginBottom: '0.6rem' }}>Primary Contributing Signals</h4>
                  <div className="dials-grid" style={{ marginBottom: 0 }}>
                    {result.factors.map((f) => (
                      <div key={f.factor} className="dial-card">
                        <div className="dial-title">{f.factor}</div>
                        <div className="dial-number" style={{ fontSize: '1.12rem' }}>{f.value}</div>
                        <div className="dial-unit mono">Weight: {f.impact}%</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 style={{ fontSize: '0.91rem', marginBottom: '0.6rem' }}>Actionable Care Protocol</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {(result.recommendations || []).map((rec, i) => (
                    <div
                      key={i}
                      className="card-subtle"
                      style={{
                        borderLeft: `3px solid ${result.risk_level === 'High' ? 'var(--status-high)' : 'var(--brand-teal)'}`,
                        padding: '0.72rem 0.95rem',
                        fontSize: '0.84rem',
                      }}
                    >
                      {rec}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Smart Inhaler Tracker + Emergency SOS */}
          <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 0.75fr', gap: '1rem' }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                <div>
                  <h4 style={{ fontSize: '0.95rem' }}>Smart Inhaler Canister Tracker</h4>
                  <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>Persisted in SQLite for User #{activeUserId}</span>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleLogDose}>
                    <Plus size={14} /><span>Log Dose</span>
                  </button>
                  {!confirmResetCanister ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmResetCanister(true)}>
                      <RotateCcw size={13} /><span>New Canister</span>
                    </button>
                  ) : (
                    <>
                      <button type="button" className="btn btn-danger btn-sm" onClick={handleResetCanister}>Confirm 200 Reset</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmResetCanister(false)}>Cancel</button>
                    </>
                  )}
                </div>
              </div>

              <div className="progress-track" style={{ height: '10px', marginBottom: '0.6rem' }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${canisterPct}%`,
                    background: canisterPct < 20 ? 'var(--status-high)' : canisterPct < 40 ? 'var(--status-med)' : 'var(--brand-teal)',
                  }}
                />
              </div>

              <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.77rem', color: 'var(--ink-secondary)' }}>
                <span>Used: {dosesUsed} doses</span>
                <span>Remaining: {remainingDoses} / 200 ({canisterPct}%)</span>
              </div>

              {remainingDoses <= 20 && (
                <div style={{ marginTop: '0.65rem', fontSize: '0.78rem', color: 'var(--status-high)', fontWeight: 600 }}>
                  Low canister reserve ({remainingDoses} doses left) — schedule prescription refill.
                </div>
              )}
            </div>

            <div className="card" style={{ background: 'var(--status-high-bg)', borderColor: 'var(--status-high-border)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.75rem' }}>
              <div>
                <h4 style={{ fontSize: '0.95rem', color: 'var(--status-high)' }}>Acute Distress Dispatch</h4>
                <p style={{ fontSize: '0.78rem', color: '#7f1d1d', marginTop: '0.25rem' }}>
                  Immediate GINA Red Zone protocol, emergency contact logging, and 112/108 dialing.
                </p>
              </div>
              <button type="button" className="btn btn-danger" onClick={() => setSosModalOpen(true)}>
                <ShieldAlert size={15} /><span>Open SOS Dispatch</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
