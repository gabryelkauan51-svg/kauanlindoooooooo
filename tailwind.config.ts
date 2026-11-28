import type { Config } from 'tailwindcss';

/**
 * Design system da Kauan Store (tokens centralizados).
 * Fundo grafite, superfícies uniformes, roxo moderado para ações e verde-água para saldo/pagamentos.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0E0F12',
        card: '#17191D',
        field: '#1C1F24',
        line: '#2C3036',
        muted: '#969BA5',
        brand: { DEFAULT: '#8965E8', light: '#A98DF0', dark: '#7451D6' },
        mint: { DEFAULT: '#70DBC1', dark: '#4FC3A6' },
        pix: { DEFAULT: '#2FA88A', dark: '#268F75' },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '14px',
      },
      boxShadow: {
        soft: '0 1px 2px rgba(0,0,0,0.25), 0 8px 24px -12px rgba(0,0,0,0.5)',
      },
    },
  },
  plugins: [],
} satisfies Config;
