import Modal from './Modal';
import { DISCORD_TICKET_URL } from '../lib/config';

/** "Seja revendedor": explica o programa e abre um ticket no Discord oficial da loja. */
export default function ResellerModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose} label="Seja revendedor">
      <div className="p-6">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand/15 text-brand-light" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h18l-2 11H5L3 7z" /><path d="M8 7V5a4 4 0 0 1 8 0v2" /></svg>
        </span>
        <h2 className="mt-4 text-xl font-bold">Seja revendedor</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Quer se tornar um revendedor da Kauan Store? Abra um ticket em nosso Discord para receber informações e orientações.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <a href={DISCORD_TICKET_URL} target="_blank" rel="noopener noreferrer" className="flex-1 rounded-xl bg-brand px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-brand-dark">
            Abrir ticket no Discord
          </a>
          <button type="button" onClick={onClose} className="rounded-xl border border-line px-5 py-3 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white">
            Agora não
          </button>
        </div>
      </div>
    </Modal>
  );
}
