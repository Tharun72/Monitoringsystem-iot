import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AppShell } from '../components/layout/AppShell';
import * as SystemCtx from '../context/SystemContext';

describe('AppShell banners', () => {
  it('displays persistent SIMULATION and CRITICAL banners when active', () => {
    vi.spyOn(SystemCtx, 'useSystem').mockReturnValue({
      loading: false,
      error: null,
      wsStatus: 'connected',
      activeMode: 'simulation',
      reading: {
        source: 'simulation',
        distance_cm: 9.0,
        water_level_cm: 36.0,
        sensor_height_cm: 45,
        level: 'CRITICAL',
        confirmed_level: 'CRITICAL',
        effective_status: 'CRITICAL',
        valid: true,
        stale: false,
        seq: 10,
        timestamp: new Date().toISOString(),
        last_valid_at: new Date().toISOString(),
      },
      device: {
        source: 'simulation',
        connected: true,
        status: 'CONNECTED',
        port: 'SIMULATOR',
        baud_rate: 0,
        fw_version: 'SIM-1.0.0',
        threshold_sync_status: 'SYNCED',
        last_error: null,
        malformed_count: 0,
        last_reading_at: new Date().toISOString(),
      },
      config: null,
      simulation: null,
      recentAlerts: [],
      totalReadingsCount: 5,
      activeAlertCount: 1,
      unackAlertCount: 1,
      serialLines: [],
      muted: true,
      toggleMute: vi.fn(),
      refreshAll: vi.fn(),
      acknowledgeAlert: vi.fn(),
      switchMode: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppShell>
          <div>Child Content</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('simulation-banner')).toBeInTheDocument();
    expect(screen.getByTestId('critical-banner')).toBeInTheDocument();
    expect(screen.getByText(/9\.0 cm/)).toBeInTheDocument();
    expect(screen.getByText(/36\.0 cm/)).toBeInTheDocument();
  });
});
