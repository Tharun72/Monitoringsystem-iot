import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Waves } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { formatRelativeAge } from '../../utils/format';
import { StatusBadge } from '../layout/StatusBadge';

const COLOR_BY_STATUS: Record<string, { fill: string; stroke: string }> = {
  SAFE: { fill: 'rgba(34, 197, 94, 0.38)', stroke: '#22C55E' },
  WATCH: { fill: 'rgba(245, 158, 11, 0.42)', stroke: '#F59E0B' },
  CRITICAL: { fill: 'rgba(239, 68, 68, 0.48)', stroke: '#EF4444' },
  OFFLINE: { fill: 'rgba(107, 114, 128, 0.25)', stroke: '#6B7280' },
  STALE: { fill: 'rgba(107, 114, 128, 0.25)', stroke: '#F59E0B' },
  SENSOR_FAULT: { fill: 'rgba(239, 68, 68, 0.20)', stroke: '#EF4444' },
};

export const TankGauge: React.FC = () => {
  const { reading, config } = useSystem();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const status = reading?.effective_status ?? 'OFFLINE';
  const isDegraded =
    status === 'OFFLINE' || status === 'STALE' || status === 'SENSOR_FAULT';

  const watchCm = config?.watch_cm;
  const criticalCm = config?.critical_cm;
  const sensorHeight = config?.sensor_height_cm ?? null;
  const dist = reading?.distance_cm ?? null;

  const palette = COLOR_BY_STATUS[status] ?? COLOR_BY_STATUS.OFFLINE;

  // SVG coordinate space (viewBox 0 0 220 260)
  const tankX = 48;
  const tankY = 34;
  const tankW = 112;
  const tankH = 196;

  // Determine vertical water ratio [0..1] and threshold line Y positions
  let fillRatio = 0;
  let watchLineY: number | null = null;
  let critLineY: number | null = null;
  let fillPercent: number | null = null;
  let waterDepthCm: number | null = null;

  if (sensorHeight !== null && sensorHeight > 0) {
    // Water height from bottom = sensorHeight - distance
    if (watchCm !== undefined) {
      const waterWatch = Math.max(0, Math.min(sensorHeight, sensorHeight - watchCm));
      watchLineY = tankY + tankH * (1 - waterWatch / sensorHeight);
    }
    if (criticalCm !== undefined) {
      const waterCrit = Math.max(0, Math.min(sensorHeight, sensorHeight - criticalCm));
      critLineY = tankY + tankH * (1 - waterCrit / sensorHeight);
    }

    if (dist !== null) {
      waterDepthCm = Math.max(0, Math.min(sensorHeight, sensorHeight - dist));
      fillRatio = waterDepthCm / sensorHeight;
      fillPercent = Math.round(fillRatio * 100);
    }
  } else {
    // Unconfigured height: show distance scale from top (0 cm) to maxScale cm (no % guessed)
    const maxScale = Math.max(watchCm ? watchCm * 2.5 : 0, dist ?? 0, 40);
    if (watchCm !== undefined) {
      watchLineY = tankY + Math.min(1, watchCm / maxScale) * tankH;
    }
    if (criticalCm !== undefined) {
      critLineY = tankY + Math.min(1, criticalCm / maxScale) * tankH;
    }
    if (dist !== null) {
      const clampedDist = Math.max(0, Math.min(maxScale, dist));
      fillRatio = 1 - clampedDist / maxScale;
    }
  }

  const waterHeightPx = Math.max(0, Math.min(tankH, fillRatio * tankH));
  const waterTopY = tankY + tankH - waterHeightPx;

  return (
    <section className="flex h-full flex-col rounded-lg border border-[#223044] bg-[#121A26] p-3">
      <div className="flex items-center justify-between gap-2 border-b border-[#223044] pb-2">
        <div className="flex items-center gap-2">
          <Waves className="h-4 w-4 text-[#38BDF8]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7]">
            Drainage Level Gauge
          </h2>
        </div>
        <StatusBadge status={status} size="sm" />
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center py-2 min-h-[240px]">
        <svg
          viewBox="0 0 220 250"
          className="h-full max-h-[280px] w-full max-w-[240px]"
          role="img"
          aria-label="Vertical drainage tank water level gauge"
        >
          {/* Ultrasonic Sensor head at top */}
          <rect
            x={tankX + tankW / 2 - 22}
            y={8}
            width={44}
            height={14}
            rx={3}
            fill="#1E293B"
            stroke="#38BDF8"
            strokeWidth={1.2}
          />
          <text
            x={tankX + tankW / 2}
            y={18}
            textAnchor="middle"
            fill="#38BDF8"
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
          >
            HC-SR04
          </text>

          {/* Tank outer casing */}
          <rect
            x={tankX}
            y={tankY}
            width={tankW}
            height={tankH}
            rx={4}
            fill="#0B1018"
            stroke="#223044"
            strokeWidth={1.5}
          />

          {/* Water fill column */}
          {dist !== null && (
            <g className="transition-all duration-300">
              <rect
                x={tankX + 2}
                y={waterTopY}
                width={tankW - 4}
                height={Math.max(0, waterHeightPx - 1)}
                rx={2}
                fill={palette.fill}
              />
              <line
                x1={tankX + 2}
                y1={waterTopY}
                x2={tankX + tankW - 2}
                y2={waterTopY}
                stroke={palette.stroke}
                strokeWidth={2}
              />
            </g>
          )}

          {/* Configured threshold lines */}
          {critLineY !== null && criticalCm !== undefined && (
            <g>
              <line
                x1={tankX - 6}
                y1={critLineY}
                x2={tankX + tankW + 6}
                y2={critLineY}
                stroke="#EF4444"
                strokeWidth={1.2}
                strokeDasharray="4 3"
              />
              <text
                x={tankX + tankW + 10}
                y={critLineY + 3}
                fill="#EF4444"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                CRIT {criticalCm}cm
              </text>
            </g>
          )}

          {watchLineY !== null && watchCm !== undefined && (
            <g>
              <line
                x1={tankX - 6}
                y1={watchLineY}
                x2={tankX + tankW + 6}
                y2={watchLineY}
                stroke="#F59E0B"
                strokeWidth={1.2}
                strokeDasharray="4 3"
              />
              <text
                x={tankX + tankW + 10}
                y={watchLineY + 3}
                fill="#F59E0B"
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                WATCH {watchCm}cm
              </text>
            </g>
          )}

          {/* Scale labels on left */}
          <text
            x={tankX - 8}
            y={tankY + 8}
            textAnchor="end"
            fill="#8A9AB0"
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
          >
            {sensorHeight !== null ? `${sensorHeight}cm` : '0cm'}
          </text>
          <text
            x={tankX - 8}
            y={tankY + tankH}
            textAnchor="end"
            fill="#8A9AB0"
            fontSize="8"
            fontFamily="JetBrains Mono, monospace"
          >
            {sensorHeight !== null ? '0cm' : 'Floor'}
          </text>

          {/* Center percentage or distance label */}
          <text
            x={tankX + tankW / 2}
            y={tankY + tankH / 2 - 4}
            textAnchor="middle"
            fill={isDegraded ? '#9CA3AF' : '#E6EDF7'}
            fontSize="18"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {isDegraded
              ? status.replace('_', ' ')
              : fillPercent !== null
                ? `${fillPercent}%`
                : dist !== null
                  ? `${dist.toFixed(1)}cm`
                  : '--'}
          </text>
          <text
            x={tankX + tankW / 2}
            y={tankY + tankH / 2 + 12}
            textAnchor="middle"
            fill="#8A9AB0"
            fontSize="9"
            fontFamily="Inter, sans-serif"
          >
            {isDegraded
              ? `Last: ${formatRelativeAge(reading?.last_valid_at ?? reading?.timestamp, nowMs)}`
              : waterDepthCm !== null
                ? `Water: ${waterDepthCm.toFixed(1)} cm`
                : 'Distance to sensor'}
          </text>
        </svg>
      </div>

      {/* Bottom Telemetry Strip */}
      <div className="mt-1 space-y-1.5 border-t border-[#223044] pt-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[#8A9AB0]">Sensor Distance</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              isDegraded ? 'text-[#6B7280]' : 'text-[#E6EDF7]'
            }`}
          >
            {dist !== null ? `${dist.toFixed(1)} cm` : '—'}
          </span>
        </div>

        {sensorHeight !== null ? (
          <div className="flex items-center justify-between">
            <span className="text-[#8A9AB0]">Water Level ({sensorHeight} cm ref)</span>
            <span
              data-testid="gauge-water-level"
              className={`font-mono font-semibold tabular-nums ${
                isDegraded ? 'text-[#6B7280]' : 'text-[#38BDF8]'
              }`}
            >
              {waterDepthCm !== null ? `${waterDepthCm.toFixed(1)} cm` : '—'}
            </span>
          </div>
        ) : (
          <div className="flex items-start gap-1.5 rounded border border-[#223044] bg-[#0B1018] p-2 text-[11px] text-[#8A9AB0]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
            <span>
              Sensor height not configured.{' '}
              <Link to="/config" className="text-[#38BDF8] underline">
                Set height
              </Link>{' '}
              to compute water depth &amp; %.
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
