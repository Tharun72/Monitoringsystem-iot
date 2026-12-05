import React from 'react';
import { StateOverlay } from '../components/common/StateOverlay';
import { DeviceStatusCard } from '../components/dashboard/DeviceStatusCard';
import { DistanceChart } from '../components/dashboard/DistanceChart';
import { KpiGrid } from '../components/dashboard/KpiGrid';
import { RecentAlertsCard } from '../components/dashboard/RecentAlertsCard';
import { TankGauge } from '../components/dashboard/TankGauge';
import { useSystem } from '../context/SystemContext';

export const DashboardPage: React.FC = () => {
  const { loading, error, refreshAll } = useSystem();

  if (loading) {
    return (
      <StateOverlay
        kind="loading"
        title="Connecting to DrainGuard"
        message="Loading live sensor state, thresholds, and alert history..."
      />
    );
  }

  if (error) {
    return (
      <StateOverlay
        kind="error"
        title="Monitoring backend unreachable"
        message={error}
        onRetry={() => void refreshAll()}
      />
    );
  }

  return (
    <div className="flex h-full flex-col gap-3 min-h-0">
      <KpiGrid />

      <div className="grid flex-1 min-h-0 grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-3 min-h-0">
          <TankGauge />
        </div>
        <div className="lg:col-span-6 min-h-0">
          <DistanceChart />
        </div>
        <div className="lg:col-span-3 flex flex-col gap-3 min-h-0">
          <RecentAlertsCard />
          <DeviceStatusCard />
        </div>
      </div>
    </div>
  );
};
