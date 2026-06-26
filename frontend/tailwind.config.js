/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        drag:      { DEFAULT: '#ef4444', light: '#fee2e2', text: '#991b1b' },
        favorable: { DEFAULT: '#22c55e', light: '#dcfce7', text: '#166534' },
        neutral:   { DEFAULT: '#eab308', light: '#fef9c3', text: '#854d0e' },
        unknown:   { DEFAULT: '#9ca3af', light: '#f3f4f6', text: '#374151' },
      },
    },
  },
  plugins: [],
}
