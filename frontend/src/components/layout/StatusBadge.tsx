import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import type { EffectiveStatus } from '../../types/api';

interface StatusBadgeProps {
  status: EffectiveStatus | string;
  size?: 'sm' | 'md' | 'lg';
}

const CONFIG: Record<
  string,
  {
    label: string;
    classes: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  SAFE: {
    label: 'SAFE',
    classes: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40',
    Icon: CheckCircle2,
  },
  WATCH: {
    label: 'WATCH',
    classes: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
    Icon: AlertTriangle,
  },
  CRITICAL: {
    label: 'CRITICAL',
    classes: 'bg-[#EF4444]/20 text-[#EF4444] border-[#EF4444]/50',
    Icon: ShieldAlert,
  },
  OFFLINE: {
    label: 'OFFLINE',
    classes: 'bg-[#6B7280]/20 text-[#9CA3AF] border-[#6B7280]/40',
    Icon: WifiOff,
  },
  STALE: {
    label: 'STALE',
    classes: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40',
    Icon: Clock,
  },
  SENSOR_FAULT: {
    label: 'SENSOR FAULT',
    classes: 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/40',
    Icon: AlertOctagon,
  },
  UNKNOWN: {
    label: 'SENSOR FAULT',
    classes: 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/40',
    Icon: AlertOctagon,
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'md' }) => {
  const entry = CONFIG[status] ?? CONFIG.OFFLINE;
  const Icon = entry.Icon;
  const sizeCls =
    size === 'sm'
      ? 'px-2 py-0.5 text-[11px] gap-1'
      : size === 'lg'
        ? 'px-3 py-1.5 text-sm gap-2'
        : 'px-2.5 py-1 text-xs gap-1.5';

  return (
    <span
      className={`inline-flex items-center rounded border font-semibold tracking-wide ${entry.classes} ${sizeCls}`}
      data-testid="status-badge"
    >
      <Icon className={size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden="true" />
      <span>{entry.label}</span>
    </span>
  );
};
