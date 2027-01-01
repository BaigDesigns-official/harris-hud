/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          DEFAULT: '#020617',
          900: '#020617',
          850: '#050c24',
          800: '#081226',
          700: '#0d1b34',
          600: '#152544',
        },
        cyan: {
          DEFAULT: '#00F0FF',
        },
        stark: {
          DEFAULT: '#FFB800',
          dim: '#cc9300',
        },
        danger: '#FF3B5C',
      },
      fontFamily: {
        display: ['Orbitron', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        body: ['Rajdhani', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        'cyan-glow': '0 0 24px rgba(0,240,255,0.35), 0 0 64px rgba(0,240,255,0.12)',
        'gold-glow': '0 0 24px rgba(255,184,0,0.35), 0 0 64px rgba(255,184,0,0.12)',
      },
    },
  },
  plugins: [],
};
