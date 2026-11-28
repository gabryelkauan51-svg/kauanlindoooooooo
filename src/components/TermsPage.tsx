import type { ReactNode } from 'react';
import { DISCORD_URL, TERMS_VERSION } from '../lib/config';

/*
 * Texto-base dos Termos de Compra enviado pelo dono da loja.
 * Atenção: precisa de revisão jurídica (CDC e regras das plataformas) antes da publicação.
 * Ao mudar o texto, troque TERMS_VERSION em lib/config.ts — a versão fica gravada em cada pedido.
 */

function Card({ title, icon, tone = 'default', children }: { title: string; icon: ReactNode; tone?: 'default' | 'danger' | 'warn'; children: ReactNode }) {
  const box = tone === 'danger' ? 'border-red-500/30 bg-red-500/[0.06]' : 'border-line bg-card';
  const ic = tone === 'danger' ? 'bg-red-500/15 text-red-300' : tone === 'warn' ? 'bg-amber-400/15 text-amber-300' : 'bg-field text-zinc-300';
  return (
    <section className={`rounded-card border p-5 sm:p-6 ${box}`}>
      <h2 className="mb-3 flex items-center gap-3 text-base font-bold">
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${ic}`} aria-hidden="true">{icon}</span>
        {title}
      </h2>
      <div className="space-y-3 text-sm leading-relaxed text-zinc-300">{children}</div>
    </section>
  );
}

const List = ({ items }: { items: string[] }) => (
  <ul className="list-disc space-y-1.5 pl-5 marker:text-zinc-600">{items.map((t) => <li key={t}>{t}</li>)}</ul>
);

const svg = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const IconRefund = <svg {...svg}><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" /></svg>;
const IconInfo = <svg {...svg}><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v4h1" /></svg>;
const IconGame = <svg {...svg}><rect x="2" y="7" width="20" height="11" rx="4" /><path d="M7 11v3M5.5 12.5h3M16 12h.01M18 14h.01" /></svg>;
const IconCal = <svg {...svg}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
const IconRec = <svg {...svg}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.5" fill="currentColor" /></svg>;

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-[860px] px-4 pb-16 pt-10">
      <div className="text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-card text-brand-light" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" /><path d="M9 12l2 2 4-4" strokeLinecap="round" /></svg>
        </span>
        <h1 className="mt-4 text-3xl font-bold">Termos de compra</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
          Ao realizar uma compra, você declara que leu e compreendeu as condições abaixo, preservados os direitos assegurados pela legislação aplicável.
        </p>
        <p className="mt-2 text-xs text-zinc-600">Versão {TERMS_VERSION.split('-').reverse().join('/')}</p>
      </div>

      <div className="mt-8 space-y-4">
        <Card title="Política de Reembolso e Troca" icon={IconRefund} tone="danger">
          <p>Em casos de problemas técnicos de acesso, a loja prioriza a solução do problema ou, quando adequado, a substituição por outra conta de mesmo valor.</p>
          <p>Recomendamos apresentar uma gravação desde o momento da compra até a tentativa de login, comprovando o problema encontrado.</p>
          <p>A gravação é uma evidência importante para facilitar a análise, mas sua ausência não elimina automaticamente direitos legais ou outras formas de comprovação.</p>
          <p>Reembolsos, trocas e cancelamentos serão tratados conforme a legislação aplicável e as circunstâncias do pedido.</p>
        </Card>

        <Card title="Informações Gerais" icon={IconInfo} tone="warn">
          <List items={[
            'As contas podem conter dados antigos e histórico anterior à disponibilização na loja.',
            'Existem contas inativas e contas utilizadas recentemente. Consulte antes da compra.',
            'Existe risco de recuperação, bloqueio ou restrição, variável conforme a conta.',
            'Ocorrências de recuperação, bloqueio ou banimento serão analisadas conforme suas causas, condições anunciadas e direitos aplicáveis.',
            'Após receber, proteja e atualize os dados de acesso quando permitido.',
            'A transferência e comercialização de contas pode ser restringida pelos termos das respectivas plataformas.',
          ]} />
        </Card>

        <Card title="Fortnite" icon={IconGame}>
          <p>A Epic Games pode limitar a troca de e-mail durante determinado período. Algumas contas não permitem a troca imediata.</p>
          <p>Quando a conta é anunciada como Full Acesso, o anúncio informa o acesso ao e-mail, a possibilidade de troca de senha, a possibilidade de vincular dados e as restrições existentes. Confira essas condições antes da compra.</p>
          <p>A loja não garante ausência de banimentos ou bloqueios futuros.</p>
        </Card>

        <Card title="VALORANT" icon={IconGame}>
          <p>Após receber:</p>
          <ol className="list-decimal space-y-1.5 pl-5 marker:text-zinc-500">
            <li>Acesse <a href="https://www.riotgames.com/pt-br" target="_blank" rel="noopener noreferrer" className="text-brand-light underline-offset-2 hover:underline">riotgames.com/pt-br</a>.</li>
            <li>Consulte as configurações disponíveis.</li>
            <li>Atualize os dados de segurança quando permitido.</li>
          </ol>
          <p>Algumas contas podem conter telefone vinculado. Consulte antes da compra.</p>
          <List items={[
            'Brasileiras: geralmente possuem melhor latência para jogadores no Brasil.',
            'Outras regiões: podem possuir latência, inventários e preços diferentes.',
          ]} />
          <p>A troca de região pode possuir restrições. A troca imediata de e-mail só é garantida quando confirmada no anúncio.</p>
        </Card>

        <Card title="Clash Royale" icon={IconGame}>
          <p>A Supercell pode limitar a troca de e-mail em determinadas contas. O anúncio informa os acessos incluídos, possíveis restrições, a possibilidade de telefone vinculado e as condições de transferência.</p>
          <p>Uma conta só é anunciada como Full Acesso quando os acessos entregues correspondem à descrição.</p>
        </Card>

        <Card title="Roblox" icon={IconGame}>
          <List items={[
            'Contas sem e-mail: anunciadas sem e-mail vinculado.',
            'Contas com e-mail: o anúncio informa se o acesso ao e-mail está incluído.',
          ]} />
          <p>Consulte a região e as características antes da compra. Após receber, proteja os dados de acesso quando permitido.</p>
        </Card>

        <Card title="Dados e Datas das Contas" icon={IconCal}>
          <List items={[
            'As informações de último login e demais estatísticas correspondem ao momento de coleta ou cadastro.',
            'Essas informações podem estar desatualizadas.',
            'Antes de comprar, consulte o perfil e inventário públicos pelos links disponíveis.',
            'Verifique se a conta possui Korblox ou outros itens anunciados.',
            'Divergências de datas ou estatísticas variáveis deverão ser analisadas conforme a natureza da informação.',
            'A ausência de itens anunciados ou outras divergências materiais deverá ser tratada adequadamente.',
          ]} />
        </Card>

        <Card title="Importante: Grave sua compra!" icon={IconRec} tone="danger">
          <p>É importante gravar desde o momento da compra até a tentativa de login. A gravação poderá facilitar a análise de problemas técnicos e solicitações de suporte.</p>
          <p>Proteja senhas e informações pessoais ao compartilhar evidências.</p>
          <p>Ao comprar, o cliente declara que leu as condições apresentadas, preservados os direitos legais aplicáveis.</p>
        </Card>

        <div className="flex flex-col items-center justify-between gap-3 rounded-card border border-line bg-card p-5 text-center sm:flex-row sm:text-left">
          <p className="text-sm text-zinc-300">Ficou com dúvida ou teve algum problema com o pedido? Fale com a equipe.</p>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-dark">
            Suporte no Discord
          </a>
        </div>
      </div>
    </main>
  );
}
