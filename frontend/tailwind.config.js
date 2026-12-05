/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0B1018',
        panel: '#121A26',
        border: '#223044',
        ink: '#E6EDF7',
        muted: '#8A9AB0',
        accent: '#38BDF8',
        safe: '#22C55E',
        watch: '#F59E0B',
        critical: '#EF4444',
        offline: '#6B7280',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
