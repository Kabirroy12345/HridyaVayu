const DEFAULT_HEADERS = { 'Content-Type': 'application/json' };
const TOKEN_KEY = 'hridyavayu_token';

let unauthorizedHandler = null;

export function getAuthToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAuthToken() {
  setAuthToken(null);
  try {
    sessionStorage.removeItem('hridyavayu_user');
    localStorage.removeItem('hridyavayu_user');
    localStorage.removeItem('airguard_token');
  } catch {
    // Ignore storage errors
  }
}

export function decodeJwtPayload(token) {
  if (!token) return null;
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64));
  } catch {
    return null;
  }
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

async function requestJson(url, options = {}, { skipAuthRedirect = false } = {}) {
  const token = getAuthToken();
  const headers = {
    ...DEFAULT_HEADERS,
    ...(options.headers || {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { success: false, error: text || `HTTP ${res.status}` };
  }

  if (res.status === 401 && !skipAuthRedirect && typeof unauthorizedHandler === 'function') {
    unauthorizedHandler(data);
  }

  if (!res.ok) {
    const err = new Error(data?.error || data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  getHealth: () => requestJson('/api/health', {}, { skipAuthRedirect: true }),
  login: (payload) =>
    requestJson('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }, { skipAuthRedirect: true }),
  signup: (payload) =>
    requestJson('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }, { skipAuthRedirect: true }),
  setupPassword: (payload) =>
    requestJson('/api/auth/setup-password', { method: 'POST', body: JSON.stringify(payload) }, { skipAuthRedirect: true }),
  me: () => requestJson('/api/auth/me', {}, { skipAuthRedirect: true }),
  logout: () => requestJson('/api/auth/logout', { method: 'POST' }, { skipAuthRedirect: true }),
  getUserProfile: (userId) => requestJson(`/api/get-user/${userId}`),
  saveUserProfile: (payload) => requestJson('/api/save-profile', { method: 'POST', body: JSON.stringify(payload) }),
  getLiveAqi: (lat, lon) =>
    requestJson(`/api/live?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, {}, { skipAuthRedirect: true }),
  uploadSensorData: (payload) => requestJson('/api/upload-sensor-data', { method: 'POST', body: JSON.stringify(payload) }),
  getUserSensorHistory: (userId) => requestJson(`/api/get-user-data/${userId}`),
  submitQuiz: (payload) => requestJson('/api/submit-quiz', { method: 'POST', body: JSON.stringify(payload) }),
  getQuizResponses: (userId) => requestJson(`/api/get-quiz-responses/${userId}`),
  getUserAlerts: (userId) => requestJson(`/api/get-alerts/${userId}`),
  triggerSos: (payload) => requestJson('/api/sos/alert', { method: 'POST', body: JSON.stringify(payload) }),
  getInhalerCount: (userId) => requestJson(`/api/inhaler/count/${userId}`),
  logInhalerDose: (userId) => requestJson('/api/inhaler/use', { method: 'POST', body: JSON.stringify({ user_id: userId }) }),
  resetInhaler: (userId) => requestJson('/api/inhaler/reset', { method: 'POST', body: JSON.stringify({ user_id: userId }) }),
  predictRisk: (payload) => requestJson('/predict', { method: 'POST', body: JSON.stringify(payload) }),
  runAutoAssessment: (userId) => requestJson(`/api/send-data-to-ai/${userId}`, { method: 'POST' }),
  getAdminOverview: () => requestJson('/api/admin/overview'),
  getRecentPredictions: () => requestJson('/api/recent'),
  getRiskStats: () => requestJson('/api/stats', {}, { skipAuthRedirect: true }),
  getEdaData: () => requestJson('/api/eda_data', {}, { skipAuthRedirect: true }),
  getFiguresList: () => requestJson('/api/figures_list', {}, { skipAuthRedirect: true }),
  sendChatMessage: (messages) =>
    requestJson('/api/chat', { method: 'POST', body: JSON.stringify({ messages }) }, { skipAuthRedirect: true }),
};
