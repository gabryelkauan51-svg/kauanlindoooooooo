# Kauan Store — refatoração do front-end

Substitua a pasta `src/` inteira (alguns arquivos antigos foram removidos) e o `tailwind.config.ts`.
`package.json`, `.env`, `supabase/` e o schema não mudaram. Nenhuma dependência nova.

Removidos: `CursorGlow.tsx`, `ValorantTypes.tsx` (Contas NFA), `CheckoutModal.tsx` (virou `CheckoutPage.tsx`),
`OrdersPage.tsx` (não era usado), `lib/steam.ts`.

Novos: `CheckoutPage.tsx`, `RobloxInsights.tsx`, `SafeImage.tsx`, `lib/catalog.ts`, `lib/inventory.ts`, `lib/roblox.ts`.

Pendência no backend: o botão "Pagar com saldo" chama a Edge Function `wallet-checkout`
(a que a migração 002 cita para a RPC `wallet_purchase`). Ela não está em `supabase/functions/`.
Enquanto não for publicada, o checkout mostra um aviso e o cliente paga com Pix.
