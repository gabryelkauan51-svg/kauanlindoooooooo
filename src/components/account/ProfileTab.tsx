import { useEffect, useRef, useState, type FormEvent } from 'react';
import Spinner from '../Spinner';
import { Toggle } from '../FilterSection';
import { providerLabel, useAuth } from '../../auth/AuthContext';
import { AVATAR_MAX_BYTES, getPrivacy, sniffImage, updateProfile, uploadAvatar, type ProfilePrivacy } from '../../lib/db';

const NAME_MAX = 50;
const DISCORD_MAX = 32;
const input = 'w-full rounded-lg border border-line bg-field px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-brand/60 focus:outline-none';

const DEFAULT_PRIVACY: ProfilePrivacy = { discord: null, rank_public: false, show_avatar: true, show_name: true, show_spent: true, show_discord: false };

/** Nome de usuário do Discord: letras minúsculas, números, ponto e sublinhado (2 a 32). */
const discordOk = (v: string) => v === '' || /^[a-z0-9._]{2,32}$/.test(v);

export default function ProfileTab() {
  const { user, profile, setProfile, signOut } = useAuth();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [discord, setDiscord] = useState('');
  const [privacy, setPrivacy] = useState<ProfilePrivacy>(DEFAULT_PRIVACY);
  const [privacyReady, setPrivacyReady] = useState<boolean | null>(null);
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar_url ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!profile) return;
    getPrivacy(profile.id).then((p) => {
      setPrivacyReady(p !== null);
      if (p) {
        setPrivacy(p);
        setDiscord(p.discord ?? '');
      }
    });
  }, [profile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (!user || !profile) return <p className="py-10 text-center text-sm text-muted">Carregando perfil…</p>;

  const pick = async (f: File | undefined) => {
    setMsg(null);
    if (!f) return;
    if (f.size > AVATAR_MAX_BYTES) return setMsg({ ok: false, text: 'A imagem passa de 5 MB.' });
    if (!(await sniffImage(f))) return setMsg({ ok: false, text: 'Use uma imagem JPG, PNG, GIF ou WebP.' });
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return setMsg({ ok: false, text: 'Digite um nome.' });
    if (clean.length > NAME_MAX) return setMsg({ ok: false, text: `O nome pode ter até ${NAME_MAX} caracteres.` });
    const dc = discord.trim().toLowerCase();
    if (!discordOk(dc)) return setMsg({ ok: false, text: 'Usuário do Discord inválido. Use letras minúsculas, números, ponto ou sublinhado.' });

    setBusy(true);
    setMsg(null);
    try {
      let url = avatar;
      if (file) url = await uploadAvatar(user.id, file);
      const base = { display_name: clean, avatar_url: url };
      const extra = privacyReady ? { discord: dc || null, rank_public: privacy.rank_public, show_avatar: privacy.show_avatar, show_name: privacy.show_name, show_spent: privacy.show_spent, show_discord: privacy.show_discord } : {};
      await updateProfile(profile.id, { ...base, ...extra });
      setProfile({ ...profile, display_name: clean, avatar_url: url });
      setAvatar(url);
      setFile(null);
      setPreview(null);
      setMsg({ ok: true, text: 'Alterações salvas.' });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message || 'Não foi possível salvar.' });
    } finally {
      setBusy(false);
    }
  };

  const shown = preview ?? avatar;
  const setP = (k: keyof ProfilePrivacy, v: boolean) => setPrivacy((p) => ({ ...p, [k]: v }));

  return (
    <form onSubmit={save} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="space-y-5 rounded-card border border-line bg-card p-5">
        <h2 className="text-base font-bold">Editar perfil</h2>

        <div className="flex flex-wrap items-center gap-4">
          {shown ? (
            <img src={shown} alt="Sua foto de perfil" referrerPolicy="no-referrer" className="h-20 w-20 rounded-full border border-line object-cover" />
          ) : (
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-brand/20 text-2xl font-bold text-brand-light">{(name || '?').charAt(0).toUpperCase()}</span>
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white">
                Trocar foto
              </button>
              {(shown || file) && (
                <button type="button" onClick={() => { setFile(null); setPreview(null); setAvatar(null); }} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-zinc-400 transition hover:border-zinc-500 hover:text-white">
                  Remover foto
                </button>
              )}
            </div>
            <p className="text-[11px] text-muted">JPG, PNG, GIF ou WebP, até 5 MB.</p>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="pname" className="text-xs font-medium text-muted">Nome</label>
            <span className={`text-[11px] tabular-nums ${name.length > NAME_MAX ? 'text-red-300' : 'text-zinc-600'}`}>{name.length}/{NAME_MAX}</span>
          </div>
          <input id="pname" value={name} onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))} maxLength={NAME_MAX} className={input} />
        </div>

        <div>
          <label htmlFor="pmail" className="mb-1.5 block text-xs font-medium text-muted">E-mail</label>
          <input id="pmail" value={profile.email ?? user.email ?? ''} readOnly className={`${input} cursor-default text-zinc-400`} />
          <p className="mt-1.5 text-[11px] text-muted">Conectado com {providerLabel(profile.provider)}.</p>
        </div>

        <div>
          <label htmlFor="pdc" className="mb-1.5 block text-xs font-medium text-muted">Discord</label>
          <input id="pdc" value={discord} disabled={privacyReady === false} onChange={(e) => setDiscord(e.target.value.toLowerCase().slice(0, DISCORD_MAX))} placeholder="seu.usuario" className={`${input} disabled:opacity-50`} />
          <p className="mt-1.5 text-[11px] text-muted">Opcional. Ajuda a equipe a te achar no suporte.</p>
        </div>
      </section>

      <div className="space-y-5">
        <section className="space-y-4 rounded-card border border-line bg-card p-5">
          <h2 className="text-base font-bold">Privacidade no Ranking</h2>
          {privacyReady === null ? (
            <p className="flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> Carregando…</p>
          ) : privacyReady === false ? (
            <p className="text-sm text-muted">As opções de privacidade aparecem quando a atualização do banco for aplicada.</p>
          ) : (
            <>
              <Toggle label="Aparecer no Ranking" hint="Desligado, você não aparece no Top 10." checked={privacy.rank_public} onChange={(v) => setP('rank_public', v)} />
              <div className={privacy.rank_public ? 'space-y-4' : 'pointer-events-none space-y-4 opacity-40'}>
                <Toggle label="Mostrar meu nome" hint="Desligado, aparece como Cliente anônimo." checked={privacy.show_name} onChange={(v) => setP('show_name', v)} />
                <Toggle label="Mostrar minha foto" checked={privacy.show_avatar} onChange={(v) => setP('show_avatar', v)} />
                <Toggle label="Mostrar valor gasto" checked={privacy.show_spent} onChange={(v) => setP('show_spent', v)} />
                <Toggle label="Mostrar meu Discord" checked={privacy.show_discord} onChange={(v) => setP('show_discord', v)} />
              </div>
            </>
          )}
        </section>

        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`rounded-lg border px-3 py-2 text-sm ${msg.ok ? 'border-mint/25 bg-mint/[0.06] text-mint' : 'border-red-500/30 bg-red-500/10 text-red-200'}`}>{msg.text}</p>}

        <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60">
          {busy && <Spinner className="h-4 w-4" />} {busy ? 'Salvando…' : 'Salvar Alterações'}
        </button>
        <button type="button" onClick={() => signOut()} className="w-full rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white">
          Sair da conta
        </button>
      </div>
    </form>
  );
}
