import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check } from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { formatLocalTime } from '../../utils/format';

export const RecentAlertsCard: React.FC = () => {
  const { recentAlerts, acknowledgeAlert } = useSystem();

  return (
    <section className="flex flex-1 min-h-0 flex-col rounded-lg border border-[#223044] bg-[#121A26] p-3">
      <div className="flex items-center justify-between border-b border-[#223044] pb-2">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#38BDF8]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#E6EDF7]">
            Recent Alerts
          </h2>
        </div>
        <Link to="/alerts" className="text-[11px] font-medium text-[#38BDF8] hover:underline">
          View all
        </Link>
      </div>

      <div className="mt-2 flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
        {recentAlerts.length === 0 ? (
          <div className="flex h-full min-h-[96px] items-center justify-center rounded border border-dashed border-[#223044] bg-[#0B1018]/50 p-3 text-center text-xs text-[#8A9AB0]">
            No alerts recorded for this source yet.
          </div>
        ) : (
          recentAlerts.slice(0, 5).map((alert) => {
            const isResolved = alert.resolved_at !== null;
            const isCrit = alert.severity === 'critical';
            return (
              <div
                key={alert.id}
                className={`rounded border p-2 text-xs ${
                  !isResolved && isCrit
                    ? 'border-[#EF4444]/50 bg-[#EF4444]/10'
                    : !isResolved
                      ? 'border-[#F59E0B]/40 bg-[#F59E0B]/10'
                      : 'border-[#223044] bg-[#0B1018]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#E6EDF7]">
                    {alert.type}{' '}
                    <span className="ml-1 font-normal text-[10px] text-[#8A9AB0]">
                      {isResolved ? 'RESOLVED' : 'ACTIVE'}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-[#8A9AB0] tabular-nums">
                    {formatLocalTime(alert.created_at)}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#8A9AB0] line-clamp-2">{alert.description}</p>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-[10px] uppercase text-[#8A9AB0]">{alert.source}</span>
                  {alert.acknowledged ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#22C55E]">
                      <Check className="h-3 w-3" /> Acknowledged
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void acknowledgeAlert(alert.id)}
                      className="rounded border border-[#223044] bg-[#121A26] px-2 py-0.5 text-[10px] font-medium text-[#E6EDF7] hover:border-[#38BDF8]"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
