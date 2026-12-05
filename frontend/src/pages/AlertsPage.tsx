import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { api } from '../api/client';
import { StateOverlay } from '../components/common/StateOverlay';
import { useSystem } from '../context/SystemContext';
import type { AlertItem } from '../types/api';
import { formatDuration, formatLocalDateTime } from '../utils/format';

export const AlertsPage: React.FC = () => {
  const { activeMode, refreshAll } = useSystem();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [severity, setSeverity] = useState('');
  const [alertType, setAlertType] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAlerts({
        source: activeMode,
        severity: severity || undefined,
        type: alertType || undefined,
        status: statusFilter,
        start: startDate ? new Date(startDate).toISOString() : undefined,
        end: endDate ? new Date(endDate).toISOString() : undefined,
        limit: 500,
      });
      setAlerts(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load alerts');
    } finally {
      setLoading(false);
    }
  }, [activeMode, severity, alertType, statusFilter, startDate, endDate]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleAck = async (id: number) => {
    await api.acknowledgeAlert(id);
    await loadAlerts();
    await refreshAll();
  };

  const handleAckAll = async () => {
    await api.acknowledgeAllAlerts(activeMode);
    await loadAlerts();
    await refreshAll();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#223044] bg-[#121A26] p-4">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#38BDF8]" />
          <div>
            <h1 className="text-sm font-semibold text-[#E6EDF7]">
              Alerts History ({activeMode.toUpperCase()})
            </h1>
            <p className="text-xs text-[#8A9AB0]">
              Acknowledging records operator review; alerts resolve only when the condition clears.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleAckAll()}
          className="inline-flex items-center gap-1.5 rounded border border-[#223044] bg-[#0B1018] px-3 py-1.5 text-xs font-medium text-[#E6EDF7] hover:border-[#38BDF8]"
        >
          <CheckCheck className="h-3.5 w-3.5 text-[#22C55E]" />
          Acknowledge All
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#223044] bg-[#121A26] p-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
        <label className="flex flex-col gap-1">
          <span className="text-[#8A9AB0]">Severity</span>
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 text-[#E6EDF7]"
          >
            <option value="">All Severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[#8A9AB0]">Type</span>
          <select
            value={alertType}
            onChange={(e) => setAlertType(e.target.value)}
            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 text-[#E6EDF7]"
          >
            <option value="">All Types</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="WATCH">WATCH</option>
            <option value="RAPID_RISE">RAPID_RISE</option>
            <option value="SENSOR_FAULT">SENSOR_FAULT</option>
            <option value="DEVICE_DISCONNECTED">DEVICE_DISCONNECTED</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[#8A9AB0]">Status</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'resolved')}
            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 text-[#E6EDF7]"
          >
            <option value="all">All</option>
            <option value="active">Active Only</option>
            <option value="resolved">Resolved Only</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[#8A9AB0]">From (Local)</span>
          <input
            type="datetime-local"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 text-[#E6EDF7]"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[#8A9AB0]">To (Local)</span>
          <input
            type="datetime-local"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1.5 text-[#E6EDF7]"
          />
        </label>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-[#223044] bg-[#121A26] p-4">
        {loading ? (
          <StateOverlay kind="loading" title="Loading alerts" message="Querying alert records..." />
        ) : error ? (
          <StateOverlay kind="error" title="Failed to load alerts" message={error} onRetry={() => void loadAlerts()} />
        ) : alerts.length === 0 ? (
          <StateOverlay
            kind="empty"
            title="No matching alerts"
            message="No alerts match the selected filters for this data source."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#223044] text-[#8A9AB0]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Severity</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 font-medium">Description</th>
                  <th className="py-2 pr-3 font-medium">Created</th>
                  <th className="py-2 pr-3 font-medium">State</th>
                  <th className="py-2 pr-3 font-medium">Duration</th>
                  <th className="py-2 font-medium text-right">Acknowledge</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#223044]/60 tabular-nums">
                {alerts.map((a) => {
                  const isActive = a.resolved_at === null;
                  return (
                    <tr key={a.id} className="hover:bg-[#0B1018]/40">
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            a.severity === 'critical'
                              ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444]'
                              : 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]'
                          }`}
                        >
                          {a.severity}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#E6EDF7]">{a.type}</td>
                      <td className="py-2.5 pr-3 text-[#E6EDF7] max-w-md">{a.description}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#8A9AB0]">
                        {formatLocalDateTime(a.created_at)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            isActive
                              ? 'bg-[#EF4444]/20 text-[#FCA5A5]'
                              : 'bg-[#22C55E]/15 text-[#22C55E]'
                          }`}
                        >
                          {isActive ? 'ACTIVE' : 'RESOLVED'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#8A9AB0]">
                        {formatDuration(a.created_at, a.resolved_at, nowMs)}
                      </td>
                      <td className="py-2.5 text-right">
                        {a.acknowledged ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#22C55E]">
                            <Check className="h-3.5 w-3.5" />
                            {formatLocalDateTime(a.acknowledged_at)}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleAck(a.id)}
                            className="rounded border border-[#223044] bg-[#0B1018] px-2.5 py-1 text-[11px] font-medium text-[#E6EDF7] hover:border-[#38BDF8]"
                          >
                            Acknowledge
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
