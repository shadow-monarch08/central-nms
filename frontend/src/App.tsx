import { Navigate, Route, Routes } from 'react-router-dom';
import { Modal } from './components/shared/Modal';
import { ToastStack } from './components/shared/ToastStack';
import { ControlPlaneLayout } from './layouts/ControlPlaneLayout';
import { CheckoutPage } from './pages/CheckoutPage';
import { FleetNodesPage } from './pages/FleetNodesPage';
import { HardwareClaimsPage } from './pages/HardwareClaimsPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { LegalPage } from './pages/LegalPage';
import { MerchantsKycPage } from './pages/MerchantsKycPage';

export function App() {
  return (
    <>
      <Routes>
        {/* Customer Hosted Payment Terminal & Policy Routes */}
        <Route path="/checkout/:orderId" element={<CheckoutPage />} />
        <Route path="/legal/terms" element={<LegalPage docType="terms" />} />
        <Route path="/legal/refunds" element={<LegalPage docType="refunds" />} />
        <Route path="/legal/privacy" element={<LegalPage docType="privacy" />} />
        <Route path="/contact" element={<LegalPage docType="contact" />} />

        {/* Operator Control Plane Routes */}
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
