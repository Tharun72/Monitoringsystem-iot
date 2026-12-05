import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingDown } from 'lucide-react';
import { api } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import type { ReadingRecord } from '../../types/api';
import { formatLocalTime } from '../../utils/format';
import { StateOverlay } from '../common/StateOverlay';

type TimeRangeKey = '1m' | '15m' | '1h' | '24h' | '7d';

const RANGES: Array<{ key: TimeRangeKey; label: string; seconds: number; downsample?: number }> = [
  { key: '1m', label: '1 min', seconds: 60 },
  { key: '15m', label: '15 min', seconds: 15 * 60, downsample: 2 },
  { key: '1h', label: '1 h', seconds: 3600, downsample: 10 },
  { key: '24h', label: '24 h', seconds: 24 * 3600, downsample: 120 },
  { key: '7d', label: '7 d', seconds: 7 * 24 * 3600, downsample: 900 },
];

interface ChartPoint {
  tsMs: number;
  timeLabel: string;
  distance_cm: number | null;
  level: string;
  water_level_cm: number | null;
}

export const DistanceChart: React.FC = () => {
  const { activeMode, config, reading } = useSystem();
  const [range, setRange] = useState<TimeRangeKey>('15m');
  const [rows, setRows] = useState<ReadingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [chartError, setChartError] = useState<string | null>(null);

  const selectedRange = RANGES.find((r) => r.key === range) ?? RANGES[1];

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setChartError(null);
    try {
      const startIso = new Date(Date.now() - selectedRange.seconds * 1000).toISOString();
      const page = await api.getReadings({
        source: activeMode,
        start: startIso,
        limit: 1200,
        downsample_s: selectedRange.downsample,
        order: 'asc',
      });
      setRows(page.items);
    } catch (err) {
      setChartError(err instanceof Error ? err.message : 'Failed to load history');
    } finally {
      setLoading(false);
    }
  }, [activeMode, selectedRange.downsample, selectedRange.seconds]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Append live WS updates onto 1m / 15m chart without hitting REST every 200ms
  useEffect(() => {
    if (!reading || reading.source !== activeMode || !reading.timestamp) return;
    if (range !== '1m' && range !== '15m') return;

    const tsMs = new Date(reading.timestamp).getTime();
    if (Number.isNaN(tsMs)) return;

    setRows((prev) => {
      const last = prev[prev.length - 1];
      if (last && new Date(last.timestamp).getTime() >= tsMs) return prev;
      const cutoff = Date.now() - selectedRange.seconds * 1000;
      const next: ReadingRecord[] = [
        ...prev.filter((r) => new Date(r.timestamp).getTime() >= cutoff),
        {
          id: null,
          distance_cm: reading.valid ? reading.distance_cm : null,
          level: reading.level,
          valid: reading.valid,
          timestamp: reading.timestamp!,
          source: reading.source,
        },
      ];
      return next.slice(-600);
    });
  }, [reading, activeMode, range, selectedRange.seconds]);

  const watchCm = config?.watch_cm;
  const criticalCm = config?.critical_cm;
  const sensorHeight = config?.sensor_height_cm ?? null;

  const { points, yMax } = useMemo(() => {
    const gapThresholdMs = Math.max(
      (config?.stale_after_s ?? 1) * 1800,
      (selectedRange.downsample ?? 1) * 3000,
    );

    const out: ChartPoint[] = [];
    let maxVal = Math.max((watchCm ?? 0) * 2, sensorHeight ?? 0, 30);

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const tsMs = new Date(r.timestamp).getTime();
      if (i > 0) {
        const prevMs = new Date(rows[i - 1].timestamp).getTime();
        if (tsMs - prevMs > gapThresholdMs) {
          // Insert explicit null point so Recharts breaks the line across missing-data gaps
          out.push({
            tsMs: prevMs + Math.floor((tsMs - prevMs) / 2),
            timeLabel: formatLocalTime(new Date(prevMs + 1000).toISOString()),
            distance_cm: null,
            level: 'GAP',
            water_level_cm: null,
          });
        }
      }
      if (r.distance_cm !== null && r.distance_cm > maxVal) {
        maxVal = Math.ceil(r.distance_cm / 5) * 5;
      }
      const water =
        r.valid && r.distance_cm !== null && sensorHeight !== null
          ? Math.max(0, Math.min(sensorHeight, Number((sensorHeight - r.distance_cm).toFixed(2))))
          : null;
      out.push({
        tsMs,
        timeLabel: formatLocalTime(r.timestamp),
        distance_cm: r.valid ? r.distance_cm : null,
        level: r.level,
        water_level_cm: water,
      });
    }
    return { points: out, yMax: maxVal };
  }, [rows, config?.stale_after_s, selectedRange.downsample, watchCm, sensorHeight]);

  return (
    <section className="flex h-full flex-col rounded-lg border border-[#223044] bg-[#121A26] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#223044] pb-2">
        <div className="flex items-center gap-2">
          <TrendingDown className="h-4 w-4 text-[#38BDF8]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7]">
            Distance &amp; Threshold Bands
          </h2>
        </div>

        <div className="flex items-center gap-1 rounded border border-[#223044] bg-[#0B1018] p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                range === r.key
                  ? 'bg-[#38BDF8]/20 text-[#38BDF8]'
                  : 'text-[#8A9AB0] hover:text-[#E6EDF7]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2 flex-1 min-h-[240px]">
        {loading && rows.length === 0 ? (
          <StateOverlay
            kind="loading"
            title="Loading chart history"
            message={`Fetching ${activeMode} telemetry for the last ${selectedRange.label}...`}
          />
        ) : chartError ? (
          <StateOverlay
            kind="error"
            title="Chart data unavailable"
            message={chartError}
            onRetry={() => void loadHistory()}
          />
        ) : points.length === 0 ? (
          <StateOverlay
            kind="empty"
            title="No readings in selected window"
            message={`No ${activeMode} readings recorded during the last ${selectedRange.label}.`}
          />
        ) : (
          <ResponsiveContainer width="100%" height="100%" minHeight={230}>
            <ComposedChart data={points} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#223044" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timeLabel"
                stroke="#8A9AB0"
                tick={{ fill: '#8A9AB0', fontSize: 10 }}
                minTickGap={28}
              />
              <YAxis
                domain={[0, yMax]}
                stroke="#8A9AB0"
                tick={{ fill: '#8A9AB0', fontSize: 10 }}
                unit=" cm"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0B1018',
                  borderColor: '#223044',
                  borderRadius: '6px',
                  fontSize: '12px',
                  color: '#E6EDF7',
                }}
                formatter={(value: unknown, _name: string, props: { payload?: ChartPoint }) => {
                  if (value === null || value === undefined) return ['Gap / No valid echo', 'Distance'];
                  const p = props.payload;
                  const distStr = `${Number(value).toFixed(1)} cm (${p?.level ?? ''})`;
                  if (p?.water_level_cm !== null && p?.water_level_cm !== undefined) {
                    return [`${distStr} · Water ${p.water_level_cm.toFixed(1)} cm`, 'Distance'];
                  }
                  return [distStr, 'Distance'];
                }}
              />

              {watchCm !== undefined && criticalCm !== undefined && (
                <>
                  <ReferenceArea y1={0} y2={criticalCm} fill="#EF4444" fillOpacity={0.1} />
                  <ReferenceArea y1={criticalCm} y2={watchCm} fill="#F59E0B" fillOpacity={0.09} />
                  <ReferenceArea y1={watchCm} y2={yMax} fill="#22C55E" fillOpacity={0.05} />

                  <ReferenceLine
                    y={watchCm}
                    stroke="#F59E0B"
                    strokeDasharray="4 4"
                    label={{ value: `WATCH ${watchCm}cm`, position: 'insideTopRight', fill: '#F59E0B', fontSize: 10 }}
                  />
                  <ReferenceLine
                    y={criticalCm}
                    stroke="#EF4444"
                    strokeDasharray="4 4"
                    label={{ value: `CRIT ${criticalCm}cm`, position: 'insideBottomRight', fill: '#EF4444', fontSize: 10 }}
                  />
                </>
              )}

              <Area
                type="monotone"
                dataKey="distance_cm"
                stroke="#38BDF8"
                strokeWidth={2}
                fill="#38BDF8"
                fillOpacity={0.14}
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
};
