import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Download } from 'lucide-react';
import { api } from '../api/client';
import { StateOverlay } from '../components/common/StateOverlay';
import { useSystem } from '../context/SystemContext';
import type { ReadingRecord, StatsOut } from '../types/api';
import { formatLocalTime } from '../utils/format';

const DIST_COLORS: Record<string, string> = {
  SAFE: '#22C55E',
  WATCH: '#F59E0B',
  CRITICAL: '#EF4444',
  UNKNOWN: '#6B7280',
};

export const AnalyticsPage: React.FC = () => {
  const { activeMode, config } = useSystem();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [stats, setStats] = useState<StatsOut | null>(null);
  const [readings, setReadings] = useState<ReadingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const startIso = startDate ? new Date(startDate).toISOString() : undefined;
      const endIso = endDate ? new Date(endDate).toISOString() : undefined;
      const [s, r] = await Promise.all([
        api.getStats({ source: activeMode, start: startIso, end: endIso }),
        api.getReadings({
          source: activeMode,
          start: startIso,
          end: endIso,
          limit: 1000,
          downsample_s: 5,
          order: 'asc',
        }),
      ]);
      setStats(s);
      setReadings(r.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [activeMode, startDate, endDate]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const chartData = useMemo(
    () =>
      readings.map((r) => ({
        timeLabel: formatLocalTime(r.timestamp),
        distance_cm: r.valid ? r.distance_cm : null,
      })),
    [readings],
  );

  const exportUrl = api.getExportCsvUrl({
    source: activeMode,
    start: startDate ? new Date(startDate).toISOString() : undefined,
    end: endDate ? new Date(endDate).toISOString() : undefined,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#223044] bg-[#121A26] p-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#38BDF8]" />
          <div>
            <h1 className="text-sm font-semibold text-[#E6EDF7]">
              Analytics &amp; Export ({activeMode.toUpperCase()})
            </h1>
            <p className="text-xs text-[#8A9AB0]">
              Strictly isolated to <code className="font-mono">{activeMode}</code> data.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="datetime-local"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 text-[#E6EDF7]"
          />
          <span className="text-[#8A9AB0]">to</span>
          <input
            type="datetime-local"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 text-[#E6EDF7]"
          />
          <a
            href={exportUrl}
            download
            className="inline-flex items-center gap-1.5 rounded bg-[#38BDF8] px-3 py-1.5 font-semibold text-[#0B1018] hover:bg-[#0EA5E9]"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {loading ? (
        <StateOverlay kind="loading" title="Computing analytics" message="Aggregating statistics..." />
      ) : error ? (
        <StateOverlay kind="error" title="Analytics error" message={error} onRetry={() => void loadAnalytics()} />
      ) : !stats || stats.total_readings === 0 ? (
        <StateOverlay
          kind="empty"
          title="No historical data"
          message={`No persisted ${activeMode} readings found in the selected time range.`}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="text-xs text-[#8A9AB0]">Min Distance (Highest Water)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums">
                {stats.min_distance_cm !== null ? `${stats.min_distance_cm.toFixed(1)} cm` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="text-xs text-[#8A9AB0]">Max Distance (Lowest Water)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums">
                {stats.max_distance_cm !== null ? `${stats.max_distance_cm.toFixed(1)} cm` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="text-xs text-[#8A9AB0]">Average Distance</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums">
                {stats.avg_distance_cm !== null ? `${stats.avg_distance_cm.toFixed(1)} cm` : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="text-xs text-[#8A9AB0]">Persisted Samples (Valid / Total)</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums">
                {stats.valid_readings} / {stats.total_readings}
              </div>
            </div>
          </div>

          {/* Time-weighted status distribution */}
          <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7] mb-3">
              Time-Weighted Status Distribution
            </h2>
            <div className="flex h-4 w-full overflow-hidden rounded bg-[#0B1018]">
              {stats.distribution.map((item) => (
                <div
                  key={item.level}
                  style={{
                    width: `${item.percent}%`,
                    backgroundColor: DIST_COLORS[item.level] ?? '#6B7280',
                  }}
                  title={`${item.level}: ${item.percent}% (${item.seconds}s)`}
                />
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs tabular-nums">
              {stats.distribution.map((item) => (
                <div key={item.level} className="rounded border border-[#223044] bg-[#0B1018] p-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: DIST_COLORS[item.level] ?? '#6B7280' }}
                    />
                    <span className="font-semibold text-[#E6EDF7]">{item.level}</span>
                  </div>
                  <div className="mt-1 font-mono text-sm text-[#E6EDF7]">{item.percent.toFixed(1)}%</div>
                  <div className="text-[11px] text-[#8A9AB0]">{item.seconds.toFixed(1)}s accounted</div>
                </div>
              ))}
            </div>
          </div>

          {/* History Chart */}
          <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7] mb-3">
              Downsampled Distance History
            </h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="#223044" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="timeLabel" stroke="#8A9AB0" tick={{ fontSize: 10, fill: '#8A9AB0' }} minTickGap={30} />
                  <YAxis stroke="#8A9AB0" tick={{ fontSize: 10, fill: '#8A9AB0' }} unit=" cm" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1018',
                      borderColor: '#223044',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  {config && (
                    <>
                      <ReferenceLine y={config.watch_cm} stroke="#F59E0B" strokeDasharray="4 4" />
                      <ReferenceLine y={config.critical_cm} stroke="#EF4444" strokeDasharray="4 4" />
                    </>
                  )}
                  <Area
                    type="monotone"
                    dataKey="distance_cm"
                    stroke="#38BDF8"
                    fill="#38BDF8"
                    fillOpacity={0.14}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
