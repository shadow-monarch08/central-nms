import { Navigate, Route, Routes } from 'react-router-dom';
import { Modal } from './components/shared/Modal';
import { ToastStack } from './components/shared/ToastStack';
import { ControlPlaneLayout } from './layouts/ControlPlaneLayout';
import { FleetNodesPage } from './pages/FleetNodesPage';
import { HardwareClaimsPage } from './pages/HardwareClaimsPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { MerchantsKycPage } from './pages/MerchantsKycPage';

export function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<ControlPlaneLayout />}>
          <Route index element={<FleetNodesPage />} />
          <Route path="alerts" element={<IncidentsPage />} />
          <Route path="claims" element={<HardwareClaimsPage />} />
          <Route path="merchants" element={<MerchantsKycPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Modal />
      <ToastStack />
    </>
  );
}

export default App;
