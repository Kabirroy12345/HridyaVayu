import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpDown,
  ClipboardCheck,
  Download,
  FileText,
  Lock,
  Play,
  RefreshCw,
  Save,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { useApp } from '../AppContext';
import { api } from '../api';

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

export default function PhysicianConsoleView() {
  const { navigateTo, isPhysician, setAuthModal, setSelectedPatientForAssess, setDoctorSummaryModal, addToast } = useApp();

  const [overview, setOverview] = useState(null);
  const [riskStats, setRiskStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [autoPoll, setAutoPoll] = useState(false);

  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState({ key: 'id', dir: 'desc' });
  const [advisoryText, setAdvisoryText] = useState('');
  const [localAlerts, setLocalAlerts] = useState([]);
  const [runningAutoId, setRunningAutoId] = useState(null);

  // Clinician Quick Prescribe / GINA Directive
  const [prescribeTarget, setPrescribeTarget] = useState('Alex Rivera');
  const [prescribeStep, setPrescribeStep] = useState('Step 3');
  const [prescribeNote, setPrescribeNote] = useState('');

  // Patient Profile Inspector state
  const [inspectUserId, setInspectUserId] = useState(1);
  const [inspectedUser, setInspectedUser] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const fetchOverview = useCallback(async (silent = false) => {
    if (!isPhysician) return;
    if (!silent) setLoading(true);
    try {
      const [ov, st] = await Promise.all([
        api.getAdminOverview(),
        api.getRiskStats().catch(() => null),
      ]);
      if (ov?.success) setOverview(ov);
      if (st?.success) setRiskStats(st);
    } catch (err) {
      if (!silent) addToast(`Failed to load console telemetry: ${err.message}`, 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [addToast, isPhysician]);

  useEffect(() => {
    if (isPhysician) fetchOverview();
  }, [fetchOverview, isPhysician]);

  useEffect(() => {
    if (!autoPoll || !isPhysician) return undefined;
    const id = setInterval(() => fetchOverview(true), 30000);
    return () => clearInterval(id);
  }, [autoPoll, fetchOverview, isPhysician]);

  useEffect(() => {
    if (!isPhysician) return;
    api.getUserProfile(inspectUserId)
      .then((res) => {
        if (res?.success && res.user) setInspectedUser(res.user);
      })
      .catch(() => setInspectedUser(null));
  }, [inspectUserId, isPhysician]);

  if (!isPhysician) {
    return (
      <div className="card" style={{ maxWidth: '560px', margin: '2rem auto', textAlign: 'center', padding: '2.25rem' }}>
        <div style={{ width: '46px', height: '46px', borderRadius: '12px', background: 'var(--brand-teal-soft)', color: 'var(--brand-teal)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
          <Lock size={22} />
        </div>
        <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>Clinician Authorization Required</h2>
        <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', marginBottom: '1.35rem', lineHeight: 1.6 }}>
          The Physician Surveillance Console, cohort patient records, and GINA directive tools are restricted to authenticated physician accounts.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setAuthModal({ open: true, mode: 'login', role: 'Admin', redirectView: 'physician' })}
          >
            Sign In as Physician
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigateTo('overview')}>
            Back to Overview
          </button>
        </div>
      </div>
    );
  }

  const predictions = overview?.recent_predictions || [];
  const sensors = overview?.recent_sensors || [];
  const dbAlerts = overview?.recent_alerts || [];
  const allAlerts = [...localAlerts, ...dbAlerts];
  const stats = overview?.stats || { total_users: 0, total_sensors: 0, total_predictions: 0, high_risk_alerts: 0, avg_risk: 0 };
  const models = overview?.review1_models || {};

  const filteredPredictions = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = predictions.filter((r) => {
      const matchesSearch =
        !q ||
        (r.patient_name || '').toLowerCase().includes(q) ||
        String(r.id).includes(q) ||
        (r.risk_level || '').toLowerCase().includes(q);
      const matchesRisk = riskFilter === 'ALL' || r.risk_level === riskFilter;
      return matchesSearch && matchesRisk;
    });

    return [...list].sort((a, b) => {
      const va = a[sortBy.key] ?? 0;
      const vb = b[sortBy.key] ?? 0;
      if (va < vb) return sortBy.dir === 'asc' ? -1 : 1;
      if (va > vb) return sortBy.dir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [predictions, search, riskFilter, sortBy]);

  const cohortChartData = useMemo(() => {
    const slice = [...predictions].slice(0, 8).reverse();
    return {
      labels: slice.map((r) => (r.patient_name || `#${r.id}`).split(' ')[0]),
      datasets: [
        {
          label: 'Ensemble Score (%)',
          data: slice.map((r) => Math.round(Number(r.score || 0) * 100)),
          backgroundColor: '#0d5c55',
          borderRadius: 4,
        },
        {
          label: 'Ambient AQI',
          data: slice.map((r) => Math.round(Number(r.aqi || 0))),
          backgroundColor: '#9a5822',
          borderRadius: 4,
        },
      ],
    };
  }, [predictions]);

  const toggleSort = (key) => {
    setSortBy((prev) => ({ key, dir: prev.key === key && prev.dir === 'desc' ? 'asc' : 'desc' }));
  };

  const handleAssessPatient = (row) => {
    setSelectedPatientForAssess(row.patient_name || `Patient #${row.id}`);
    navigateTo('patient', 1);
  };

  const handleAutoRun = async (row) => {
    const uid = row.user_id || inspectUserId || 1;
    setRunningAutoId(row.id);
    try {
      const res = await api.runAutoAssessment(uid);
      if (res?.success) {
        addToast(`DB Inference for ${res.patient_name}: ${res.risk_level} (${Number(res.risk_score).toFixed(2)})`, 'success');
        fetchOverview();
        return;
      }
      throw new Error(res?.error || 'Auto-assessment unavailable');
    } catch {
      // Fallback: synthesize from stored SensorData + QuizResponse via /predict
      try {
        const [sensorRes, quizRes] = await Promise.all([
          api.getUserSensorHistory(uid).catch(() => null),
          api.getQuizResponses(uid).catch(() => null),
        ]);
        const latest = sensorRes?.latest;
        const quizList = quizRes?.responses || [];
        let freq = 'Frequently (Weekly)';
        let night = 'Occasionally';
        let triggers = 'Dust, Air pollution';
        let exposure = 'Yes, often';
        let weather = 'Hot and humid weather';
        for (const q of quizList) {
          const t = (q.question || '').toLowerCase();
          if (t.includes('frequency')) freq = q.answer;
          else if (t.includes('night')) night = q.answer;
          else if (t.includes('trigger')) triggers = q.answer;
          else if (t.includes('exposure')) exposure = q.answer;
          else if (t.includes('weather')) weather = q.answer;
        }
        const pred = await api.predictRisk({
          patient_name: row.patient_name || `User #${uid}`,
          user_id: uid,
          AQI: latest?.air_quality ?? row.aqi ?? 125,
          'PM2.5': latest?.pm25 ?? 48.5,
          'SO2 level': latest?.so2_level ?? 18.0,
          'NO2 level': latest?.no2_level ?? 32.0,
          'CO2 level': latest?.co2_level ?? 415.0,
          Humidity: latest?.humidity ?? 62.0,
          Temperature: latest?.temperature ?? 27.5,
          'Asthma Symptoms Frequency': freq,
          'Night Breathing Difficulty': night,
          Triggers: triggers,
          'Poor Air Quality Exposure': exposure,
          'Weather Sensitivity': weather,
        });
        if (pred?.success) {
          addToast(`Synced inference for ${pred.patient_name}: ${pred.risk_level} (${Number(pred.risk_score).toFixed(2)})`, 'success');
          fetchOverview();
        }
      } catch (err2) {
        addToast(`Auto-assessment failed: ${err2.message}`, 'error');
      }
    } finally {
      setRunningAutoId(null);
    }
  };

  const handleExportCsv = () => {
    const header = ['id', 'timestamp', 'patient_name', 'risk_level', 'score', 'baseline_score', 'rf_score', 'gb_score', 'aqi'];
    const rows = filteredPredictions.map((r) =>
      header.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hridyavayu_cohort_triage_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast(`Exported ${filteredPredictions.length} triage rows as CSV.`, 'success');
  };

  const handleSaveInspectedProfile = async (e) => {
    e.preventDefault();
    if (!inspectedUser) return;
    setSavingProfile(true);
    try {
      const res = await api.saveUserProfile({
        user_id: inspectedUser.id,
        name: inspectedUser.name,
        age: Number(inspectedUser.age) || 30,
        gender: inspectedUser.gender,
        phone_no: inspectedUser.phone_no,
        medical_history: inspectedUser.medical_history,
        emergency_contact_name: inspectedUser.emergency_contact_name,
        emergency_contact_phone: inspectedUser.emergency_contact_phone,
      });
      if (res?.success) {
        setInspectedUser(res.user);
        addToast(`Updated profile for ${res.user.name}.`, 'success');
      }
    } catch (err) {
      addToast(`Profile update failed: ${err.message}`, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleBroadcastAdvisory = (e) => {
    e.preventDefault();
    if (!advisoryText.trim()) return;
    setLocalAlerts((prev) => [
      { id: `local-${Date.now()}`, timestamp: new Date().toISOString(), message: `CLINICIAN ADVISORY: ${advisoryText.trim()}` },
      ...prev,
    ]);
    setAdvisoryText('');
    addToast('Clinical advisory posted to alerts feed.', 'success');
  };

  const handleIssueDirective = (e) => {
    e.preventDefault();
    const note = prescribeNote.trim() || 'Maintain scheduled controller therapy and carry SABA reliever.';
    setLocalAlerts((prev) => [
      {
        id: `rx-${Date.now()}`,
        timestamp: new Date().toISOString(),
        message: `GINA DIRECTIVE (${prescribeStep}) for ${prescribeTarget}: ${note}`,
      },
      ...prev,
    ]);
    setPrescribeNote('');
    addToast(`Issued GINA ${prescribeStep} directive for ${prescribeTarget}.`, 'success');
  };

  const dist = riskStats?.distribution || { Low: 0, Medium: 0, High: 0 };
  const distTotal = Math.max(1, (dist.Low || 0) + (dist.Medium || 0) + (dist.High || 0));

  return (
    <div>
      <div className="section-header">
        <div>
          <h2>Physician Surveillance Console</h2>
          <p>Live cohort triage, SQLite sensor telemetry logs, alerts feed, and GINA escalation matrix.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', color: 'var(--ink-secondary)', cursor: 'pointer', marginRight: '0.25rem' }}>
            <input type="checkbox" checked={autoPoll} onChange={(e) => setAutoPoll(e.target.checked)} />
            <span>Auto-refresh (30s)</span>
          </label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportCsv} disabled={!filteredPredictions.length}>
            <Download size={14} /><span>Export CSV</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDoctorSummaryModal({ open: true, patient: predictions[0] || null })}>
            <FileText size={14} /><span>Consultation PDF</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => fetchOverview()} disabled={loading}>
            <RefreshCw size={14} /><span>{loading ? 'Refreshing...' : 'Refresh DB'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-box"><div className="kpi-label">Registered Patients</div><div className="kpi-value">{stats.total_users}</div><div className="kpi-sub">Active SQLite User records</div></div>
        <div className="kpi-box"><div className="kpi-label">Sensor Readings</div><div className="kpi-value">{stats.total_sensors}</div><div className="kpi-sub">Open-Meteo & Manual syncs</div></div>
        <div className="kpi-box"><div className="kpi-label">ML Predictions</div><div className="kpi-value">{stats.total_predictions}</div><div className="kpi-sub">6-Model Stacking runs</div></div>
        <div className="kpi-box"><div className="kpi-label">Mean Cohort Risk</div><div className="kpi-value">{Number(stats.avg_risk || 0).toFixed(2)}</div><div className="kpi-sub">Across recorded predictions</div></div>
        <div className="kpi-box"><div className="kpi-label">Stored Alerts</div><div className="kpi-value" style={{ color: stats.high_risk_alerts > 0 ? 'var(--status-high)' : 'inherit' }}>{stats.high_risk_alerts}</div><div className="kpi-sub">Threshold & SOS events</div></div>
      </div>

      {/* Distribution Bar + Cohort Chart */}
      <div className="charts-2col" style={{ marginBottom: '1.25rem' }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <strong style={{ fontSize: '0.92rem' }}>Cohort Risk Distribution (Total: {riskStats?.total ?? stats.total_predictions})</strong>
              <div className="mono" style={{ display: 'flex', gap: '0.9rem', fontSize: '0.76rem' }}>
                <span style={{ color: 'var(--status-low)' }}>Low: {dist.Low || 0}</span>
                <span style={{ color: 'var(--status-med)' }}>Med: {dist.Medium || 0}</span>
                <span style={{ color: 'var(--status-high)' }}>High: {dist.High || 0}</span>
              </div>
            </div>
            <div style={{ display: 'flex', height: '12px', borderRadius: '999px', overflow: 'hidden', background: 'var(--bg-subtle)' }}>
              <div style={{ width: `${((dist.Low || 0) / distTotal) * 100}%`, background: '#16a34a' }} />
              <div style={{ width: `${((dist.Medium || 0) / distTotal) * 100}%`, background: '#d97706' }} />
              <div style={{ width: `${((dist.High || 0) / distTotal) * 100}%`, background: '#dc2626' }} />
            </div>
          </div>

          {/* Patient Profile Quick Inspector */}
          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
              <strong style={{ fontSize: '0.86rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <UserCheck size={15} color="var(--brand-teal)" />
                <span>Patient Record Inspector</span>
              </strong>
              <select
                className="select"
                style={{ width: 'auto', padding: '0.25rem 0.55rem', fontSize: '0.78rem' }}
                value={inspectUserId}
                onChange={(e) => setInspectUserId(Number(e.target.value))}
              >
                <option value={1}>Record #1 (Primary Patient)</option>
                <option value={2}>Record #2 (Attending MD)</option>
              </select>
            </div>
            {inspectedUser ? (
              <form onSubmit={handleSaveInspectedProfile} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
                <input className="input" style={{ padding: '0.4rem 0.6rem', fontSize: '0.8rem' }} value={inspectedUser.name || ''} onChange={(e) => setInspectedUser({ ...inspectedUser, name: e.target.value })} placeholder="Name" />
                <input className="input" style={{ padding: '0.4rem 0.6rem', fontSize: '0.8rem' }} value={inspectedUser.emergency_contact_phone || ''} onChange={(e) => setInspectedUser({ ...inspectedUser, emergency_contact_phone: e.target.value })} placeholder="Emergency Phone" />
                <input className="input" style={{ gridColumn: '1 / -1', padding: '0.4rem 0.6rem', fontSize: '0.8rem' }} value={inspectedUser.medical_history || ''} onChange={(e) => setInspectedUser({ ...inspectedUser, medical_history: e.target.value })} placeholder="Medical History" />
                <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-secondary btn-sm" disabled={savingProfile}>
                    <Save size={13} /><span>{savingProfile ? 'Saving...' : 'Update Patient Record'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <p style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>Record not found in SQLite.</p>
            )}
          </div>
        </div>

        <div className="card">
          <h3 style={{ fontSize: '0.96rem', marginBottom: '0.75rem' }}>Recent Cohort Risk Score vs. Ambient AQI</h3>
          <div style={{ height: '215px' }}>
            <Bar
              data={cohortChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'bottom' } },
              }}
            />
          </div>
        </div>
      </div>

      {/* Main Split: Prediction Triage Table + Alerts & Benchmarks */}
      <div className="console-grid">
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
            <h3 style={{ fontSize: '1.05rem' }}>Recent Prediction Triage</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }} />
                <input
                  type="text"
                  className="input"
                  style={{ paddingLeft: '2rem', paddingTop: '0.36rem', paddingBottom: '0.36rem', width: '185px', fontSize: '0.8rem' }}
                  placeholder="Search patient..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="primary-nav">
                {['ALL', 'High', 'Medium', 'Low'].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`nav-tab ${riskFilter === lvl ? 'active' : ''}`}
                    style={{ padding: '0.28rem 0.58rem', fontSize: '0.75rem' }}
                    onClick={() => setRiskFilter(lvl)}
                  >
                    {lvl === 'ALL' ? 'All' : lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Patient</th>
                  <th>Risk</th>
                  <th>
                    <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={() => toggleSort('score')}>
                      <span>Score</span><ArrowUpDown size={12} />
                    </button>
                  </th>
                  <th>LR / RF / GB</th>
                  <th>
                    <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={() => toggleSort('aqi')}>
                      <span>AQI</span><ArrowUpDown size={12} />
                    </button>
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && predictions.length === 0 ? (
                  <tr><td colSpan={7} style={{ padding: '1.5rem' }}><div className="skeleton" style={{ height: '34px' }} /></td></tr>
                ) : filteredPredictions.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: '2rem' }}>No predictions match the active filter.</td></tr>
                ) : (
                  filteredPredictions.map((row) => {
                    const cls = row.risk_level === 'High' ? 'high' : row.risk_level === 'Medium' ? 'medium' : 'low';
                    const dateStr = (row.timestamp || '').split('T')[0] || '—';
                    return (
                      <tr key={row.id}>
                        <td className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>{dateStr}</td>
                        <td style={{ fontWeight: 600 }}>{row.patient_name || `Record #${row.id}`}</td>
                        <td><span className={`status-badge ${cls}`}>{row.risk_level}</span></td>
                        <td className="mono" style={{ fontWeight: 600 }}>{Number(row.score || 0).toFixed(2)}</td>
                        <td className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-secondary)' }}>
                          {Number(row.baseline_score || 0).toFixed(2)} / {Number(row.rf_score || 0).toFixed(2)} / {Number(row.gb_score || 0).toFixed(2)}
                        </td>
                        <td className="mono">{Math.round(row.aqi || 0)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: '0.3rem' }}>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAssessPatient(row)} title="Open in Patient Portal">
                              <Activity size={12} /><span>Assess</span>
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleAutoRun(row)} disabled={runningAutoId === row.id} title="Run AI inference from stored sensor & quiz data">
                              <Play size={12} /><span>{runningAutoId === row.id ? '...' : 'Sync AI'}</span>
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDoctorSummaryModal({ open: true, patient: row })} title="View Clinical Summary">
                              <FileText size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Stack */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="card">
            <h3 style={{ fontSize: '1.02rem', marginBottom: '0.75rem' }}>Alerts & Escalation Feed</h3>
            <form onSubmit={handleBroadcastAdvisory} style={{ display: 'flex', gap: '0.45rem', marginBottom: '0.9rem' }}>
              <input type="text" className="input" style={{ fontSize: '0.8rem', padding: '0.45rem 0.7rem' }} placeholder="Post clinical AQI advisory..." value={advisoryText} onChange={(e) => setAdvisoryText(e.target.value)} />
              <button type="submit" className="btn btn-primary btn-sm"><Send size={13} /></button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', maxHeight: '300px', overflowY: 'auto' }}>
              {allAlerts.length === 0 ? (
                <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>No clinical alerts logged yet.</p>
              ) : (
                allAlerts.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      background: '#ffffff',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 'var(--radius-md)',
                      padding: '0.65rem 0.85rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div>{a.message}</div>
                    <div className="mono" style={{ fontSize: '0.69rem', color: 'var(--ink-muted)', marginTop: '0.2rem' }}>{a.timestamp}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <h3 style={{ fontSize: '1.02rem', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <ClipboardCheck size={16} color="var(--brand-teal)" />
              <span>Quick Prescribe (GINA Step Directive)</span>
            </h3>
            <form onSubmit={handleIssueDirective} style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <input
                  className="input"
                  style={{ padding: '0.4rem 0.65rem', fontSize: '0.8rem' }}
                  value={prescribeTarget}
                  onChange={(e) => setPrescribeTarget(e.target.value)}
                  placeholder="Patient Name"
                  required
                />
                <select
                  className="select"
                  style={{ padding: '0.4rem 0.65rem', fontSize: '0.8rem' }}
                  value={prescribeStep}
                  onChange={(e) => setPrescribeStep(e.target.value)}
                >
                  <option value="Step 1-2">GINA Step 1-2</option>
                  <option value="Step 3">GINA Step 3 (MART)</option>
                  <option value="Step 4">GINA Step 4</option>
                  <option value="Step 5">GINA Step 5</option>
                </select>
              </div>
              <textarea
                className="textarea"
                rows={2}
                style={{ fontSize: '0.8rem', padding: '0.45rem 0.65rem' }}
                placeholder="e.g. Pre-dose ICS-formoterol 15m prior to outdoor commute when AQI > 150."
                value={prescribeNote}
                onChange={(e) => setPrescribeNote(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Sign & Issue Directive
              </button>
            </form>
          </div>

          <div className="card">
            <h3 style={{ fontSize: '1.02rem', marginBottom: '0.65rem' }}>Backend Model Benchmarks</h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Model</th><th>Accuracy</th><th>F1-Score</th></tr></thead>
                <tbody>
                  {Object.entries(models).map(([key, m]) => (
                    <tr key={key}>
                      <td style={{ textTransform: 'capitalize', fontWeight: key.includes('ensemble') ? 700 : 500 }}>{key.replace(/_/g, ' ')}</td>
                      <td className="mono">{Number(m.accuracy || 0).toFixed(2)}%</td>
                      <td className="mono">{Number(m.f1 || 0).toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Live SensorData Table + 2-Way GINA Protocol Matrix */}
      <div className="charts-2col" style={{ marginBottom: 0 }}>
        <div className="card">
          <h3 style={{ fontSize: '1.02rem', marginBottom: '0.75rem' }}>Recent Sensor Telemetry Logs (SQLite)</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>User</th><th>AQI</th><th>PM2.5</th><th>NO2 / SO2</th><th>Temp / RH</th></tr></thead>
              <tbody>
                {sensors.length === 0 ? (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>No sensor rows stored.</td></tr>
                ) : (
                  sensors.slice(0, 6).map((s) => (
                    <tr key={s.id}>
                      <td className="mono">#{s.user_id}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>{s.air_quality}</td>
                      <td className="mono">{Number(s.pm25).toFixed(1)}</td>
                      <td className="mono">{Number(s.no2_level).toFixed(0)} / {Number(s.so2_level).toFixed(0)}</td>
                      <td className="mono">{Number(s.temperature).toFixed(1)}°C / {Number(s.humidity).toFixed(0)}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h3 style={{ fontSize: '1.02rem', marginBottom: '0.75rem' }}>2-Way GINA 2026 Clinical Decision Matrix</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>GINA Step</th><th>AQI &lt; 100</th><th>AQI 100–200</th><th>AQI &gt; 200</th></tr></thead>
              <tbody>
                <tr><td><strong>Step 1–2</strong></td><td>Maintain PRN ICS-formoterol</td><td>Pre-dose 15m before transit</td><td>Mandatory N95 + indoor HEPA</td></tr>
                <tr><td><strong>Step 3</strong></td><td>Daily maintenance adhered</td><td>Monitor morning PEF</td><td>Step up dose; restrict exertion</td></tr>
                <tr><td><strong>Step 4–5</strong></td><td>Daily spirometry check</td><td>Continuous purifier; notify MD</td><td>Clinical escalation / OCS triage</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
