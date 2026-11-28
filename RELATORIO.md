# Kauan Store V2.0: relatório final

Data: 28/11/2026 · Base: o projeto enviado (checkpoint `897f110` no Git, antes de qualquer mudança).
Nada foi publicado. Não fiz deploy e não fiz nenhuma compra real.

---

## 1. Resumo das alterações

- **Visual**: design system centralizado em `tailwind.config.ts` (fundo #0E0F12, cards #17191D, campos #1C1F24, bordas #2C3036, texto #F4F4F5/#969BA5, roxo #8965E8, verde #70DBC1). Fonte única (Plus Jakarta Sans). Sem neon e sem brilhos.
- **Navegação**: cada tela tem seu próprio endereço (`#/jogo/roblox?q=…&ordem=…`, `#/jogo/x/conta/id`, `#/checkout/…`, `#/minha-conta/cupons`, `#/pedido/<id>`, `#/ranking`, `#/termos`, `#/admin`). Atualizar a página ou compartilhar o link mantém o lugar. "Voltar" devolve ao mesmo ponto da lista, com os filtros.
- **Topo**: menu Jogos, Ranking, Revenda (abre o modal com o ticket do Discord), saldo, avatar e nome, e o menu da conta (Compras, Carteira, Favoritos, Cupons, Perfil, Ranking, mais o Painel só para o dono). Saíram "pedidos de seguidores" e qualquer opção de "API" pública.
- **Início**: título "Encontre sua conta", com os jogos na ordem VALORANT, Fortnite, Roblox, LoL e depois os demais.
- **Catálogo**:
  - Busca longa com botão roxo "Buscar" e placeholder por jogo; aplica sozinha 450 ms depois da digitação.
  - Ordenação: Menor preço (padrão), Maior preço e Mais recentes. A lista inteira é ordenada antes de paginar.
  - Contador honesto: só diz "N contas disponíveis" quando o número é real; senão diz "N entre as X carregadas".
  - Painel de filtros próprio no celular, com "Ver contas (N) →".
- **Filtros por jogo** (`src/lib/filters.ts`): uma definição por jogo (Roblox, Rocket League, Ubisoft/R6, Clash Royale, LoL, Brawl Stars, Steam).
  - Atalhos e chips de faixa, grade de elo do LoL com os emblemas oficiais, botão "Mais/Menos filtros" e validação de mínimo maior que máximo.
  - **Nenhum filtro é inventado**: se nenhuma conta carregada tem o campo, o filtro não é aplicado e a barra avisa.
- **Cards**:
  - VALORANT: 8 fotos, com facas primeiro e depois Ultra, Exclusiva e Premium, cada uma com o tom da raridade, e o emblema oficial do elo.
  - LoL: emblema do elo.
  - Fortnite: grade de skins com o tom da série.
  - Roblox: avatar.
- **Página da conta**:
  - Roblox em 4 abas: Perfil, Inventário, Limiteds (RAP marcado como estimativa) e Gamepasses.
  - Fortnite: bloco "Detalhes da conta" com plataforma, level, V-Bucks, troca de e-mail e vínculos Xbox/PSN/Nintendo, só com os dados que vierem.
  - Todos os inventários: clicar no item amplia a imagem.
  - Conta já comprada mostra "Já comprado · Ver minha compra".
- **Checkout**:
  - WhatsApp com máscara e validação.
  - Campo "Tem um cupom de desconto?" com Aplicar e Remover; a validação é feita no banco (`check_coupon_for`).
  - Descontos só aparecem quando existem.
  - Caixa **obrigatória** "Li e concordo com os Termos de Compra", com link. O servidor recusa sem ela e grava a versão e a data no pedido.
  - Pix com as abas QR Code e Copia e Cola, que são a mesma cobrança.
  - Cronômetro de 10 minutos pela hora do servidor.
  - Pix expirado continua sendo conferido (pagamento atrasado é liberado).
- **Pedidos**:
  - Botão "Pagar agora" nos pendentes.
  - Dados de entrega **ocultos por padrão**.
  - Página do pedido com linha do tempo (`order_events`), "Conta entregue", duas colunas e **"Detalhes da conta" permanente** (resumo do anúncio salvo na compra, sem credenciais).
  - Suporte no Discord.
- **Favoritos**: conta comprada entra sozinha (feito no servidor) e mostra "Já comprado" e "Ver minha compra".
- **Carteira**: cada movimentação mostra a identificação (#id) e o status.
- **Cupons**: duas colunas, com o resgate de código à esquerda e os cupons pessoais e públicos à direita. Cores por faixa de %, e cupom de recompensa na cor do nível.
- **Ranking**: Top 10 público (só quem ativou no perfil; nome, foto, valor e Discord respeitam a privacidade), "Seu progresso" e níveis Bronze→Lendário. O resgate gera um código único por nível.
- **Perfil**:
  - Foto: JPG/PNG/GIF/WebP até 5 MB, com o tipo conferido pelos bytes do arquivo, enviada para o Storage `avatars/<uid>/`.
  - Nome até 50 caracteres com contador, Discord e opções de privacidade do ranking.
  - Botão roxo "Salvar Alterações".
- **Painel do dono** (`#/admin`): Visão geral, Preço e margem, Fila da carteira, Cupons, Recompensas e Auditoria. A proteção está no servidor (RPC com `is_store_owner()` e Edge Function `admin-actions`).
  - **Preço e margem**: prévia, histórico, confirmação antes de salvar e proteção contra venda abaixo do custo.
  - **Fila da carteira**: copiar o Pix do fornecedor e estornar.
  - **Cupons**: % ou valor fixo, mínimo, datas, limite, jogos, público ou privado, arquivar e estatísticas.
  - **Recompensas**: edição dos níveis.
- **Termos** (`#/termos`): o conteúdo enviado, com largura máxima de 860 px, card vermelho de reembolso e ícone amarelo em Informações Gerais.
- **Rodapé**: 4 colunas. A coluna Conta muda com o login. Marca grande ao fundo com opacidade baixa e © com o ano atual.

## 2. Arquivos criados

- **Front**:
  - `src/components/`: `CatalogPage`, `OrderPage`, `RankingPage`, `TermsPage`, `AdminPage`, `ResellerModal`, `RobloxTabs`, `RankEmblem`
  - `src/lib/`: `router`, `config`, `checkout`, `coupons`, `ranks`
- **Testes**: `tests/unit.test.ts`.
- **Banco**: `supabase/migrations/003_v2_plataforma.sql`, `003_v2_plataforma_rollback.sql`, `supabase/tests/003_v2_plataforma.test.sql`.
- **Funções**: `supabase/functions/wallet-checkout/index.ts`, `supabase/functions/admin-actions/index.ts`.
- **Documentação**: `RELATORIO.md` (este arquivo).

## 3. Arquivos modificados

- **Raiz**: `App.tsx`, `index.css`, `index.html`, `tailwind.config.ts`, `package.json` (script `test:unit`), `.gitignore`, `supabase/config.toml`, `src/types/index.ts`, `src/vite-env.d.ts`.
- **`src/lib/`**: `filters`, `catalog`, `db`, `api`, `orders`, `games`, `inventory`, `account`.
- **`src/components/`**: `Header`, `Footer`, `Hero`, `AccountMenu`, `AccountCard`, `AccountGrid`, `AccountPage`, `CheckoutPage`, `AdvancedFilters`, `FilterSection`, `FiltersSidebar`, `InventoryGrid`, `MyAccountPage`.
- **`src/components/account/`**: `CouponsTab`, `FavoritesTab`, `OrdersTab`, `ProfileTab`, `WalletTab`.
- **Edge Functions**: `catalog`, `account-details`, `create-checkout`, `check-order`. O bloco comum, igual em todas, ganhou a margem lida do painel e `Cache-Control: no-store`.

## 4. Componentes reutilizados

`SafeImage`, `Modal`, `GameCover`, `GameBanner`, `SteamSection`, `FavoriteButton`, `InventoryGrid`, `ValorantFilterBlocks`, `RobloxInsights` (dentro da aba Gamepasses), `DeliveryScreen`, `MailboxModal`, `DepositModal`, `WalletCard`, `useCatalog`, `useOrderPolling`, `LoginModal` e `AuthContext`.

## 5. Integrações preservadas

- Supabase Auth, `profiles`, `wallet_transactions`, `coupons`, `user_orders`, `user_favorites` e `supplier_purchases`.
- A RPC original `wallet_purchase` continua existindo, sem mudança.
- O Pix do fornecedor, a compra automática, a leitura do e-mail entregue (`read-mailbox`) e o depósito.
- O `.env` não foi alterado. A chave do fornecedor continua só nas Edge Functions.

## 6. Funcionamento da API do fornecedor (Legas Forn)

- **Rotas usadas**: `/accounts` (catálogo), `/accounts/:id` (detalhes), `/accounts/:id/skins` (inventário), `/checkout` (gera o Pix da compra) e `/orders` (status e entrega).
- **Ordem da compra**:
  1. O servidor reconsulta a conta. Se foi vendida, devolve `ACCOUNT_UNAVAILABLE` e não cobra.
  2. Gera o Pix no fornecedor com `Idempotency-Key = externalRef`.
  3. Grava o pedido com custo, margem, resumo do anúncio e aceite dos Termos.
  4. O `check-order` acompanha o pagamento até a entrega.
- **Sem webhook**: o status vem por consulta (polling).
- **Reaproveita o Pix**: um Pix pendente da mesma conta e do mesmo cliente é reaproveitado (não cria cobranças duplicadas).

## 7. Fórmula de precificação identificada

`preço = custo × (1 + margem ÷ 100)`. É um **acréscimo sobre o custo** (markup), **não margem sobre o preço**. Com 70%, uma conta de R$ 100 vai a R$ 170, e o lucro (R$ 70) é 41% do preço. **A fórmula não foi alterada.** O painel mostra essa diferença e a prévia.

## 8. Configuração da porcentagem

- Painel → Preço e margem.
- Vazio = usa os secrets antigos (`LEGAS_MARGIN_PERCENT` / `STEAM_MARGIN_PERCENT`). Hoje nada muda até o dono salvar um valor.
- O valor vale para novos preços em até 1 minuto (cache das funções). Pedidos já criados guardam o custo e a margem do momento.
- Tudo fica no histórico (`margin_history`) e na auditoria.
- Os 70% iniciais pedidos **não foram gravados automaticamente**, para não mudar preços em silêncio. Para usar 70%, salve 70 no painel (ou mantenha o secret em 70).

## 9. Migrations necessárias

Só `003_v2_plataforma.sql`. É incremental: só `add column if not exists`, novas tabelas e funções, nada é apagado. Pode rodar mais de uma vez. O rollback (`003_v2_plataforma_rollback.sql`) desativa os cupons pessoais antes de remover as colunas.

## 10. Políticas RLS

- `order_events`: o cliente lê só os eventos dos próprios pedidos.
- `store_settings`, `margin_history` e `admin_audit`: só o dono lê. A escrita é só por RPC.
- `reward_tiers`: leitura pública; escrita só pelo dono.
- `reward_claims`: cada cliente lê só os seus.
- Storage `avatars`: leitura pública; cada usuário só escreve na própria pasta `<uid>/`.
- `profiles`: o cliente só pode alterar nome, foto, cupom ativo, Discord e as opções de privacidade. **O saldo não**, e um teste confirma isso.
- Cupons pessoais de outro cliente respondem como "não encontrado".

## 11–12. Testes executados e resultados

Executei de verdade:

- **SQL em Postgres 16 local** (stub mínimo de `auth`/`storage`/roles do Supabase): 001 → 002 → 003 → 003 de novo (idempotente) → testes → rollback → 003 de novo. **Resultado: "TODOS OS TESTES PASSARAM".**
  - Cobertura: privacidade do ranking, `my_ranking`, resgate sem duplicar, privacidade dos cupons, compra com saldo V2 (saldo, cupom, conta já vendida, abaixo do custo), cliente sem permissão para mudar saldo ou configurações, e configurações, histórico e auditoria do dono.
- **Testes unitários** (`npm run test:unit`): **10/10 passaram**.
  - Ordenação de preço com texto e número antes da paginação.
  - Filtros do Roblox, Brawl e LoL, incluindo o aviso de campo ausente.
  - Mínimo maior que máximo.
  - Rotas e IDs inválidos.
  - Máscara de WhatsApp.
  - Prazo do Pix pela hora do servidor. Pegou um bug real: um Pix retomado reiniciava em 10:00. Corrigido.
  - Status e pagamento atrasado.
  - Faixas de cor dos cupons.
- **Tipos**: `tsc` sem erros no `src`. O mesmo vale para as Edge Functions, exceto `Deno.connectTls` em `read-mailbox` (arquivo não mexido), que só falta no meu ambiente de checagem.
- **Teste visual** (navegador de verdade, com Supabase e fornecedor **simulados**): início, VALORANT, LoL, Roblox (lista, mais filtros, 4 abas), Fortnite (zoom), Brawl, checkout (cupom, termos, Pix QR e Copia e Cola, cronômetro), pedidos, página do pedido, cupons, favoritos, perfil, ranking, termos, revenda, painel do dono e celular. Nenhum erro de página.
  - Confirmado que o checkout envia `termsAccepted=true` e `termsVersion`.

**Não** executei:

- Testes contra o Supabase real nem contra a API real do fornecedor.
- Nenhuma compra real, como você pediu.

## 13. Resultado do build

- **Não consegui rodar `npm run build` aqui**: o ambiente está sem acesso à internet para `npm install`.
- No lugar dele, rodei:
  - o `tsc` em modo estrito;
  - o empacotamento completo com esbuild (o mesmo motor do Vite) sem erros;
  - o CSS gerado pelo Tailwind.
- O primeiro `npm run build` precisa ser rodado aí (ver item 18).

## 14. Problemas encontrados (e corrigidos)

- **Skins do VALORANT caindo em "Outras"**: a leitura do item descartava o UUID oficial do *content tier* e a cor. Agora usa os IDs oficiais (Select/Deluxe/Premium/Exclusiva/Ultra) e só cai em "Outras" quando não há referência.
- **Pix retomado** reiniciava o cronômetro (bug pego pelo teste).
- **Compra repetida**: uma conta já comprada podia ser comprada de novo pela página dela. Agora vira "Ver minha compra".
- **Dados internos no navegador**: a lista de pedidos não puxa mais custo, margem nem erros do fornecedor.

## 15. Limitações da API

- **O valor e o prazo do Pix são definidos pelo fornecedor.** Por isso o cupom e o saldo parcial **não** podem abater um Pix. O cupom vale na compra 100% com saldo, e a tela explica isso ao cliente. O cronômetro de 10 minutos é o prazo da loja; se o fornecedor aceitar o pagamento depois, o pedido é liberado (a loja continua conferindo por até 6 h).
- **Não há webhook**; tudo é por consulta.
- **Não sei quais parâmetros de filtro a API aceita** (a documentação pública não abriu daqui). Só preço e ordenação vão ao fornecedor. Os demais filtros valem para as contas carregadas (até 480 por lote, com "Carregar mais contas"), e a tela deixa isso claro.
- **Saldo do fornecedor**: a API não informa. Compras com saldo ficam na Fila da carteira para o dono pagar o Pix do fornecedor (a loja não paga sozinha). Se o fornecedor recusar, o saldo volta automaticamente ao cliente.
- **Campos variam por jogo e conta.** O que não vier não aparece (sem estimativas inventadas). O RAP dos Limiteds aparece como "estimativa informada pelo fornecedor".

## 16. Configurações externas necessárias

- **Rodar a migration 003** no Supabase.
- **Publicar as funções novas** `wallet-checkout` e `admin-actions`, e republicar as 4 alteradas: catalog, account-details, create-checkout e check-order. Todas usam Verify JWT desligado, como já estava no `supabase/config.toml`; elas validam o login por dentro.
- **Confirmar o e-mail do dono** na tabela `store_owners`. O painel só abre para ele.
- **Opcional (Netlify)**: `VITE_DISCORD_TICKET_URL` (canal de tickets da revenda) e `VITE_INSTAGRAM_URL`. Sem eles, "Seja revendedor" abre o convite geral do Discord que o projeto já usava.
- **Revisão jurídica dos Termos.** O texto é o que você enviou; transformei as instruções internas ("não prometa…") em compromissos da loja. Ao mudar o texto, troque `TERMS_VERSION` em `src/lib/config.ts`.
- **Imagens de elo**: VALORANT vem de `media.valorant-api.com` e LoL do CommunityDragon. São espelhos comunitários dos ícones da Riot; vale conferir o uso. Se a imagem falhar, aparece um emblema na cor do elo.

## 17. Como aplicar a migration

1. Faça um backup (Supabase → Database → Backups).
2. Abra o SQL Editor, cole `supabase/migrations/003_v2_plataforma.sql` e rode.
3. Opcional: rode `supabase/tests/003_v2_plataforma.test.sql` **num projeto de teste**, porque ele cria dados de teste.
4. Se precisar desfazer: `003_v2_plataforma_rollback.sql`.

O site funciona antes da migration: as telas novas mostram aviso ou usam o comportamento antigo.

## 18. Como rodar localmente

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # checa os tipos e gera o dist/
npm run test:unit    # testes das regras do front
```

## 19. Como publicar na Netlify (só quando você autorizar)

1. Envie o projeto para o repositório ligado à Netlify, ou rode `npm run build` e envie `dist/`.
2. Build command `npm run build`, publish directory `dist`. O `netlify.toml` já existe e não foi mudado.
3. As variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` continuam as mesmas.
4. Publique as Edge Functions com `supabase functions deploy <nome>`, uma por função listada no item 16.

## 20. O que não ficou completo, e por quê

- **Cupom e saldo parcial no Pix**: não dá, porque o fornecedor define o valor do Pix (ver item 15).
- **Filtros no servidor**: os parâmetros do fornecedor são desconhecidos, então os filtros são aplicados no navegador sobre as contas carregadas.
- **Saldo do fornecedor no painel**: a API não oferece esse dado.
- **Webhook de pagamento**: o fornecedor não oferece.
- **Pagamento automático do Pix do fornecedor nas compras com saldo**: feito manualmente pelo dono na Fila da carteira. A loja não tem como pagar Pix sozinha.
- **Depósito Pix na carteira**: continua como estava (a função responde "não configurado" até haver uma conta de recebimento própria).
- **Limite de uso por cliente maior que 1 nos cupons**: a tabela existente `coupon_redemptions` tem uma trava única (cupom + cliente). Não mexi para não alterar o schema existente.
- **WhatsApp no pedido**: fica só no aparelho do cliente. Não existe coluna para ele no banco, e não criei uma sem você pedir.
- **Prévia de preço por conta real no painel**: a prévia usa um custo digitado, porque a API não tem um endpoint de "simular preço".
- **`npm run build`**: não pôde ser executado aqui (ver item 13).

---

## Checklist

| Funcionalidade | Situação |
|---|---|
| Design system e visual sóbrio | ✅ |
| Início "Encontre sua conta" e ordem dos jogos | ✅ |
| Topo: Jogos, Ranking, Revenda, saldo, avatar, menu; sem "API" pública | ✅ |
| "← Categorias" em toda página de jogo; sem "Contas NFA" | ✅ |
| Busca com "Buscar", placeholder por jogo e debounce | ✅ |
| Ordenação (Menor preço padrão, Maior preço, Mais recentes) antes da paginação | ✅ |
| Contador real | ✅ |
| Filtros por jogo com "Mais filtros", "Limpar", URL, mobile | ✅ (filtros aplicados sobre as contas carregadas) |
| Roblox: filtros, card, 4 abas | ✅ |
| VALORANT: card com 8 fotos e prioridade, elo oficial | ✅ |
| VALORANT: inventário sem "Outras" indevidas, cores e filtros | ✅ |
| Fortnite: card, galeria com zoom e informações | ✅ |
| Filtros Rocket League, R6, Clash Royale, LoL (elo com imagens) | ✅ |
| Checkout: dados, máscara, cupom, saldo, termos obrigatórios | ✅ |
| Cupom no Pix | ❌ limitação do fornecedor |
| Revalidação no fornecedor antes de cobrar; custo e margem no pedido | ✅ |
| Pix: QR e Copia e Cola, 10 min pelo servidor, "Pagar agora", pagamento atrasado | ✅ |
| Compra automática com idempotência; estorno em falha (saldo) | ✅ |
| Minhas compras, página do pedido, detalhes permanentes, dados ocultos | ✅ |
| Favoritos com "Já comprado" | ✅ |
| Carteira com identificação e status | ✅ |
| Depósito Pix | ⚠️ como antes (não configurado) |
| Cupons em 2 colunas com cores | ✅ |
| Ranking Top 10 com privacidade; níveis e resgate | ✅ |
| Perfil: foto, nome 50, Discord, privacidade | ✅ |
| Painel do dono (visão geral, margem, fila, cupons, níveis, auditoria) | ✅ |
| Termos, Discord centralizado, Revenda, rodapé de 4 colunas | ✅ |
| Migration incremental, RLS, rollback, testes SQL | ✅ |
| Testes unitários | ✅ 10/10 |
| `npm run build` rodado | ❌ sem internet aqui; precisa rodar aí |
| Testes contra Supabase e fornecedor reais | ❌ não feitos (sem acesso e sem autorização de compra) |
