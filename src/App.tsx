import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Header, { type View } from './components/Header';
import Hero from './components/Hero';
import GameCards from './components/GameCards';
import CatalogPage, { CATALOG_SCROLL } from './components/CatalogPage';
import AccountPage from './components/AccountPage';
import CheckoutPage from './components/CheckoutPage';
import MyAccountPage from './components/MyAccountPage';
import OrderPage from './components/OrderPage';
import RankingPage from './components/RankingPage';
import TermsPage from './components/TermsPage';
import AdminPage from './components/AdminPage';
import ResellerModal from './components/ResellerModal';
import LoginModal from './components/LoginModal';
import FaqSection from './components/FaqSection';
import Footer from './components/Footer';
import FloatingLinks from './components/FloatingLinks';
import Spinner from './components/Spinner';
import { useAuth } from './auth/AuthContext';
import { fetchOrderStatus } from './lib/api';
import { accountKey } from './lib/account';
import { addFavorite, isStoreOwner, listFavorites, listOrders, removeFavorite } from './lib/db';
import { checkoutPrice, formatBRL, getAccountMeta, pickPrice } from './lib/format';
import { displayStatus, needsLateCheck } from './lib/orders';
import { canGoBack, navigate, useRoute, type AccountTab } from './lib/router';
import { supabase } from './lib/supabase';
import type { Account, CheckoutResponse, DbFavorite, DbOrder, GameSlug } from './types';

/** Contas abertas nesta sessão (para a página da conta e o checkout não perderem os dados da listagem). */
const ACCOUNT_CACHE = new Map<string, Account>();
const cacheKey = (g: GameSlug, id: string) => `${g}:${id}`;

export default function App() {
  const { user, loading: authLoading } = useAuth();
  const route = useRoute();

  const [resuming, setResuming] = useState<DbOrder | null>(null);
  const [login, setLogin] = useState<{ open: boolean; reason?: string }>({ open: false });
  const [reseller, setReseller] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [orders, setOrders] = useState<DbOrder[]>([]);
  const [favorites, setFavorites] = useState<DbFavorite[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataKey, setDataKey] = useState(0);
  const [owner, setOwner] = useState<{ checking: boolean; is: boolean }>({ checking: true, is: false });

  const say = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  /* ------------------------------ Dados da nuvem ------------------------------ */

  const reloadData = useCallback(async () => {
    if (!user) return;
    setDataLoading(true);
    try {
      const [o, f] = await Promise.all([listOrders(), listFavorites()]);
      setOrders(o);
      setFavorites(f);
      setDataKey((k) => k + 1);
    } catch (e) {
      say((e as Error).message || 'Não foi possível atualizar seus dados.');
    } finally {
      setDataLoading(false);
    }
  }, [user, say]);

  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) {
      setOrders([]);
      setFavorites([]);
      setOwner({ checking: authLoading, is: false });
      return;
    }
    reloadData();
    setOwner({ checking: true, is: false });
    isStoreOwner().then((is) => setOwner({ checking: false, is }));

    // Tempo real: favoritos e pedidos mudam na tela assim que mudam no banco.
    const channel = supabase
      .channel(`kauan-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_favorites', filter: `user_id=eq.${userId}` }, () => {
        listFavorites().then(setFavorites).catch(() => undefined);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_orders', filter: `user_id=eq.${userId}` }, () => {
        listOrders().then(setOrders).catch(() => undefined);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, authLoading]);

  // Pagamento atrasado: confere de leve os Pix ainda pendentes (até 6 h), mesmo depois do prazo exibido.
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  useEffect(() => {
    if (!userId) return;
    let busy = false;
    const tick = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      const due = ordersRef.current.filter((o) => needsLateCheck(o)).slice(0, 3);
      if (!due.length) return;
      busy = true;
      try {
        const res = await Promise.allSettled(due.map((o) => fetchOrderStatus({ orderId: o.checkout?.orderId ?? o.order_id, externalRef: o.checkout?.externalRef ?? o.external_ref })));
        if (res.some((r) => r.status === 'fulfilled' && r.value?.status && r.value.status !== 'pending')) {
          listOrders().then(setOrders).catch(() => undefined);
        }
      } finally {
        busy = false;
      }
    };
    const t = setInterval(tick, 30_000);
    tick();
    return () => clearInterval(t);
  }, [userId]);

  /* ------------------------------ Favoritos ------------------------------ */

  const favSet = useMemo(() => new Set(favorites.map((f) => `${f.game}:${f.item_id}`)), [favorites]);
  const currentGame: GameSlug | null = route.name === 'game' || route.name === 'listing' || route.name === 'checkout' ? route.game : null;
  const isFavorite = useCallback((a: Account) => (currentGame ? favSet.has(`${currentGame}:${accountKey(a)}`) : false), [favSet, currentGame]);

  const toggleFavorite = useCallback(
    async (a: Account) => {
      if (!user) {
        setLogin({ open: true, reason: 'para favoritar contas' });
        return;
      }
      if (!currentGame) return;
      const game = currentGame;
      const key = accountKey(a);
      const exists = favorites.find((f) => f.game === game && f.item_id === key);
      const before = favorites;

      if (exists) {
        setFavorites((p) => p.filter((f) => f.id !== exists.id));
        try {
          await removeFavorite(user.id, game, key);
        } catch (e) {
          setFavorites(before);
          say((e as Error).message);
        }
        return;
      }

      const meta = getAccountMeta(a);
      const snapshot = { title: meta.title, image: meta.image, price: pickPrice(a.price) };
      setFavorites((p) => [{ id: `tmp-${key}`, game, item_id: key, snapshot, created_at: new Date().toISOString() }, ...p]);
      try {
        await addFavorite(user.id, game, key, snapshot);
      } catch (e) {
        setFavorites(before);
        say((e as Error).message);
      }
    },
    [user, favorites, currentGame, say],
  );

  /** Pedido pago/entregue da mesma conta (bloqueia comprar de novo). */
  const purchasedOf = useCallback(
    (game: GameSlug, id: string) => orders.find((o) => (o.status === 'paid' || o.status === 'delivered') && o.game === game && o.account_id === id) ?? null,
    [orders],
  );

  /* ------------------------------ Navegação ------------------------------ */

  const goHome = () => navigate({ name: 'home' });
  const openGame = (g: GameSlug) => navigate({ name: 'game', game: g, query: new URLSearchParams() });
  const goAccount = (tab: AccountTab) => {
    setResuming(null);
    navigate({ name: 'account', tab });
  };
  const goOrder = (o: DbOrder) => navigate({ name: 'order', id: o.id });
  const goRanking = () => navigate({ name: 'ranking' });

  const openAccount = (game: GameSlug) => (a: Account) => {
    const id = accountKey(a);
    CATALOG_SCROLL.set(game, window.scrollY);
    ACCOUNT_CACHE.set(cacheKey(game, id), a);
    navigate({ name: 'listing', game, id });
  };

  const openFavorite = (f: DbFavorite) => {
    const s = f.snapshot ?? {};
    const acc = { ...s, id: f.item_id, item_id: f.item_id, price: typeof s.price === 'number' ? s.price : null } as Account;
    ACCOUNT_CACHE.set(cacheKey(f.game, f.item_id), acc);
    navigate({ name: 'listing', game: f.game, id: f.item_id });
  };

  const buyAgain = (o: DbOrder) => {
    if (!o.account_id) return;
    navigate({ name: 'listing', game: o.game, id: o.account_id });
  };

  const startBuy = (game: GameSlug) => (a: Account) => {
    if (!user) {
      setLogin({ open: true, reason: 'para comprar' });
      return;
    }
    const id = accountKey(a);
    const done = purchasedOf(game, id);
    if (done) {
      goOrder(done);
      return;
    }
    ACCOUNT_CACHE.set(cacheKey(game, id), a);
    navigate({ name: 'checkout', game, id });
  };

  const onCheckoutChange = useCallback((_c: CheckoutResponse) => {
    listOrders().then(setOrders).catch(() => undefined);
  }, []);

  const openResume = (o: DbOrder) => {
    if (!o.checkout) return;
    setResuming(o);
    window.scrollTo({ top: 0 });
  };
  const closeResume = () => {
    setResuming(null);
    reloadData();
  };

  const pending = orders.filter((o) => o.checkout && displayStatus(o) === 'pending');
  const banner = pending[0] ?? null;

  const view: View = route.name === 'account' ? 'account' : route.name === 'ranking' ? 'ranking' : route.name === 'home' || route.name === 'game' || route.name === 'listing' ? 'shop' : 'other';

  // Título da aba conforme a página.
  useEffect(() => {
    const t: Record<string, string> = { home: 'Encontre sua conta', ranking: 'Ranking', terms: 'Termos de compra', admin: 'Painel', account: 'Minha conta', order: 'Pedido', checkout: 'Pagamento' };
    document.title = `${route.name === 'game' || route.name === 'listing' ? `Contas de ${route.game}` : t[route.name] ?? 'Kauan Store'} · Kauan Store`;
  }, [route]);

  /* ------------------------------ Páginas ------------------------------ */

  const needLogin = (what: string) =>
    authLoading ? (
      <div className="flex items-center justify-center gap-3 py-32 text-muted"><Spinner className="h-6 w-6" /> Carregando…</div>
    ) : (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-2xl font-bold">Entre para {what}</h1>
        <p className="mt-2 text-sm text-muted">Seus pedidos, favoritos e saldo ficam salvos na sua conta.</p>
        <button type="button" onClick={() => setLogin({ open: true })} className="mt-6 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark">
          Entrar
        </button>
      </div>
    );

  let page: ReactNode;
  if (resuming?.checkout) {
    page = (
      <CheckoutPage
        key={resuming.id}
        game={resuming.game}
        resume={{ checkout: resuming.checkout, title: resuming.title, price: resuming.final_price }}
        onCreated={onCheckoutChange}
        onStatus={onCheckoutChange}
        onClose={closeResume}
        onGoOrders={() => { closeResume(); goAccount('orders'); }}
      />
    );
  } else {
    switch (route.name) {
      case 'game':
        page = <CatalogPage key={route.game} game={route.game} query={route.query} onOpen={openAccount(route.game)} isFavorite={isFavorite} onFavorite={toggleFavorite} />;
        break;
      case 'listing': {
        const acc = ACCOUNT_CACHE.get(cacheKey(route.game, route.id)) ?? ({ id: route.id, item_id: route.id, price: null } as Account);
        const done = purchasedOf(route.game, route.id);
        page = (
          <AccountPage
            key={`${route.game}:${route.id}`}
            account={acc}
            game={route.game}
            onBack={() => (canGoBack() ? window.history.back() : openGame(route.game))}
            onBuy={startBuy(route.game)}
            favorite={isFavorite(acc)}
            onFavorite={toggleFavorite}
            purchased={done ? { onOpen: () => goOrder(done) } : null}
          />
        );
        break;
      }
      case 'checkout': {
        const acc = ACCOUNT_CACHE.get(cacheKey(route.game, route.id));
        if (!user) page = needLogin('comprar');
        else if (!acc) {
          // Atualizou a página no checkout: volta para a conta para carregar o preço atualizado.
          setTimeout(() => navigate({ name: 'listing', game: route.game, id: route.id }, { replace: true }), 0);
          page = <div className="flex items-center justify-center gap-3 py-32 text-muted"><Spinner className="h-6 w-6" /> Carregando…</div>;
        } else {
          page = (
            <CheckoutPage
              key={`${route.game}:${route.id}`}
              account={acc}
              game={route.game}
              onCreated={onCheckoutChange}
              onStatus={onCheckoutChange}
              onClose={() => navigate({ name: 'listing', game: route.game, id: route.id })}
              onGoOrders={() => { reloadData(); goAccount('orders'); }}
            />
          );
        }
        break;
      }
      case 'account':
        page = user ? (
          <MyAccountPage
            tab={route.tab}
            onTab={(t) => navigate({ name: 'account', tab: t }, { replace: true, keepScroll: true })}
            orders={orders}
            favorites={favorites}
            loading={dataLoading}
            refreshKey={dataKey}
            onRefresh={reloadData}
            onOpenPix={openResume}
            onBuyAgain={buyAgain}
            onOpenOrder={goOrder}
            onOpenFavorite={openFavorite}
            onRemoveFavorite={(f) => {
              if (!user) return;
              setFavorites((p) => p.filter((x) => x.id !== f.id));
              removeFavorite(user.id, f.game, f.item_id).catch((e: Error) => {
                say(e.message);
                reloadData();
              });
            }}
          />
        ) : needLogin('ver sua conta');
        break;
      case 'order':
        page = user ? (
          <OrderPage order={orders.find((o) => o.id === route.id) ?? null} loading={dataLoading || dataKey === 0} onBack={() => goAccount('orders')} onPay={openResume} onBuyAgain={buyAgain} />
        ) : needLogin('ver o pedido');
        break;
      case 'ranking':
        page = <RankingPage onLogin={() => setLogin({ open: true })} onProfile={() => goAccount('profile')} onCoupons={() => goAccount('coupons')} />;
        break;
      case 'terms':
        page = <TermsPage />;
        break;
      case 'admin':
        page = user ? <AdminPage isOwner={owner.is} checking={owner.checking} /> : needLogin('acessar o painel');
        break;
      default:
        page = (
          <>
            <Hero onSelect={openGame} />
            <GameCards onSelect={openGame} />
            <FaqSection />
          </>
        );
    }
  }

  const checkoutOpen = Boolean(resuming) || route.name === 'checkout';

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        view={view}
        onHome={() => { setResuming(null); goHome(); }}
        onGame={(g) => { setResuming(null); openGame(g); }}
        onAccount={goAccount}
        onLogin={() => setLogin({ open: true })}
        onRanking={() => { setResuming(null); goRanking(); }}
        onReseller={() => setReseller(true)}
        onAdmin={() => navigate({ name: 'admin' })}
        isOwner={owner.is}
        pendingCount={pending.length}
      />

      <div className="flex-1">{page}</div>

      <Footer
        onGame={(g) => { setResuming(null); openGame(g); }}
        onAccount={goAccount}
        onLogin={() => setLogin({ open: true })}
        onTerms={() => navigate({ name: 'terms' })}
        onReseller={() => setReseller(true)}
        onRanking={goRanking}
      />

      {banner && !checkoutOpen && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center">
            <p className="text-sm text-zinc-200">
              Você tem um pedido Pix em andamento{banner.checkout ? ` de ${formatBRL(checkoutPrice(banner.checkout, banner.final_price))}` : ''}.
            </p>
            <button type="button" onClick={() => openResume(banner)} className="rounded-lg bg-pix px-4 py-2 text-sm font-semibold text-white transition hover:bg-pix-dark">
              Pagar agora
            </button>
          </div>
        </div>
      )}

      <FloatingLinks lifted={Boolean(banner) && !checkoutOpen} />

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-line bg-card px-4 py-2.5 text-sm text-zinc-200 shadow-soft">
          {toast}
        </div>
      )}

      {login.open && <LoginModal reason={login.reason} onClose={() => setLogin({ open: false })} />}
      {reseller && <ResellerModal onClose={() => setReseller(false)} />}
    </div>
  );
}
