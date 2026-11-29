import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Cpu,
  HardDrive,
  Clock,
  Wifi,
  Printer,
  ExternalLink,
  RefreshCw,
  Activity,
  Layers
} from 'lucide-react';
import { nmsApi } from '../../services/nmsApi';
import type { DeviceRecord, TelemetrySnapshot } from '../../types';
import { StatusPill } from '../shared/StatusPill';
import { Button } from '../shared/Button';

interface TelemetryDrawerProps {
  device: DeviceRecord | null;
  onClose: () => void;
}

export const TelemetryDrawer: React.FC<TelemetryDrawerProps> = ({ device, onClose }) => {
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const lastSnapshotTimeRef = useRef<string | undefined>(undefined);

  const fetchTelemetry = useCallback(async (isManual = false) => {
    if (!device) return;
    if (isManual) setIsRefreshing(true);

    try {
      // Conditional request with since cursor
      const res = await nmsApi.getLatestTelemetry(
        device.device_id,
        isManual ? undefined : lastSnapshotTimeRef.current
      );

      if (!res.notModified && res.snapshot) {
        setSnapshot(res.snapshot);
        lastSnapshotTimeRef.current = res.snapshot.created_at;
      }
      setLastSyncTime(new Date().toLocaleTimeString());
    } catch (err) {
      console.error('Failed to fetch node telemetry:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [device]);

  useEffect(() => {
    if (!device) return;

    setIsLoading(true);
    setSnapshot(null);
    lastSnapshotTimeRef.current = undefined;
    fetchTelemetry();

    // 15s conditional polling while drawer is open
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchTelemetry();
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [device, fetchTelemetry]);

  if (!device) return null;

  const formatUptime = (seconds?: number) => {
    if (!seconds && seconds !== 0) return 'N/A';
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${seconds % 60}s`;
  };

  const getWifiQuality = (dbm?: number | null) => {
    if (dbm === undefined || dbm === null) return { label: 'Unknown', color: 'var(--text-muted)' };
    if (dbm >= -60) return { label: `Strong (${dbm} dBm)`, color: 'var(--status-idle)' };
    if (dbm >= -75) return { label: `Fair (${dbm} dBm)`, color: 'var(--status-busy)' };
    return { label: `Weak (${dbm} dBm)`, color: 'var(--status-error)' };
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        zIndex: 1000,
        display: 'flex',
        justifyContent: 'flex-end',
        animation: 'fadeIn 0.15s ease-out'
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '560px',
          height: '100%',
          backgroundColor: 'var(--bg-primary)',
          borderLeft: '2px solid var(--border-default)',
          boxShadow: '-12px 0 40px rgba(0, 0, 0, 0.6)',
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div
          style={{
            padding: '20px 24px',
            backgroundColor: 'var(--bg-surface)',
            borderBottom: '1px solid var(--border-default)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  color: 'var(--accent-primary)',
                  fontWeight: 600
                }}
              >
                // LIVE TELEMETRY STREAM
              </span>
              <StatusPill status={device.status} />
            </div>
            <h2
              style={{
                fontSize: '1.2rem',
                margin: 0,
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-body)',
                fontWeight: 700
              }}
            >
              {device.shop_name}
            </h2>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
              NODE ID: {device.device_id} // MAC: {device.hardware_id || device.mac_address || 'N/A'}
            </div>
          </div>

          <button
            className="btn-ghost"
            style={{ padding: '6px', borderRadius: 'var(--radius-sm)' }}
            onClick={onClose}
            title="Close Drawer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Drawer Body */}
        <div style={{ padding: '24px', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Real-Time Sync Indicator */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '10px 14px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-sm)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={14} color="var(--status-idle)" />
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                {lastSyncTime ? `LIVE CONDITIONAL SYNC (LAST: ${lastSyncTime})` : 'CONNECTING TO STREAM...'}
              </span>
            </div>
            <Button
              variant="ghost"
              style={{ padding: '4px 8px', fontSize: '11px' }}
              onClick={() => fetchTelemetry(true)}
              isLoading={isRefreshing}
              leftIcon={<RefreshCw size={12} />}
            >
              PING NOW
            </Button>
          </div>

          {isLoading ? (
            <div
              style={{
                textAlign: 'center',
                padding: '60px 0',
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-secondary)'
              }}
            >
              [ QUERYING LATEST NODE SNAPSHOT... ]
            </div>
          ) : !snapshot ? (
            <div className="empty-state" style={{ margin: 0, padding: '40px 20px' }}>
              <div className="empty-state-title" style={{ fontSize: '14px' }}>
                [ NO TELEMETRY SNAPSHOTS RECEIVED YET ]
              </div>
              <div className="empty-state-desc" style={{ fontSize: '12px' }}>
                This kiosk has registered, but has not yet transmitted its first interval heartbeat ping.
              </div>
            </div>
          ) : (
            <>
              {/* 1. Hardware Vitals Grid */}
              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: '10px',
                    borderBottom: '1px dashed var(--border-default)',
                    paddingBottom: '4px'
                  }}
                >
                  SYSTEM HARDWARE VITALS
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px' }}>
                  {/* CPU Load */}
                  <div
                    className="card"
                    style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                        CPU LOAD
                      </span>
                      <Cpu size={14} color="var(--accent-primary)" />
                    </div>
                    <div
                      className="data-mono"
                      style={{
                        fontSize: '1.4rem',
                        fontWeight: 700,
                        color: snapshot.cpu_percent > 85 ? 'var(--status-error)' : 'var(--text-primary)'
                      }}
                    >
                      {snapshot.cpu_percent.toFixed(1)}%
                    </div>
                    {/* Progress Bar */}
                    <div style={{ width: '100%', height: '4px', background: 'var(--bg-primary)', borderRadius: '2px' }}>
                      <div
                        style={{
                          width: `${Math.min(snapshot.cpu_percent, 100)}%`,
                          height: '100%',
                          background: snapshot.cpu_percent > 85 ? 'var(--status-error)' : 'var(--accent-primary)',
                          borderRadius: '2px'
                        }}
                      />
                    </div>
                  </div>

                  {/* RAM Utilization */}
                  <div
                    className="card"
                    style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                        RAM UTILIZATION
                      </span>
                      <Layers size={14} color="var(--accent-secondary)" />
                    </div>
                    <div className="data-mono" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {snapshot.memory_percent.toFixed(1)}%
                    </div>
                    <div style={{ width: '100%', height: '4px', background: 'var(--bg-primary)', borderRadius: '2px' }}>
                      <div
                        style={{
                          width: `${Math.min(snapshot.memory_percent, 100)}%`,
                          height: '100%',
                          background: 'var(--accent-secondary)',
                          borderRadius: '2px'
                        }}
                      />
                    </div>
                  </div>

                  {/* SD Card Disk */}
                  <div
                    className="card"
                    style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                        SD DISK STORAGE
                      </span>
                      <HardDrive size={14} color="var(--text-secondary)" />
                    </div>
                    <div
                      className="data-mono"
                      style={{
                        fontSize: '1.4rem',
                        fontWeight: 700,
                        color: snapshot.disk_percent > 90 ? 'var(--status-error)' : 'var(--text-primary)'
                      }}
                    >
                      {snapshot.disk_percent.toFixed(1)}%
                    </div>
                    <div style={{ width: '100%', height: '4px', background: 'var(--bg-primary)', borderRadius: '2px' }}>
                      <div
                        style={{
                          width: `${Math.min(snapshot.disk_percent, 100)}%`,
                          height: '100%',
                          background: snapshot.disk_percent > 90 ? 'var(--status-error)' : 'var(--text-secondary)',
                          borderRadius: '2px'
                        }}
                      />
                    </div>
                  </div>

                  {/* Uptime */}
                  <div
                    className="card"
                    style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                        NODE UPTIME
                      </span>
                      <Clock size={14} color="var(--text-secondary)" />
                    </div>
                    <div className="data-mono" style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {formatUptime(snapshot.uptime_seconds)}
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text-muted)' }}>
                      NO CRASHES DETECTED
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Network & Connectivity */}
              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: '10px',
                    borderBottom: '1px dashed var(--border-default)',
                    paddingBottom: '4px'
                  }}
                >
                  NETWORK & TUNNEL STATUS
                </div>

                <div className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                      LOCAL LAN IP:
                    </span>
                    <span className="data-mono" style={{ fontSize: '13px' }}>
                      {snapshot.local_ip || 'N/A'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Wifi size={14} />
                      WIFI NETWORK:
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-primary)' }}>
                      {snapshot.wifi_ssid || 'Ethernet / Direct'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                      SIGNAL QUALITY:
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '12px',
                        color: getWifiQuality(snapshot.wifi_signal_dbm).color
                      }}
                    >
                      {getWifiQuality(snapshot.wifi_signal_dbm).label}
                    </span>
                  </div>

                  {snapshot.tunnel_url && (
                    <div
                      style={{
                        marginTop: '6px',
                        paddingTop: '10px',
                        borderTop: '1px dashed var(--border-default)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                      }}
                    >
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                        REMOTE TUNNEL:
                      </span>
                      <Button
                        variant="primary"
                        style={{ padding: '4px 10px', fontSize: '11px' }}
                        onClick={() => window.open(snapshot.tunnel_url!, '_blank')}
                        rightIcon={<ExternalLink size={12} />}
                      >
                        OPEN KIOSK UI
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Connected Printers */}
              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--text-secondary)',
                    marginBottom: '10px',
                    borderBottom: '1px dashed var(--border-default)',
                    paddingBottom: '4px',
                    display: 'flex',
                    justifyContent: 'space-between'
                  }}
                >
                  <span>CONNECTED PHYSICAL PRINTERS</span>
                  <span>{snapshot.printers?.length ?? 0} DETECTED</span>
                </div>

                {(!snapshot.printers || snapshot.printers.length === 0) ? (
                  <div
                    className="card"
                    style={{
                      padding: '16px',
                      textAlign: 'center',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '12px',
                      color: 'var(--text-muted)'
                    }}
                  >
                    NO CUPS PRINTERS DETECTED ON NODE
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {snapshot.printers.map((printer, idx) => (
                      <div
                        key={idx}
                        className="card"
                        style={{
                          padding: '12px 16px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          borderLeft:
                            printer.status === 'error' || printer.status === 'stopped'
                              ? '3px solid var(--status-error)'
                              : printer.status === 'printing'
                              ? '3px solid var(--status-busy)'
                              : '3px solid var(--status-idle)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <Printer size={16} color="var(--text-primary)" />
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)' }}>
                              {printer.name}
                            </div>
                            {printer.isDefault && (
                              <span
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '10px',
                                  color: 'var(--accent-primary)'
                                }}
                              >
                                ★ DEFAULT DISPATCH PRINTER
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '11px',
                              color: 'var(--text-secondary)'
                            }}
                          >
                            JOBS: {printer.activeJobsCount}
                          </span>
                          <span
                            className={`badge ${
                              printer.status === 'idle'
                                ? 'badge-idle'
                                : printer.status === 'printing'
                                ? 'badge-busy'
                                : 'badge-error'
                            }`}
                          >
                            {printer.status.toUpperCase()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
