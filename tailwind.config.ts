import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: '#dde8ed',
        surface: '#ffffff',
        deep: 'var(--brand-deep)',
        brand: {
          DEFAULT: 'rgb(var(--brand-rgb) / <alpha-value>)',
          light: 'var(--brand-light)',
          dark: 'rgb(var(--brand-dark-rgb) / <alpha-value>)',
        },
        hot: '#ef4444',
        warm: '#f5a623',
        cold: '#6b7280',
        sidebar: {
          DEFAULT: '#ffffff',
          active: '#f5a623',
        },
      },
      // Small, uniform curves across the whole system
      borderRadius: {
        sm: '2px', DEFAULT: '3px', md: '4px', lg: '5px', xl: '6px', '2xl': '8px', '3xl': '10px',
        card: '6px',
        btn: '5px',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)',
        'card-hover': '0 4px 12px rgba(0,0,0,0.10)',
      },
    },
  },
  plugins: [],
}

export default config
