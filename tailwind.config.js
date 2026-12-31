/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: 'var(--bg-page)',
        surface: 'var(--bg-card)',
        surfaceAlt: 'var(--bg-alt)',
        ink: 'var(--text-main)',
        muted: 'var(--text-muted)',
        line: 'var(--border-color)',
        accent: 'var(--accent-color)',
        royal: '#5478F5',
        coral: '#FF746C',
        mint: '#A8DDB5',
        lemon: '#FFE15A',
      },
      boxShadow: {
        hard: '4px 4px 0px var(--shadow-color)',
        'hard-sm': '2px 2px 0px var(--shadow-color)',
        'hard-lg': '6px 6px 0px var(--shadow-color)',
        'hard-hover': '6px 6px 0px var(--shadow-color)',
      },
      spacing: {
        '4.5': '1.125rem',
        '13': '3.25rem',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans SC"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', '"Noto Sans SC"', 'system-ui', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      animation: {
        'fade-up': 'fadeUp .32s cubic-bezier(.2,.8,.2,1) both',
        'pop-in': 'popIn .2s cubic-bezier(.2,.8,.2,1) both',
        'slide-in-left': 'slideInLeft .24s cubic-bezier(.2,.8,.2,1) both',
        'marquee': 'marquee 24s linear infinite',
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'scale(.97) translateY(6px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        slideInLeft: {
          '0%': { opacity: '0', transform: 'translateX(-100%)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
    },
  },
  plugins: [],
};
