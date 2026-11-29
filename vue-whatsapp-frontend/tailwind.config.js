/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./public/index.html",
    "./src/**/*.{vue,js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Un solo acento: verde petróleo desaturado. Neutros: stone (gris cálido).
        brand: {
          50: '#effaf7',
          100: '#d6f1ea',
          200: '#ade2d5',
          300: '#7ccbba',
          400: '#4aac9a',
          500: '#2b8f7e',
          600: '#1d7566',
          700: '#0f6b5c',
          800: '#134f45',
          900: '#12423a',
        },
      },
      fontFamily: {
        sans: ['Geist', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(41, 37, 36, 0.04), 0 4px 16px -4px rgba(41, 37, 36, 0.08)',
        lift: '0 2px 4px rgba(41, 37, 36, 0.04), 0 16px 40px -12px rgba(41, 37, 36, 0.22)',
      },
      keyframes: {
        rise: {
          '0%': { transform: 'translateY(6px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
      animation: {
        rise: 'rise 220ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
    },
  },
  plugins: [],
}
