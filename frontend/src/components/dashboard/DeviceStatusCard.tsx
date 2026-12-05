import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cpu, Play, Square } from 'lucide-react';
import { api } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import { formatRelativeAge } from '../../utils/format';

export const DeviceStatusCard: React.FC = () => {
  const { activeMode, device, config, simulation, refreshAll } = useSystem();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const syncTone =
    device?.threshold_sync_status === 'SYNCED'
      ? 'text-[#22C55E] bg-[#22C55E]/15 border-[#22C55E]/40'
      : device?.threshold_sync_status === 'PENDING'
        ? 'text-[#F59E0B] bg-[#F59E0B]/15 border-[#F59E0B]/40'
        : device?.threshold_sync_status === 'FAILED'
          ? 'text-[#EF4444] bg-[#EF4444]/15 border-[#EF4444]/40'
          : 'text-[#8A9AB0] bg-[#0B1018] border-[#223044]';

  const handleToggleDemo = async () => {
    setBusy(true);
    try {
      await api.controlSimulationDemo(simulation?.demo_running ? 'stop' : 'start');
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col rounded-lg border border-[#223044] bg-[#121A26] p-3">
      <div className="flex items-center justify-between border-b border-[#223044] pb-2">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[#38BDF8]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7]">
            Device &amp; Sync Status
          </h2>
        </div>
        <Link to="/config" className="text-[11px] font-medium text-[#38BDF8] hover:underline">
          Configure
        </Link>
      </div>

      <dl className="mt-2 space-y-1.5 text-xs">
        <div className="flex justify-between">
          <dt className="text-[#8A9AB0]">Connection</dt>
          <dd className="font-medium text-[#E6EDF7]">{device?.status ?? 'DISCONNECTED'}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[#8A9AB0]">Port / Baud</dt>
          <dd className="font-mono text-[#E6EDF7] tabular-nums">
            {device?.port ?? '—'} {device?.baud_rate ? `@ ${device.baud_rate}` : ''}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[#8A9AB0]">Last Reading</dt>
          <dd className="text-[#E6EDF7] tabular-nums">
            {formatRelativeAge(device?.last_reading_at, nowMs)}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[#8A9AB0]">Thresholds (W / C)</dt>
          <dd className="font-mono text-[#E6EDF7] tabular-nums">
            {config ? `${config.watch_cm} / ${config.critical_cm} cm` : '—'}
          </dd>
        </div>
        <div className="flex items-center justify-between pt-0.5">
          <dt className="text-[#8A9AB0]">Threshold Sync</dt>
          <dd>
            <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${syncTone}`}>
              {device?.threshold_sync_status ?? 'UNSYNCED'}
            </span>
          </dd>
        </div>
      </dl>

      {device?.last_error && (
        <div className="mt-2 rounded border border-[#EF4444]/40 bg-[#EF4444]/10 p-2 text-[11px] text-[#FCA5A5]">
          {device.last_error}
        </div>
      )}

      {activeMode === 'simulation' && (
        <div className="mt-2.5 border-t border-[#223044] pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleDemo()}
            className="flex w-full items-center justify-center gap-1.5 rounded bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#0B1018] hover:bg-[#0EA5E9] disabled:opacity-60"
          >
            {simulation?.demo_running ? (
              <>
                <Square className="h-3.5 w-3.5" />
                Stop Demo ({simulation.demo_elapsed_s.toFixed(0)}s / {simulation.demo_duration_s}s)
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Run Demo (60s Sequence)
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
};
