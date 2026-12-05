import React, { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Pause, Play, Terminal, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { StateOverlay } from '../components/common/StateOverlay';
import { StatusBadge } from '../components/layout/StatusBadge';
import { useSystem } from '../context/SystemContext';
import type { ReadingRecord } from '../types/api';
import { formatLocalTime, formatRelativeAge } from '../utils/format';

interface FastPoint {
  timeLabel: string;
  distance_cm: number | null;
  level: string;
}

export const LiveMonitoringPage: React.FC = () => {
  const { activeMode, reading, config, serialLines } = useSystem();
  const [paused, setPaused] = useState(false);
  const [consoleClearedAt, setConsoleClearedAt] = useState<number>(0);
  const [points, setPoints] = useState<FastPoint[]>([]);
  const [recentRows, setRecentRows] = useState<ReadingRecord[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const res = await api.getReadings({ source: activeMode, limit: 40, order: 'desc' });
        if (!active) return;
        setRecentRows(res.items.slice(0, 20));
        setPoints(
          [...res.items]
            .reverse()
            .map((r) => ({
              timeLabel: formatLocalTime(r.timestamp),
              distance_cm: r.valid ? r.distance_cm : null,
              level: r.level,
            })),
        );
        setLoadError(null);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : 'Failed to load readings');
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [activeMode]);

  useEffect(() => {
    if (paused || !reading || reading.source !== activeMode || !reading.timestamp) return;
    const pt: FastPoint = {
      timeLabel: formatLocalTime(reading.timestamp),
      distance_cm: reading.valid ? reading.distance_cm : null,
      level: reading.effective_status,
    };
    setPoints((prev) => [...prev.slice(-119), pt]);
    setRecentRows((prev) => [
      {
        id: null,
        distance_cm: reading.distance_cm,
        level: reading.effective_status,
        valid: reading.valid,
        timestamp: reading.timestamp!,
        source: reading.source,
      },
      ...prev.slice(0, 19),
    ]);
  }, [paused, reading, activeMode]);

  const status = reading?.effective_status ?? 'OFFLINE';
  const isDegraded = status === 'OFFLINE' || status === 'STALE' || status === 'SENSOR_FAULT';
  const watchCm = config?.watch_cm;
  const criticalCm = config?.critical_cm;
  const visibleConsoleLines = serialLines.filter(
    (l) => new Date(l.timestamp).getTime() >= consoleClearedAt,
  );

  return (
    <div className="space-y-4">
      {/* Large Live Readout Header */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#8A9AB0]">
              Live Ultrasonic Readout ({activeMode})
            </span>
            <StatusBadge status={status} size="md" />
          </div>
          <div className="my-3 flex items-baseline gap-3">
            <span
              className={`font-mono text-4xl font-bold tabular-nums ${
                isDegraded ? 'text-[#6B7280]' : 'text-[#E6EDF7]'
              }`}
            >
              {reading?.distance_cm !== null && reading?.distance_cm !== undefined
                ? reading.distance_cm.toFixed(1)
                : '—'}
            </span>
            <span className="text-sm text-[#8A9AB0]">cm from sensor</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8A9AB0] border-t border-[#223044] pt-2.5 tabular-nums">
            <span>
              Water Depth:{' '}
              <strong className="text-[#E6EDF7] font-mono">
                {config?.sensor_height_cm == null
                  ? 'Height unconfigured'
                  : reading?.water_level_cm !== null && reading?.water_level_cm !== undefined
                    ? `${reading.water_level_cm.toFixed(1)} cm`
                    : '—'}
              </strong>
            </span>
            <span>Updated {formatRelativeAge(reading?.timestamp, nowMs)}</span>
          </div>
        </div>

        {/* Fast Stream Chart */}
        <div className="lg:col-span-2 rounded-lg border border-[#223044] bg-[#121A26] p-4">
          <div className="flex items-center justify-between border-b border-[#223044] pb-2 mb-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#38BDF8]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider">
                5 Hz Live Stream {paused ? '(Paused)' : ''}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded border border-[#223044] bg-[#0B1018] px-3 py-1 text-xs font-medium text-[#E6EDF7] hover:border-[#38BDF8]"
            >
              {paused ? <Play className="h-3.5 w-3.5 text-[#22C55E]" /> : <Pause className="h-3.5 w-3.5 text-[#F59E0B]" />}
              {paused ? 'Resume' : 'Pause'}
            </button>
          </div>

          {loadError ? (
            <StateOverlay kind="error" title="Stream error" message={loadError} />
          ) : points.length === 0 ? (
            <StateOverlay
              kind="empty"
              title="Waiting for live telemetry"
              message="Connect the Arduino Nano in Configuration or switch to Simulation mode."
            />
          ) : (
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#223044" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="timeLabel" stroke="#8A9AB0" tick={{ fontSize: 10, fill: '#8A9AB0' }} minTickGap={24} />
                  <YAxis stroke="#8A9AB0" tick={{ fontSize: 10, fill: '#8A9AB0' }} unit=" cm" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1018',
                      borderColor: '#223044',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  {watchCm !== undefined && (
                    <ReferenceLine y={watchCm} stroke="#F59E0B" strokeDasharray="4 4" />
                  )}
                  {criticalCm !== undefined && (
                    <ReferenceLine y={criticalCm} stroke="#EF4444" strokeDasharray="4 4" />
                  )}
                  <Line
                    type="monotone"
                    dataKey="distance_cm"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Latest Readings Table + Raw Serial Console */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7] border-b border-[#223044] pb-2 mb-3">
            Latest Readings ({activeMode})
          </h2>
          {recentRows.length === 0 ? (
            <StateOverlay
              kind="empty"
              title="No readings yet"
              message="Recent frames will appear here as soon as the active source emits data."
            />
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#121A26] text-[#8A9AB0] border-b border-[#223044]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Local Time</th>
                    <th className="py-2 pr-3 font-medium">Distance</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Valid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#223044]/60 tabular-nums">
                  {recentRows.map((row, idx) => (
                    <tr key={`${row.timestamp}-${idx}`}>
                      <td className="py-1.5 pr-3 font-mono text-[#8A9AB0]">
                        {formatLocalTime(row.timestamp)}
                      </td>
                      <td className="py-1.5 pr-3 font-mono text-[#E6EDF7]">
                        {row.distance_cm !== null ? `${row.distance_cm.toFixed(1)} cm` : '—'}
                      </td>
                      <td className="py-1.5 pr-3">
                        <StatusBadge status={row.level} size="sm" />
                      </td>
                      <td className="py-1.5">
                        <span className={row.valid ? 'text-[#22C55E]' : 'text-[#EF4444]'}>
                          {row.valid ? 'true' : 'false'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Raw Serial Console */}
        <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4 flex flex-col">
          <div className="flex items-center justify-between border-b border-[#223044] pb-2 mb-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#38BDF8]" />
              <h2 className="text-xs font-semibold uppercase tracking-wider">
                Raw Serial Console (9600 baud)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setConsoleClearedAt(Date.now())}
              className="inline-flex items-center gap-1 rounded border border-[#223044] bg-[#0B1018] px-2 py-0.5 text-[11px] text-[#8A9AB0] hover:text-[#E6EDF7]"
            >
              <Trash2 className="h-3 w-3" />
              Clear View
            </button>
          </div>
          <div className="flex-1 min-h-[240px] max-h-72 overflow-y-auto rounded border border-[#223044] bg-[#0B1018] p-2.5 font-mono text-[11px] space-y-1">
            {visibleConsoleLines.length === 0 ? (
              <p className="text-[#8A9AB0]">
                {activeMode === 'simulation'
                  ? 'Raw serial console records live Arduino Nano UART frames when in Hardware mode.'
                  : 'Waiting for incoming serial lines from Arduino Nano...'}
              </p>
            ) : (
              visibleConsoleLines.map((entry, idx) => (
                <div key={`${entry.timestamp}-${idx}`} className="flex gap-2 break-all">
                  <span className="shrink-0 text-[#8A9AB0] tabular-nums">
                    {formatLocalTime(entry.timestamp)}
                  </span>
                  <span className={entry.valid ? 'text-[#E6EDF7]' : 'text-[#F59E0B]'}>
                    {entry.line}
                    {!entry.valid && entry.reason ? ` [${entry.reason}]` : ''}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
