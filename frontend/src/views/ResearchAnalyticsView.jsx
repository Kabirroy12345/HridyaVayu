import React, { useEffect, useMemo, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { Maximize2, Search } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const SIX_MODEL_BENCHMARKS = [
  { name: 'XGBoost Classifier', short: 'XGBoost', role: 'Base Estimator 1', accNum: 73.00, aucNum: 83.63, acc: '73.00%', prec: '0.7249', rec: '0.7300', f1: '0.7180', auc: '0.8363' },
  { name: 'LightGBM Classifier', short: 'LightGBM', role: 'Base Estimator 2', accNum: 74.00, aucNum: 83.79, acc: '74.00%', prec: '0.7399', rec: '0.7400', f1: '0.7351', auc: '0.8379' },
  { name: 'Random Forest', short: 'RandForest', role: 'Base Estimator 3', accNum: 72.67, aucNum: 82.22, acc: '72.67%', prec: '0.7523', rec: '0.7267', f1: '0.7120', auc: '0.8222' },
  { name: 'Gradient Boosting', short: 'GradBoost', role: 'Base Estimator 4', accNum: 70.00, aucNum: 81.87, acc: '70.00%', prec: '0.6959', rec: '0.7000', f1: '0.6958', auc: '0.8187' },
  { name: 'Extra Trees Classifier', short: 'ExtraTrees', role: 'Base Estimator 5', accNum: 71.33, aucNum: 81.72, acc: '71.33%', prec: '0.7174', rec: '0.7133', f1: '0.7027', auc: '0.8172' },
  { name: 'MLP Neural Net', short: 'MLP Net', role: 'Base Estimator 6', accNum: 74.33, aucNum: 83.85, acc: '74.33%', prec: '0.7330', rec: '0.7433', f1: '0.7357', auc: '0.8385' },
  { name: 'Stacking Ensemble (Meta-LR)', short: 'Stacking LR', role: 'Meta-Learner', accNum: 75.00, aucNum: 84.88, acc: '75.00%', prec: '0.7438', rec: '0.7500', f1: '0.7451', auc: '0.8488', highlight: true },
  { name: 'Entropy-Gated Safety Hybrid', short: 'Hybrid Rail', role: 'H(P) >= 1.0 + GINA', accNum: 75.00, aucNum: 84.88, acc: '75.00% (96.67% @ H<0.5)', prec: '0.7480', rec: '0.8217 (High-Risk)', f1: '0.7451', auc: '0.8488', highlight: true },
];

export default function ResearchAnalyticsView() {
  const { setLightbox } = useApp();
  const [eda, setEda] = useState(null);
  const [figures, setFigures] = useState([]);
  const [pollutantFocus, setPollutantFocus] = useState('ALL');
  const [crosstabType, setCrosstabType] = useState('symptom');
  const [sampleRiskFilter, setSampleRiskFilter] = useState('ALL');
  const [sampleSearch, setSampleSearch] = useState('');
  const [figCategory, setFigCategory] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.getEdaData().catch(() => null),
      api.getFiguresList().catch(() => null),
    ])
      .then(([edaRes, figRes]) => {
        if (edaRes?.success && edaRes.data) setEda(edaRes.data);
        if (figRes?.success && figRes.figures) setFigures(figRes.figures);
      })
      .finally(() => setLoading(false));
  }, []);

  const donutData = useMemo(() => {
    const dist = eda?.risk_distribution || { Low: 420, Medium: 380, High: 210 };
    return {
      labels: Object.keys(dist),
      datasets: [{ data: Object.values(dist), backgroundColor: ['#166534', '#a16207', '#b91c1c'], borderWidth: 2, borderColor: '#ffffff' }],
    };
  }, [eda]);

  const pollutantBarData = useMemo(() => {
    const p = eda?.pollutant_by_risk || {};
    const classes = ['Low', 'Medium', 'High'];
    const allSeries = [
      { key: 'AQI', label: 'Mean AQI', color: '#0d5c55' },
      { key: 'PM2.5', label: 'Mean PM2.5 (ug/m3)', color: '#9a5822' },
      { key: 'NO2 level', label: 'Mean NO2 (ug/m3)', color: '#1d4ed8' },
      { key: 'SO2 level', label: 'Mean SO2 (ug/m3)', color: '#6d28d9' },
    ];
    const selected = pollutantFocus === 'ALL' ? allSeries : allSeries.filter((s) => s.key === pollutantFocus);
    return {
      labels: classes,
      datasets: selected.map((s) => ({
        label: s.label,
        data: classes.map((c) => (p[s.key] && p[s.key][c] !== undefined ? p[s.key][c] : 0)),
        backgroundColor: s.color,
        borderRadius: 4,
      })),
    };
  }, [eda, pollutantFocus]);

  const crosstabData = useMemo(() => {
    const raw = (crosstabType === 'symptom' ? eda?.symptom_by_risk : eda?.night_by_risk) || {};
    const riskClasses = Object.keys(raw);
    const categories = Array.from(new Set(riskClasses.flatMap((rc) => Object.keys(raw[rc] || {}))));
    const colors = { Low: '#166534', Medium: '#a16207', High: '#b91c1c' };
    return {
      labels: categories,
      datasets: ['Low', 'Medium', 'High']
        .filter((c) => riskClasses.includes(c))
        .map((rc) => ({
          label: `${rc} Risk`,
          data: categories.map((cat) => raw[rc]?.[cat] || 0),
          backgroundColor: colors[rc] || '#50545c',
          borderRadius: 3,
        })),
    };
  }, [eda, crosstabType]);

  const modelBenchmarkChartData = useMemo(() => {
    const rows = SIX_MODEL_BENCHMARKS.slice(0, 7);
    return {
      labels: rows.map((m) => m.short),
      datasets: [
        { label: 'Test Accuracy (%)', data: rows.map((m) => m.accNum), backgroundColor: '#0d5c55', borderRadius: 4 },
        { label: 'ROC-AUC (%)', data: rows.map((m) => m.aucNum), backgroundColor: '#9a5822', borderRadius: 4 },
      ],
    };
  }, []);

  const sampleRecords = useMemo(() => {
    const recs = eda?.sample_records || [];
    const q = sampleSearch.toLowerCase().trim();
    return recs.filter((r) => {
      const matchRisk = sampleRiskFilter === 'ALL' || r['Risk Class'] === sampleRiskFilter;
      const matchText =
        !q ||
        String(r['Asthma Symptoms Frequency'] || '').toLowerCase().includes(q) ||
        String(r['Night Breathing Difficulty'] || '').toLowerCase().includes(q) ||
        String(r.AQI).includes(q);
      return matchRisk && matchText;
    });
  }, [eda, sampleRiskFilter, sampleSearch]);

  const allGalleryFigures = useMemo(() => {
    const arch = [
      {
        title: 'End-to-End System Architecture & Dataflow',
        category: 'Architecture',
        src: '/figures/system_architecture_diagram.png',
        desc: 'Fuses 7 atmospheric streams from Open-Meteo CAMS with 5 GINA clinical inputs and 15 engineered interaction features.',
      },
      {
        title: '6-Model Stacking & Neuro-Symbolic Fusion',
        category: 'Architecture',
        src: '/figures/ml_ensemble_architecture.png',
        desc: 'Level-1 heterogeneous estimators blended by regularized Logistic Regression with Shannon entropy safety gating.',
      },
      {
        title: 'Multimodal Feature Correlation Matrix',
        category: 'EDA',
        src: '/figures/feature_correlation_heatmap.png',
        desc: 'Pearson correlations across ambient pollutants, weather variables, and exacerbation severity.',
      },
    ];
    const mapped = figures.map((f) => ({
      title: f.title,
      category: f.category || 'Evaluation',
      src: `/figures/${f.filename}`,
      desc: f.desc,
    }));
    const combined = [...arch, ...mapped];
    return figCategory === 'ALL' ? combined : combined.filter((f) => f.category === figCategory);
  }, [figures, figCategory]);

  return (
    <div>
      <div className="section-header">
        <div>
          <h2>Research Analytics & Exploratory Data Analysis</h2>
          <p>
            {loading
              ? 'Loading live cohort statistics from dataset.csv...'
              : `Live telemetry from ${eda?.total_samples ?? '—'} multimodal samples (${eda?.features_count ?? '—'} core features).`}
          </p>
        </div>
      </div>

      {/* Row 1 Charts */}
      <div className="charts-2col">
        <div className="card">
          <h3 style={{ fontSize: '1rem', marginBottom: '0.9rem' }}>Cohort Risk Class Distribution</h3>
          <div style={{ height: '250px' }}>
            {loading ? <div className="skeleton" style={{ height: '100%' }} /> : (
              <Doughnut data={donutData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }} />
            )}
          </div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
            <h3 style={{ fontSize: '1rem' }}>Mean Pollutant Levels by Risk Class</h3>
            <select className="select" style={{ width: 'auto', padding: '0.3rem 0.65rem', fontSize: '0.78rem' }} value={pollutantFocus} onChange={(e) => setPollutantFocus(e.target.value)}>
              <option value="ALL">All 4 Pollutants</option>
              <option value="AQI">AQI Only</option>
              <option value="PM2.5">PM2.5 Only</option>
              <option value="NO2 level">NO2 Only</option>
              <option value="SO2 level">SO2 Only</option>
            </select>
          </div>
          <div style={{ height: '250px' }}>
            {loading ? <div className="skeleton" style={{ height: '100%' }} /> : (
              <Bar data={pollutantBarData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }} />
            )}
          </div>
        </div>
      </div>

      {/* Row 2 Charts: Crosstab + Model Benchmark Comparison */}
      <div className="charts-2col">
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem' }}>Clinical Feature Cross-Tabulation</h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>Live counts from data/dataset.csv</p>
            </div>
            <div className="primary-nav">
              <button type="button" className={`nav-tab ${crosstabType === 'symptom' ? 'active' : ''}`} onClick={() => setCrosstabType('symptom')}>Symptoms</button>
              <button type="button" className={`nav-tab ${crosstabType === 'night' ? 'active' : ''}`} onClick={() => setCrosstabType('night')}>Night Dyspnea</button>
            </div>
          </div>
          <div style={{ height: '250px' }}>
            <Bar data={crosstabData} options={{ responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true } }, plugins: { legend: { position: 'bottom' } } }} />
          </div>
        </div>

        <div className="card">
          <div style={{ marginBottom: '0.9rem' }}>
            <h3 style={{ fontSize: '1rem' }}>6-Model Stacking Accuracy vs. ROC-AUC</h3>
            <p style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>Held-out test partition (N = 300)</p>
          </div>
          <div style={{ height: '250px' }}>
            <Bar
              data={modelBenchmarkChartData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                scales: { y: { min: 60, max: 95 } },
                plugins: { legend: { position: 'bottom' } },
              }}
            />
          </div>
        </div>
      </div>

      {/* 6-Model Benchmark Table */}
      <div className="card" style={{ marginBottom: '1.35rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.95rem' }}>
          <div>
            <h3 style={{ fontSize: '1.05rem' }}>Held-Out Empirical Benchmark Table</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>5-Fold Stratified Stacking • Held-Out Test N = 300</p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className="status-badge neutral">Zenodo Cohort: 92.57% Acc (N=1,010)</span>
            <span className="status-badge neutral">Kaggle Cohort: 96.45% Acc (N=2,392)</span>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Model Architecture</th><th>Role</th><th>Test Accuracy</th><th>Precision</th><th>Recall</th><th>F1-Score</th><th>ROC-AUC</th></tr></thead>
            <tbody>
              {SIX_MODEL_BENCHMARKS.map((m) => (
                <tr key={m.name} style={m.highlight ? { background: 'var(--brand-teal-soft)', fontWeight: 600 } : undefined}>
                  <td style={{ fontWeight: 600 }}>{m.name}</td>
                  <td><span className="status-badge neutral">{m.role}</span></td>
                  <td className="mono">{m.acc}</td>
                  <td className="mono">{m.prec}</td>
                  <td className="mono">{m.rec}</td>
                  <td className="mono">{m.f1}</td>
                  <td className="mono">{m.auc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sample Dataset Records Explorer */}
      {eda?.sample_records?.length > 0 && (
        <div className="card" style={{ marginBottom: '1.35rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.95rem' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem' }}>Dataset Sample Explorer</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>Records streamed from data/dataset.csv</p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }} />
                <input type="text" className="input" style={{ paddingLeft: '2rem', paddingTop: '0.35rem', paddingBottom: '0.35rem', width: '175px', fontSize: '0.8rem' }} placeholder="Filter symptoms or AQI..." value={sampleSearch} onChange={(e) => setSampleSearch(e.target.value)} />
              </div>
              <div className="primary-nav">
                {['ALL', 'Low', 'Medium', 'High'].map((lvl) => (
                  <button key={lvl} type="button" className={`nav-tab ${sampleRiskFilter === lvl ? 'active' : ''}`} onClick={() => setSampleRiskFilter(lvl)}>
                    {lvl === 'ALL' ? 'All' : lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="table-wrap" style={{ maxHeight: '320px', overflowY: 'auto' }}>
            <table className="data-table">
              <thead><tr><th>AQI</th><th>PM2.5</th><th>NO2 / SO2</th><th>Temp / RH</th><th>Symptoms</th><th>Night Breathing</th><th>Risk Class</th></tr></thead>
              <tbody>
                {sampleRecords.map((r, idx) => (
                  <tr key={idx}>
                    <td className="mono">{r.AQI}</td>
                    <td className="mono">{r['PM2.5']}</td>
                    <td className="mono">{r['NO2 level']} / {r['SO2 level']}</td>
                    <td className="mono">{r.Temperature}°C / {r.Humidity}%</td>
                    <td>{r['Asthma Symptoms Frequency']}</td>
                    <td>{r['Night Breathing Difficulty']}</td>
                    <td>
                      <span className={`status-badge ${r['Risk Class'] === 'High' ? 'high' : r['Risk Class'] === 'Medium' ? 'medium' : 'low'}`}>
                        {r['Risk Class']}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Figures Gallery */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '1.05rem' }}>Architecture & Evaluation Figures</h3>
          <div className="primary-nav">
            {['ALL', 'Architecture', 'Evaluation', 'Explainability', 'EDA'].map((cat) => (
              <button key={cat} type="button" className={`nav-tab ${figCategory === cat ? 'active' : ''}`} onClick={() => setFigCategory(cat)}>
                {cat === 'ALL' ? 'All' : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="figures-grid">
          {allGalleryFigures.map((fig) => (
            <div key={fig.src} className="figure-card" onClick={() => setLightbox({ open: true, src: fig.src, title: fig.title })}>
              <img src={fig.src} alt={fig.title} loading="lazy" />
              <div className="figure-caption">
                <strong style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span>{fig.title}</span>
                  <Maximize2 size={13} color="var(--brand-teal)" />
                </strong>
                <p>{fig.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
