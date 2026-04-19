/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Light theme (v1.4 rollback) — token isimleri korundu ki mevcut classlar kırılmasın
        surface: {
          0: '#F8FAFC', // slate-50 — body
          1: '#FFFFFF', // card bg
          2: '#F1F5F9', // slate-100 — subtle panel
          3: '#E2E8F0', // slate-200 — hover/divider
          4: '#CBD5E1', // slate-300
        },
        ink: {
          50:  '#F8FAFC',
          100: '#0F172A', // slate-900 — ana metin
          200: '#1E293B', // slate-800
          300: '#334155', // slate-700
          400: '#64748B', // slate-500
          500: '#94A3B8', // slate-400 — silik metin
          600: '#CBD5E1', // slate-300
        },
        accent: {
          DEFAULT: '#DC2626', // firewall kırmızı (v1.4)
          dark:    '#B91C1C',
          light:   '#EF4444',
        },
        brand: {
          primary:       '#DC2626',
          'primary-dark':  '#B91C1C',
          'primary-light': '#EF4444',
          sidebar:       '#7F1D1D', // derin kor kırmızı sidebar
          'sidebar-hover': '#991B1B',
          orange:        '#F97316',
          'orange-dark':   '#C2410C',
          green:         '#10B981',
          'green-dark':    '#059669',
        },
        severity: {
          critical: '#DC2626',
          high:     '#F97316',
          medium:   '#F59E0B',
          low:      '#64748B',
          info:     '#3B82F6',
        },
      },
      boxShadow: {
        'glow-red':  '0 1px 3px rgba(220, 38, 38, 0.12), 0 1px 2px rgba(220, 38, 38, 0.08)',
        'glow-blue': '0 1px 3px rgba(59, 130, 246, 0.12), 0 1px 2px rgba(59, 130, 246, 0.08)',
        'glass':     '0 4px 16px rgba(15, 23, 42, 0.08)',
        'panel':     '0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.06)',
      },
      backgroundImage: {
        'grid-dots':  'radial-gradient(circle at 1px 1px, rgba(15, 23, 42, 0.06) 1px, transparent 0)',
        'accent-grad': 'linear-gradient(135deg, #DC2626 0%, #B91C1C 100%)',
        'panel-grad': 'linear-gradient(180deg, rgba(15, 23, 42, 0.02), rgba(15, 23, 42, 0))',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
}
