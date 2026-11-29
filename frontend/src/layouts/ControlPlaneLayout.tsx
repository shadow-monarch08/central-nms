import React, { useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Moon, RefreshCw, Sun, Terminal } from 'lucide-react';
import { ENV } from '../config/env';
import { useTheme } from '../context/ThemeContext';
import { useVisibilityPolling } from '../hooks/useVisibilityPolling';
import { useFleetStore } from '../stores/useFleetStore';
import { Button } from '../components/shared/Button';
import { TelemetryDrawer } from '../components/fleet/TelemetryDrawer';

export const ControlPlaneLayout: React.FC = () => {
  const { theme, toggleTheme } = useTheme();

  const devices = useFleetStore((s) => s.devices);
  const alerts = useFleetStore((s) => s.alerts);
  const isRefreshing = useFleetStore((s) => s.isRefreshing);
  const error = useFleetStore((s) => s.error);
  const lastSyncTime = useFleetStore((s) => s.lastSyncTime);
  const selectedDeviceId = useFleetStore((s) => s.selectedDeviceId);
  const setSelectedDeviceId = useFleetStore((s) => s.setSelectedDeviceId);
  const loadData = useFleetStore((s) => s.loadData);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useVisibilityPolling(() => loadData(), ENV.FLEET_POLL_INTERVAL_MS);

  const selectedDevice = devices.find((d) => d.device_id === selectedDeviceId) || null;
  const unlockedClaimsCount = devices.filter((d) => d.allow_re_register === 1).length;

  const navLinkStyle = ({ isActive }: { isActive: boolean }): React.CSSProperties => ({
    padding: '10px 18px',
    fontFamily: 'var(--font-mono)',
    fontSize: '12px',
    fontWeight: isActive ? 700 : 500,
    color: isActive ? 'var(--accent-primary)' : 'var(--text-secondary)',
    borderBottom: isActive ? '2px solid var(--accent-primary)' : '2px solid transparent',
    textDecoration: 'none',
    transition: 'color 0.15s ease, border-color 0.15s ease',
    whiteSpace: 'nowrap',
  });

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-primary)' }}>
      {/* Top Industrial Header Bar */}
      <header
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderBottom: '2px solid var(--border-default)',
          padding: '14px 28px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--btn-text)',
              padding: '6px 10px',
              fontFamily: 'var(--font-mono)',
              fontWeight: 700,
              fontSize: '13px',
              letterSpacing: '0.06em',
              borderRadius: '2px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Terminal size={15} />
            <span>CENTRAL NMS</span>
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-primary)' }}>
              PRINT KIOSK FLEET CONTROL PLANE
            </h1>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
              CLOUDFLARE_EDGE_ROUTER // D1_PERSISTENCE // TELEMETRY_INGEST
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <Button
            variant="ghost"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            style={{ padding: '7px 10px' }}
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </Button>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>
              LAST SYNC
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
              {lastSyncTime}
            </div>
          </div>

          <Button
            variant="mechanical"
            onClick={() => void loadData(true)}
            isLoading={isRefreshing}
            leftIcon={<RefreshCw size={13} />}
            style={{ padding: '8px 14px', fontSize: '12px' }}
          >
            SYNC NOW
          </Button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav
        style={{
          backgroundColor: 'var(--bg-surface-alt)',
          borderBottom: '1px solid var(--border-default)',
          padding: '0 28px',
          display: 'flex',
          gap: '8px',
          overflowX: 'auto',
        }}
      >
        <NavLink to="/" end style={navLinkStyle}>
          FLEET NODES ({devices.length})
        </NavLink>
        <NavLink to="/alerts" style={navLinkStyle}>
          INCIDENTS ({alerts.length})
        </NavLink>
        <NavLink to="/claims" style={navLinkStyle}>
          HARDWARE CLAIMS ({unlockedClaimsCount})
        </NavLink>
        <NavLink to="/merchants" style={navLinkStyle}>
          MERCHANTS &amp; KYC
        </NavLink>
      </nav>

      {/* Main Content Workspace */}
      <main style={{ flex: 1, padding: '24px 28px', maxWidth: '1380px', width: '100%', margin: '0 auto' }}>
        {error && (
          <div
            style={{
              marginBottom: '20px',
              padding: '12px 16px',
              backgroundColor: 'rgba(255, 68, 68, 0.1)',
              border: '1px solid var(--status-error)',
              borderRadius: '2px',
              fontFamily: 'var(--font-mono)',
              fontSize: '12px',
              color: 'var(--status-error)',
            }}
          >
            <strong>CONNECTION NOTICE:</strong> {error}
          </div>
        )}

        <Outlet />
      </main>

      <TelemetryDrawer device={selectedDevice} onClose={() => setSelectedDeviceId(null)} />
    </div>
  );
};
