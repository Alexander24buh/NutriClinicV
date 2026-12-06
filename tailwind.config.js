/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Red Hat Display"', 'system-ui', 'sans-serif'],
        sans: ['"Commissioner"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"Reddit Mono"', 'ui-monospace', 'Menlo', 'monospace'],
      },
      colors: {
        bg: 'rgb(var(--bg-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        sunken: 'rgb(var(--sunken-rgb) / <alpha-value>)',
        'surface-high': 'rgb(var(--surface-high-rgb) / <alpha-value>)',
        ink: 'rgb(var(--ink-rgb) / <alpha-value>)',
        muted: 'rgb(var(--muted-rgb) / <alpha-value>)',
        line: 'rgb(var(--line-rgb) / <alpha-value>)',
        outline: 'rgb(var(--outline-rgb) / <alpha-value>)',
        brand: 'rgb(var(--brand-rgb) / <alpha-value>)',
        'brand-ink': 'rgb(var(--brand-ink-rgb) / <alpha-value>)',
        'brand-soft': 'rgb(var(--brand-soft-rgb) / <alpha-value>)',
        'brand-dark': 'rgb(var(--brand-dark-rgb) / <alpha-value>)',
        ok: 'rgb(var(--ok-rgb) / <alpha-value>)',
        'ok-soft': 'rgb(var(--ok-soft-rgb) / <alpha-value>)',
        'ok-border': 'rgb(var(--ok-border-rgb) / <alpha-value>)',
        warn: 'rgb(var(--warn-rgb) / <alpha-value>)',
        'warn-soft': 'rgb(var(--warn-soft-rgb) / <alpha-value>)',
        'warn-border': 'rgb(var(--warn-border-rgb) / <alpha-value>)',
        crit: 'rgb(var(--crit-rgb) / <alpha-value>)',
        'crit-soft': 'rgb(var(--crit-soft-rgb) / <alpha-value>)',
        'crit-border': 'rgb(var(--crit-border-rgb) / <alpha-value>)',
        low: 'rgb(var(--low-rgb) / <alpha-value>)',
        'low-soft': 'rgb(var(--low-soft-rgb) / <alpha-value>)',
        'low-border': 'rgb(var(--low-border-rgb) / <alpha-value>)',
      }
    },
  },
  plugins: [],
}
