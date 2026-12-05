import { render, screen } from '@testing-library/react';
import { StatusBadge } from '../components/layout/StatusBadge';

describe('StatusBadge', () => {
  it('renders accessible labels for every system state', () => {
    const cases: Array<[string, string]> = [
      ['SAFE', 'SAFE'],
      ['WATCH', 'WATCH'],
      ['CRITICAL', 'CRITICAL'],
      ['OFFLINE', 'OFFLINE'],
      ['STALE', 'STALE'],
      ['SENSOR_FAULT', 'SENSOR FAULT'],
    ];

    for (const [status, expected] of cases) {
      const { unmount } = render(<StatusBadge status={status} />);
      expect(screen.getByText(expected)).toBeInTheDocument();
      unmount();
    }
  });
});
