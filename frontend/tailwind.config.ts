import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base: '#0a0d16',
        panel: '#121826',
        line: '#232b3e',
        ink: '#e6e9f0',
        muted: '#8a93a8',
        accent: '#ff7a3d',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
