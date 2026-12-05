import React, { useCallback, useEffect, useState } from 'react';
import { Cpu, Database, RefreshCw, Server, Wifi } from 'lucide-react';
import { api } from '../api/client';
import { StateOverlay } from '../components/common/StateOverlay';
import { useSystem } from '../context/SystemContext';
import type { SystemDiagnostics } from '../types/api';
import { formatLocalDateTime, formatRelativeAge } from '../utils/format';

export const SystemPage: React.FC = () => {
  const { wsStatus } = useSystem();
  const [diag, setDiag] = useState<SystemDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDiag = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSystemDiagnostics();
      setDiag(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load diagnostics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiag();
    const id = window.setInterval(() => void loadDiag(), 5000);
    return () => window.clearInterval(id);
  }, [loadDiag]);

  if (loading && !diag) {
    return <StateOverlay kind="loading" title="Loading diagnostics" message="Checking subsystems..." />;
  }

  if (error && !diag) {
    return (
      <StateOverlay
        kind="error"
        title="Diagnostics unavailable"
        message={error}
        onRetry={() => void loadDiag()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-lg border border-[#223044] bg-[#121A26] p-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[#38BDF8]" />
          <div>
            <h1 className="text-sm font-semibold text-[#E6EDF7]">System Health &amp; Diagnostics</h1>
            <p className="text-xs text-[#8A9AB0]">
              Live status of backend, SQLite store, serial link, and WebSocket transport.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadDiag()}
          className="inline-flex items-center gap-1.5 rounded border border-[#223044] bg-[#0B1018] px-3 py-1.5 text-xs font-medium text-[#E6EDF7] hover:border-[#38BDF8]"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {diag && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="flex items-center justify-between text-[#8A9AB0]">
                <span>Backend API</span>
                <Server className="h-4 w-4 text-[#22C55E]" />
              </div>
              <div className="mt-2 text-base font-semibold text-[#22C55E]">ONLINE</div>
              <div className="mt-1 text-[#8A9AB0] tabular-nums">
                v{diag.backend_version} · Uptime {diag.uptime_s.toFixed(0)}s
              </div>
            </div>

            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="flex items-center justify-between text-[#8A9AB0]">
                <span>SQLite Database</span>
                <Database className="h-4 w-4 text-[#38BDF8]" />
              </div>
              <div
                className={`mt-2 text-base font-semibold ${
                  diag.database_ok ? 'text-[#22C55E]' : 'text-[#EF4444]'
                }`}
              >
                {diag.database_ok ? 'HEALTHY' : 'ERROR'}
              </div>
              <div className="mt-1 text-[#8A9AB0] tabular-nums">
                HW: {diag.total_readings_hardware} · Sim: {diag.total_readings_simulation}
              </div>
            </div>

            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="flex items-center justify-between text-[#8A9AB0]">
                <span>Source / Serial Link</span>
                <Cpu className="h-4 w-4 text-[#38BDF8]" />
              </div>
              <div className="mt-2 text-base font-semibold text-[#E6EDF7]">
                {diag.device.status}
              </div>
              <div className="mt-1 text-[#8A9AB0]">
                Mode: <span className="uppercase text-[#E6EDF7]">{diag.active_mode}</span>
              </div>
            </div>

            <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
              <div className="flex items-center justify-between text-[#8A9AB0]">
                <span>WebSocket Hub</span>
                <Wifi className="h-4 w-4 text-[#38BDF8]" />
              </div>
              <div className="mt-2 text-base font-semibold text-[#E6EDF7]">
                {wsStatus.toUpperCase()}
              </div>
              <div className="mt-1 text-[#8A9AB0] tabular-nums">
                {diag.ws_clients} connected client(s)
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4 text-xs">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7] border-b border-[#223044] pb-2 mb-3">
              Telemetry &amp; Firmware Details
            </h2>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 tabular-nums">
              <div>
                <dt className="text-[#8A9AB0]">Firmware Version</dt>
                <dd className="mt-0.5 font-mono text-[#E6EDF7]">
                  {diag.device.fw_version ?? 'Unknown / Not connected'}
                </dd>
              </div>
              <div>
                <dt className="text-[#8A9AB0]">Serial Port / Baud</dt>
                <dd className="mt-0.5 font-mono text-[#E6EDF7]">
                  {diag.device.port ?? '—'} @ {diag.device.baud_rate}
                </dd>
              </div>
              <div>
                <dt className="text-[#8A9AB0]">Threshold Sync</dt>
                <dd className="mt-0.5 font-mono text-[#E6EDF7]">
                  {diag.device.threshold_sync_status}
                </dd>
              </div>
              <div>
                <dt className="text-[#8A9AB0]">Malformed Serial Lines</dt>
                <dd className="mt-0.5 font-mono text-[#E6EDF7]">{diag.device.malformed_count}</dd>
              </div>
              <div>
                <dt className="text-[#8A9AB0]">Last Reading Timestamp</dt>
                <dd className="mt-0.5 font-mono text-[#E6EDF7]">
                  {formatLocalDateTime(diag.last_reading_at)} ({formatRelativeAge(diag.last_reading_at)})
                </dd>
              </div>
              <div>
                <dt className="text-[#8A9AB0]">Last Serial Error</dt>
                <dd className="mt-0.5 text-[#E6EDF7]">{diag.device.last_error ?? 'None'}</dd>
              </div>
            </dl>
          </div>
        </>
      )}
    </div>
  );
};
