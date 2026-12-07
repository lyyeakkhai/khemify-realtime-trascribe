// Khemify Tailwind preset. Use with khemify.css, which defines the theme variables.
// Night is the default; add data-theme="light" for Day.
/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        surface: { DEFAULT: 'var(--kh-surface)', raised: 'var(--kh-surface-raised)' },
        hairline: 'var(--kh-hairline)',
        ink: 'var(--kh-ink)',
        muted: 'var(--kh-muted)',
        brand: '#8F38F6',
        accent: '#F2B84B',
        violet: { 300: '#B45AF5', 500: '#8F38F6', 700: '#6A16D8' },
        gold: { 200: '#FCD89A', 400: '#F2B84B', 600: '#CE7829' },
        night: '#1E0240',
      },
      fontFamily: {
        sans: ['"Kantumruy Pro"', '"Noto Sans Khmer"', '"Noto Sans SC"', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        display: ['56px', { lineHeight: '60px', fontWeight: '700' }],
        h1: ['36px', { lineHeight: '44px', fontWeight: '700' }],
        h2: ['24px', { lineHeight: '32px', fontWeight: '600' }],
        body: ['16px', { lineHeight: '28px' }],
        small: ['14px', { lineHeight: '24px' }],
        eyebrow: ['12px', { lineHeight: '16px', letterSpacing: '0.2em', fontWeight: '600' }],
      },
      spacing: { 2: '8px', 4: '16px', 6: '24px', 10: '40px' },
      borderRadius: { sm: '6px', md: '12px', pill: '999px' },
    },
  },
};
