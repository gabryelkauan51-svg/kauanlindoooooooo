# Kauan Store — refatoração do front-end

Substitua a pasta `src/` inteira (alguns arquivos antigos foram removidos) e o `tailwind.config.ts`.
`package.json`, `.env`, `supabase/` e o schema não mudaram. Nenhuma dependência nova.

Removidos: `CursorGlow.tsx`, `ValorantTypes.tsx` (Contas NFA), `CheckoutModal.tsx` (virou `CheckoutPage.tsx`),
`OrdersPage.tsx` (não era usado), `lib/steam.ts`.

Novos: `CheckoutPage.tsx`, `RobloxInsights.tsx`, `SafeImage.tsx`, `lib/catalog.ts`, `lib/inventory.ts`, `lib/roblox.ts`.

Pendência no backend: o botão "Pagar com saldo" chama a Edge Function `wallet-checkout`
(a que a migração 002 cita para a RPC `wallet_purchase`). Ela não está em `supabase/functions/`.
Enquanto não for publicada, o checkout mostra um aviso e o cliente paga com Pix.

## Rodada 2
- Pix: o checkout envia sempre o ID do anúncio que abriu os detalhes (os detalhes podiam sobrescrever o `id`,
  gerando "Item não encontrado"). A falta de preço na tela não bloqueia mais o Pix (o servidor calcula o valor).
  Pagamento aprovado leva à etapa 3 Entrega mesmo antes de os dados chegarem.
- Catálogo: carrega as páginas em sequência até o servidor parar de mandar contas (antes travava em 1 página
  porque a função `catalog` devolve `total = itens da página`). Até 480 contas por vez + "Carregar mais contas".
- Topo em barra única com logo, Loja, Minhas compras, saldo e conta. Rodapé novo da Kauan Store.
- Detalhes da conta: voltar "← Jogo", card de Elo atual com emblema próprio, métricas, informações em 2 colunas
  com bandeira da região e 2FA, atividade.
- Inventários e checkout seguindo os prints de referência.
