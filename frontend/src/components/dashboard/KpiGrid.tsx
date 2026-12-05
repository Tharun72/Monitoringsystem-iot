import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Cpu, Database, Ruler } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { formatRelativeAge } from '../../utils/format';
import { StatusBadge } from '../layout/StatusBadge';

export const KpiGrid: React.FC = () => {
  const {
    reading,
    device,
    config,
    totalReadingsCount,
    activeAlertCount,
    unackAlertCount,
    activeMode,
  } = useSystem();

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const status = reading?.effective_status ?? 'OFFLINE';
  const isDegraded =
    status === 'OFFLINE' || status === 'STALE' || status === 'SENSOR_FAULT';

  const distanceText =
    reading?.distance_cm !== null && reading?.distance_cm !== undefined
      ? `${reading.distance_cm.toFixed(1)} cm`
      : '—';

  const waterText =
    config?.sensor_height_cm == null
      ? 'Height unconfigured'
      : reading?.water_level_cm !== null && reading?.water_level_cm !== undefined
        ? `${reading.water_level_cm.toFixed(1)} cm depth`
        : '—';

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {/* 1. Current Distance */}
      <div className="rounded-lg border border-[#223044] bg-[#121A26] p-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#8A9AB0]">
          <span>Current Distance</span>
          <Ruler className="h-3.5 w-3.5 text-[#38BDF8]" />
        </div>
        <div
          data-testid="kpi-distance"
          className={`mt-1.5 text-2xl font-bold tabular-nums ${
            isDegraded ? 'text-[#6B7280]' : 'text-[#E6EDF7]'
          }`}
        >
          {distanceText}
        </div>
        <div className="mt-1 text-[11px] text-[#8A9AB0] tabular-nums">
          {isDegraded
            ? `Last reading: ${formatRelativeAge(reading?.last_valid_at ?? reading?.timestamp, nowMs)}`
            : `Seq #${reading?.seq ?? 0}`}
        </div>
      </div>

      {/* 2. Water-Level Status */}
      <div className="rounded-lg border border-[#223044] bg-[#121A26] p-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#8A9AB0]">
          <span>Water-Level Status</span>
          <Activity className="h-3.5 w-3.5 text-[#38BDF8]" />
        </div>
        <div className="mt-2">
          <StatusBadge status={status} size="md" />
        </div>
        <div data-testid="kpi-water-depth" className="mt-1.5 text-[11px] text-[#8A9AB0] tabular-nums">
          {waterText}
        </div>
      </div>

      {/* 3. Total Readings */}
      <div className="rounded-lg border border-[#223044] bg-[#121A26] p-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#8A9AB0]">
          <span>Total Readings</span>
          <Database className="h-3.5 w-3.5 text-[#38BDF8]" />
        </div>
        <div className="mt-1.5 text-2xl font-bold tabular-nums text-[#E6EDF7]">
          {totalReadingsCount !== null ? totalReadingsCount.toLocaleString() : '—'}
        </div>
        <div className="mt-1 text-[11px] text-[#8A9AB0]">
          Source: <span className="font-mono uppercase text-[#E6EDF7]">{activeMode}</span>
        </div>
      </div>

      {/* 4. Active Alerts */}
      <div className="rounded-lg border border-[#223044] bg-[#121A26] p-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#8A9AB0]">
          <span>Active Alerts</span>
          <AlertTriangle
            className={`h-3.5 w-3.5 ${
              activeAlertCount > 0 ? 'text-[#F59E0B]' : 'text-[#8A9AB0]'
            }`}
          />
        </div>
        <div
          className={`mt-1.5 text-2xl font-bold tabular-nums ${
            activeAlertCount > 0 ? 'text-[#EF4444]' : 'text-[#E6EDF7]'
          }`}
        >
          {activeAlertCount}
        </div>
        <div className="mt-1 text-[11px] text-[#8A9AB0] tabular-nums">
          {unackAlertCount} unacknowledged
        </div>
      </div>

      {/* 5. Arduino Connection */}
      <div className="rounded-lg border border-[#223044] bg-[#121A26] p-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#8A9AB0]">
          <span>{activeMode === 'simulation' ? 'Simulator Link' : 'Arduino Connection'}</span>
          <Cpu className="h-3.5 w-3.5 text-[#38BDF8]" />
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              device?.connected ? 'bg-[#22C55E]' : 'bg-[#6B7280]'
            }`}
          />
          <span className="text-sm font-semibold text-[#E6EDF7] truncate">
            {device?.status ?? 'DISCONNECTED'}
          </span>
        </div>
        <div className="mt-1.5 text-[11px] text-[#8A9AB0] truncate tabular-nums">
          {device?.port ? `${device.port} · ` : ''}
          Sync: <span className="text-[#E6EDF7]">{device?.threshold_sync_status ?? 'UNSYNCED'}</span>
        </div>
      </div>
    </div>
  );
};
