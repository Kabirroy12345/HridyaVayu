const DEFAULT_HEADERS = { 'Content-Type': 'application/json' };

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...DEFAULT_HEADERS,
      ...(options.headers || {}),
    },
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { success: false, error: text || `HTTP ${res.status}` };
  }

  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getHealth: () => requestJson('/api/health'),
  login: (payload) => requestJson('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  signup: (payload) => requestJson('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),
  getUserProfile: (userId) => requestJson(`/api/get-user/${userId}`),
  saveUserProfile: (payload) => requestJson('/api/save-profile', { method: 'POST', body: JSON.stringify(payload) }),
  getLiveAqi: (lat, lon) => requestJson(`/api/live?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`),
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
  getRiskStats: () => requestJson('/api/stats'),
  getEdaData: () => requestJson('/api/eda_data'),
  getFiguresList: () => requestJson('/api/figures_list'),
};
