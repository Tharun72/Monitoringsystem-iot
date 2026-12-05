import React, { useCallback, useEffect, useState } from 'react';
import {
  FlaskConical,
  Play,
  Plug,
  RefreshCw,
  Save,
  Settings,
  Square,
  Unplug,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { ConfirmModal } from '../components/common/ConfirmModal';
import { useSystem } from '../context/SystemContext';
import type { ConfigOut, PortInfo, SimulationScenario, SourceType } from '../types/api';

const DEMO_DISTANCES = [26.4, 18.0, 17.0, 10.1, 10.0, 9.0] as const;
const ARDUINO_BAUD_RATE = 9600;

const SCENARIOS: Array<{ id: SimulationScenario; label: string }> = [
  { id: 'normal_flow', label: 'Normal Flow' },
  { id: 'slow_rise', label: 'Slow Rise' },
  { id: 'sudden_blockage', label: 'Sudden Blockage' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'sensor_fault', label: 'Sensor Fault' },
  { id: 'disconnect', label: 'Disconnect' },
];

function classifyDemoDistance(
  distanceCm: number,
  config: ConfigOut | undefined,
): 'SAFE' | 'WATCH' | 'CRITICAL' | 'UNKNOWN' {
  if (!config) return 'UNKNOWN';
  const isCritical = config.boundary_inclusive
    ? distanceCm <= config.critical_cm
    : distanceCm < config.critical_cm;
  const isWatch = config.boundary_inclusive
    ? distanceCm <= config.watch_cm
    : distanceCm < config.watch_cm;
  if (isCritical) return 'CRITICAL';
  if (isWatch) return 'WATCH';
  return 'SAFE';
}

export const ConfigPage: React.FC = () => {
  const { activeMode, device, simulation, switchMode, refreshAll } = useSystem();
  const [configs, setConfigs] = useState<Record<SourceType, ConfigOut> | null>(null);
  const [editingProfile, setEditingProfile] = useState<SourceType>(activeMode);
  const [form, setForm] = useState<ConfigOut | null>(null);

  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [selectedPort, setSelectedPort] = useState('');
  const [manualDist, setManualDist] = useState(26.4);

  const [pendingMode, setPendingMode] = useState<SourceType | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [allCfg, portList] = await Promise.all([api.getConfigs(), api.getPorts()]);
      setConfigs(allCfg);
      setPorts(portList);
      if (portList.length > 0 && !selectedPort) {
        setSelectedPort(portList[0].device);
      }
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to load configuration',
      });
    }
  }, [selectedPort]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    setEditingProfile(activeMode);
  }, [activeMode]);

  useEffect(() => {
    if (configs) {
      setForm(configs[editingProfile]);
    }
  }, [configs, editingProfile]);

  useEffect(() => {
    if (simulation) {
      setManualDist(simulation.manual_distance_cm);
    }
  }, [simulation]);

  const refreshPorts = async () => {
    const list = await api.getPorts();
    setPorts(list);
    if (list.length > 0 && !list.some((p) => p.device === selectedPort)) {
      setSelectedPort(list[0].device);
    }
  };

  const handleConnect = async () => {
    if (!selectedPort) {
      setFeedback({ tone: 'err', text: 'Select a serial port first.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await api.connectDevice(selectedPort, ARDUINO_BAUD_RATE);
      await refreshAll();
      setFeedback({
        tone: 'ok',
        text: `Connecting to ${selectedPort} at ${ARDUINO_BAUD_RATE} baud...`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to connect',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await api.disconnectDevice();
      await refreshAll();
      setFeedback({ tone: 'ok', text: 'Disconnected manually (auto-reconnect paused).' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (form.watch_cm <= form.critical_cm) {
      setFeedback({ tone: 'err', text: 'Watch threshold must be strictly greater than Critical threshold.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await api.updateConfig(form);
      setConfigs((prev) => (prev ? { ...prev, [updated.source]: updated } : prev));
      await refreshAll();
      setFeedback({
        tone: 'ok',
        text:
          updated.source === 'hardware'
            ? 'Hardware configuration saved and synced to Arduino if connected.'
            : 'Simulation configuration saved separately without modifying hardware defaults.',
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to update config',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleApplyDemoCase = async (distanceCm: number) => {
    setBusy(true);
    setFeedback(null);
    try {
      setManualDist(distanceCm);
      // Send 3 consecutive updates so the 3-reading alert confirmation transitions cleanly
      for (let i = 0; i < 3; i++) {
        await api.setSimulationDistance(distanceCm);
      }
      await refreshAll();
      setFeedback({ tone: 'ok', text: `Applied DEMO reading ${distanceCm.toFixed(1)} cm.` });
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof Error ? err.message : 'Failed to apply case' });
    } finally {
      setBusy(false);
    }
  };

  const handleSimulationAction = async (
    action: () => Promise<unknown>,
    successMessage: string,
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      await refreshAll();
      setFeedback({ tone: 'ok', text: successMessage });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Simulation command failed',
      });
    } finally {
      setBusy(false);
    }
  };

  const targetMode: SourceType = activeMode === 'hardware' ? 'simulation' : 'hardware';
  const simulationConfig = configs?.simulation;
  const previewMax = form
    ? Math.max(form.watch_cm * 1.8, form.sensor_height_cm ?? 0, 30)
    : 30;
  const demoCases = DEMO_DISTANCES.map((distance, index) => {
    const expectedStatus = classifyDemoDistance(distance, simulationConfig);
    const height = simulationConfig?.sensor_height_cm;
    const expectedWater =
      height == null ? null : Math.max(0, Math.min(height, Number((height - distance).toFixed(1))));
    return {
      id: index + 1,
      distance,
      expectedWater,
      expectedStatus,
      note: simulationConfig
        ? `Current profile evaluates this as ${expectedStatus}`
        : 'Waiting for the simulation profile',
    };
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#223044] bg-[#121A26] p-4">
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4 text-[#38BDF8]" />
          <div>
            <h1 className="text-sm font-semibold text-[#E6EDF7]">Configuration &amp; Simulation</h1>
            <p className="text-xs text-[#8A9AB0]">
              Hardware and simulation profiles are stored separately and never mixed.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPendingMode(targetMode)}
          className={`inline-flex items-center gap-2 rounded border px-3 py-1.5 text-xs font-semibold ${
            activeMode === 'hardware'
              ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#F59E0B] hover:bg-[#F59E0B]/25'
              : 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8] hover:bg-[#38BDF8]/25'
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5" />
          Switch to {targetMode === 'simulation' ? 'Simulation Mode' : 'Hardware Mode'}
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded border px-4 py-2.5 text-xs ${
            feedback.tone === 'ok'
              ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#86EFAC]'
              : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Serial Port Connection */}
        <section className="lg:col-span-5 rounded-lg border border-[#223044] bg-[#121A26] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#223044] pb-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider">Arduino Serial Port</h2>
            <button
              type="button"
              onClick={() => void refreshPorts()}
              className="inline-flex items-center gap-1 text-xs text-[#38BDF8] hover:underline"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-[#8A9AB0]">USB Serial Port</span>
              <select
                value={selectedPort}
                onChange={(e) => setSelectedPort(e.target.value)}
                className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-2 text-[#E6EDF7]"
              >
                {ports.length === 0 ? (
                  <option value="">No serial ports detected</option>
                ) : (
                  ports.map((p) => (
                    <option key={p.device} value={p.device}>
                      {p.device} — {p.description}
                    </option>
                  ))
                )}
              </select>
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-[#8A9AB0]">Baud Rate</span>
              <div className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-2 font-mono text-[#E6EDF7]">
                {ARDUINO_BAUD_RATE} (fixed by firmware)
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy || activeMode !== 'hardware' || !selectedPort}
                onClick={() => void handleConnect()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded bg-[#38BDF8] px-3 py-2 font-semibold text-[#0B1018] hover:bg-[#0EA5E9] disabled:opacity-50"
              >
                <Plug className="h-3.5 w-3.5" /> Connect
              </button>
              <button
                type="button"
                disabled={busy || activeMode !== 'hardware'}
                onClick={() => void handleDisconnect()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded border border-[#223044] bg-[#0B1018] px-3 py-2 font-medium text-[#E6EDF7] hover:border-[#EF4444] disabled:opacity-50"
              >
                <Unplug className="h-3.5 w-3.5" /> Disconnect
              </button>
            </div>

            {activeMode !== 'hardware' && (
              <p className="text-[11px] text-[#F59E0B]">
                Switch back to Hardware mode to connect to a physical Arduino Nano.
              </p>
            )}

            {device?.last_error && (
              <div className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 p-2.5 text-[11px] text-[#FCA5A5]">
                {device.last_error}
              </div>
            )}
          </div>
        </section>

        {/* Thresholds & Calibration Form + Visual Preview */}
        <section className="lg:col-span-7 rounded-lg border border-[#223044] bg-[#121A26] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#223044] pb-2 mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Thresholds &amp; Calibration
            </h2>
            <div className="flex rounded border border-[#223044] bg-[#0B1018] p-0.5 text-[11px]">
              {(['hardware', 'simulation'] as SourceType[]).map((profile) => (
                <button
                  key={profile}
                  type="button"
                  onClick={() => setEditingProfile(profile)}
                  className={`rounded px-2.5 py-0.5 font-medium capitalize ${
                    editingProfile === profile
                      ? 'bg-[#38BDF8]/20 text-[#38BDF8]'
                      : 'text-[#8A9AB0] hover:text-[#E6EDF7]'
                  }`}
                >
                  {profile} Profile
                </button>
              ))}
            </div>
          </div>

          {form && (
            <form onSubmit={handleSaveConfig} className="grid grid-cols-1 gap-4 md:grid-cols-12 text-xs">
              <div className="md:col-span-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[#8A9AB0]">WATCH Threshold (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="2.1"
                    max="400"
                    value={form.watch_cm}
                    onChange={(e) => setForm({ ...form, watch_cm: Number(e.target.value) })}
                    className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 font-mono text-[#E6EDF7]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[#8A9AB0]">CRITICAL Threshold (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="2"
                    max="399"
                    value={form.critical_cm}
                    onChange={(e) => setForm({ ...form, critical_cm: Number(e.target.value) })}
                    className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 font-mono text-[#E6EDF7]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[#8A9AB0]">Hysteresis (cm)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="20"
                    value={form.hysteresis_cm}
                    onChange={(e) => setForm({ ...form, hysteresis_cm: Number(e.target.value) })}
                    className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 font-mono text-[#E6EDF7]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[#8A9AB0]">Sensor Height (cm, optional)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="5"
                    max="500"
                    placeholder="Unconfigured"
                    value={form.sensor_height_cm ?? ''}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        sensor_height_cm: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 font-mono text-[#E6EDF7]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[#8A9AB0]">Persist Interval (s)</span>
                  <input
                    type="number"
                    step="0.2"
                    min="0.2"
                    max="300"
                    value={form.persist_interval_s}
                    onChange={(e) =>
                      setForm({ ...form, persist_interval_s: Number(e.target.value) })
                    }
                    className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 font-mono text-[#E6EDF7]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[#8A9AB0]">Stale Timeout (s)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="60"
                    value={form.stale_after_s}
                    onChange={(e) => setForm({ ...form, stale_after_s: Number(e.target.value) })}
                    className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 font-mono text-[#E6EDF7]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[#8A9AB0]">Rapid-Rise Limit (cm/min)</span>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="200"
                    value={form.rapid_rise_cm_per_min}
                    onChange={(e) =>
                      setForm({ ...form, rapid_rise_cm_per_min: Number(e.target.value) })
                    }
                    className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 font-mono text-[#E6EDF7]"
                  />
                </label>

                <div className="flex flex-col justify-end gap-2">
                  <label className="flex items-center gap-2 text-[#E6EDF7]">
                    <input
                      type="checkbox"
                      checked={form.rapid_rise_enabled}
                      onChange={(e) =>
                        setForm({ ...form, rapid_rise_enabled: e.target.checked })
                      }
                    />
                    <span>Enable Rapid-Rise Alert</span>
                  </label>
                  <label className="flex items-center gap-2 text-[#E6EDF7]">
                    <input
                      type="checkbox"
                      checked={form.boundary_inclusive}
                      onChange={(e) =>
                        setForm({ ...form, boundary_inclusive: e.target.checked })
                      }
                    />
                    <span>Inclusive Boundaries (&le;)</span>
                  </label>
                </div>

                <div className="sm:col-span-2 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded bg-[#38BDF8] px-4 py-2 font-semibold text-[#0B1018] hover:bg-[#0EA5E9] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save {editingProfile === 'hardware' ? 'Hardware' : 'Simulation'} Config
                  </button>
                </div>
              </div>

              {/* Threshold Visual Preview */}
              <div className="md:col-span-4 rounded border border-[#223044] bg-[#0B1018] p-3 flex flex-col justify-between">
                <div className="text-[11px] font-medium text-[#8A9AB0] text-center">
                  Zone Preview ({editingProfile})
                </div>
                <div className="relative mx-auto my-2 h-44 w-24 rounded border border-[#223044] overflow-hidden flex flex-col">
                  <div
                    style={{
                      height: `${Math.min(80, (form.critical_cm / previewMax) * 100)}%`,
                    }}
                    className="bg-[#EF4444]/25 border-b border-dashed border-[#EF4444] flex items-center justify-center text-[10px] font-mono text-[#EF4444]"
                  >
                    CRIT &lt;{form.critical_cm}
                  </div>
                  <div
                    style={{
                      height: `${Math.max(
                        12,
                        ((form.watch_cm - form.critical_cm) / previewMax) * 100,
                      )}%`,
                    }}
                    className="bg-[#F59E0B]/20 border-b border-dashed border-[#F59E0B] flex items-center justify-center text-[10px] font-mono text-[#F59E0B]"
                  >
                    WATCH &lt;{form.watch_cm}
                  </div>
                  <div className="flex-1 bg-[#22C55E]/15 flex items-center justify-center text-[10px] font-mono text-[#22C55E]">
                    SAFE
                  </div>
                </div>
                <div className="text-[10px] text-center text-[#8A9AB0] tabular-nums">
                  {form.sensor_height_cm
                    ? `Height ref: ${form.sensor_height_cm} cm`
                    : 'Height unconfigured'}
                </div>
              </div>
            </form>
          )}
        </section>
      </div>

      {/* Simulation Controls & 6 DEMO Validation Presets */}
      <section className="rounded-lg border border-[#223044] bg-[#121A26] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#223044] pb-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-xs font-semibold uppercase tracking-wider">
              Simulation Controls &amp; 6-Case DEMO Suite
            </h2>
          </div>
          {activeMode !== 'simulation' && (
            <span className="text-xs text-[#F59E0B]">
              Switch to Simulation Mode above to activate simulator controls.
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 text-xs">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeMode !== 'simulation' || busy}
                onClick={() =>
                  void handleSimulationAction(
                    () => api.controlSimulationDemo(simulation?.demo_running ? 'stop' : 'start'),
                    simulation?.demo_running ? 'Simulation demo stopped.' : 'Simulation demo started.',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded bg-[#38BDF8] px-3.5 py-2 font-semibold text-[#0B1018] hover:bg-[#0EA5E9] disabled:opacity-40"
              >
                {simulation?.demo_running ? (
                  <>
                    <Square className="h-3.5 w-3.5" /> Stop Demo ({simulation.demo_elapsed_s}s)
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Run Demo (60s Sequence)
                  </>
                )}
              </button>

              {SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={activeMode !== 'simulation' || busy}
                  onClick={() =>
                    void handleSimulationAction(
                      () => api.setSimulationScenario(s.id),
                      `${s.label} scenario selected.`,
                    )
                  }
                  className={`rounded border px-2.5 py-1.5 font-medium disabled:opacity-40 ${
                    simulation?.scenario === s.id
                      ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                      : 'border-[#223044] bg-[#0B1018] text-[#E6EDF7] hover:border-[#38BDF8]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="rounded border border-[#223044] bg-[#0B1018] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#8A9AB0]">Manual Simulated Distance</span>
                <span className="font-mono font-semibold text-[#E6EDF7] tabular-nums">
                  {manualDist.toFixed(1)} cm
                </span>
              </div>
              <input
                type="range"
                min="2"
                max="400"
                step="0.1"
                disabled={activeMode !== 'simulation'}
                value={manualDist}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setManualDist(val);
                  void handleSimulationAction(
                    () => api.setSimulationDistance(val),
                    `Simulation distance set to ${val.toFixed(1)} cm.`,
                  );
                }}
                className="w-full accent-[#38BDF8]"
              />
            </div>
          </div>

          {/* 6-Case DEMO Test Matrix */}
          <div className="lg:col-span-6">
            <div className="mb-2 text-[#8A9AB0]">
              {simulationConfig
                ? `DEMO Validation Cases (Height ${simulationConfig.sensor_height_cm ?? 'unconfigured'} cm, WATCH ${simulationConfig.boundary_inclusive ? '≤' : '<'} ${simulationConfig.watch_cm} cm, CRITICAL ${simulationConfig.boundary_inclusive ? '≤' : '<'} ${simulationConfig.critical_cm} cm):`
                : 'DEMO Validation Cases (loading simulation profile):'}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {demoCases.map((tc) => (
                <button
                  key={tc.id}
                  type="button"
                  disabled={activeMode !== 'simulation' || busy}
                  onClick={() => void handleApplyDemoCase(tc.distance)}
                  className="flex items-center justify-between rounded border border-[#223044] bg-[#0B1018] px-3 py-2 text-left hover:border-[#38BDF8] disabled:opacity-40"
                >
                  <div>
                    <div className="font-mono font-semibold text-[#E6EDF7]">
                      #{tc.id}: {tc.distance.toFixed(1)} cm →{' '}
                      {tc.expectedWater === null ? 'height unconfigured' : `${tc.expectedWater.toFixed(1)} cm`}
                    </div>
                    <div className="text-[11px] text-[#8A9AB0]">{tc.note}</div>
                  </div>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      tc.expectedStatus === 'CRITICAL'
                        ? 'bg-[#EF4444]/20 text-[#EF4444]'
                        : tc.expectedStatus === 'WATCH'
                          ? 'bg-[#F59E0B]/20 text-[#F59E0B]'
                          : 'bg-[#22C55E]/20 text-[#22C55E]'
                    }`}
                  >
                    {tc.expectedStatus}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <ConfirmModal
        open={pendingMode !== null}
        title={`Switch to ${pendingMode === 'simulation' ? 'Simulation' : 'Hardware'} Mode?`}
        description={
          pendingMode === 'simulation'
            ? simulationConfig
              ? `This pauses hardware serial polling and activates the isolated simulation pipeline (${simulationConfig.sensor_height_cm ?? 'unconfigured'} cm height, ${simulationConfig.watch_cm} cm WATCH, ${simulationConfig.critical_cm} cm CRITICAL). Hardware thresholds remain untouched.`
              : 'This pauses hardware serial polling and activates the isolated simulation pipeline. Hardware thresholds remain untouched.'
            : 'This stops the simulator and returns all views to real Arduino hardware telemetry.'
        }
        confirmLabel="Confirm Switch"
        tone={pendingMode === 'simulation' ? 'warning' : 'accent'}
        onConfirm={() => {
          const target = pendingMode;
          setPendingMode(null);
          if (target) void switchMode(target);
        }}
        onCancel={() => setPendingMode(null)}
      />
    </div>
  );
};
