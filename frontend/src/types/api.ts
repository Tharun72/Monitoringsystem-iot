export type SourceType = 'hardware' | 'simulation';

export type EffectiveStatus =
  | 'SAFE'
  | 'WATCH'
  | 'CRITICAL'
  | 'OFFLINE'
  | 'STALE'
  | 'SENSOR_FAULT';

export type SimulationScenario =
  | 'normal_flow'
  | 'slow_rise'
  | 'sudden_blockage'
  | 'recovery'
  | 'sensor_fault'
  | 'disconnect'
  | 'manual'
  | 'demo_60s';

export interface ConfigOut {
  source: SourceType;
  watch_cm: number;
  critical_cm: number;
  hysteresis_cm: number;
  sensor_height_cm: number | null;
  persist_interval_s: number;
  stale_after_s: number;
  rapid_rise_enabled: boolean;
  rapid_rise_cm_per_min: number;
  boundary_inclusive: boolean;
}

export interface LiveReading {
  source: SourceType;
  distance_cm: number | null;
  water_level_cm: number | null;
  sensor_height_cm: number | null;
  level: string;
  confirmed_level: string | null;
  effective_status: EffectiveStatus;
  valid: boolean;
  stale: boolean;
  seq: number;
  timestamp: string | null;
  last_valid_at: string | null;
}

export interface DeviceStatus {
  source: SourceType;
  connected: boolean;
  status: string;
  port: string | null;
  baud_rate: number;
  fw_version: string | null;
  threshold_sync_status: string;
  last_error: string | null;
  malformed_count: number;
  last_reading_at: string | null;
}

export interface AlertItem {
  id: number;
  type: string;
  severity: 'warning' | 'critical' | string;
  description: string;
  source: SourceType;
  created_at: string;
  resolved_at: string | null;
  acknowledged: boolean;
  acknowledged_at: string | null;
}

export interface SimulationState {
  active: boolean;
  scenario: SimulationScenario | string;
  manual_distance_cm: number;
  current_distance_cm: number | null;
  demo_running: boolean;
  demo_elapsed_s: number;
  demo_duration_s: number;
}

export interface SystemState {
  active_mode: SourceType;
  reading: LiveReading;
  device: DeviceStatus;
  config: ConfigOut;
  active_alert_count: number;
  unacknowledged_alert_count: number;
  simulation: SimulationState;
}

export interface ReadingRecord {
  id: number | null;
  distance_cm: number | null;
  min_distance_cm?: number | null;
  max_distance_cm?: number | null;
  level: string;
  valid: boolean;
  timestamp: string;
  source: SourceType;
}

export interface ReadingsPage {
  source: SourceType;
  total: number;
  items: ReadingRecord[];
}

export interface AlertsPage {
  source: SourceType;
  total: number;
  items: AlertItem[];
}

export interface StatusDistributionItem {
  level: string;
  seconds: number;
  percent: number;
}

export interface StatsOut {
  source: SourceType;
  total_readings: number;
  valid_readings: number;
  min_distance_cm: number | null;
  max_distance_cm: number | null;
  avg_distance_cm: number | null;
  distribution: StatusDistributionItem[];
}

export interface PortInfo {
  device: string;
  description: string;
  hwid: string;
}

export interface SerialLineEntry {
  line: string;
  valid: boolean;
  reason: string | null;
  timestamp: string;
}

export interface SystemDiagnostics {
  backend_version: string;
  uptime_s: number;
  database_ok: boolean;
  active_mode: SourceType;
  ws_clients: number;
  device: DeviceStatus;
  last_reading_at: string | null;
  total_readings_hardware: number;
  total_readings_simulation: number;
}

export type WsEnvelope =
  | { type: 'reading'; data: LiveReading }
  | { type: 'alert'; data: AlertItem }
  | { type: 'device_status'; data: DeviceStatus }
  | { type: 'config_updated'; data: { active_mode: SourceType; config: ConfigOut } }
  | { type: 'serial_raw'; data: SerialLineEntry };
