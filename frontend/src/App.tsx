import React, { useState, useEffect, useCallback } from 'react';
import {
  Server,
  AlertTriangle,
  ShieldCheck,
  ExternalLink,
  RefreshCw,
  Lock,
  Unlock,
  Radio,
  Search,
  CheckCircle2,
  Activity
} from 'lucide-react';
import { NmsApiClient } from './api/nmsClient';
import type { DeviceRecord, FleetKPIs, AlertRecord } from './types/nms.types';
import { MetricCard } from './components/MetricCard';
import { Button } from './components/Button';
import { StatusPill } from './components/StatusPill';
import { TelemetryDrawer } from './components/TelemetryDrawer';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'nodes' | 'alerts' | 'claims'>('nodes');
  const [kpis, setKpis] = useState<FleetKPIs | null>(null);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [selectedDeviceForTelemetry, setSelectedDeviceForTelemetry] = useState<DeviceRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadData = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) setIsRefreshing(true);
    setError(null);

    try {
      const [kpiData, deviceData, alertData] = await Promise.all([
        NmsApiClient.getFleetKPIs().catch(() => null),
        NmsApiClient.getDevices().catch(() => []),
        NmsApiClient.getActiveAlerts().catch(() => [])
      ]);

      if (kpiData) setKpis(kpiData);
      setDevices(deviceData);
      setAlerts(alertData);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err: any) {
      console.error('Failed to load fleet data:', err);
      setError(err.message || 'Unable to connect to Central NMS backend');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    // Visibility-aware polling: Zero requests when tab is minimized or in background!
    const interval = setInterval(() => {
      if (!document.hidden) {
        loadData(false);
      }
    }, 30000); // 30s auto-sync

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // Immediate sync upon returning to tab
        loadData(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadData]);

  const handleToggleReEnroll = async (deviceId: string, currentlyAllowed: boolean) => {
    setActionLoadingId(deviceId);
    setActionMessage(null);
    try {
      if (currentlyAllowed) {
        await NmsApiClient.lockReEnroll(deviceId);
        setActionMessage(`[LOCKED] Re-registration locked for node ${deviceId}`);
      } else {
        await NmsApiClient.allowReEnroll(deviceId);
        setActionMessage(`[UNLOCKED] Re-registration authorized for node ${deviceId}`);
      }
      await loadData(false);
    } catch (err: any) {
      setActionMessage(`[ERROR] Failed to update re-enrollment: ${err.message}`);
    } finally {
      setActionLoadingId(null);
      setTimeout(() => setActionMessage(null), 5000);
    }
  };

  const filteredDevices = devices.filter(d => {
    const query = searchQuery.toLowerCase();
    return (
      d.shop_name.toLowerCase().includes(query) ||
      d.device_id.toLowerCase().includes(query) ||
      (d.mac_address && d.mac_address.toLowerCase().includes(query)) ||
      (d.hardware_id && d.hardware_id.toLowerCase().includes(query))
    );
  });

  const formatRelativeTime = (isoString?: string | null) => {
    if (!isoString) return 'Never';
    const seconds = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ago`;
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', width: '100%' }}>
      {/* Top Industrial Header */}
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          paddingBottom: '20px',
          borderBottom: '2px solid var(--border-default)',
          marginBottom: '24px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 'var(--radius-sm)'
            }}
          >
            <Radio size={20} color="var(--accent-primary)" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  margin: 0,
                  letterSpacing: '0.05em',
                  color: 'var(--text-primary)'
                }}
              >
                PRINTPULSE // CENTRAL NMS
              </h1>
              <span className="pulse-led online" title="Backend Linked" />
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
              DISTRIBUTED EDGE PRINTING FLEET // ZERO-TRUST CONTROL PLANE
            </div>
          </div>
        </div>

        {/* Global Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {lastUpdated && (
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
              LAST SYNC: {lastUpdated}
            </span>
          )}
          <Button
            variant="mechanical"
            onClick={() => loadData(true)}
            isLoading={isRefreshing}
            leftIcon={<RefreshCw size={14} />}
          >
            SYNC NOW
          </Button>
        </div>
      </header>

      {/* Error Alert Banner */}
      {error && (
        <div
          style={{
            padding: '12px 16px',
            marginBottom: '20px',
            background: 'rgba(255, 68, 68, 0.1)',
            border: '1px solid var(--status-error)',
            borderRadius: 'var(--radius-sm)',
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            color: 'var(--status-error)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <AlertTriangle size={16} />
          <span>[CONNECTION FAULT] {error} - Check if backend is running on port 8787.</span>
        </div>
      )}

      {/* Initial Loading Indicator */}
      {isLoading && (
        <div style={{ textAlign: 'center', padding: '40px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
          [ INITIALIZING CONTROL PLANE TELEMETRY... ]
        </div>
      )}

      {/* Action Notification Toast */}
      {actionMessage && (
        <div
          style={{
            padding: '10px 16px',
            marginBottom: '20px',
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-active)',
            borderRadius: 'var(--radius-sm)',
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            color: 'var(--accent-primary)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <CheckCircle2 size={16} />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <nav style={{ display: 'flex', gap: '8px', marginBottom: '24px', overflowX: 'auto' }}>
        <button
          className={activeTab === 'nodes' ? 'btn-primary' : 'btn-ghost'}
          onClick={() => setActiveTab('nodes')}
        >
          <Server size={14} />
          <span>[ 01 // FLEET NODES ]</span>
        </button>

        <button
          className={activeTab === 'alerts' ? 'btn-primary' : 'btn-ghost'}
          onClick={() => setActiveTab('alerts')}
        >
          <AlertTriangle size={14} />
          <span>
            [ 02 // FAULTS {alerts.length > 0 ? `(${alerts.length})` : '(0)'} ]
          </span>
        </button>

        <button
          className={activeTab === 'claims' ? 'btn-primary' : 'btn-ghost'}
          onClick={() => setActiveTab('claims')}
        >
          <ShieldCheck size={14} />
          <span>[ 03 // HARDWARE CLAIMS ]</span>
        </button>
      </nav>

      {/* TAB 1: FLEET NODES */}
      {activeTab === 'nodes' && (
        <div>
          {/* Top Industrial Gauges */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '16px',
              marginBottom: '24px'
            }}
          >
            <MetricCard
              label="Fleet Size"
              value={kpis?.totalNodes ?? devices.length}
              gaugeId="[GAUGE_FLEET_SIZE]"
              icon={<Server size={18} />}
            />
            <MetricCard
              label="Online Kiosks"
              value={kpis?.onlineNodes ?? devices.filter(d => d.status === 'online').length}
              gaugeId="[GAUGE_ONLINE_NODES]"
              icon={<Radio size={18} />}
            />
            <MetricCard
              label="Active Incidents"
              value={kpis?.activeAlertsCount ?? alerts.length}
              gaugeId="[GAUGE_FAULT_COUNT]"
              alert={(kpis?.activeAlertsCount ?? alerts.length) > 0}
              icon={<AlertTriangle size={18} />}
            />
            <MetricCard
              label="Revenue Today"
              value={`₹${(kpis?.todayRevenue ?? 0).toFixed(2)}`}
              gaugeId="[GAUGE_REVENUE_EOD]"
            />
          </div>

          {/* Search & Filter Bar */}
          <div style={{ marginBottom: '16px', display: 'flex', gap: '12px' }}>
            <div style={{ position: 'relative', width: '100%', maxWidth: '400px' }}>
              <input
                type="text"
                className="input-field"
                placeholder="Search shop, node ID, or MAC..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '36px' }}
              />
              <Search
                size={16}
                color="var(--text-secondary)"
                style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          {/* Kiosks Table */}
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>Shop Name & Location</th>
                  <th>Node ID</th>
                  <th>Hardware (MAC)</th>
                  <th>Health Status</th>
                  <th>Last Ping</th>
                  <th>App Version</th>
                  <th style={{ textAlign: 'right' }}>Diagnostics & Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDevices.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px' }}>
                      <span className="data-mono" style={{ color: 'var(--text-muted)' }}>
                        NO REGISTERED KIOSKS FOUND IN FLEET
                      </span>
                    </td>
                  </tr>
                ) : (
                  filteredDevices.map(device => (
                    <tr key={device.device_id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{device.shop_name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          {device.location || 'Local Kiosk'}
                        </div>
                      </td>
                      <td>
                        <span className="data-mono" style={{ fontSize: '13px' }}>
                          {device.device_id}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '12px',
                            color: 'var(--text-secondary)'
                          }}
                        >
                          {device.hardware_id || device.mac_address || 'N/A'}
                        </span>
                      </td>
                      <td>
                        <StatusPill status={device.status} />
                      </td>
                      <td>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '12px',
                            color: 'var(--text-secondary)'
                          }}
                        >
                          {formatRelativeTime(device.last_seen_at)}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '12px',
                            color: 'var(--text-muted)'
                          }}
                        >
                          v{device.app_version || '1.0.0'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-end' }}>
                          <Button
                            variant="mechanical"
                            onClick={() => setSelectedDeviceForTelemetry(device)}
                            leftIcon={<Activity size={12} />}
                            title="Inspect live interval vitals and connected printers"
                          >
                            VITALS
                          </Button>
                          {device.tunnel_url ? (
                            <Button
                              variant="primary"
                              onClick={() => window.open(device.tunnel_url!, '_blank')}
                              rightIcon={<ExternalLink size={12} />}
                            >
                              TUNNEL
                            </Button>
                          ) : (
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '11px',
                                color: 'var(--text-muted)'
                              }}
                            >
                              OFFLINE
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVE FAULTS & ALERTS */}
      {activeTab === 'alerts' && (
        <div>
          {alerts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <CheckCircle2 size={36} color="var(--status-idle)" />
              </div>
              <div className="empty-state-title">[ SYSTEM NOMINAL // NO ACTIVE FAULTS ]</div>
              <div className="empty-state-desc">
                All connected print kiosks are operating within standard parameters. Emergency latches are idle.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {alerts.map(alert => (
                <div
                  key={alert.alert_id}
                  className="card"
                  style={{
                    borderLeft:
                      alert.severity === 'CRITICAL'
                        ? '4px solid var(--status-error)'
                        : '4px solid var(--status-busy)'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        className={`badge ${alert.severity === 'CRITICAL' ? 'badge-error' : 'badge-busy'}`}
                      >
                        {alert.severity}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          fontSize: '14px',
                          color: 'var(--text-primary)'
                        }}
                      >
                        {alert.code}
                      </span>
                    </div>

                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                      NODE: {alert.device_id} // {new Date(alert.created_at).toLocaleString()}
                    </div>
                  </div>

                  <div style={{ fontSize: '14px', color: 'var(--text-primary)', marginBottom: '16px' }}>
                    {alert.message}
                  </div>

                  {alert.metadata_json && (
                    <pre
                      style={{
                        background: 'var(--bg-primary)',
                        padding: '12px',
                        borderRadius: 'var(--radius-sm)',
                        fontSize: '11px',
                        overflowX: 'auto',
                        color: 'var(--text-secondary)'
                      }}
                    >
                      {alert.metadata_json}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: HARDWARE CLAIMS & SECURITY */}
      {activeTab === 'claims' && (
        <div>
          <div
            style={{
              padding: '16px 20px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-sm)',
              marginBottom: '20px'
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '14px', marginBottom: '4px' }}>
              HARDWARE CLAIM LOCKS & ADMIN BYPASS CONTROLS
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Each physical Raspberry Pi is bound to its unique MAC / CPU Serial upon first enrollment.
              Once claimed, duplicate registrations are blocked with HTTP 409. If an SD card is reflashed,
              click <strong>Authorize Re-Enroll</strong> to unlock that slot without creating ghost devices.
            </div>
          </div>

          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>Hardware Fingerprint</th>
                  <th>Node ID</th>
                  <th>Shop Name</th>
                  <th>Slot Status</th>
                  <th>Re-Enrollment Gate</th>
                  <th>Registered At</th>
                  <th style={{ textAlign: 'right' }}>Admin Bypass Action</th>
                </tr>
              </thead>
              <tbody>
                {devices.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px' }}>
                      <span className="data-mono" style={{ color: 'var(--text-muted)' }}>
                        NO CLAIMED HARDWARE SLOTS FOUND
                      </span>
                    </td>
                  </tr>
                ) : (
                  devices.map(device => {
                    const isUnlocked = device.allow_re_register === 1;
                    const isActing = actionLoadingId === device.device_id;

                    return (
                      <tr key={device.device_id}>
                        <td>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 600,
                              color: 'var(--text-primary)'
                            }}
                          >
                            {device.hardware_id || device.mac_address || 'N/A'}
                          </span>
                        </td>
                        <td>
                          <span className="data-mono" style={{ fontSize: '13px' }}>
                            {device.device_id}
                          </span>
                        </td>
                        <td>
                          <span style={{ color: 'var(--text-primary)' }}>{device.shop_name}</span>
                        </td>
                        <td>
                          <StatusPill status="claimed" label={device.claim_status || 'CLAIMED'} />
                        </td>
                        <td>
                          {isUnlocked ? (
                            <StatusPill status="unlocked" label="UNLOCKED (READY)" />
                          ) : (
                            <StatusPill status="claimed" label="LOCKED" />
                          )}
                        </td>
                        <td>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '11px',
                              color: 'var(--text-secondary)'
                            }}
                          >
                            {new Date(device.registered_at).toLocaleDateString()}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {isUnlocked ? (
                            <Button
                              variant="danger"
                              isLoading={isActing}
                              onClick={() => handleToggleReEnroll(device.device_id, true)}
                              leftIcon={<Lock size={12} />}
                            >
                              RELOCK GATE
                            </Button>
                          ) : (
                            <Button
                              variant="mechanical"
                              isLoading={isActing}
                              onClick={() => handleToggleReEnroll(device.device_id, false)}
                              leftIcon={<Unlock size={12} />}
                            >
                              AUTHORIZE RE-ENROLL
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Slide-Out Live Telemetry & Diagnostics Drawer */}
      <TelemetryDrawer
        device={selectedDeviceForTelemetry}
        onClose={() => setSelectedDeviceForTelemetry(null)}
      />
    </div>
  );
};

export default App;
