import type {
  AlertItem,
  AlertsPage,
  ConfigOut,
  DeviceStatus,
  PortInfo,
  ReadingsPage,
  SerialLineEntry,
  SimulationScenario,
  SimulationState,
  SourceType,
  StatsOut,
  SystemDiagnostics,
  SystemState,
} from '../types/api';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') {
        detail = body.detail;
      } else if (Array.isArray(body.detail) && body.detail.length > 0) {
        const first = body.detail[0] as { msg?: string };
        detail = first.msg ?? detail;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new ApiError(res.status, detail);
  }

  return (await res.json()) as T;
}

export const api = {
  getState: () => request<SystemState>('/api/state'),
  getSystemDiagnostics: () => request<SystemDiagnostics>('/api/system'),
  getConfigs: () => request<Record<SourceType, ConfigOut>>('/api/configs'),
  updateConfig: (payload: ConfigOut) =>
    request<ConfigOut>(`/api/config?source=${payload.source}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  setMode: (mode: SourceType) =>
    request<{ active_mode: SourceType }>('/api/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),
  getReadings: (params: {
    source?: SourceType;
    start?: string;
    end?: string;
    limit?: number;
    offset?: number;
    downsample_s?: number;
    order?: 'asc' | 'desc';
  }) => {
    const qs = new URLSearchParams();
    if (params.source) qs.set('source', params.source);
    if (params.start) qs.set('start', params.start);
    if (params.end) qs.set('end', params.end);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.offset !== undefined) qs.set('offset', String(params.offset));
    if (params.downsample_s !== undefined) qs.set('downsample_s', String(params.downsample_s));
    if (params.order) qs.set('order', params.order);
    return request<ReadingsPage>(`/api/readings?${qs.toString()}`);
  },
  getStats: (params: { source?: SourceType; start?: string; end?: string }) => {
    const qs = new URLSearchParams();
    if (params.source) qs.set('source', params.source);
    if (params.start) qs.set('start', params.start);
    if (params.end) qs.set('end', params.end);
    return request<StatsOut>(`/api/stats?${qs.toString()}`);
  },
  getExportCsvUrl: (params: { source: SourceType; start?: string; end?: string }) => {
    const qs = new URLSearchParams({ source: params.source });
    if (params.start) qs.set('start', params.start);
    if (params.end) qs.set('end', params.end);
    return `/api/export.csv?${qs.toString()}`;
  },
  getAlerts: (params: {
    source?: SourceType;
    severity?: string;
    type?: string;
    status?: 'active' | 'resolved' | 'all';
    acknowledged?: boolean;
    start?: string;
    end?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.source) qs.set('source', params.source);
    if (params.severity) qs.set('severity', params.severity);
    if (params.type) qs.set('type', params.type);
    if (params.status) qs.set('status', params.status);
    if (params.acknowledged !== undefined) qs.set('acknowledged', String(params.acknowledged));
    if (params.start) qs.set('start', params.start);
    if (params.end) qs.set('end', params.end);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.offset !== undefined) qs.set('offset', String(params.offset));
    return request<AlertsPage>(`/api/alerts?${qs.toString()}`);
  },
  acknowledgeAlert: (id: number) =>
    request<AlertItem>(`/api/alerts/${id}/acknowledge`, { method: 'POST' }),
  acknowledgeAllAlerts: (source: SourceType) =>
    request<{ acknowledged_count: number }>(`/api/alerts/acknowledge-all?source=${source}`, {
      method: 'POST',
    }),
  getPorts: () => request<PortInfo[]>('/api/ports'),
  connectDevice: (port: string, baud_rate: number) =>
    request<DeviceStatus>('/api/device/connect', {
      method: 'POST',
      body: JSON.stringify({ port, baud_rate }),
    }),
  disconnectDevice: () =>
    request<DeviceStatus>('/api/device/disconnect', { method: 'POST' }),
  getSerialConsole: () => request<{ lines: SerialLineEntry[] }>('/api/serial/console'),
  getSimulationState: () => request<SimulationState>('/api/simulation/state'),
  setSimulationScenario: (scenario: SimulationScenario) =>
    request<SimulationState>('/api/simulation/scenario', {
      method: 'POST',
      body: JSON.stringify({ scenario }),
    }),
  controlSimulationDemo: (action: 'start' | 'stop') =>
    request<SimulationState>('/api/simulation/demo', {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  setSimulationDistance: (distance_cm: number) =>
    request<SimulationState>('/api/simulation/distance', {
      method: 'POST',
      body: JSON.stringify({ distance_cm }),
    }),
};
