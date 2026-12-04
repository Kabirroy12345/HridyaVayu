import React, { Suspense, lazy } from 'react';
import { AppProvider, useApp } from './AppContext';
import { Footer, Header, ToastContainer } from './components/Layout';
import { ChatWidget } from './components/ChatWidget';
import {
  AuthModal,
  DoctorSummaryModal,
  EmergencySosModal,
  LightboxModal,
  PrivacyModal,
  ProfileModal,
} from './components/Modals';

const OverviewView = lazy(() => import('./views/OverviewView'));
const PatientPortalView = lazy(() => import('./views/PatientPortalView'));
const PhysicianConsoleView = lazy(() => import('./views/PhysicianConsoleView'));
const ResearchAnalyticsView = lazy(() => import('./views/ResearchAnalyticsView'));

function ViewFallback() {
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      <div className="skeleton" style={{ height: '32px', width: '45%' }} />
      <div className="skeleton" style={{ height: '160px', width: '100%' }} />
      <div className="skeleton" style={{ height: '90px', width: '100%' }} />
    </div>
  );
}

function MainLayout() {
  const { activeView } = useApp();

  return (
    <div className="app-shell">
      <Header />

      <main className="main-container">
        <Suspense fallback={<ViewFallback />}>
          {activeView === 'overview' && <OverviewView />}
          {activeView === 'patient' && <PatientPortalView />}
          {activeView === 'physician' && <PhysicianConsoleView />}
          {activeView === 'research' && <ResearchAnalyticsView />}
        </Suspense>
      </main>

      <Footer />

      <AuthModal />
      <ProfileModal />
      <EmergencySosModal />
      <DoctorSummaryModal />
      <PrivacyModal />
      <LightboxModal />
      <ToastContainer />
      <ChatWidget />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
}
