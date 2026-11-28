import { useMemo, useState } from 'react';
import InventoryGrid from './InventoryGrid';
import SafeImage, { ImagePlaceholder } from './SafeImage';
import { RobloxCheckLinks, RobloxInvestments } from './RobloxInsights';
import { toInventoryItem } from '../lib/account';
import { robloxAvatar } from '../lib/roblox';
import { findValue, flat } from '../lib/valorant';
import type { Account, Skin } from '../types';

/*
 * Página da conta Roblox em 4 abas. Tudo vem da API do fornecedor (detalhes + lista de itens).
 * Campo que não vier não aparece — nada é estimado ou inventado aqui.
 */

type Tab = 'profile' | 'inventory' | 'limiteds' | 'gamepasses';

const GAME_KEYS = ['game', 'gameName', 'game_name', 'universe', 'experience', 'place'];
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(',', '.')) : null);
const rec = (s: Skin) => (s && typeof s === 'object' ? (s as Record<string, unknown>) : {});

function rapOf(s: Skin): number | null {
  const r = rec(s);
  for (const k of ['rap', 'recentAveragePrice', 'recent_average_price', 'RAP']) {
    const n = num(r[k]);
    if (n !== null) return n;
  }
  return null;
}
const isLimited = (s: Skin) => {
  const r = rec(s);
  return r.limited === true || r.isLimited === true || r.is_limited === true || /limited/i.test(String(r.type ?? r.itemType ?? r.category ?? '')) || rapOf(s) !== null;
};
const isGameItem = (s: Skin) => GAME_KEYS.some((k) => typeof rec(s)[k] === 'string');

function fmtDate(v: unknown): string | null {
  const t = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('pt-BR') : null;
}

function Limiteds({ items }: { items: Skin[] }) {
  const [q, setQ] = useState('');
  const rows = items.map((s) => ({ item: toInventoryItem(s), rap: rapOf(s), qty: num(rec(s).quantity ?? rec(s).count) ?? 1 }));
  const shown = rows.filter((r) => !q.trim() || flat(r.item.name).includes(flat(q.trim())));
  const total = rows.reduce((t, r) => t + (r.rap ?? 0) * r.qty, 0);
  const anyRap = rows.some((r) => r.rap !== null);
  if (!rows.length) return <p className="py-6 text-sm text-muted">O fornecedor não informou Limiteds nesta conta.</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-300">
          {rows.length.toLocaleString('pt-BR')} Limiteds
          {anyRap && <> · RAP total <strong className="text-white">{total.toLocaleString('pt-BR')} R$</strong> <span className="text-xs text-muted">(estimativa de mercado, informada pelo fornecedor)</span></>}
        </p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar Limited" aria-label="Buscar Limited" className="w-52 rounded-lg border border-line bg-field px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-brand/60 focus:outline-none" />
      </div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {shown.map((r, i) => (
          <li key={`${r.item.name}-${i}`} className="flex flex-col gap-1.5">
            <div className="flex aspect-square items-center justify-center rounded-xl border border-line bg-bg p-2">
              <SafeImage src={r.item.image} className="max-h-full max-w-full object-contain" fallback={<ImagePlaceholder className="bg-transparent" />} />
            </div>
            <p className="line-clamp-2 text-[11px] leading-tight text-zinc-300" title={r.item.name}>{r.item.name}</p>
            <p className="text-[11px] text-muted">{r.rap !== null ? `RAP ${r.rap.toLocaleString('pt-BR')}` : 'RAP não informado'}{r.qty > 1 ? ` · ×${r.qty}` : ''}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function RobloxTabs({ account, skins, loading }: { account: Account; skins: Skin[]; loading: boolean }) {
  const [tab, setTab] = useState<Tab>('profile');
  const { limiteds, inventory } = useMemo(() => {
    const l: Skin[] = [];
    const inv: Skin[] = [];
    for (const s of skins) {
      if (isGameItem(s)) continue;
      (isLimited(s) ? l : inv).push(s);
    }
    return { limiteds: l, inventory: inv };
  }, [skins]);

  const avatar = robloxAvatar(account);
  const username = findValue(account, /^(username|name|login|displayname|robloxusername)$/);
  const created = findValue(account, /(created|registered|joindate|accountcreated)/);
  const profile: [string, string | null][] = [
    ['Usuário', typeof username === 'string' ? username : null],
    ['Criada em', fmtDate(created)],
    ['Amigos', num(findValue(account, /^(friends|friendscount|amigos)$/))?.toLocaleString('pt-BR') ?? null],
    ['Seguidores', num(findValue(account, /^(followers|followerscount|seguidores)$/))?.toLocaleString('pt-BR') ?? null],
    ['Seguindo', num(findValue(account, /^(following|followingcount|seguindo)$/))?.toLocaleString('pt-BR') ?? null],
  ];
  const rows = profile.filter(([, v]) => v);

  const tabs: [Tab, string, number | null][] = [
    ['profile', 'Perfil', null],
    ['inventory', 'Inventário', inventory.length],
    ['limiteds', 'Limiteds', limiteds.length],
    ['gamepasses', 'Gamepasses', null],
  ];

  return (
    <section className="rounded-card border border-line bg-card" aria-label="Detalhes da conta Roblox">
      <div role="tablist" aria-label="Seções da conta" className="flex gap-1 overflow-x-auto border-b border-line px-3">
        {tabs.map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition ${tab === id ? 'border-brand text-white' : 'border-transparent text-zinc-500 hover:text-zinc-200'}`}>
            {label}{n !== null && !loading ? <span className="ml-1.5 text-xs text-muted">{n.toLocaleString('pt-BR')}</span> : null}
          </button>
        ))}
      </div>
      <div className="p-4 sm:p-5">
        {tab === 'profile' && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
              <div className="flex h-56 items-center justify-center overflow-hidden rounded-xl border border-line bg-[#0E1014]">
                <SafeImage src={avatar} className="h-[90%] w-auto max-w-full object-contain" loading="eager" fallback={<ImagePlaceholder />} />
              </div>
              {rows.length ? (
                <dl className="grid content-start gap-2 sm:grid-cols-2">
                  {rows.map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-line bg-bg px-3 py-2">
                      <dt className="text-[11px] text-muted">{k}</dt>
                      <dd className="truncate text-sm font-semibold text-white">{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-sm text-muted">O fornecedor não enviou dados de perfil desta conta além dos mostrados acima.</p>
              )}
            </div>
            <RobloxCheckLinks account={account} />
          </div>
        )}
        {tab === 'inventory' && (loading ? <p className="text-sm text-muted">Carregando inventário…</p> : <InventoryGrid skins={inventory} game="roblox" />)}
        {tab === 'limiteds' && (loading ? <p className="text-sm text-muted">Carregando…</p> : <Limiteds items={limiteds} />)}
        {tab === 'gamepasses' && (loading ? <p className="text-sm text-muted">Carregando…</p> : <RobloxInvestments account={account} skins={skins} />)}
      </div>
    </section>
  );
}
