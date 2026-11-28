interface Props {
  /** Leva o cliente para a lista de produtos Steam logo abaixo. */
  onBrowse: () => void;
}

const Badge = ({ children }: { children: string }) => (
  <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-xs font-semibold text-zinc-300">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-pix" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
    {children}
  </li>
);

/** Seção da Steam: um único card que leva à lista de produtos. */
export default function SteamSection({ onBrowse }: Props) {
  return (
    <section aria-labelledby="steam-title" className="mb-8 space-y-4">
      <div>
        <h2 id="steam-title" className="font-display text-xl font-bold">Steam</h2>
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Vantagens">
          <Badge>Entrega automática</Badge>
          <Badge>Pix</Badge>
        </ul>
      </div>

      <article className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-base font-bold">Contas e produtos Steam</h3>
          <p className="mt-1 max-w-xl text-sm text-zinc-400">
            Contas com jogos na biblioteca, prontas para usar. Escolha pelo preço e pelos filtros e receba os dados no pedido.
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowse}
          className="shrink-0 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-light hover:text-bg"
        >
          Ver produtos
        </button>
      </article>
    </section>
  );
}
