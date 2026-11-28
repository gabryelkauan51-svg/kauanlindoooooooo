/**
 * Configuração pública e reutilizável da Kauan Store.
 * Links oficiais vêm das variáveis do Netlify (VITE_*). Nada aqui é segredo.
 */
const env = import.meta.env;

export const STORE_NAME = env.VITE_STORE_NAME || 'Kauan Store';

/** Discord oficial da Kauan Store (suporte). Valor já usado pelo projeto até aqui. */
export const DISCORD_URL: string = env.VITE_DISCORD_URL || 'https://discord.gg/DHF79qZXCG';
/** Canal de tickets (revenda e suporte). Se não configurado, cai no convite do Discord. */
export const DISCORD_TICKET_URL: string = env.VITE_DISCORD_TICKET_URL || DISCORD_URL;
export const INSTAGRAM_URL: string | undefined = env.VITE_INSTAGRAM_URL || undefined;

/** Versão dos Termos de Compra registrada no pedido quando o cliente aceita. */
export const TERMS_VERSION = '2026-11-28';

/** Prazo exibido para pagar o Pix (a cobrança real é do fornecedor; ver RELATORIO). */
export const PIX_WINDOW_MINUTES = 10;
