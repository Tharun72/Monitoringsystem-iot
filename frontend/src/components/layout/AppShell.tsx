import React, { useEffect, useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlaskConical,
  LayoutDashboard,
  Menu,
  Radio,
  Settings,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSystem } from '../../context/SystemContext';
import { formatRelativeAge } from '../../utils/format';
import { ConfirmModal } from '../common/ConfirmModal';
import { StatusBadge } from './StatusBadge';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', Icon: LayoutDashboard },
  { to: '/live', label: 'Live Monitoring', Icon: Activity },
  { to: '/alerts', label: 'Alerts', Icon: Bell },
  { to: '/analytics', label: 'Analytics', Icon: BarChart3 },
  { to: '/config', label: 'Configuration', Icon: Settings },
  { to: '/system', label: 'System Health', Icon: Cpu },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activeMode,
    wsStatus,
    reading,
    device,
    activeAlertCount,
    muted,
    toggleMute,
    switchMode,
    error,
    refreshAll,
  } = useSystem();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmModeSwitch, setConfirmModeSwitch] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isCritical = reading?.effective_status === 'CRITICAL';
  const isFreshLive =
    wsStatus === 'connected' &&
    reading?.timestamp != null &&
    nowMs - new Date(reading.timestamp).getTime() < 3500 &&
    device?.connected;

  const clockStr = new Date(nowMs).toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const renderNavLinks = (onSelect?: () => void) => (
    <nav className="flex-1 space-y-1 px-2 py-3" aria-label="Main navigation">
      {NAV_ITEMS.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={onSelect}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
              isActive
                ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30'
                : 'text-[#8A9AB0] hover:bg-[#1a2536] hover:text-[#E6EDF7] border border-transparent'
            }`
          }
          title={collapsed ? label : undefined}
        >
          <Icon className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">{label}</span>}
          {!collapsed && to === '/alerts' && activeAlertCount > 0 && (
            <span className="ml-auto rounded bg-[#EF4444]/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#EF4444]">
              {activeAlertCount}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen lg:h-screen lg:overflow-hidden bg-[#0B1018] text-[#E6EDF7]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-[#223044] bg-[#121A26] shrink-0 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-56'
        }`}
      >
        <div className="flex h-12 items-center justify-between border-b border-[#223044] px-3">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[#38BDF8]" />
              <span className="text-sm font-semibold tracking-tight">DrainGuard</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded p-1 text-[#8A9AB0] hover:bg-[#223044]/50 hover:text-[#E6EDF7]"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavLinks()}

        {!collapsed && (
          <div className="border-t border-[#223044] p-3 text-[11px] text-[#8A9AB0]">
            <div className="flex items-center justify-between">
              <span>Node</span>
              <span className="font-mono text-[#E6EDF7]">HC-SR04</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span>WS Link</span>
              <span
                className={
                  wsStatus === 'connected' ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                }
              >
                {wsStatus.toUpperCase()}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 flex-col border-r border-[#223044] bg-[#121A26]">
            <div className="flex h-12 items-center justify-between border-b border-[#223044] px-4">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#38BDF8]" />
                <span className="text-sm font-semibold">DrainGuard</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded p-1 text-[#8A9AB0] hover:text-[#E6EDF7]"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNavLinks(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex flex-1 flex-col min-w-0 lg:overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#223044] bg-[#121A26] px-3 sm:px-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded p-1.5 text-[#8A9AB0] hover:bg-[#223044]/50 hover:text-[#E6EDF7] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <span
              data-testid="mode-badge"
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                activeMode === 'simulation'
                  ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#F59E0B]'
                  : 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]'
              }`}
            >
              {activeMode === 'simulation' ? (
                <FlaskConical className="h-3 w-3" />
              ) : (
                <Cpu className="h-3 w-3" />
              )}
              {activeMode === 'simulation' ? 'SIMULATION' : 'HARDWARE'}
            </span>

            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium ${
                device?.connected
                  ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]'
                  : 'border-[#6B7280]/40 bg-[#6B7280]/15 text-[#9CA3AF]'
              }`}
            >
              {device?.status ?? 'DISCONNECTED'}
            </span>

            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-[#8A9AB0]">
              <span
                className={`h-2 w-2 rounded-full ${
                  isFreshLive ? 'bg-[#22C55E] animate-pulse-live' : 'bg-[#6B7280]'
                }`}
              />
              <span>{isFreshLive ? 'LIVE' : 'IDLE'}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 text-xs">
            <div className="hidden md:flex items-center gap-1.5 text-[#8A9AB0] tabular-nums">
              <span>Updated:</span>
              <span className="text-[#E6EDF7]">
                {formatRelativeAge(reading?.timestamp, nowMs)}
              </span>
            </div>

            <div className="hidden sm:block font-mono text-xs tabular-nums text-[#8A9AB0] border-l border-[#223044] pl-3">
              {clockStr}
            </div>

            <Link
              to="/alerts"
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs font-medium tabular-nums ${
                activeAlertCount > 0
                  ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#EF4444]'
                  : 'border-[#223044] bg-[#0B1018] text-[#8A9AB0] hover:text-[#E6EDF7]'
              }`}
              title="Active alerts"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{activeAlertCount}</span>
            </Link>

            <button
              type="button"
              onClick={toggleMute}
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${
                muted
                  ? 'border-[#223044] bg-[#0B1018] text-[#8A9AB0] hover:text-[#E6EDF7]'
                  : 'border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8]'
              }`}
              title={muted ? 'Unmute critical alarm audio' : 'Mute critical alarm audio'}
              aria-label={muted ? 'Unmute alarm' : 'Mute alarm'}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{muted ? 'Muted' : 'Audio On'}</span>
            </button>
          </div>
        </header>

        {/* Persistent SIMULATION Banner */}
        {activeMode === 'simulation' && (
          <div
            data-testid="simulation-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F59E0B]/40 bg-[#F59E0B]/15 px-4 py-1.5 text-xs text-[#FCD34D]"
          >
            <div className="flex items-center gap-2 font-medium">
              <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
              <span>
                SIMULATION MODE — Synthetic readings tagged <code className="font-mono">simulation</code>. Hardware records are isolated.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/config"
                className="rounded border border-[#F59E0B]/40 bg-[#0B1018]/60 px-2 py-0.5 text-[11px] font-medium hover:bg-[#0B1018]"
              >
                Sim Controls
              </Link>
              <button
                type="button"
                onClick={() => setConfirmModeSwitch(true)}
                className="rounded border border-[#F59E0B]/40 px-2 py-0.5 text-[11px] font-medium hover:bg-[#F59E0B]/20"
              >
                Switch to Hardware
              </button>
            </div>
          </div>
        )}

        {/* Persistent CRITICAL Alert Banner on Every Page */}
        {isCritical && (
          <div
            data-testid="critical-banner"
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EF4444]/60 bg-[#EF4444]/20 px-4 py-2 text-xs text-[#FECACA]"
          >
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#EF4444]" />
              <span>
                CRITICAL WATER LEVEL — Distance:{' '}
                <span className="font-mono tabular-nums text-white">
                  {reading?.distance_cm !== null && reading?.distance_cm !== undefined
                    ? `${reading.distance_cm.toFixed(1)} cm`
                    : '--'}
                </span>
                {reading?.water_level_cm !== null && reading?.water_level_cm !== undefined && (
                  <>
                    {' '}
                    | Water Depth:{' '}
                    <span className="font-mono tabular-nums text-white">
                      {reading.water_level_cm.toFixed(1)} cm
                    </span>
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status="CRITICAL" size="sm" />
              <Link
                to="/alerts"
                className="rounded border border-[#EF4444]/60 bg-[#EF4444] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#DC2626]"
              >
                View Alerts
              </Link>
            </div>
          </div>
        )}

        {/* Backend unreachable error strip */}
        {error && (
          <div className="flex items-center justify-between gap-2 border-b border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-1.5 text-xs text-[#FCA5A5]">
            <span>Backend connection error: {error}</span>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="rounded border border-[#EF4444]/40 px-2 py-0.5 text-[11px] hover:bg-[#EF4444]/20"
            >
              Reconnect
            </button>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">{children}</main>
      </div>

      <ConfirmModal
        open={confirmModeSwitch}
        title="Switch to Hardware Mode?"
        description="This stops the software simulator and switches dashboards, charts, and alerts back to live Arduino hardware records. Your simulation history remains stored separately."
        confirmLabel="Switch to Hardware"
        onConfirm={() => {
          setConfirmModeSwitch(false);
          void switchMode('hardware');
        }}
        onCancel={() => setConfirmModeSwitch(false)}
      />
    </div>
  );
};
