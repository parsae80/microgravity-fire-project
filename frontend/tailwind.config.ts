import type { Config } from 'tailwindcss'
import colors from 'tailwindcss/colors'

const token = (name: string) => `rgb(var(--color-${name}) / <alpha-value>)`

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Neutral greys for the black theme: existing slate-* classes lose their blue tint.
        slate: colors.neutral,
        base: token('base'),
        surface: token('surface'),
        panel: token('panel'),
        line: token('line'),
        ink: token('ink'),
        muted: token('muted'),
        accent: token('accent'),
        'accent-2': token('accent-2'),
        highlight: token('highlight'),
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}

export default config
