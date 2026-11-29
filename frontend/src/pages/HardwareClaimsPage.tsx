import React from 'react';
import { Lock, Unlock } from 'lucide-react';
import { useFleetStore } from '../stores/useFleetStore';
import { Button } from '../components/shared/Button';
import { EmptyState } from '../components/shared/EmptyState';
import { PaperTable } from '../components/shared/PaperTable';
import { StatusPill } from '../components/shared/StatusPill';
import type { DeviceRecord } from '../types';

export const HardwareClaimsPage: React.FC = () => {
  const devices = useFleetStore((s) => s.devices);
  const actionBusyId = useFleetStore((s) => s.actionBusyId);
  const toggleReEnroll = useFleetStore((s) => s.toggleReEnroll);

  if (devices.length === 0) {
    return (
      <EmptyState
        iconType="unlinked-cable"
        title="No Claimed Devices"
        description="Registered Raspberry Pi kiosks and their hardware binding gates appear here once enrolled."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div
        className="card"
        style={{
          padding: '14px 18px',
          borderLeft: '3px solid var(--accent-primary)',
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          color: 'var(--text-secondary)',
        }}
      >
        <strong style={{ color: 'var(--text-primary)' }}>ANTI-SPOOF PROVISIONING GATE:</strong> Re-enrolling a locked
        Device ID from a fresh Raspberry Pi OS image requires an explicit one-time unlock authorization here before the
        edge installer runs.
      </div>

      <PaperTable<DeviceRecord>
        data={devices}
        itemsPerPage={10}
        pagination={devices.length > 10}
        renderData={(rows) => (
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>NODE IDENTITY</th>
                  <th>HARDWARE FINGERPRINT</th>
                  <th>PROVISION GATE</th>
                  <th style={{ textAlign: 'right' }}>ADMIN OVERRIDE</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((dev) => {
                  const isUnlocked = dev.allow_re_register === 1;
                  return (
                    <tr key={dev.device_id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{dev.shop_name}</div>
                        <div className="data-mono" style={{ fontSize: '11px' }}>
                          {dev.device_id}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-secondary)' }}>
                          MAC: {dev.mac_address || 'N/A'}
                        </div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-muted)' }}>
                          HW_ID: {dev.hardware_id || 'UNVERIFIED'}
                        </div>
                      </td>

                      <td>
                        <StatusPill status={isUnlocked ? 'unlocked' : 'claimed'} />
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <Button
                          variant={isUnlocked ? 'danger' : 'primary'}
                          onClick={() => void toggleReEnroll(dev)}
                          isLoading={actionBusyId === dev.device_id}
                          leftIcon={isUnlocked ? <Lock size={13} /> : <Unlock size={13} />}
                          style={{ padding: '7px 12px', fontSize: '11px' }}
                        >
                          {isUnlocked ? 'RELOCK GATE' : 'AUTHORIZE RE-ENROLL'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      />
    </div>
  );
};
