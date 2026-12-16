import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./apps/web/src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['var(--font-inter)', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['var(--font-jetbrains)', 'JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
        metric: ['var(--font-inter)', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        code: ['var(--font-jetbrains)', 'JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      fontSize: {
        'metric-xs': ['0.625rem', { lineHeight: '1', fontVariantNumeric: 'tabular-nums' }],
        'metric-sm': ['0.75rem', { lineHeight: '1', fontVariantNumeric: 'tabular-nums' }],
        'metric-base': ['0.875rem', { lineHeight: '1.1', fontVariantNumeric: 'tabular-nums' }],
        'metric-lg': ['1.125rem', { lineHeight: '1.1', fontVariantNumeric: 'tabular-nums' }],
        'metric-xl': ['1.5rem', { lineHeight: '1', fontVariantNumeric: 'tabular-nums' }],
        'metric-2xl': ['2rem', { lineHeight: '1', fontVariantNumeric: 'tabular-nums' }],
      },
      boxShadow: {
        'subtle': '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
        'elevation': '0 4px 20px -4px rgba(0, 0, 0, 0.08)',
        'card': '0 2px 8px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.03)',
        'glass': 'inset 0 1px 0 0 rgba(255, 255, 255, 0.05)',
      },
      colors: {
        canvas: '#08080A',
        surface: '#111114',
        hairline: 'rgba(255, 255, 255, 0.08)',
        'hairline-hover': 'rgba(255, 255, 255, 0.16)',
        'text-primary': '#FFFFFF',
        'text-secondary': '#A1A1AA',
        'text-muted': '#71717A',
        'text-inactive': '#52525B',
        noir: {
          900: '#08080A',
          800: '#111114',
          700: '#18181C',
        },
        brand: {
          400: '#2dd4bf',
          500: '#14b8a6',
          600: '#0d9488',
        },
      },
      transitionTimingFunction: {
        'apple': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      transitionDuration: {
        'smooth': '240ms',
        'fast': '150ms',
      },
    },
  },
  plugins: [],
};

export default config;
