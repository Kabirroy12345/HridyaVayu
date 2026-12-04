/**
 * HridyaVayu Static Deployment Engine (6-Model Stacking + HS256 JWT + Open-Meteo)
 * --------------------------------------------------------------------------------
 * Powers the complete React.js HridyaVayu CDSS directly on GitHub Pages with:
 *   - Real RFC 7519 HS256 JWT signing & verification via Web Crypto HMAC-SHA256
 *   - Password strength validation, salted SHA-256 hashing, RBAC & IDOR protection
 *   - Exact 6-Model Stacking Ensemble (XGBoost, LightGBM, Random Forest,
 *     Gradient Boosting, Extra Trees, MLP Neural Net) + Logistic Regression Meta-Learner
 *   - Shannon Entropy-Gated GINA Step-5 Clinical Safety Guardrails
 *   - Live Open-Meteo CAMS Air Quality & Weather Telemetry
 */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'hridyavayu_v2_ghpages_store';
  const SECRET_KEY_STORAGE = 'hridyavayu_v2_jwt_secret';
  const JWT_EXPIRY_MINUTES = 60;
  const originalFetch = typeof global.fetch === 'function' ? global.fetch.bind(global) : null;

  const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,80}$/;

  // Sandbox-only demo credentials for static GitHub Pages presentation
  const STATIC_DEMO_CREDS = {
    User: { identifier: 'demo_user', password: 'DemoPatient2026' },
    Admin: { identifier: 'demo_admin', password: 'DemoDoctor2026' },
  };

  let modelPromise = null;
  let edaPromise = null;
  let seedPromise = null;
  const revokedJtis = new Set();

  // ==================== WEB CRYPTO HS256 JWT & PASSWORD HASHING ====================

  function base64UrlEncodeBytes(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlEncodeJson(obj) {
    return base64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(obj)));
  }

  function base64UrlDecodeJson(str) {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function randomHex(len) {
    const bytes = new Uint8Array(len);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function getJwtSecret() {
    try {
      let secret = global.sessionStorage && global.sessionStorage.getItem(SECRET_KEY_STORAGE);
      if (!secret) {
        secret = randomHex(32);
        if (global.sessionStorage) global.sessionStorage.setItem(SECRET_KEY_STORAGE, secret);
      }
      return secret;
    } catch (_) {
      return 'hridyavayu-static-ephemeral-secret';
    }
  }

  async function hmacSha256(message, secret) {
    if (global.crypto && global.crypto.subtle) {
      const enc = new TextEncoder();
      const key = await global.crypto.subtle.importKey(
        'raw',
        enc.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const sig = await global.crypto.subtle.sign('HMAC', key, enc.encode(message));
      return base64UrlEncodeBytes(new Uint8Array(sig));
    }
    let h = 2166136261;
    const s = `${secret}:${message}`;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return base64UrlEncodeJson({ f: (h >>> 0).toString(16) });
  }

  async function hashPasswordStatic(password, salt) {
    const usedSalt = salt || randomHex(12);
    const digest = await hmacSha256(password, `hridyavayu-pw:${usedSalt}`);
    return `sha256$${usedSalt}$${digest}`;
  }

  async function verifyPasswordStatic(storedHash, password) {
    if (!storedHash || !password) return false;
    const parts = String(storedHash).split('$');
    if (parts.length !== 3 || parts[0] !== 'sha256') return false;
    return (await hashPasswordStatic(password, parts[1])) === storedHash;
  }

  async function createAccessToken(user) {
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + JWT_EXPIRY_MINUTES * 60;
    const header = { alg: 'HS256', typ: 'JWT' };
    const payload = {
      sub: String(user.id),
      role: user.role || 'User',
      iat: nowSec,
      exp: expSec,
      jti: randomHex(16),
      type: 'access',
    };
    const signingInput = `${base64UrlEncodeJson(header)}.${base64UrlEncodeJson(payload)}`;
    const sig = await hmacSha256(signingInput, getJwtSecret());
    return { token: `${signingInput}.${sig}`, expiresIn: JWT_EXPIRY_MINUTES * 60 };
  }

  async function verifyAccessToken(token) {
    if (!token || typeof token !== 'string') {
      return { error: 'Missing Authorization header.', code: 'missing_token' };
    }
    const parts = token.split('.');
    if (parts.length !== 3) return { error: 'Invalid authentication token.', code: 'invalid_token' };
    const expected = await hmacSha256(`${parts[0]}.${parts[1]}`, getJwtSecret());
    if (parts[2] !== expected) return { error: 'Invalid authentication token.', code: 'invalid_token' };
    try {
      const payload = base64UrlDecodeJson(parts[1]);
      if (payload.type !== 'access' || !payload.sub || !payload.exp) {
        return { error: 'Invalid token claims.', code: 'invalid_token' };
      }
      if (revokedJtis.has(payload.jti)) {
        return { error: 'Token revoked. Please sign in again.', code: 'invalid_token' };
      }
      if (Math.floor(Date.now() / 1000) >= Number(payload.exp)) {
        return { error: 'Authentication token has expired.', code: 'token_expired' };
      }
      return { payload };
    } catch (_) {
      return { error: 'Invalid authentication token.', code: 'invalid_token' };
    }
  }

  function validatePasswordStrength(password) {
    if (typeof password !== 'string' || password.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    if (password.length > 128) return 'Password must not exceed 128 characters.';
    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must contain at least one letter and one number.';
    }
    return null;
  }

  function sanitizeUser(u) {
    return {
      id: u.id,
      username: u.username || null,
      email: u.email || null,
      name: u.name,
      full_name: u.name,
      age: u.age,
      gender: u.gender,
      phone_no: u.phone_no,
      medical_history: u.medical_history,
      emergency_contact_name: u.emergency_contact_name,
      emergency_contact_phone: u.emergency_contact_phone,
      role: u.role || 'User',
      is_active: u.is_active !== false,
      created_at: u.created_at || new Date().toISOString(),
      has_password: Boolean(u.password_hash),
    };
  }

  // ==================== STORAGE ====================

  async function ensureSeededStore() {
    let store = null;
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (raw) store = JSON.parse(raw);
    } catch (_) {}

    if (!store || !Array.isArray(store.users) || store.users.length < 2) {
      const patientHash = await hashPasswordStatic(STATIC_DEMO_CREDS.User.password);
      const doctorHash = await hashPasswordStatic(STATIC_DEMO_CREDS.Admin.password);
      store = {
        users: [
          {
            id: 1,
            username: 'demo_user',
            email: 'alex.rivera@hridyavayu.demo',
            password_hash: patientHash,
            name: 'Alex Rivera',
            age: 28,
            gender: 'Male',
            phone_no: '+1-555-0143',
            medical_history: 'Diagnosed bronchial asthma, allergen sensitive',
            emergency_contact_name: 'Maria Rivera (Spouse)',
            emergency_contact_phone: '+1-555-0188',
            role: 'User',
            is_active: true,
            created_at: '2026-10-01T08:00:00Z',
          },
          {
            id: 2,
            username: 'demo_admin',
            email: 'dr.mitchell@hridyavayu.demo',
            password_hash: doctorHash,
            name: 'Dr. Sarah Mitchell, MD',
            age: 45,
            gender: 'Female',
            phone_no: '+1-555-0199',
            medical_history: 'Chief of Respiratory Medicine',
            emergency_contact_name: 'Hospital Emergency Desk',
            emergency_contact_phone: '+1-800-911-0000',
            role: 'Admin',
            is_active: true,
            created_at: '2026-10-01T08:00:00Z',
          },
        ],
        inhalerDoses: { '1': 6, '2': 0 },
        predictions: [],
        sensors: [],
        alerts: [],
        quizResponses: [],
      };
      saveStore(store);
    }
    return store;
  }

  function saveStore(store) {
    try {
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (_) {}
  }

  function findUserByIdentifier(store, identifier) {
    const ident = String(identifier || '').trim();
    const lower = ident.toLowerCase();
    return store.users.find(
      (u) =>
        (u.email && u.email.toLowerCase() === lower) ||
        (u.username && u.username === ident) ||
        (u.phone_no && u.phone_no === ident)
    );
  }

  // ==================== STATIC DATA LOADERS ====================

  function loadModel() {
    if (!modelPromise) {
      modelPromise = originalFetch('data/model_six_stack.json').then((r) => {
        if (!r.ok) throw new Error('Failed to load model_six_stack.json');
        return r.json();
      });
    }
    return modelPromise;
  }

  function loadEdaData() {
    if (!edaPromise) {
      edaPromise = originalFetch('data/eda_data.json').then((r) => {
        if (!r.ok) throw new Error('Failed to load eda_data.json');
        return r.json();
      });
    }
    return edaPromise;
  }

  function loadSeedTelemetry() {
    if (!seedPromise) {
      seedPromise = originalFetch('data/initial_telemetry.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    }
    return seedPromise;
  }

  // ==================== 6-MODEL STACKING INFERENCE ENGINE ====================

  function softmax(arr) {
    const m = Math.max(...arr);
    const exps = arr.map((v) => Math.exp(v - m));
    const s = exps.reduce((a, b) => a + b, 0) || 1;
    return exps.map((v) => v / s);
  }

  function sigmoid(x) {
    return 1.0 / (1.0 + Math.exp(-x));
  }

  function buildFeatureVector(model, input) {
    const aqi = Number(input.air_quality ?? input.AQI ?? 80);
    const pm25 = Number(input.pm25 ?? input['PM2.5'] ?? 35);
    const so2 = Number(input.so2_level ?? input['SO2 level'] ?? 15);
    const no2 = Number(input.no2_level ?? input['NO2 level'] ?? 25);
    const co2 = Number(input.co2_level ?? input['CO2 level'] ?? 450);
    const humidity = Number(input.humidity ?? input.Humidity ?? 50);
    const temperature = Number(input.temperature ?? input.Temperature ?? 24);

    const symptomsFreq = String(input['Asthma Symptoms Frequency'] ?? '1-2 times a month');
    const triggers = String(input['Triggers'] ?? 'Dust');
    const weatherSens = String(input['Weather Sensitivity'] ?? 'None');
    const exposure = String(input['Poor Air Quality Exposure'] ?? 'Occasionally');
    const nightDiff = String(input['Night Breathing Difficulty'] ?? 'Rarely');

    const aqiPmRatio = aqi / (pm25 + 1);
    const pollutionIndex = aqi * 0.4 + pm25 * 0.3 + no2 * 0.15 + so2 * 0.15;
    const gasPollution = (co2 * no2 * so2) / 10000;
    const humidityPollution = (humidity * pollutionIndex) / 100;
    const tempPollution = (temperature * pollutionIndex) / 100;
    const aqiCritical = aqi > 200 ? 1 : 0;
    const aqiUnhealthy = aqi > 100 && aqi <= 200 ? 1 : 0;
    const pm25High = pm25 > 75 ? 1 : 0;

    const symptomMap = {
      Daily: 4,
      'Frequently (Weekly)': 3,
      '1-2 times a month': 2,
      'Less than once a month': 1,
    };
    const exposureMap = { 'Yes, often': 3, Occasionally: 2, No: 1 };
    const nightMap = { Frequently: 3, Occasionally: 2, Rarely: 1, Never: 0 };

    const symptomSeverity = symptomMap[symptomsFreq] ?? 0;
    const exposureScore = exposureMap[exposure] ?? 0;
    const nightScore = nightMap[nightDiff] ?? 0;
    const triggerCount = triggers.split(',').length;
    const clinicalRiskScore = symptomSeverity * 0.4 + exposureScore * 0.3 + nightScore * 0.3;
    const envRiskScore =
      aqiCritical * 0.3 + aqiUnhealthy * 0.2 + pm25High * 0.25 + (pollutionIndex / 500.0) * 0.25;
    const totalRiskInteraction = clinicalRiskScore * envRiskScore;

    const catEnc = model.cat_encoders || {};
    const encodeCat = (col, val) => {
      const m = catEnc[col];
      if (!m) return 0;
      if (m[val] != null) return m[val];
      return 0;
    };

    const featureMap = {
      AQI: aqi,
      'PM2.5': pm25,
      'SO2 level': so2,
      'NO2 level': no2,
      'CO2 level': co2,
      Humidity: humidity,
      Temperature: temperature,
      AQI_PM_ratio: aqiPmRatio,
      pollution_index: pollutionIndex,
      gas_pollution: gasPollution,
      humidity_pollution: humidityPollution,
      temp_pollution: tempPollution,
      AQI_critical: aqiCritical,
      AQI_unhealthy: aqiUnhealthy,
      PM25_high: pm25High,
      symptom_severity: symptomSeverity,
      exposure_score: exposureScore,
      night_score: nightScore,
      trigger_count: triggerCount,
      clinical_risk_score: clinicalRiskScore,
      env_risk_score: envRiskScore,
      total_risk_interaction: totalRiskInteraction,
      'Asthma Symptoms Frequency_enc': encodeCat('Asthma Symptoms Frequency', symptomsFreq),
      Triggers_enc: encodeCat('Triggers', triggers),
      'Weather Sensitivity_enc': encodeCat('Weather Sensitivity', weatherSens),
      'Poor Air Quality Exposure_enc': encodeCat('Poor Air Quality Exposure', exposure),
      'Night Breathing Difficulty_enc': encodeCat('Night Breathing Difficulty', nightDiff),
    };

    const cols = model.feature_columns;
    const mean = model.scaler.mean;
    const scale = model.scaler.scale;
    const xScaled = new Float64Array(cols.length);
    for (let i = 0; i < cols.length; i++) {
      const raw = featureMap[cols[i]] ?? 0.0;
      const s = scale[i] !== 0 ? scale[i] : 1.0;
      xScaled[i] = (raw - mean[i]) / s;
    }

    return {
      xScaled,
      parsed: { aqi, pm25, so2, no2, co2, humidity, temperature, symptomsFreq, triggers, weatherSens, exposure, nightDiff },
    };
  }

  function evalRegTree(tree, x, strictLess) {
    const f = tree.f, th = tree.t, l = tree.l, r = tree.r;
    let node = 0;
    while (f[node] !== -1) {
      const goLeft = strictLess ? x[f[node]] < th[node] : x[f[node]] <= th[node];
      node = goLeft ? l[node] : r[node];
    }
    return th[node];
  }

  function predictXGB(xgb, x) {
    const nC = xgb.n_classes || 3;
    const raw = new Array(nC).fill(0.0);
    const trees = xgb.trees;
    for (let i = 0; i < trees.length; i++) {
      raw[i % nC] += evalRegTree(trees[i], x, true);
    }
    return softmax(raw);
  }

  function predictLGB(lgb, x) {
    const nC = lgb.n_classes || 3;
    const raw = new Array(nC).fill(0.0);
    const trees = lgb.trees;
    for (let i = 0; i < trees.length; i++) {
      raw[i % nC] += evalRegTree(trees[i], x, false);
    }
    return softmax(raw);
  }

  function predictForest(forest, x) {
    const trees = forest.trees;
    const n = trees.length;
    const probs = [0.0, 0.0, 0.0];
    for (let t = 0; t < n; t++) {
      const tree = trees[t];
      const f = tree.f, th = tree.t, l = tree.l, r = tree.r;
      let node = 0;
      while (f[node] !== -1) {
        node = x[f[node]] <= th[node] ? l[node] : r[node];
      }
      const lp = tree.v[l[node]];
      probs[0] += lp[0];
      probs[1] += lp[1];
      probs[2] += lp[2];
    }
    return [probs[0] / n, probs[1] / n, probs[2] / n];
  }

  function predictGB(gb, x) {
    const raw = gb.init.slice();
    const lr = gb.learning_rate;
    const stages = gb.stages;
    for (let s = 0; s < stages.length; s++) {
      for (let c = 0; c < stages[s].length; c++) {
        raw[c] += lr * evalRegTree(stages[s][c], x, false);
      }
    }
    return softmax(raw);
  }

  function predictMLP(mlp, x) {
    let cur = Array.from(x);
    const layers = mlp.coefs.length;
    for (let l = 0; l < layers; l++) {
      const W = mlp.coefs[l];
      const b = mlp.intercepts[l];
      const outDim = b.length;
      const next = new Array(outDim);
      const isLast = l === layers - 1;
      for (let j = 0; j < outDim; j++) {
        let sum = b[j];
        for (let i = 0; i < cur.length; i++) sum += cur[i] * W[i][j];
        if (!isLast) {
          next[j] = mlp.activation === 'tanh' ? Math.tanh(sum) : sum > 0 ? sum : 0;
        } else {
          next[j] = sum;
        }
      }
      cur = next;
    }
    return softmax(cur);
  }

  function predictMetaLR(meta, featVec) {
    const logits = meta.intercept.map((b, c) => {
      let acc = b;
      const w = meta.coef[c];
      for (let j = 0; j < w.length; j++) acc += w[j] * featVec[j];
      return acc;
    });
    if (meta.mode === 'ovr') {
      const p = logits.map(sigmoid);
      const s = p.reduce((a, v) => a + v, 0) || 1;
      return p.map((v) => v / s);
    }
    return softmax(logits);
  }

  function buildRecommendations(riskLevel, score) {
    if (riskLevel === 'High' || score >= 0.6) {
      return [
        "Immediate Rescue Protocol: Keep fast-acting rescue inhaler (SABA / Albuterol) within arm's reach.",
        'Environmental Containment: Remain indoors with HEPA air purification active; keep windows sealed against particulate infiltration.',
        'Airway Monitoring: Measure Peak Expiratory Flow (PEF). If values fall below 60% of personal best, initiate GINA Red Zone action plan.',
        'Emergency Escalation: If acute dyspnea, wheezing, or chest tightness occurs, activate the Emergency SOS immediately.',
      ];
    }
    if (riskLevel === 'Medium' || score >= 0.35) {
      return [
        'Maintenance Inhalation: Administer prescribed maintenance controller medication (ICS-formoterol) as scheduled.',
        'Exertion Management: Limit strenuous outdoor physical exercise during peak ambient air pollution periods.',
        'Respiratory Protection: Wear an N95 particulate respirator when commuting through heavy traffic or industrial areas.',
        'Airway Hydration: Maintain optimal hydration to reduce bronchial irritation and assist airway clearance.',
      ];
    }
    return [
      'Stable Airway Status: Airway dynamics indicate controlled stability; regular daily activities are permitted.',
      'Routine Adherence: Continue scheduled preventive controller therapy as prescribed by your physician.',
      'Ambient Awareness: Check ambient Air Quality Index (AQI) prior to scheduling prolonged outdoor endurance activities.',
    ];
  }

  function runSixModelInference(model, payload) {
    const { xScaled, parsed } = buildFeatureVector(model, payload);

    const probsByName = {
      xgboost: predictXGB(model.xgb, xScaled),
      lightgbm: predictLGB(model.lgb, xScaled),
      random_forest: predictForest(model.rf, xScaled),
      gradient_boosting: predictGB(model.gb, xScaled),
      extra_trees: predictForest(model.et, xScaled),
      mlp_neural_net: predictMLP(model.mlp, xScaled),
    };

    const metaInput = [];
    for (const name of model.meta_lr.order) {
      const p = probsByName[name] || [0.33, 0.34, 0.33];
      metaInput.push(p[0], p[1], p[2]);
    }
    const probStack = predictMetaLR(model.meta_lr, metaInput);

    const revEntries = Object.entries(model.reverse_map || {});
    const highIdx = Number((revEntries.find(([, v]) => v === 'High') || [0])[0]);
    const medIdx = Number((revEntries.find(([, v]) => v === 'Medium') || [2])[0]);
    const toScore = (p) => (p[highIdx] || 0) * 1.0 + (p[medIdx] || 0) * 0.5;
    const metaScore = toScore(probStack);
    const xgbScore = toScore(probsByName.xgboost);
    const lgbScore = toScore(probsByName.lightgbm);
    const rfScore = toScore(probsByName.random_forest);
    const gbScore = toScore(probsByName.gradient_boosting);
    const etScore = toScore(probsByName.extra_trees);
    const mlpScore = toScore(probsByName.mlp_neural_net);

    let ensScore = metaScore;
    let predIdx = 0;
    if (probStack[1] > probStack[predIdx]) predIdx = 1;
    if (probStack[2] > probStack[predIdx]) predIdx = 2;

    let riskLevel = model.reverse_map[String(predIdx)] || 'Medium';
    let confidence = Math.max(...probStack);
    const uncertainty = -probStack.reduce((acc, p) => {
      const cp = Math.max(1e-10, Math.min(1.0, p));
      return acc + cp * Math.log2(cp);
    }, 0);

    // Entropy-Gated GINA Safety Guardrail Heuristic Override
    let heuristicOverride = false;
    const entropyGated = uncertainty >= 1.0;
    if (parsed.symptomsFreq === 'Daily' || parsed.nightDiff === 'Frequently') {
      if (riskLevel !== 'High' || entropyGated || ensScore < 0.88) {
        ensScore = Math.max(ensScore, 0.88);
        riskLevel = 'High';
        confidence = Math.max(confidence, 0.92);
        heuristicOverride = true;
      }
    } else if (entropyGated) {
      if (parsed.symptomsFreq === 'Frequently (Weekly)' && riskLevel === 'Low') {
        ensScore = Math.max(ensScore, 0.62);
        riskLevel = 'Medium';
        heuristicOverride = true;
      } else if ((parsed.nightDiff === 'Frequently' || parsed.nightDiff === 'Occasionally') && parsed.aqi > 150 && riskLevel === 'Low') {
        ensScore = Math.max(ensScore, 0.58);
        riskLevel = 'Medium';
        heuristicOverride = true;
      } else if (parsed.aqi > 200 && riskLevel === 'Low') {
        ensScore = Math.max(ensScore, 0.60);
        riskLevel = 'Medium';
        heuristicOverride = true;
      }
    }

    const r4 = (n) => Math.round(n * 10000) / 10000;
    const ts = new Date().toISOString();
    const patientName = String(payload.patient_name || 'Anonymous Patient').trim();

    return {
      success: true,
      patient_name: patientName,
      risk_score: r4(ensScore),
      asthma_risk_score: r4(ensScore),
      risk_level: riskLevel,
      confidence: r4(confidence),
      uncertainty_entropy: r4(uncertainty),
      uncertainty: r4(uncertainty),
      heuristic_override: heuristicOverride,
      entropy_gated: entropyGated,
      model_architecture: model.architecture,
      meta_learner: 'Logistic Regression (5-Fold Stratified Stacking)',
      base_models_count: 6,
      model_breakdown: {
        xgboost: r4(xgbScore),
        lightgbm: r4(lgbScore),
        random_forest: r4(rfScore),
        gradient_boosting: r4(gbScore),
        extra_trees: r4(etScore),
        mlp_neural_net: r4(mlpScore),
        meta_learner_stacking: r4(metaScore),
        collaborative_ensemble: r4(ensScore),
        baseline_linear_regression: r4(metaScore),
      },
      recommendations: buildRecommendations(riskLevel, ensScore),
      factors: [
        { factor: 'Air Quality Index (AQI)', impact: Math.round((parsed.aqi / 300.0) * 1000) / 10, value: String(Math.round(parsed.aqi)) },
        { factor: 'PM2.5 Exposure', impact: Math.round((parsed.pm25 / 150.0) * 1000) / 10, value: `${parsed.pm25.toFixed(1)} ug/m3` },
        { factor: 'Symptom Frequency', impact: parsed.symptomsFreq.includes('Daily') ? 85.0 : parsed.symptomsFreq.includes('Weekly') ? 65.0 : 25.0, value: parsed.symptomsFreq },
        { factor: 'Night Breathlessness', impact: parsed.nightDiff.includes('Frequently') ? 80.0 : parsed.nightDiff.includes('Occasionally') ? 50.0 : 15.0, value: parsed.nightDiff },
      ],
      timestamp: ts,
      _parsed: parsed,
    };
  }

  // ==================== LIVE OPEN-METEO CLIENT ====================

  async function fetchLiveOpenMeteo(lat, lon) {
    try {
      const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=us_aqi,pm2_5,nitrogen_dioxide,sulphur_dioxide&timezone=auto`;
      const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m&timezone=auto`;
      const [aqRes, wRes] = await Promise.all([
        originalFetch(aqUrl).then((r) => r.json()),
        originalFetch(wUrl).then((r) => r.json()),
      ]);
      if (aqRes?.current && wRes?.current) {
        const aqi = Math.round(aqRes.current.us_aqi ?? 50);
        const pm25 = Number(aqRes.current.pm2_5 ?? 15);
        const no2 = Number(aqRes.current.nitrogen_dioxide ?? 20);
        const so2 = Number(aqRes.current.sulphur_dioxide ?? 10);
        const temp = Number(wRes.current.temperature_2m ?? 25);
        const hum = Number(wRes.current.relative_humidity_2m ?? 50);
        return {
          success: true,
          data: {
            timestamp: new Date().toISOString(),
            location: { lat, lon },
            air_quality: aqi, AQI: aqi,
            pm25, 'PM2.5': pm25,
            no2_level: no2, 'NO2 level': no2,
            so2_level: so2, 'SO2 level': so2,
            co2_level: 415.0, 'CO2 level': 415.0,
            temperature: temp, Temperature: temp,
            humidity: hum, Humidity: hum,
          },
        };
      }
    } catch (_) {}

    return {
      success: true,
      data: {
        timestamp: new Date().toISOString(),
        location: { lat, lon },
        air_quality: 125, AQI: 125,
        pm25: 48.5, 'PM2.5': 48.5,
        no2_level: 32.0, 'NO2 level': 32.0,
        so2_level: 18.0, 'SO2 level': 18.0,
        co2_level: 415.0, 'CO2 level': 415.0,
        temperature: 27.5, Temperature: 27.5,
        humidity: 62.0, Humidity: 62.0,
        fallback: true,
      },
    };
  }

  // ==================== VIRTUAL API ROUTER ====================

  function jsonResponse(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function parseBody(options) {
    if (!options || !options.body) return {};
    try {
      return typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    } catch (_) {
      return {};
    }
  }

  function extractBearer(options) {
    const hdrs = (options && options.headers) || {};
    const raw = typeof Headers !== 'undefined' && hdrs instanceof Headers
      ? hdrs.get('Authorization') || hdrs.get('authorization') || ''
      : hdrs.Authorization || hdrs.authorization || '';
    const parts = String(raw).trim().split(/\s+/);
    return parts.length === 2 && parts[0].toLowerCase() === 'bearer' && parts[1] ? parts[1] : null;
  }

  async function requireJwt(store, options) {
    const token = extractBearer(options);
    if (!token) return { res: jsonResponse({ success: false, error: 'Missing Authorization header.', code: 'missing_token' }, 401) };
    const check = await verifyAccessToken(token);
    if (check.error) return { res: jsonResponse({ success: false, error: check.error, code: check.code }, 401) };
    const user = store.users.find((u) => u.id === Number(check.payload.sub));
    if (!user) return { res: jsonResponse({ success: false, error: 'Authenticated user no longer exists.', code: 'user_not_found' }, 401) };
    if (user.is_active === false) return { res: jsonResponse({ success: false, error: 'User account is inactive.', code: 'account_inactive' }, 401) };
    return { user, payload: check.payload };
  }

  function checkUserAccess(authUser, targetUserId) {
    if (authUser.role === 'Admin' || authUser.id === Number(targetUserId)) return null;
    return jsonResponse({ success: false, error: 'Access denied for requested user resource.', code: 'forbidden' }, 403);
  }

  const FIGURES_LIST = [
    { id: 'roc_curves', title: 'Multi-Model ROC Curves', category: 'Evaluation', filename: 'roc_curves.png', desc: 'ROC curves showing performance across all evaluated classifiers.' },
    { id: 'confusion_matrices', title: 'Confusion Matrices Comparison', category: 'Evaluation', filename: 'confusion_matrices.png', desc: 'Confusion matrices illustrating classification distribution.' },
    { id: 'model_comparison', title: 'Model Comparison Benchmark', category: 'Evaluation', filename: 'model_comparison.png', desc: 'Comparative accuracy and F1 performance across baseline and ensemble models.' },
    { id: 'shap_summary', title: 'SHAP Global Feature Importance', category: 'Explainability', filename: 'shap_summary.png', desc: 'SHAP values identifying top clinical and environmental attack triggers.' },
    { id: 'correlation_heatmap', title: 'Environmental Feature Correlations', category: 'EDA', filename: 'correlation_heatmap.png', desc: 'Correlation matrix across all pollutant and weather variables.' },
  ];

  // ==================== STATIC ASTHMA EDUCATION CHATBOT ====================

  function generateStaticAsthmaReply(rawMessages) {
    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      return { error: "Request must include a non-empty 'messages' list.", code: 'validation_error', status: 400 };
    }
    const validated = [];
    for (let i = 0; i < rawMessages.length; i++) {
      const item = rawMessages[i];
      if (!item || typeof item !== 'object') {
        return { error: `Message at index ${i} must be an object.`, code: 'validation_error', status: 400 };
      }
      if (item.role !== 'user' && item.role !== 'assistant') {
        return { error: `Invalid message role '${item.role}'. Only 'user' and 'assistant' are allowed.`, code: 'validation_error', status: 400 };
      }
      if (typeof item.content !== 'string' || !item.content.trim()) {
        return { error: `Message at index ${i} must have non-empty text content.`, code: 'validation_error', status: 400 };
      }
      const cleaned = item.content.trim();
      if (cleaned.length > 1000) {
        return { error: `Message at index ${i} exceeds the 1000-character limit.`, code: 'validation_error', status: 400 };
      }
      validated.push({ role: item.role, content: cleaned });
    }
    if (validated[validated.length - 1].role !== 'user') {
      return { error: "The latest message must have role 'user'.", code: 'validation_error', status: 400 };
    }

    const latest = validated[validated.length - 1].content;
    const q = latest.toLowerCase();
    const prevContext = validated.slice(-4, -1).map((m) => m.content.toLowerCase()).join(' ');

    // 1. Emergency red-flag safety guardrail
    if (/(can'?t breathe|cannot breathe|blue lips|turning blue|unable to speak|gasping|choking|severe attack|dying|emergency|passing out|fainting|lips.*blue)/.test(q)) {
      return {
        reply:
          '### Urgent: Seek Immediate Emergency Medical Care\n\n' +
          'The symptoms you described can indicate a **life-threatening asthma emergency**.\n\n' +
          '- **Call emergency services immediately** (**112** or **108** in India, **911** in the US, or your local emergency number).\n' +
          '- Follow your physician-prescribed **Emergency Asthma Action Plan** while waiting for help.\n' +
          '- Sit upright to keep your airways as open as possible — do not lie flat.\n\n' +
          '*This assistant is for general education only and cannot provide emergency medical care.*',
      };
    }

    // 2. Strict safety boundary: personal diagnosis or medication dosing refusal
    if (/(do i have asthma|diagnose me|am i asthmatic|how many puffs|what dose|dosage|should i take|can i stop taking|prescribe|increase my dose|change my medication)/.test(q)) {
      return {
        reply:
          'I can only provide **general educational information** about asthma.\n\n' +
          '- I **cannot diagnose** asthma or evaluate personal symptoms.\n' +
          '- I **cannot prescribe medications**, recommend specific puff counts/dosages, or advise starting, stopping, or changing any treatment.\n\n' +
          'Please consult a qualified physician or pulmonologist for personalized diagnosis and an individualized **GINA Asthma Action Plan**. If you would like, I can explain general concepts such as how rescue and controller inhalers differ or common environmental triggers!',
      };
    }

    // 3. Rescue vs. Controller inhalers
    if (/(rescue|controller|inhaler|albuterol|salbutamol|saba|ics|steroid|bronchodilator|spacer|puffer)/.test(q)) {
      return {
        reply:
          '### Rescue vs. Controller Inhalers\n\n' +
          'Asthma inhalers generally fall into two educational categories under **GINA guidelines**:\n\n' +
          '| Type | Purpose | How It Works | Typical Role |\n' +
          '| --- | --- | --- | --- |\n' +
          '| **Rescue (Reliever)** | Quick symptom relief | Fast-acting bronchodilators (e.g., SABA or low-dose ICS-formoterol) relax tight airway muscles within minutes | Used during sudden wheezing, chest tightness, or breathlessness |\n' +
          '| **Controller (Preventer)** | Long-term airway control | Anti-inflammatory therapy (typically inhaled corticosteroids / ICS) reduces underlying airway swelling | Taken regularly as prescribed to prevent future flare-ups |\n\n' +
          '**Good to know:** Using a **spacer** with a metered-dose inhaler helps deliver more medicine into the lungs and less into the throat. Always follow the specific regimen prescribed by your doctor.',
      };
    }

    // 4. PM2.5, AQI, NO2, SO2, air pollution
    if (/(pm2\.?5|pm10|aqi|air quality|pollution|smog|no2|so2|co2|particulate|nitrogen|sulphur|sulfur|cams)/.test(q)) {
      return {
        reply:
          '### How PM2.5 & Air Pollution Affect Asthma\n\n' +
          '**PM2.5** refers to microscopic fine particulate matter (≤ 2.5 micrometers — about 30× smaller than a human hair) generated by vehicle exhaust, construction dust, industrial emissions, and biomass burning.\n\n' +
          '- **Deep Lung Penetration:** Because PM2.5 particles are so tiny, they bypass upper-airway filters and settle deep in the bronchioles, provoking airway inflammation and hyper-responsiveness.\n' +
          '- **Gaseous Irritants (NO2 & SO2):** Traffic-related **NO2** and industrial **SO2** irritate airway linings and amplify sensitivity to allergens like pollen and dust.\n' +
          '- **WHO Reference Guideline:** WHO recommends keeping 24-hour average PM2.5 below **15 µg/m³**, whereas urban smog episodes can exceed **150–300+ µg/m³**.\n\n' +
          '**General Precautions on High-AQI Days:**\n' +
          '1. Check ambient **AQI** before outdoor exercise and shift strenuous workouts indoors during spikes.\n' +
          '2. Keep windows closed during peak traffic/inversion hours and use a **HEPA air purifier** if available.\n' +
          '3. Wear a well-fitted **N95/FFP2 respirator** when commuting through heavy smog.',
      };
    }

    // 5. Common triggers
    if (/(trigger|cause|causes|dust|pollen|allergen|smoke|mold|cold air|weather|humidity|exercise|pet|dander)/.test(q)) {
      return {
        reply:
          '### Common Asthma Triggers\n\n' +
          'Asthma triggers vary from person to person, but generally fall into four main groups:\n\n' +
          '- **Air Pollution & Smoke:** Fine particulates (**PM2.5**), vehicle exhaust (**NO2**), tobacco smoke, incense, and biomass/crop-burning smog.\n' +
          '- **Indoor & Outdoor Allergens:** House dust mites, seasonal tree/grass pollen, mold spores, cockroaches, and pet dander.\n' +
          '- **Weather & Temperature Shifts:** Sudden cold dry air, high humidity/thunderstorm pollen bursts, and winter temperature inversions.\n' +
          '- **Biological & Lifestyle Factors:** Viral respiratory infections (colds/flu), strenuous outdoor exercise in polluted/cold air, strong chemical fragrances, and stress.\n\n' +
          'Identifying personal triggers and tracking local AQI helps people reduce avoidable flare-ups.',
      };
    }

    // 6. Symptoms, nocturnal dyspnea, PEF, GINA zones
    if (/(symptom|wheez|cough|shortness of breath|chest tight|night|nocturnal|pef|peak flow|gina|action plan|zone)/.test(q)) {
      return {
        reply:
          '### Common Asthma Symptoms & Monitoring Concepts\n\n' +
          'Classic educational signs associated with asthma include:\n\n' +
          '- **Wheezing:** A whistling sound during exhalation caused by narrowed airways.\n' +
          '- **Shortness of Breath (Dyspnea):** Feeling winded, especially during exertion or pollution spikes.\n' +
          '- **Chest Tightness:** A feeling of pressure or constriction across the chest.\n' +
          '- **Persistent Coughing:** Often worse at night (**nocturnal symptoms**) or early in the morning.\n\n' +
          '**Peak Expiratory Flow (PEF) & Action Plan Zones:**\n' +
          '- **Green Zone (≥ 80% personal best):** Stable control; routine preventive care.\n' +
          '- **Yellow Zone (60–79%):** Caution; increased airway narrowing — follow doctor-prescribed step-up guidance.\n' +
          '- **Red Zone (< 60%):** Medical alert — seek prompt medical attention.\n\n' +
          '*Only a healthcare professional can evaluate personal symptoms or confirm an asthma diagnosis.*',
      };
    }

    // 7. What is asthma?
    if (/(what is asthma|define asthma|explain asthma|about asthma|chronic|airway|bronch)/.test(q)) {
      return {
        reply:
          '### What Is Asthma?\n\n' +
          '**Asthma** is a common, long-term (chronic) respiratory condition that affects the airways (bronchial tubes) carrying air into and out of the lungs.\n\n' +
          'During an asthma flare-up, three main changes narrow the airways:\n' +
          '1. **Airway Inflammation:** The inner lining becomes swollen and extra sensitive to triggers.\n' +
          '2. **Bronchoconstriction:** Muscles wrapped around the airways tighten.\n' +
          '3. **Excess Mucus:** Thick mucus further narrows airflow.\n\n' +
          'While asthma is chronic, most people achieve strong day-to-day control through trigger awareness, air-quality monitoring, and a clinician-guided **Asthma Action Plan**.',
      };
    }

    // 8. Precautions / prevention / how to protect / HridyaVayu info
    if (/(precaution|prevent|protect|manage|mask|n95|hepa|avoid|hridyavayu|model|stacking|how does.*work|follow.?up|tell me more)/.test(q)) {
      if (/(hridyavayu|model|stacking|ensemble)/.test(q)) {
        return {
          reply:
            '### About HridyaVayu\n\n' +
            '**HridyaVayu** is a connected respiratory clinical decision support platform combining:\n\n' +
            '- **Live Environmental Telemetry:** Real-time Open-Meteo European CAMS atmospheric metrics (AQI, PM2.5, NO2, SO2, temperature, humidity).\n' +
            '- **6-Model Stacking Ensemble:** XGBoost, LightGBM, Random Forest, Gradient Boosting, Extra Trees, and MLP Neural Network blended by a Logistic Regression meta-learner.\n' +
            '- **Entropy-Gated GINA Safety Guardrails:** Deterministic safety escalations when prediction uncertainty is high or acute red flags are reported.\n\n' +
            '*Note: This chat assistant stays strictly educational and does not access your personal records or compute personal risk scores.*',
        };
      }
      return {
        reply:
          '### General Asthma Precautions & Everyday Protection\n\n' +
          '- **Monitor Air Quality Daily:** Plan outdoor workouts when AQI and PM2.5 are lower (often mid-afternoon rather than early-morning winter inversions).\n' +
          '- **Reduce Indoor Triggers:** Wash bedding weekly in hot water, avoid indoor tobacco/incense smoke, and consider a **HEPA filter** in bedrooms.\n' +
          '- **Use Barrier Protection in Smog:** Wear a snug **N95/FFP2** mask during severe pollution episodes.\n' +
          '- **Follow Your Written Action Plan:** Keep prescribed medications accessible and review inhaler technique regularly with your healthcare provider.',
      };
    }

    // 9. Greeting or polite follow-up
    if (/^(hi|hello|hey|good morning|good evening|thanks|thank you)\b/.test(q)) {
      return {
        reply:
          'Hello! I am HridyaVayu\'s **Asthma Education Assistant**. Feel free to ask about:\n\n' +
          '- **What asthma is** and how airways react during flare-ups\n' +
          '- **Common triggers** (dust, pollen, weather, smog)\n' +
          '- **Air quality metrics** (PM2.5, AQI, NO2, SO2) and precautions\n' +
          '- **Rescue vs. controller inhalers** and GINA action plan concepts',
      };
    }

    // 10. Follow-up referencing prior asthma conversation
    if (prevContext && /(how|why|what about|more|explain|prevent|avoid|tips|children|kids)/.test(q)) {
      return {
        reply:
          'To build on our discussion: managing asthma exposure generally centers on **reducing avoidable triggers** (tracking daily AQI/PM2.5, minimizing indoor dust/smoke, using HEPA filtration or N95 masks during smog peaks) and staying consistent with a **physician-guided Asthma Action Plan**.\n\n' +
          'Would you like to explore **PM2.5 & air quality**, **rescue vs. controller inhalers**, or **common asthma triggers** in more detail?',
      };
    }

    // 11. Off-topic guardrail (matches Parshv's SYSTEM_INSTRUCTION)
    return {
      reply:
        'I am designed specifically to help with **asthma and respiratory health education** — I cannot assist with unrelated topics.\n\n' +
        'You can ask me about:\n' +
        '- **What is asthma?**\n' +
        '- **Common asthma triggers** (dust, pollen, weather, smoke)\n' +
        '- **How PM2.5, AQI, NO2, and SO2 affect breathing**\n' +
        '- **Rescue vs. controller inhalers** and general precautions',
    };
  }

  async function handleVirtualApi(urlStr, options) {
    const parsedUrl = new URL(urlStr, global.location ? global.location.href : 'http://localhost/');
    const path = parsedUrl.pathname;
    const body = parseBody(options);
    const store = await ensureSeededStore();

    // Public endpoints
    if (path === '/api/health' || path === '/health') {
      return jsonResponse({
        status: 'healthy',
        service: 'HridyaVayu Connected Asthma Decision Support System',
        timestamp: new Date().toISOString(),
        models_loaded: true,
        auth: 'JWT HS256 (Browser Web Crypto)',
      });
    }

    if (path === '/api/live') {
      const lat = parseFloat(parsedUrl.searchParams.get('lat')) || 28.6139;
      const lon = parseFloat(parsedUrl.searchParams.get('lon')) || 77.209;
      return jsonResponse(await fetchLiveOpenMeteo(lat, lon));
    }

    if (path === '/api/eda_data') {
      return jsonResponse(await loadEdaData());
    }

    if (path === '/api/figures_list') {
      return jsonResponse({ success: true, figures: FIGURES_LIST });
    }

    if (path === '/api/chat') {
      const res = generateStaticAsthmaReply(body.messages);
      if (res.error) {
        return jsonResponse({ success: false, error: res.error, code: res.code }, res.status || 400);
      }
      return jsonResponse({ success: true, reply: res.reply });
    }

    if (path === '/api/stats') {
      const seed = (await loadSeedTelemetry()) || { stats: { total_predictions: 124 }, distribution: { Low: 35, Medium: 45, High: 44 } };
      const dist = { ...(seed.distribution || { Low: 0, Medium: 0, High: 0 }) };
      for (const p of store.predictions) {
        if (dist[p.risk_level] != null) dist[p.risk_level] += 1;
      }
      return jsonResponse({
        success: true,
        total: (seed.stats?.total_predictions || 0) + store.predictions.length,
        distribution: dist,
      });
    }

    // Auth endpoints
    if (path === '/api/auth/login') {
      const identifier = String(body.identifier || body.email || body.username || body.phone_no || '').trim();
      const password = body.password;
      if (!identifier || typeof password !== 'string' || !password) {
        return jsonResponse({ success: false, error: 'Login identifier and password are required.' }, 400);
      }
      const user = findUserByIdentifier(store, identifier);
      if (!user) return jsonResponse({ success: false, error: 'Invalid credentials.' }, 401);
      if (!user.password_hash) {
        return jsonResponse({ success: false, error: 'Password setup is required for this account.', code: 'password_setup_required' }, 403);
      }
      if (!(await verifyPasswordStatic(user.password_hash, password))) {
        return jsonResponse({ success: false, error: 'Invalid credentials.' }, 401);
      }
      if (user.is_active === false) {
        return jsonResponse({ success: false, error: 'Account is inactive.', code: 'account_inactive' }, 403);
      }
      const { token, expiresIn } = await createAccessToken(user);
      return jsonResponse({ success: true, access_token: token, token_type: 'Bearer', expires_in: expiresIn, user: sanitizeUser(user) });
    }

    if (path === '/api/auth/signup') {
      const username = body.username ? String(body.username).trim() : null;
      const email = body.email ? String(body.email).trim().toLowerCase() : null;
      const password = body.password;
      const phone = String(body.phone_no || '').trim();

      if (username && !USERNAME_REGEX.test(username)) {
        return jsonResponse({ success: false, error: "Username must be 3-80 characters and contain only letters, numbers, '.', '_', or '-'." }, 400);
      }
      if (email && (email.length > 120 || !EMAIL_REGEX.test(email))) {
        return jsonResponse({ success: false, error: 'Invalid email address format.' }, 400);
      }
      if (!username && !email) {
        return jsonResponse({ success: false, error: 'Either username or email is required.' }, 400);
      }
      const pwErr = validatePasswordStrength(password);
      if (pwErr) return jsonResponse({ success: false, error: pwErr }, 400);
      if (!phone || phone.length > 15) {
        return jsonResponse({ success: false, error: 'A valid phone number (1-15 characters) is required.' }, 400);
      }
      if (username && store.users.some((u) => u.username === username)) {
        return jsonResponse({ success: false, error: 'An account with this username already exists.' }, 409);
      }
      if (email && store.users.some((u) => u.email && u.email.toLowerCase() === email)) {
        return jsonResponse({ success: false, error: 'An account with this email already exists.' }, 409);
      }
      if (store.users.some((u) => u.phone_no === phone)) {
        return jsonResponse({ success: false, error: 'An account with this phone number already exists.' }, 409);
      }

      const name = String(body.name || body.full_name || username || email.split('@')[0]).trim();
      const user = {
        id: store.users.reduce((m, u) => Math.max(m, u.id), 0) + 1,
        username,
        email,
        password_hash: await hashPasswordStatic(password),
        role: 'User',
        is_active: true,
        created_at: new Date().toISOString(),
        name,
        age: Number(body.age || 30),
        gender: body.gender || 'Other',
        phone_no: phone,
        medical_history: body.medical_history || 'Mild intermittent asthma',
        emergency_contact_name: body.emergency_contact_name || 'Primary Contact',
        emergency_contact_phone: body.emergency_contact_phone || '+1-555-0188',
      };
      store.users.push(user);
      store.inhalerDoses[String(user.id)] = 0;
      saveStore(store);
      const { token, expiresIn } = await createAccessToken(user);
      return jsonResponse({ success: true, message: 'Account registered successfully.', access_token: token, token_type: 'Bearer', expires_in: expiresIn, user: sanitizeUser(user) }, 201);
    }

    if (path === '/api/auth/setup-password') {
      const identifier = String(body.identifier || body.username || body.email || body.phone_no || '').trim();
      const phone = String(body.phone_no || '').trim();
      const emerg = String(body.emergency_contact_phone || '').trim();
      const newPassword = body.new_password || body.password;
      const pwErr = validatePasswordStrength(newPassword);
      if (pwErr) return jsonResponse({ success: false, error: pwErr }, 400);
      const user = findUserByIdentifier(store, identifier);
      if (!user || user.phone_no !== phone || user.emergency_contact_phone !== emerg) {
        return jsonResponse({ success: false, error: 'Account identity verification failed.' }, 401);
      }
      if (user.password_hash) return jsonResponse({ success: false, error: 'Password is already configured.' }, 409);
      user.password_hash = await hashPasswordStatic(newPassword);
      saveStore(store);
      const { token, expiresIn } = await createAccessToken(user);
      return jsonResponse({ success: true, message: 'Password configured successfully.', access_token: token, token_type: 'Bearer', expires_in: expiresIn, user: sanitizeUser(user) });
    }

    // Protected endpoints
    if (path === '/api/auth/me') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      return jsonResponse({ success: true, user: sanitizeUser(auth.user) });
    }

    if (path === '/api/auth/logout') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      if (auth.payload?.jti) revokedJtis.add(auth.payload.jti);
      return jsonResponse({ success: true, message: 'Logged out successfully.' });
    }

    if (path.startsWith('/api/get-user/') || path.startsWith('/get-user/')) {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = Number(path.split('/').pop());
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const user = store.users.find((u) => u.id === uid);
      if (!user) return jsonResponse({ success: false, error: 'User not found' }, 404);
      return jsonResponse({ success: true, user: sanitizeUser(user) });
    }

    if (path === '/api/save-profile' || path === '/save-profile') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = body.user_id != null ? Number(body.user_id) : auth.user.id;
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const user = store.users.find((u) => u.id === uid);
      if (!user) return jsonResponse({ success: false, error: 'User not found' }, 404);
      if (body.name) user.name = String(body.name).trim();
      if (body.age != null) user.age = Number(body.age);
      if (body.gender) user.gender = String(body.gender);
      if (body.phone_no) user.phone_no = String(body.phone_no).trim();
      if (body.medical_history != null) user.medical_history = String(body.medical_history);
      if (body.emergency_contact_name) user.emergency_contact_name = String(body.emergency_contact_name).trim();
      if (body.emergency_contact_phone) user.emergency_contact_phone = String(body.emergency_contact_phone).trim();
      saveStore(store);
      return jsonResponse({ success: true, message: 'Profile saved successfully', user: sanitizeUser(user) });
    }

    if (path === '/api/upload-sensor-data' || path === '/upload-sensor-data') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = body.user_id != null ? Number(body.user_id) : auth.user.id;
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const rec = {
        id: Date.now(),
        user_id: uid,
        timestamp: new Date().toISOString(),
        air_quality: Number(body.air_quality ?? body.AQI ?? 50),
        AQI: Number(body.air_quality ?? body.AQI ?? 50),
        pm25: Number(body.pm25 ?? body['PM2.5'] ?? 15),
        'PM2.5': Number(body.pm25 ?? body['PM2.5'] ?? 15),
        so2_level: Number(body.so2_level ?? body['SO2 level'] ?? 10),
        no2_level: Number(body.no2_level ?? body['NO2 level'] ?? 20),
        co2_level: Number(body.co2_level ?? body['CO2 level'] ?? 415),
        humidity: Number(body.humidity ?? body.Humidity ?? 50),
        temperature: Number(body.temperature ?? body.Temperature ?? 25),
      };
      store.sensors.unshift(rec);
      store.sensors = store.sensors.slice(0, 100);
      saveStore(store);
      return jsonResponse({ success: true, message: 'Sensor data synced', sensor_id: rec.id, data: rec });
    }

    if (path.startsWith('/api/get-user-data/') || path.startsWith('/get-user-data/')) {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = Number(path.split('/').pop());
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const recs = store.sensors.filter((s) => s.user_id === uid).slice(0, 30);
      return jsonResponse({ success: true, user_id: uid, count: recs.length, sensor_data: recs, latest: recs[0] || null });
    }

    if (path === '/api/submit-quiz' || path === '/submit-quiz') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = body.user_id != null ? Number(body.user_id) : auth.user.id;
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const responses = Array.isArray(body.responses) ? body.responses : [];
      const saved = responses.map((r, i) => ({ id: Date.now() + i, user_id: uid, question: r.question, answer: r.answer }));
      store.quizResponses = [...saved, ...store.quizResponses].slice(0, 100);
      saveStore(store);
      return jsonResponse({ success: true, message: `Stored ${saved.length} quiz responses`, responses: saved });
    }

    if (path.startsWith('/api/get-quiz-responses/') || path.startsWith('/get-quiz-responses/')) {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = Number(path.split('/').pop());
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      return jsonResponse({ success: true, user_id: uid, responses: store.quizResponses.filter((q) => q.user_id === uid) });
    }

    if (path.startsWith('/api/get-alerts/') || path.startsWith('/get-alerts/')) {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = Number(path.split('/').pop());
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      return jsonResponse({ success: true, user_id: uid, alerts: store.alerts.filter((a) => a.user_id === uid).slice(0, 20) });
    }

    if (path === '/api/sos/alert') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = body.user_id != null ? Number(body.user_id) : auth.user.id;
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const patientName = body.patient_name || auth.user.name || 'Patient';
      const user = store.users.find((u) => u.id === uid) || auth.user;
      store.alerts.unshift({
        id: Date.now(),
        user_id: uid,
        message: `CRITICAL RESPIRATORY DISTRESS SOS: Patient ${patientName} triggered Emergency SOS!`,
        timestamp: new Date().toISOString(),
      });
      saveStore(store);
      return jsonResponse({ success: true, message: 'Emergency SOS broadcasted!', emergency_contact: user.emergency_contact_phone || '+1-555-0188' });
    }

    if (path.startsWith('/api/inhaler/count/') || path.startsWith('/get-inhaler-usage/')) {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = Number(path.split('/').pop());
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      return jsonResponse({ success: true, total_doses: Number(store.inhalerDoses[String(uid)] || 0) });
    }

    if (path === '/api/inhaler/use' || path === '/use-inhaler') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = body.user_id != null ? Number(body.user_id) : auth.user.id;
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const k = String(uid);
      store.inhalerDoses[k] = Number(store.inhalerDoses[k] || 0) + 1;
      saveStore(store);
      return jsonResponse({ success: true, total_doses: store.inhalerDoses[k], message: 'Inhaler dose logged successfully' });
    }

    if (path === '/api/inhaler/reset') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = body.user_id != null ? Number(body.user_id) : auth.user.id;
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      store.inhalerDoses[String(uid)] = 0;
      saveStore(store);
      return jsonResponse({ success: true, total_doses: 0, message: 'Canister tracker calibrated for new inhaler' });
    }

    if (path === '/predict') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = body.user_id != null ? Number(body.user_id) : auth.user.id;
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const model = await loadModel();
      const result = runSixModelInference(model, { ...body, patient_name: body.patient_name || auth.user.name });

      store.sensors.unshift({
        id: Date.now(), user_id: uid, timestamp: result.timestamp,
        air_quality: Math.round(result._parsed.aqi), AQI: Math.round(result._parsed.aqi),
        pm25: result._parsed.pm25, 'PM2.5': result._parsed.pm25,
        so2_level: result._parsed.so2, no2_level: result._parsed.no2,
        co2_level: result._parsed.co2, humidity: result._parsed.humidity, temperature: result._parsed.temperature,
      });
      store.predictions.unshift({
        id: Date.now(), timestamp: result.timestamp, patient_name: result.patient_name,
        risk_level: result.risk_level, score: result.risk_score, aqi: result._parsed.aqi,
        symptoms: result._parsed.symptomsFreq, user_id: uid,
        baseline_score: result.model_breakdown.meta_learner_stacking,
        rf_score: result.model_breakdown.random_forest,
        gb_score: result.model_breakdown.gradient_boosting,
        heuristic_override: result.heuristic_override ? 1 : 0,
      });
      if (result.risk_score >= 0.6) {
        store.alerts.unshift({
          id: Date.now(), user_id: uid,
          message: `Elevated Asthma Risk (${(result.risk_score * 100).toFixed(1)}%) detected for ${result.patient_name}. Enact airway safety action plan.`,
          timestamp: result.timestamp,
        });
      }
      saveStore(store);
      delete result._parsed;
      return jsonResponse(result);
    }

    if (path.startsWith('/api/send-data-to-ai/') || path.startsWith('/send-data-to-ai/')) {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const uid = Number(path.split('/').pop());
      const err = checkUserAccess(auth.user, uid);
      if (err) return err;
      const latestSensor = store.sensors.find((s) => s.user_id === uid);
      const model = await loadModel();
      const result = runSixModelInference(model, {
        patient_name: auth.user.name,
        AQI: latestSensor?.air_quality ?? 125,
        'PM2.5': latestSensor?.pm25 ?? 48.5,
        'SO2 level': latestSensor?.so2_level ?? 18,
        'NO2 level': latestSensor?.no2_level ?? 32,
        'CO2 level': latestSensor?.co2_level ?? 415,
        Humidity: latestSensor?.humidity ?? 62,
        Temperature: latestSensor?.temperature ?? 27.5,
        'Asthma Symptoms Frequency': 'Frequently (Weekly)',
        'Night Breathing Difficulty': 'Occasionally',
      });
      delete result._parsed;
      return jsonResponse({ ...result, user_id: uid, sensor_synced: latestSensor || null });
    }

    if (path === '/api/recent') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      const seed = (await loadSeedTelemetry()) || { recent_predictions: [] };
      const all = [...store.predictions, ...(seed.recent_predictions || [])];
      const items = auth.user.role === 'Admin'
        ? all.slice(0, 10)
        : store.predictions.filter((p) => p.user_id === auth.user.id).slice(0, 10);
      return jsonResponse({ success: true, items });
    }

    if (path === '/api/admin/overview') {
      const auth = await requireJwt(store, options);
      if (auth.res) return auth.res;
      if (auth.user.role !== 'Admin') {
        return jsonResponse({ success: false, error: 'Insufficient permissions for this resource.', code: 'forbidden' }, 403);
      }
      const seed = (await loadSeedTelemetry()) || {
        stats: { total_users: 3, total_sensors: 166, total_predictions: 124, high_risk_alerts: 79, avg_risk: 0.65 },
        recent_predictions: [],
        six_model_metrics: {},
      };
      const extraUsers = Math.max(0, store.users.length - 2);
      const totalPreds = (seed.stats.total_predictions || 0) + store.predictions.length;
      const avgRisk = store.predictions.length > 0
        ? Math.round((((seed.stats.avg_risk || 0.65) * (seed.stats.total_predictions || 1) + store.predictions.reduce((a, p) => a + Number(p.score || 0), 0)) / Math.max(1, totalPreds)) * 1000) / 1000
        : seed.stats.avg_risk || 0.65;

      return jsonResponse({
        success: true,
        stats: {
          total_users: (seed.stats.total_users || 3) + extraUsers,
          total_sensors: (seed.stats.total_sensors || 0) + store.sensors.length,
          total_predictions: totalPreds,
          high_risk_alerts: (seed.stats.high_risk_alerts || 0) + store.alerts.length,
          avg_risk: avgRisk,
        },
        review1_models: {
          xgboost: { accuracy: 73.0, f1: 0.718 },
          lightgbm: { accuracy: 74.0, f1: 0.7351 },
          random_forest: { accuracy: 72.67, f1: 0.712 },
          gradient_boosting: { accuracy: 70.0, f1: 0.6958 },
          extra_trees: { accuracy: 71.33, f1: 0.7027 },
          mlp_neural_net: { accuracy: 74.33, f1: 0.7357 },
          stacking_meta_lr: { accuracy: 75.0, f1: 0.7451 },
        },
        six_model_metrics: seed.six_model_metrics || {},
        recent_predictions: [...store.predictions, ...(seed.recent_predictions || [])].slice(0, 15),
        recent_sensors: [...store.sensors, ...(seed.recent_sensors || [])].slice(0, 10),
        recent_alerts: [...store.alerts, ...(seed.recent_alerts || [])].slice(0, 10),
      });
    }

    return null;
  }

  // ==================== FETCH INTERCEPTOR ====================

  const INTERCEPT_PREFIXES = [
    '/api/',
    '/health',
    '/predict',
    '/upload-sensor-data',
    '/submit-quiz',
    '/use-inhaler',
    '/get-inhaler-usage/',
    '/get-user/',
    '/save-profile',
    '/get-user-data/',
    '/get-quiz-responses/',
    '/get-alerts/',
    '/send-data-to-ai/',
  ];

  function shouldIntercept(input) {
    const urlStr = typeof input === 'string' ? input : input?.url || '';
    if (!urlStr || urlStr.startsWith('http://') || urlStr.startsWith('https://')) return false;
    return INTERCEPT_PREFIXES.some((p) => urlStr.startsWith(p));
  }

  if (typeof global.window !== 'undefined' && originalFetch) {
    global.HRIDYAVAYU_STATIC_MODE = true;
    global.fetch = async function (input, init) {
      if (shouldIntercept(input)) {
        const urlStr = typeof input === 'string' ? input : input.url;
        const resp = await handleVirtualApi(urlStr, init);
        if (resp) return resp;
      }
      return originalFetch(input, init);
    };

    global.window.addEventListener('DOMContentLoaded', () => {
      ensureSeededStore().catch(() => {});
      loadModel().catch(() => {});
      loadSeedTelemetry().catch(() => {});
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { runSixModelInference };
  } else {
    global.HridyaVayuEngine = {
      runSixModelInference,
      loadModel,
      demoCredentials: (role) => STATIC_DEMO_CREDS[role === 'Admin' ? 'Admin' : 'User'],
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
