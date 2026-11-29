import React from 'react';
import { useFleetStore } from '../stores/useFleetStore';
import { EmptyState } from '../components/shared/EmptyState';
import { LoadingNet } from '../components/shared/LoadingNet';

function formatAlertMetadata(raw?: string | null): string {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export const IncidentsPage: React.FC = () => {
  const alerts = useFleetStore((s) => s.alerts);
  const isLoading = useFleetStore((s) => s.isLoading);

  if (isLoading && alerts.length === 0) {
    return (
      <div className="card" style={{ padding: '48px 20px', display: 'flex', justifyContent: 'center' }}>
        <LoadingNet message="Scanning Fleet Alert Queue..." />
      </div>
    );
  }

  if (alerts.length === 0) {
    return (
      <EmptyState
        iconType="printer-hatch"
        title="No Active Fleet Incidents"
        description="All online kiosks report nominal printer spoolers, paper levels, and Cloudflare tunnels."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {alerts.map((alert) => {
        const metadataText = formatAlertMetadata(alert.metadata_json);
        return (
          <article key={alert.alert_id} className="card" style={{ padding: '16px 20px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
                marginBottom: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span className={alert.severity === 'CRITICAL' ? 'badge badge-error' : 'badge badge-busy'}>
                  {alert.severity}
                </span>
                <span className="badge badge-default">{alert.code}</span>
                <span className="data-mono" style={{ fontSize: '12px', fontWeight: 600 }}>
                  {alert.device_id}
                </span>
              </div>

              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                {new Date(alert.created_at).toLocaleString()}
              </span>
            </div>

            <div style={{ fontSize: '14px', color: 'var(--text-primary)', lineHeight: 1.5 }}>
              {alert.message}
            </div>

            {metadataText && (
              <pre
                style={{
                  marginTop: '12px',
                  marginBottom: 0,
                  padding: '10px 12px',
                  backgroundColor: 'var(--bg-surface-alt)',
                  border: '1px solid var(--border-default)',
                  borderRadius: '2px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  color: 'var(--text-secondary)',
                  overflowX: 'auto',
                }}
              >
                {metadataText}
              </pre>
            )}
          </article>
        );
      })}
    </div>
  );
};
