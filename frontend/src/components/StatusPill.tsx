import React from 'react';

interface StatusPillProps {
  status: 'online' | 'warning' | 'offline' | 'claimed' | 'unlocked';
  label?: string;
}

export const StatusPill: React.FC<StatusPillProps> = ({ status, label }) => {
  const getPillConfig = () => {
    switch (status) {
      case 'online':
        return {
          badgeClass: 'badge-online',
          ledClass: 'online',
          text: label || 'ONLINE'
        };
      case 'warning':
        return {
          badgeClass: 'badge-warning',
          ledClass: 'warning',
          text: label || 'WARNING'
        };
      case 'offline':
        return {
          badgeClass: 'badge-offline',
          ledClass: 'error',
          text: label || 'OFFLINE'
        };
      case 'claimed':
        return {
          badgeClass: 'badge-default',
          ledClass: 'online',
          text: label || 'LOCKED (CLAIMED)'
        };
      case 'unlocked':
        return {
          badgeClass: 'badge-busy',
          ledClass: 'warning',
          text: label || 'RE-ENROLL ALLOWED'
        };
    }
  };

  const { badgeClass, ledClass, text } = getPillConfig();

  return (
    <span className={`badge ${badgeClass}`}>
      <span className={`pulse-led ${ledClass}`} />
      <span>{text}</span>
    </span>
  );
};
