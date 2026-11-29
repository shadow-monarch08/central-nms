import React, { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Printer,
  Search,
  Server,
} from 'lucide-react';
import { useFleetStore } from '../stores/useFleetStore';
import { Button } from '../components/shared/Button';
import { EmptyState } from '../components/shared/EmptyState';
import { LoadingNet } from '../components/shared/LoadingNet';
import { MetricCard } from '../components/shared/MetricCard';
import { PaperTable } from '../components/shared/PaperTable';
import { StatusPill } from '../components/shared/StatusPill';
import { formatCommissionRate, formatRelativeTime } from '../utils/formatters';
import type { DeviceRecord } from '../types';

export const FleetNodesPage: React.FC = () => {
  const kpis = useFleetStore((s) => s.kpis);
  const devices = useFleetStore((s) => s.devices);
  const isLoading = useFleetStore((s) => s.isLoading);
  const searchQuery = useFleetStore((s) => s.searchQuery);
  const setSearchQuery = useFleetStore((s) => s.setSearchQuery);
  const setSelectedDeviceId = useFleetStore((s) => s.setSelectedDeviceId);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter(
      (d) =>
        d.device_id.toLowerCase().includes(q) ||
        d.shop_name.toLowerCase().includes(q) ||
        (d.local_ip || '').toLowerCase().includes(q) ||
        (d.location || '').toLowerCase().includes(q) ||
        (d.sub_merchant_id || '').toLowerCase().includes(q)
    );
  }, [devices, searchQuery]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* KPI Telemetry Gauges */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
        }}
      >
        <MetricCard
          label="Fleet Nodes"
          value={kpis?.totalNodes ?? 0}
          icon={<Server size={14} />}
          gaugeId="[NODES_TOTAL]"
        />
        <MetricCard
          label="Online Nodes"
          value={kpis?.onlineNodes ?? 0}
          icon={<CheckCircle2 size={14} />}
          gaugeId="[NODES_ONLINE]"
        />
        <MetricCard
          label="Offline / Alerts"
          value={kpis?.offlineNodes ?? 0}
          alert={(kpis?.offlineNodes ?? 0) > 0}
          icon={<AlertTriangle size={14} />}
          gaugeId="[NODES_OFFLINE]"
        />
        <MetricCard
          label="Today's Pages"
          value={kpis?.todayTotalPages ?? 0}
          icon={<Printer size={14} />}
          gaugeId="[PRINT_VOLUME]"
        />
      </div>

      {/* Filter Bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 320px', maxWidth: '460px' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            className="input-field"
            style={{ paddingLeft: '36px' }}
            placeholder="Filter by Device ID, Shop Name, IP, Location, or Vendor ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Fleet Inventory Table */}
      {isLoading && devices.length === 0 ? (
        <div className="card" style={{ padding: '48px 20px', display: 'flex', justifyContent: 'center' }}>
          <LoadingNet message="Querying Central NMS D1 Fleet Registry..." />
        </div>
      ) : filteredDevices.length === 0 ? (
        <EmptyState
          iconType="unlinked-cable"
          title="No Kiosks Matching Filter"
          description={
            searchQuery
              ? 'No registered devices match the active search query.'
              : 'No Raspberry Pi kiosk nodes have enrolled into this control plane yet.'
          }
        />
      ) : (
        <PaperTable<DeviceRecord>
          data={filteredDevices}
          itemsPerPage={10}
          showPageSizeSelector
          pagination={filteredDevices.length > 10}
          renderData={(rows) => (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>NODE / HOST</th>
                    <th>HARDWARE &amp; NETWORK</th>
                    <th>SPLIT VENDOR</th>
                    <th>STATUS</th>
                    <th>LAST SEEN</th>
                    <th style={{ textAlign: 'right' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((dev) => (
                    <tr key={dev.device_id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '2px' }}>
                          {dev.shop_name}
                        </div>
                        <div className="data-mono" style={{ fontSize: '11px' }}>
                          {dev.device_id}
                        </div>
                        {(dev.location || dev.app_version) && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {dev.location || 'Unassigned location'}
                            {dev.app_version ? ` · v${dev.app_version}` : ''}
                          </div>
                        )}
                      </td>

                      <td>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                          IP: {dev.local_ip || 'N/A'}
                        </div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                          MAC: {dev.mac_address || 'N/A'} · HW: {dev.hardware_id ? `${dev.hardware_id.slice(0, 12)}...` : 'N/A'}
                        </div>
                      </td>

                      <td>
                        {dev.sub_merchant_id ? (
                          <div>
                            <div className="data-mono" style={{ fontSize: '12px' }}>
                              {dev.sub_merchant_id}
                            </div>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                              Split: {formatCommissionRate(dev.commission_rate)}
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                            UNBOUND
                          </span>
                        )}
                      </td>

                      <td>
                        <StatusPill status={dev.status} />
                      </td>

                      <td>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {formatRelativeTime(dev.last_seen_at)}
                        </span>
                      </td>

                      <td>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <Button
                            variant="ghost"
                            onClick={() => setSelectedDeviceId(dev.device_id)}
                            leftIcon={<Activity size={13} />}
                            style={{ padding: '6px 10px', fontSize: '11px' }}
                          >
                            VITALS
                          </Button>

                          {dev.tunnel_url && (
                            <a
                              href={dev.tunnel_url}
                              target="_blank"
                              rel="noreferrer"
                              className="btn-ghost"
                              style={{
                                padding: '6px 10px',
                                fontSize: '11px',
                                textDecoration: 'none',
                              }}
                            >
                              <ExternalLink size={12} />
                              <span>TUNNEL</span>
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        />
      )}
    </div>
  );
};
