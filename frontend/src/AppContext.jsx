import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearAuthToken, getAuthToken, setAuthToken, setUnauthorizedHandler } from './api';

const AppContext = createContext(null);

export const MONITORING_STATIONS = [
  { id: 'delhi', label: 'Delhi-NCR', lat: 28.6139, lon: 77.2090 },
  { id: 'bengaluru', label: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
  { id: 'mumbai', label: 'Mumbai', lat: 19.0760, lon: 72.8777 },
  { id: 'kolkata', label: 'Kolkata', lat: 22.5726, lon: 88.3639 },
  { id: 'lucknow', label: 'Lucknow', lat: 26.8467, lon: 80.9462 },
  { id: 'chennai', label: 'Chennai', lat: 13.0827, lon: 80.2707 },
];

const DEFAULT_ENV = {
  AQI: 125,
  PM25: 48.5,
  NO2: 32.0,
  SO2: 18.0,
  CO2: 415.0,
  Temperature: 27.5,
  Humidity: 62.0,
  stationId: 'delhi',
  stationLabel: 'Delhi-NCR',
  lat: 28.6139,
  lon: 77.2090,
  timestamp: null,
  isFallback: false,
  mode: 'live',
};

async function reverseGeocodeLabel(lat, lon) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const place = data.city || data.locality || data.principalSubdivision;
    return place ? `${place} (GPS)` : null;
  } catch {
    return null;
  }
}

async function ipLocationFallback() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch('https://ipwho.is/', { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.success && data.latitude && data.longitude) {
      return {
        lat: Number(data.latitude),
        lon: Number(data.longitude),
        label: data.city ? `${data.city} (IP)` : `Location (${Number(data.latitude).toFixed(2)}, ${Number(data.longitude).toFixed(2)})`,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }) {
  const [activeView, setActiveView] = useState('overview');
  const [patientStep, setPatientStep] = useState(1);

  // Migrate away from persistent localStorage user state to session-scoped JWT storage
  const [authToken, setAuthTokenState] = useState(() => {
    try {
      localStorage.removeItem('hridyavayu_user');
    } catch {
      // ignore
    }
    return getAuthToken();
  });

  const [currentUser, setCurrentUserState] = useState(() => {
    try {
      const token = getAuthToken();
      if (!token) return null;
      const saved = sessionStorage.getItem('hridyavayu_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [healthInfo, setHealthInfo] = useState({ status: 'checking', models_loaded: true });
  const [envData, setEnvData] = useState(DEFAULT_ENV);
  const [envLoading, setEnvLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const [dosesUsed, setDosesUsed] = useState(0);
  const [userAlerts, setUserAlerts] = useState([]);
  const [sensorHistory, setSensorHistory] = useState([]);
  const [selectedPatientForAssess, setSelectedPatientForAssess] = useState(null);
  const [toasts, setToasts] = useState([]);

  const [authModal, setAuthModal] = useState({ open: false, mode: 'login', role: 'User', redirectView: null });
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [doctorSummaryModal, setDoctorSummaryModal] = useState({ open: false, patient: null });
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [lightbox, setLightbox] = useState({ open: false, src: '', title: '' });

  const isAuthenticated = Boolean(currentUser && authToken);
  const isPhysician = Boolean(isAuthenticated && currentUser?.role === 'Admin');
  const isPatient = Boolean(isAuthenticated && currentUser?.role !== 'Admin');

  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const setAuthSession = useCallback((token, user) => {
    if (token && user) {
      setAuthToken(token);
      setAuthTokenState(token);
      setCurrentUserState(user);
      try {
        sessionStorage.setItem('hridyavayu_user', JSON.stringify(user));
      } catch {
        // ignore
      }
    } else {
      clearAuthToken();
      setAuthTokenState(null);
      setCurrentUserState(null);
    }
  }, []);

  const persistUser = useCallback((user, token) => {
    if (!user) {
      setAuthSession(null, null);
      return;
    }
    const activeToken = token || getAuthToken();
    if (activeToken) {
      setAuthSession(activeToken, user);
    } else {
      setCurrentUserState(user);
    }
  }, [setAuthSession]);

  const activeUserId = currentUser?.id || 1;

  const refreshPatientTelemetry = useCallback(async (uid) => {
    const token = getAuthToken();
    if (!token) return;
    const targetId = uid || activeUserId;
    try {
      const [inhalerRes, alertsRes, historyRes] = await Promise.all([
        api.getInhalerCount(targetId).catch(() => null),
        api.getUserAlerts(targetId).catch(() => null),
        api.getUserSensorHistory(targetId).catch(() => null),
      ]);
      if (inhalerRes?.success) setDosesUsed(Number(inhalerRes.total_doses || 0));
      if (alertsRes?.success) setUserAlerts(alertsRes.alerts || []);
      if (historyRes?.success) setSensorHistory(historyRes.sensor_data || []);
    } catch {
      // Background sync fallback
    }
  }, [activeUserId]);

  const syncLiveEnvironment = useCallback(async ({ useGps = false, lat, lon, stationId, stationLabel, silent = false } = {}) => {
    setEnvLoading(true);
    let targetLat = lat ?? envData.lat ?? 28.6139;
    let targetLon = lon ?? envData.lon ?? 77.2090;
    let targetStationId = stationId ?? envData.stationId ?? 'delhi';
    let label = stationLabel || envData.stationLabel || 'Delhi-NCR';

    if (useGps) {
      let gpsResolved = false;
      if (navigator.geolocation) {
        try {
          const pos = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: false,
              timeout: 12000,
              maximumAge: 60000,
            });
          });
          targetLat = Number(pos.coords.latitude.toFixed(4));
          targetLon = Number(pos.coords.longitude.toFixed(4));
          targetStationId = 'gps';
          const prettyPlace = await reverseGeocodeLabel(targetLat, targetLon);
          label = prettyPlace || `GPS (${targetLat.toFixed(2)}, ${targetLon.toFixed(2)})`;
          gpsResolved = true;
        } catch (geoErr) {
          const ipGeo = await ipLocationFallback();
          if (ipGeo) {
            targetLat = Number(ipGeo.lat.toFixed(4));
            targetLon = Number(ipGeo.lon.toFixed(4));
            targetStationId = 'gps';
            label = ipGeo.label;
            gpsResolved = true;
            if (!silent) addToast(`Browser GPS blocked (${geoErr?.message || 'denied'}); synced via IP location: ${label}`, 'info');
          } else if (!silent) {
            addToast(`Location unavailable (${geoErr?.message || 'permission denied'}). Check browser/Windows location permissions.`, 'error');
            setEnvLoading(false);
            return;
          }
        }
      } else {
        const ipGeo = await ipLocationFallback();
        if (ipGeo) {
          targetLat = Number(ipGeo.lat.toFixed(4));
          targetLon = Number(ipGeo.lon.toFixed(4));
          targetStationId = 'gps';
          label = ipGeo.label;
          gpsResolved = true;
        } else if (!silent) {
          addToast('Geolocation is not supported by this browser.', 'error');
          setEnvLoading(false);
          return;
        }
      }
      if (!gpsResolved && !silent) {
        setEnvLoading(false);
        return;
      }
    }

    try {
      const res = await api.getLiveAqi(targetLat, targetLon);
      if (res?.success && res.data) {
        const d = res.data;
        const nextEnv = {
          AQI: Number(d.AQI ?? d.air_quality ?? 125),
          PM25: Number(d['PM2.5'] ?? d.pm25 ?? 48.5),
          NO2: Number(d['NO2 level'] ?? d.no2_level ?? 32.0),
          SO2: Number(d['SO2 level'] ?? d.so2_level ?? 18.0),
          CO2: Number(d['CO2 level'] ?? d.co2_level ?? 415.0),
          Temperature: Number(d.Temperature ?? d.temperature ?? 27.5),
          Humidity: Number(d.Humidity ?? d.humidity ?? 62.0),
          stationId: targetStationId,
          stationLabel: label,
          lat: targetLat,
          lon: targetLon,
          timestamp: d.timestamp || new Date().toISOString(),
          isFallback: Boolean(d.fallback),
          mode: 'live',
        };
        setEnvData(nextEnv);
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

        if (getAuthToken() && currentUser) {
          api.uploadSensorData({
            user_id: activeUserId,
            air_quality: Math.round(nextEnv.AQI),
            pm25: nextEnv.PM25,
            no2_level: nextEnv.NO2,
            so2_level: nextEnv.SO2,
            co2_level: nextEnv.CO2,
            temperature: nextEnv.Temperature,
            humidity: nextEnv.Humidity,
          })
            .then(() => refreshPatientTelemetry(activeUserId))
            .catch(() => {});
        }

        if (!silent) {
          addToast(
            nextEnv.isFallback
              ? `Synced baseline telemetry for ${label} (offline fallback)`
              : `Synced live Open-Meteo CAMS data for ${label}`,
            'success'
          );
        }
      }
    } catch (err) {
      if (!silent) addToast(`Telemetry sync failed: ${err.message}`, 'error');
    } finally {
      setEnvLoading(false);
    }
  }, [activeUserId, addToast, currentUser, envData.lat, envData.lon, envData.stationId, envData.stationLabel, refreshPatientTelemetry]);

  // Register global 401 handler
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthSession(null, null);
      setDosesUsed(0);
      setActiveView('overview');
      setAuthModal({ open: true, mode: 'login', role: 'User', redirectView: null });
      addToast('Your JWT session expired or requires sign-in.', 'error');
    });
    return () => setUnauthorizedHandler(null);
  }, [addToast, setAuthSession]);

  // Verify existing JWT session on boot & check backend health
  useEffect(() => {
    api.getHealth()
      .then((h) => setHealthInfo(h))
      .catch(() => setHealthInfo({ status: 'offline', models_loaded: false }));
    syncLiveEnvironment({ useGps: true, silent: true });

    const existingToken = getAuthToken();
    if (existingToken) {
      api.me()
        .then((res) => {
          if (res?.success && res.user) {
            setAuthSession(existingToken, res.user);
            refreshPatientTelemetry(res.user.id);
          } else {
            setAuthSession(null, null);
          }
        })
        .catch(() => {
          setAuthSession(null, null);
        });
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      refreshPatientTelemetry(activeUserId);
    }
  }, [activeUserId, isAuthenticated, refreshPatientTelemetry]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const id = setInterval(() => {
      syncLiveEnvironment({ silent: true });
    }, 60000);
    return () => clearInterval(id);
  }, [autoRefresh, syncLiveEnvironment]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (lightbox.open) setLightbox({ open: false, src: '', title: '' });
      else if (sosModalOpen) setSosModalOpen(false);
      else if (doctorSummaryModal.open) setDoctorSummaryModal({ open: false, patient: null });
      else if (profileModalOpen) setProfileModalOpen(false);
      else if (privacyModalOpen) setPrivacyModalOpen(false);
      else if (authModal.open) setAuthModal({ open: false, mode: 'login', role: 'User', redirectView: null });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModal.open, doctorSummaryModal.open, lightbox.open, privacyModalOpen, profileModalOpen, sosModalOpen]);

  const navigateTo = useCallback((view, step) => {
    if (view === 'physician' && (!isAuthenticated || currentUser?.role !== 'Admin')) {
      addToast('Physician Console is restricted to clinician JWT accounts.', 'error');
      setAuthModal({ open: true, mode: 'login', role: 'Admin', redirectView: 'physician' });
      return;
    }
    setActiveView(view);
    if (view === 'patient' && step) setPatientStep(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [addToast, currentUser, isAuthenticated]);

  const openRolePortal = useCallback((view, requiredRole) => {
    if (!isAuthenticated) {
      setAuthModal({
        open: true,
        mode: 'login',
        role: requiredRole || 'User',
        redirectView: view,
      });
      return;
    }
    if (requiredRole === 'Admin' && currentUser?.role !== 'Admin') {
      addToast('Please sign in with a Physician account (JWT Admin role) to access the Physician Console.', 'info');
      setAuthModal({
        open: true,
        mode: 'login',
        role: 'Admin',
        redirectView: view,
      });
      return;
    }
    navigateTo(view, view === 'patient' ? 1 : undefined);
  }, [addToast, currentUser, isAuthenticated, navigateTo]);

  const logout = useCallback(async () => {
    if (getAuthToken()) {
      try {
        await api.logout();
      } catch {
        // ignore logout network errors
      }
    }
    setAuthSession(null, null);
    setDosesUsed(0);
    setUserAlerts([]);
    setSensorHistory([]);
    setActiveView('overview');
    addToast('Signed out — JWT session cleared.', 'info');
  }, [addToast, setAuthSession]);

  return (
    <AppContext.Provider
      value={{
        activeView,
        setActiveView,
        navigateTo,
        openRolePortal,
        patientStep,
        setPatientStep,
        authToken,
        currentUser,
        setAuthSession,
        setCurrentUser: persistUser,
        activeUserId,
        isAuthenticated,
        isPhysician,
        isPatient,
        logout,
        healthInfo,
        envData,
        setEnvData,
        envLoading,
        autoRefresh,
        setAutoRefresh,
        lastSyncedAt,
        syncLiveEnvironment,
        dosesUsed,
        setDosesUsed,
        userAlerts,
        sensorHistory,
        refreshPatientTelemetry,
        selectedPatientForAssess,
        setSelectedPatientForAssess,
        toasts,
        addToast,
        authModal,
        setAuthModal,
        profileModalOpen,
        setProfileModalOpen,
        sosModalOpen,
        setSosModalOpen,
        doctorSummaryModal,
        setDoctorSummaryModal,
        privacyModalOpen,
        setPrivacyModalOpen,
        lightbox,
        setLightbox,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
