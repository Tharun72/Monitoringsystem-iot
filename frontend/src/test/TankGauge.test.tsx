import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { TankGauge } from '../components/dashboard/TankGauge';
import * as SystemCtx from '../context/SystemContext';

describe('TankGauge', () => {
  it('shows unconfigured prompt when sensor_height_cm is null', () => {
    vi.spyOn(SystemCtx, 'useSystem').mockReturnValue({
      loading: false,
      error: null,
      wsStatus: 'connected',
      activeMode: 'hardware',
      reading: {
        source: 'hardware',
        distance_cm: 24.0,
        water_level_cm: null,
        sensor_height_cm: null,
        level: 'SAFE',
        confirmed_level: 'SAFE',
        effective_status: 'SAFE',
        valid: true,
        stale: false,
        seq: 1,
        timestamp: new Date().toISOString(),
        last_valid_at: new Date().toISOString(),
      },
      device: null,
      config: {
        source: 'hardware',
        watch_cm: 12,
        critical_cm: 5,
        hysteresis_cm: 0.5,
        sensor_height_cm: null,
        persist_interval_s: 1,
        stale_after_s: 3,
        rapid_rise_enabled: true,
        rapid_rise_cm_per_min: 10,
        boundary_inclusive: false,
      },
      simulation: null,
      recentAlerts: [],
      totalReadingsCount: 1,
      activeAlertCount: 0,
      unackAlertCount: 0,
      serialLines: [],
      muted: true,
      toggleMute: vi.fn(),
      refreshAll: vi.fn(),
      acknowledgeAlert: vi.fn(),
      switchMode: vi.fn(),
    });

    render(
      <MemoryRouter>
        <TankGauge />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Sensor height not configured/i)).toBeInTheDocument();
  });

  it('computes exact water depth for DEMO simulation case (45 - 26.4 = 18.6 cm)', () => {
    vi.spyOn(SystemCtx, 'useSystem').mockReturnValue({
      loading: false,
      error: null,
      wsStatus: 'connected',
      activeMode: 'simulation',
      reading: {
        source: 'simulation',
        distance_cm: 26.4,
        water_level_cm: 18.6,
        sensor_height_cm: 45,
        level: 'SAFE',
        confirmed_level: 'SAFE',
        effective_status: 'SAFE',
        valid: true,
        stale: false,
        seq: 2,
        timestamp: new Date().toISOString(),
        last_valid_at: new Date().toISOString(),
      },
      device: null,
      config: {
        source: 'simulation',
        watch_cm: 18,
        critical_cm: 10,
        hysteresis_cm: 0.5,
        sensor_height_cm: 45,
        persist_interval_s: 1,
        stale_after_s: 3,
        rapid_rise_enabled: true,
        rapid_rise_cm_per_min: 10,
        boundary_inclusive: true,
      },
      simulation: null,
      recentAlerts: [],
      totalReadingsCount: 1,
      activeAlertCount: 0,
      unackAlertCount: 0,
      serialLines: [],
      muted: true,
      toggleMute: vi.fn(),
      refreshAll: vi.fn(),
      acknowledgeAlert: vi.fn(),
      switchMode: vi.fn(),
    });

    render(
      <MemoryRouter>
        <TankGauge />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('gauge-water-level')).toHaveTextContent('18.6 cm');
  });
});
