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
        'surface-raised': 'var(--bg-raised)',
        ink: 'var(--text-main)',
        muted: 'var(--text-muted)',
        subtle: 'var(--text-subtle)',
        line: 'var(--border-color)',
        'line-strong': 'var(--border-strong)',
        accent: 'var(--accent-text)',
        'accent-solid': 'var(--accent-color)',
        'accent-fg': 'var(--accent-foreground)',
        'accent-soft': 'var(--accent-soft)',
        'accent-soft-strong': 'var(--accent-soft-strong)',
        'accent-border': 'var(--accent-border)',
        success: 'var(--success)',
        'success-soft': 'var(--success-soft)',
        warning: 'var(--warning)',
        'warning-soft': 'var(--warning-soft)',
        danger: 'var(--danger)',
        'danger-soft': 'var(--danger-soft)',
        'danger-fg': 'var(--danger-foreground)',
        // 兼容旧语义名，统一指向主题变量
        royal: 'var(--accent-color)',
        coral: 'var(--danger)',
        mint: 'var(--success)',
        lemon: 'var(--accent-color)',
      },
      borderRadius: {
        card: 'var(--radius-card)',
        'card-lg': 'var(--radius-card-lg)',
        btn: 'var(--radius-btn)',
        input: 'var(--radius-input)',
        tag: 'var(--radius-tag)',
      },
      boxShadow: {
        xs: 'var(--shadow-xs)',
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        // 兼容旧类名，映射到轻量阴影等级
        hard: 'var(--shadow-sm)',
        'hard-sm': 'var(--shadow-xs)',
        'hard-lg': 'var(--shadow-lg)',
        'hard-hover': 'var(--shadow-md)',
      },
      spacing: {
        '4.5': '1.125rem',
        '13': '3.25rem',
        sidebar: 'var(--sidebar-width)',
        'sidebar-collapsed': 'var(--sidebar-width-collapsed)',
        topbar: 'var(--topbar-height)',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans SC"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', '"Noto Sans SC"', 'system-ui', 'sans-serif'],
        mono: ['"Space Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      transitionDuration: {
        fast: '120ms',
        base: '180ms',
        slow: '260ms',
      },
      animation: {
        'fade-up': 'fadeUp .22s cubic-bezier(.2,.8,.2,1) both',
        'pop-in': 'popIn .16s cubic-bezier(.2,.8,.2,1) both',
        'slide-in-left': 'slideInLeft .22s cubic-bezier(.2,.8,.2,1) both',
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'scale(.98) translateY(4px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        slideInLeft: {
          '0%': { opacity: '0', transform: 'translateX(-100%)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
      },
    },
  },
  plugins: [],
};
