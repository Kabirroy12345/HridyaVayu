import React, { useEffect, useState } from 'react';
import { Copy, Download, ExternalLink, Phone, Printer, Save, ShieldAlert, Stethoscope, Trash2, User as UserIcon, X } from 'lucide-react';
import { useApp } from '../AppContext';
import { api } from '../api';

export function AuthModal() {
  const { authModal, setAuthModal, setCurrentUser, addToast, navigateTo } = useApp();
  const [mode, setMode] = useState(authModal.mode || 'login');
  const [role, setRole] = useState(authModal.role || 'User'); // 'User' (Patient) | 'Admin' (Physician)
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [phoneNo, setPhoneNo] = useState('');
  const [age, setAge] = useState('28');
  const [gender, setGender] = useState('Male');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(authModal.mode || 'login');
    setRole(authModal.role || 'User');
  }, [authModal.mode, authModal.role, authModal.open]);

  if (!authModal.open) return null;
  const close = () => setAuthModal({ open: false, mode: 'login', role: 'User', redirectView: null });

  const finishAuth = (user) => {
    setCurrentUser(user);
    const isDoc = user.role === 'Admin';
    addToast(`Signed in as ${user.name || user.username} (${isDoc ? 'Physician' : 'Patient'})`, 'success');
    const target = authModal.redirectView || (isDoc ? 'physician' : 'patient');
    close();
    navigateTo(target, target === 'patient' ? 1 : undefined);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let res;
      if (mode === 'signup') {
        res = await api.signup({
          username: username || fullName,
          name: fullName || username,
          full_name: fullName || username,
          phone_no: phoneNo || undefined,
          age: Number(age) || (role === 'Admin' ? 40 : 28),
          gender,
          medical_history:
            medicalHistory ||
            (role === 'Admin' ? 'Pulmonary & Respiratory Medicine' : 'Mild intermittent asthma'),
          emergency_contact_name:
            emergencyContactName ||
            (role === 'Admin' ? 'Hospital Duty Desk' : 'Primary Family Contact'),
          emergency_contact_phone: emergencyContactPhone || '+1-555-0188',
          role,
        });
      } else {
        // Ensure Flask /api/auth/login maps selected role accurately
        const loginUser =
          role === 'Admin' && !username.toLowerCase().includes('admin')
            ? `${username || 'clinician'}_admin`
            : role === 'User' && username.toLowerCase().includes('admin')
            ? username.replace(/admin/gi, 'patient')
            : username;
        res = await api.login({ username: loginUser, password });
      }

      if (res?.success && res.user) {
        finishAuth({ ...res.user, role: mode === 'signup' ? role : res.user.role });
      } else {
        addToast(res?.error || 'Authentication failed', 'error');
      }
    } catch (err) {
      addToast(err.message || 'Could not reach authentication service', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async (demoRole) => {
    setSubmitting(true);
    try {
      const uname = demoRole === 'Admin' ? 'demo_admin' : 'demo_patient';
      const res = await api.login({ username: uname, password: 'demo-password' });
      if (res?.success && res.user) {
        finishAuth(res.user);
      }
    } catch (err) {
      addToast(err.message || 'Demo login failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ fontSize: '1.15rem' }}>
              {mode === 'signup'
                ? role === 'Admin'
                  ? 'Register Attending Physician'
                  : 'Register Patient Account'
                : role === 'Admin'
                ? 'Physician Console Sign In'
                : 'Patient Portal Sign In'}
            </h3>
            <p style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
              Role determines available clinical workflows and data access.
            </p>
          </div>
          <button type="button" className="modal-close" onClick={close} aria-label="Close"><X size={18} /></button>
        </div>

        {/* Mode Tabs */}
        <div className="primary-nav" style={{ marginBottom: '0.9rem', width: '100%' }}>
          <button type="button" className={`nav-tab ${mode === 'login' ? 'active' : ''}`} style={{ flex: 1, justifyContent: 'center' }} onClick={() => setMode('login')}>
            Sign In
          </button>
          <button type="button" className={`nav-tab ${mode === 'signup' ? 'active' : ''}`} style={{ flex: 1, justifyContent: 'center' }} onClick={() => setMode('signup')}>
            Register
          </button>
        </div>

        {/* Role Selector */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem', marginBottom: '1rem' }}>
          <button
            type="button"
            className={`btn btn-sm ${role === 'User' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setRole('User')}
          >
            <UserIcon size={14} /><span>Patient Account</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${role === 'Admin' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setRole('Admin')}
          >
            <Stethoscope size={14} /><span>Physician Account</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div className="field">
            <label className="field-label">{role === 'Admin' ? 'Clinician Username / ID' : 'Username'}</label>
            <input
              type="text"
              className="input"
              placeholder={role === 'Admin' ? 'e.g. dr.mitchell' : 'e.g. alex.rivera'}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          {mode === 'signup' && (
            <>
              <div className="field">
                <label className="field-label">{role === 'Admin' ? 'Physician Full Name & Credentials' : 'Full Name'}</label>
                <input
                  type="text"
                  className="input"
                  placeholder={role === 'Admin' ? 'Dr. Ananya Sen, MD' : 'Alex Rivera'}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div className="field-grid">
                <div className="field">
                  <label className="field-label">Age</label>
                  <input type="number" className="input" min="1" max="110" value={age} onChange={(e) => setAge(e.target.value)} />
                </div>
                <div className="field">
                  <label className="field-label">Gender</label>
                  <select className="select" value={gender} onChange={(e) => setGender(e.target.value)}>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label className="field-label">Phone Number</label>
                <input type="text" className="input" placeholder="+91-98765-43210" value={phoneNo} onChange={(e) => setPhoneNo(e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label">
                  {role === 'Admin' ? 'Department / Clinical Specialty' : 'Asthma History / Allergies'}
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder={role === 'Admin' ? 'Pulmonary & Critical Care' : 'Seasonal allergic asthma'}
                  value={medicalHistory}
                  onChange={(e) => setMedicalHistory(e.target.value)}
                />
              </div>
              {role === 'User' && (
                <div className="field-grid">
                  <div className="field">
                    <label className="field-label">Emergency Contact</label>
                    <input type="text" className="input" placeholder="Contact Name" value={emergencyContactName} onChange={(e) => setEmergencyContactName(e.target.value)} />
                  </div>
                  <div className="field">
                    <label className="field-label">Emergency Phone</label>
                    <input type="text" className="input" placeholder="+1-555-0188" value={emergencyContactPhone} onChange={(e) => setEmergencyContactPhone(e.target.value)} />
                  </div>
                </div>
              )}
            </>
          )}

          <div className="field">
            <label className="field-label">Password</label>
            <input type="password" className="input" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting} style={{ marginTop: '0.2rem' }}>
            {submitting
              ? 'Authenticating...'
              : mode === 'signup'
              ? `Register as ${role === 'Admin' ? 'Physician' : 'Patient'}`
              : `Sign In as ${role === 'Admin' ? 'Physician' : 'Patient'}`}
          </button>
        </form>

        <div style={{ borderTop: '1px solid var(--border-hairline)', marginTop: '1rem', paddingTop: '0.85rem' }}>
          <div style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginBottom: '0.5rem', textAlign: 'center' }}>
            Quick Demo Access
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={() => handleQuickDemo('User')}>
              Demo Patient
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={() => handleQuickDemo('Admin')}>
              Demo Physician
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProfileModal() {
  const { profileModalOpen, setProfileModalOpen, currentUser, setCurrentUser, activeUserId, isPhysician, addToast } = useApp();
  const [form, setForm] = useState({
    name: '',
    age: 28,
    gender: 'Male',
    phone_no: '',
    medical_history: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profileModalOpen) return;
    setLoading(true);
    api.getUserProfile(activeUserId)
      .then((res) => {
        if (res?.success && res.user) {
          setForm({
            name: res.user.name || '',
            age: res.user.age || 28,
            gender: res.user.gender || 'Male',
            phone_no: res.user.phone_no || '',
            medical_history: res.user.medical_history || '',
            emergency_contact_name: res.user.emergency_contact_name || '',
            emergency_contact_phone: res.user.emergency_contact_phone || '',
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [profileModalOpen, activeUserId]);

  if (!profileModalOpen) return null;
  const close = () => setProfileModalOpen(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.saveUserProfile({ user_id: activeUserId, ...form, age: Number(form.age) || 30 });
      if (res?.success && res.user) {
        setCurrentUser({ ...(currentUser || {}), ...res.user, role: currentUser?.role || 'User' });
        addToast('Profile saved to database.', 'success');
        close();
      }
    } catch (err) {
      addToast(`Failed to save profile: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 style={{ fontSize: '1.15rem' }}>
              {isPhysician ? 'Attending Physician Profile' : 'Patient Clinical Profile'}
            </h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>Synced with SQLite User record #{activeUserId}</p>
          </div>
          <button type="button" className="modal-close" onClick={close} aria-label="Close"><X size={18} /></button>
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="skeleton" style={{ height: '38px' }} />
            <div className="skeleton" style={{ height: '38px' }} />
            <div className="skeleton" style={{ height: '64px' }} />
          </div>
        ) : (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="field-grid">
              <div className="field">
                <label className="field-label">Full Name</label>
                <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="field">
                <label className="field-label">Phone Number</label>
                <input className="input" value={form.phone_no} onChange={(e) => setForm({ ...form, phone_no: e.target.value })} required />
              </div>
              <div className="field">
                <label className="field-label">Age</label>
                <input type="number" className="input" min="1" max="110" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
              </div>
              <div className="field">
                <label className="field-label">Gender</label>
                <select className="select" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label className="field-label">{isPhysician ? 'Specialty & Credentials' : 'Medical History & Asthma Phenotype'}</label>
              <textarea className="textarea" rows={2} value={form.medical_history} onChange={(e) => setForm({ ...form, medical_history: e.target.value })} />
            </div>
            <div className="field-grid">
              <div className="field">
                <label className="field-label">{isPhysician ? 'Hospital Escalation Desk' : 'Emergency Contact Name'}</label>
                <input className="input" value={form.emergency_contact_name} onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })} />
              </div>
              <div className="field">
                <label className="field-label">Emergency Contact Phone</label>
                <input className="input" value={form.emergency_contact_phone} onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={close}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Save size={15} /><span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function EmergencySosModal() {
  const { sosModalOpen, setSosModalOpen, currentUser, activeUserId, addToast, refreshPatientTelemetry } = useApp();
  const [sending, setSending] = useState(false);
  const [dispatchedInfo, setDispatchedInfo] = useState(null);

  if (!sosModalOpen) return null;
  const close = () => {
    setSosModalOpen(false);
    setDispatchedInfo(null);
  };

  const patientName = currentUser?.name || currentUser?.full_name || 'Alex Rivera';

  const handleDispatch = async () => {
    setSending(true);
    try {
      const res = await api.triggerSos({ user_id: activeUserId, patient_name: patientName });
      if (res?.success) {
        setDispatchedInfo(res);
        addToast('Emergency SOS alert recorded and dispatched.', 'success');
        refreshPatientTelemetry(activeUserId);
      }
    } catch (err) {
      addToast(`SOS dispatch failed: ${err.message}`, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal-panel" style={{ borderTop: '4px solid var(--status-high)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ color: 'var(--status-high)', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.15rem' }}>
            <ShieldAlert size={20} /><span>Acute Respiratory Distress Protocol</span>
          </h3>
          <button type="button" className="modal-close" onClick={close} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="card-subtle" style={{ marginBottom: '1rem', background: 'var(--status-high-bg)', borderColor: 'var(--status-high-border)' }}>
          <strong style={{ display: 'block', fontSize: '0.84rem', color: 'var(--status-high)', marginBottom: '0.45rem' }}>GINA Red Zone Immediate Steps</strong>
          <ol style={{ paddingLeft: '1.2rem', fontSize: '0.84rem', color: 'var(--ink-primary)', lineHeight: 1.6 }}>
            <li>Sit upright immediately. Do not lie flat.</li>
            <li>Administer 2 to 4 puffs of fast-acting rescue inhaler (Salbutamol / Albuterol) via spacer.</li>
            <li>Take one slow, steady breath per actuation.</li>
            <li>If breathing does not ease within 5 minutes, repeat 2 puffs and call emergency services.</li>
          </ol>
        </div>

        {dispatchedInfo && (
          <div className="card-subtle" style={{ marginBottom: '1rem', background: 'var(--status-low-bg)', borderColor: 'var(--status-low-border)' }}>
            <strong style={{ fontSize: '0.84rem', color: 'var(--status-low)', display: 'block' }}>Alert Dispatched</strong>
            <span style={{ fontSize: '0.8rem', color: 'var(--ink-primary)' }}>
              {dispatchedInfo.message} Contact notified: <span className="mono">{dispatchedInfo.emergency_contact}</span>
            </span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginBottom: '0.85rem' }}>
          <a href="tel:112" className="btn btn-danger"><Phone size={15} /><span>Call 112 (SOS)</span></a>
          <a href="tel:108" className="btn btn-danger" style={{ background: '#991b1b' }}><Phone size={15} /><span>Call 108 (Ambulance)</span></a>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={handleDispatch} disabled={sending}>
            {sending ? 'Logging SOS Alert...' : 'Log & Notify Care Contact'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={close}>Close</button>
        </div>
      </div>
    </div>
  );
}

export function DoctorSummaryModal() {
  const { doctorSummaryModal, setDoctorSummaryModal, envData, dosesUsed, activeUserId, currentUser, addToast } = useApp();
  const [reportText, setReportText] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!doctorSummaryModal.open) return;
    const p = doctorSummaryModal.patient;
    const uid = p?.user_id || p?.patient_id || activeUserId || 1;
    setLoading(true);

    Promise.all([
      api.getUserProfile(uid).catch(() => null),
      api.getUserAlerts(uid).catch(() => null),
      api.getInhalerCount(uid).catch(() => null),
    ])
      .then(([userRes, alertsRes, inhalerRes]) => {
        const u = userRes?.user;
        const patientName = p?.patient_name || u?.name || currentUser?.name || 'Alex Rivera';
        const doses = inhalerRes?.total_doses ?? dosesUsed;
        const alerts = alertsRes?.alerts || [];
        const riskScore = p?.score !== undefined ? Number(p.score).toFixed(2) : 'N/A';
        const riskLevel = p?.risk_level || 'Monitored';
        const aqi = p?.aqi !== undefined ? Math.round(p.aqi) : Math.round(envData.AQI);

        setReportText([
          '====================================================================',
          'HRIDYAVAYU CLINICAL CONSULTATION SUMMARY',
          `Generated: ${new Date().toLocaleString()}`,
          `Patient: ${patientName} (Age ${u?.age || 28}, ${u?.gender || 'Male'}) | Record #${uid}`,
          `Clinical History: ${u?.medical_history || 'Bronchial asthma (GINA monitored)'}`,
          '====================================================================',
          '',
          '1. EXACERBATION RISK TRIAGE',
          `- Latest Ensemble Risk Score: ${riskScore} (${riskLevel})`,
          p?.baseline_score !== undefined
            ? `- Model Breakdown: LR ${Number(p.baseline_score).toFixed(2)} | RF ${Number(p.rf_score || 0).toFixed(2)} | GB ${Number(p.gb_score || 0).toFixed(2)}`
            : '- Architecture: 6-Model Stacking Ensemble + Logistic Regression Meta-Learner',
          '',
          '2. SMART INHALER CANISTER ADHERENCE',
          `- Doses Logged: ${doses} / 200 | Remaining: ${Math.max(0, 200 - doses)} actuations`,
          '',
          '3. AMBIENT TELEMETRY CONTEXT',
          `- Station: ${envData.stationLabel} (${envData.lat.toFixed(2)}, ${envData.lon.toFixed(2)})`,
          `- AQI: ${aqi} | PM2.5: ${envData.PM25.toFixed(1)} ug/m3 | NO2: ${envData.NO2.toFixed(1)} ug/m3`,
          '',
          '4. RECENT CLINICAL ALERTS',
          ...(alerts.length ? alerts.slice(0, 4).map((a) => `- [${a.timestamp}] ${a.message}`) : ['- No active threshold breaches recorded.']),
        ].join('\n'));
      })
      .finally(() => setLoading(false));
  }, [doctorSummaryModal, activeUserId, currentUser, dosesUsed, envData]);

  if (!doctorSummaryModal.open) return null;
  const close = () => setDoctorSummaryModal({ open: false, patient: null });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      addToast('Clinical summary copied to clipboard.', 'success');
    } catch {
      addToast('Clipboard permission unavailable.', 'error');
    }
  };

  const handlePrint = () => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!doctype html><html><head><title>HridyaVayu Clinical Summary</title><style>body{font-family:monospace;white-space:pre-wrap;padding:2rem;font-size:13px;line-height:1.55;}</style></head><body>${reportText.replace(/</g, '&lt;')}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal-panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ fontSize: '1.15rem' }}>Clinical Consultation Summary</h3>
          <button type="button" className="modal-close" onClick={close} aria-label="Close"><X size={18} /></button>
        </div>
        {loading ? (
          <div className="skeleton" style={{ height: '260px' }} />
        ) : (
          <pre className="mono" style={{ background: 'var(--bg-page)', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-sm)', padding: '1rem', fontSize: '0.78rem', lineHeight: 1.6, whiteSpace: 'pre-wrap', maxHeight: '420px', overflowY: 'auto' }}>
            {reportText}
          </pre>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={close}>Close</button>
          <button type="button" className="btn btn-secondary" onClick={handleCopy} disabled={loading}>
            <Copy size={15} /><span>Copy Text</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={handlePrint} disabled={loading}>
            <Printer size={15} /><span>Print / Save PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function PrivacyModal() {
  const { privacyModalOpen, setPrivacyModalOpen, currentUser, activeUserId, dosesUsed, sensorHistory, userAlerts, logout, addToast } = useApp();
  const [confirmReset, setConfirmReset] = useState(false);

  if (!privacyModalOpen) return null;
  const close = () => {
    setPrivacyModalOpen(false);
    setConfirmReset(false);
  };

  const handleExport = async () => {
    const profileRes = await api.getUserProfile(activeUserId).catch(() => null);
    const quizRes = await api.getQuizResponses(activeUserId).catch(() => null);
    const payload = {
      exported_at: new Date().toISOString(),
      patient: profileRes?.user || currentUser || { id: activeUserId },
      inhaler_doses_logged: dosesUsed,
      sensor_history: sensorHistory,
      quiz_responses: quizRes?.responses || [],
      alerts: userAlerts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hridyavayu_record_user_${activeUserId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Patient health data exported as JSON.', 'success');
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ fontSize: '1.12rem' }}>Patient Data Privacy & Portability</h3>
          <button type="button" className="modal-close" onClick={close} aria-label="Close"><X size={18} /></button>
        </div>
        <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginBottom: '1.15rem', lineHeight: 1.6 }}>
          Export your stored clinical profile, environmental sensor history, quiz responses, and alert logs in portable JSON format, or clear your active browser session.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={handleExport} style={{ justifyContent: 'flex-start' }}>
            <Download size={16} /><span>Export My Health Record (JSON)</span>
          </button>
          {!confirmReset ? (
            <button type="button" className="btn btn-secondary" style={{ justifyContent: 'flex-start', color: 'var(--status-high)', borderColor: 'var(--status-high-border)' }} onClick={() => setConfirmReset(true)}>
              <Trash2 size={16} /><span>Clear Cached Browser Session</span>
            </button>
          ) : (
            <div className="card-subtle" style={{ background: 'var(--status-high-bg)', borderColor: 'var(--status-high-border)' }}>
              <p style={{ fontSize: '0.82rem', color: 'var(--status-high)', marginBottom: '0.65rem' }}>Confirm clearing your active session and cached credentials?</p>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => { logout(); close(); }}>Confirm Clear</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmReset(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function LightboxModal() {
  const { lightbox, setLightbox } = useApp();
  if (!lightbox.open) return null;
  const close = () => setLightbox({ open: false, src: '', title: '' });

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal-panel wide" style={{ maxWidth: '960px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ fontSize: '1.05rem' }}>{lightbox.title || 'Figure Preview'}</h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <a href={lightbox.src} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
              <ExternalLink size={14} /><span>Open Full Resolution</span>
            </a>
            <button type="button" className="modal-close" onClick={close} aria-label="Close"><X size={18} /></button>
          </div>
        </div>
        <div style={{ textAlign: 'center', background: '#ffffff', borderRadius: 'var(--radius-sm)', padding: '0.5rem' }}>
          <img src={lightbox.src} alt={lightbox.title} style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain' }} />
        </div>
      </div>
    </div>
  );
}
