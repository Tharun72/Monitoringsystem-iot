import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { ReconnectingWebSocket, type WsStatus } from '../api/websocket';
import type {
  AlertItem,
  ConfigOut,
  DeviceStatus,
  LiveReading,
  SerialLineEntry,
  SimulationState,
  SourceType,
  SystemState,
} from '../types/api';

interface SystemContextValue {
  loading: boolean;
  error: string | null;
  wsStatus: WsStatus;
  activeMode: SourceType;
  reading: LiveReading | null;
  device: DeviceStatus | null;
  config: ConfigOut | null;
  simulation: SimulationState | null;
  recentAlerts: AlertItem[];
  totalReadingsCount: number | null;
  activeAlertCount: number;
  unackAlertCount: number;
  serialLines: SerialLineEntry[];
  muted: boolean;
  toggleMute: () => void;
  refreshAll: () => Promise<void>;
  acknowledgeAlert: (id: number) => Promise<void>;
  switchMode: (mode: SourceType) => Promise<void>;
}

const SystemContext = createContext<SystemContextValue | null>(null);

export const SystemProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [activeMode, setActiveMode] = useState<SourceType>('hardware');
  const [reading, setReading] = useState<LiveReading | null>(null);
  const [device, setDevice] = useState<DeviceStatus | null>(null);
  const [config, setConfig] = useState<ConfigOut | null>(null);
  const [simulation, setSimulation] = useState<SimulationState | null>(null);
  const [recentAlerts, setRecentAlerts] = useState<AlertItem[]>([]);
  const [totalReadingsCount, setTotalReadingsCount] = useState<number | null>(null);
  const [activeAlertCount, setActiveAlertCount] = useState(0);
  const [unackAlertCount, setUnackAlertCount] = useState(0);
  const [serialLines, setSerialLines] = useState<SerialLineEntry[]>([]);
  const [muted, setMuted] = useState<boolean>(true);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeModeRef = useRef<SourceType>('hardware');
  activeModeRef.current = activeMode;

  const refreshAll = useCallback(async () => {
    try {
      const state: SystemState = await api.getState();
      setActiveMode(state.active_mode);
      activeModeRef.current = state.active_mode;
      setReading(state.reading);
      setDevice(state.device);
      setConfig(state.config);
      setSimulation(state.simulation);
      setActiveAlertCount(state.active_alert_count);
      setUnackAlertCount(state.unacknowledged_alert_count);
      setError(null);

      const [alertsPage, stats, consoleData] = await Promise.all([
        api.getAlerts({ source: state.active_mode, limit: 10 }),
        api.getStats({ source: state.active_mode }),
        api.getSerialConsole(),
      ]);
      setRecentAlerts(alertsPage.items);
      setTotalReadingsCount(stats.total_readings);
      setSerialLines(consoleData.lines.slice(-150));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach monitoring backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const client = new ReconnectingWebSocket({
      onStatusChange: (status, reconnected) => {
        setWsStatus(status);
        if (reconnected) {
          void refreshAll();
        }
      },
      onMessage: (msg) => {
        if (msg.type === 'reading') {
          if (msg.data.source === activeModeRef.current) {
            setReading(msg.data);
          }
        } else if (msg.type === 'device_status') {
          if (msg.data.source === activeModeRef.current) {
            setDevice(msg.data);
          }
        } else if (msg.type === 'config_updated') {
          setActiveMode(msg.data.active_mode);
          activeModeRef.current = msg.data.active_mode;
          if (msg.data.config.source === msg.data.active_mode) {
            setConfig(msg.data.config);
          }
          void refreshAll();
        } else if (msg.type === 'alert') {
          if (msg.data.source === activeModeRef.current) {
            setRecentAlerts((prev) => {
              const filtered = prev.filter((a) => a.id !== msg.data.id);
              const merged = [msg.data, ...filtered];
              merged.sort(
                (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
              );
              const top = merged.slice(0, 12);
              setActiveAlertCount(top.filter((a) => a.resolved_at === null).length);
              setUnackAlertCount(top.filter((a) => !a.acknowledged).length);
              return top;
            });
          }
        } else if (msg.type === 'serial_raw') {
          setSerialLines((prev) => [...prev.slice(-149), msg.data]);
        }
      },
    });
    client.connect();
    return () => client.close();
  }, [refreshAll]);

  // Periodically refresh stats & simulation progress cleanly
  useEffect(() => {
    const id = window.setInterval(async () => {
      try {
        const [stats, sim] = await Promise.all([
          api.getStats({ source: activeModeRef.current }),
          api.getSimulationState(),
        ]);
        setTotalReadingsCount(stats.total_readings);
        setSimulation(sim);
      } catch {
        // Keep last state silently; connection banner handles outages
      }
    }, 3000);
    return () => window.clearInterval(id);
  }, []);

  // Browser CRITICAL audio alarm via Web Audio API when unmuted
  const isCritical = reading?.effective_status === 'CRITICAL';
  useEffect(() => {
    if (!isCritical || muted) return;

    const playBeep = () => {
      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new Ctx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = 880;
        gain.gain.value = 0.04;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.14);
      } catch {
        // Browser blocked audio or unsupported
      }
    };

    playBeep();
    const timer = window.setInterval(playBeep, 1200);
    return () => window.clearInterval(timer);
  }, [isCritical, muted]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (!next) {
        try {
          const Ctx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (Ctx && !audioCtxRef.current) {
            audioCtxRef.current = new Ctx();
          }
          if (audioCtxRef.current?.state === 'suspended') {
            void audioCtxRef.current.resume();
          }
        } catch {
          // Ignore
        }
      }
      return next;
    });
  }, []);

  const acknowledgeAlert = useCallback(
    async (id: number) => {
      const updated = await api.acknowledgeAlert(id);
      setRecentAlerts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      void refreshAll();
    },
    [refreshAll],
  );

  const switchMode = useCallback(
    async (mode: SourceType) => {
      await api.setMode(mode);
      await refreshAll();
    },
    [refreshAll],
  );

  return (
    <SystemContext.Provider
      value={{
        loading,
        error,
        wsStatus,
        activeMode,
        reading,
        device,
        config,
        simulation,
        recentAlerts,
        totalReadingsCount,
        activeAlertCount,
        unackAlertCount,
        serialLines,
        muted,
        toggleMute,
        refreshAll,
        acknowledgeAlert,
        switchMode,
      }}
    >
      {children}
    </SystemContext.Provider>
  );
};

export function useSystem(): SystemContextValue {
  const ctx = useContext(SystemContext);
  if (!ctx) throw new Error('useSystem must be used inside SystemProvider');
  return ctx;
}
