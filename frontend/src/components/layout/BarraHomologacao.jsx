// ============================================================
// BarraHomologacao — faixa laranja da homologação (Sankhya) e botão para entrar/sair
// ============================================================
// Só aparece para quem o servidor libera (admin + módulo ligado na Vercel: usuario.homologacao).
// Na homologação tudo usa o banco de teste: nada vai para a produção nem para o Zen.
import { FlaskConical } from 'lucide-react';
import { emHomologacao, trocarAmbiente } from '../../lib/ambiente';

export default function BarraHomologacao({ usuario }) {
  const ativa = emHomologacao();
  if (!usuario?.homologacao) {
    if (ativa && usuario && usuario.homologacao === false) trocarAmbiente(false); // perdeu o acesso: volta
    return null;
  }
  if (ativa) {
    return (
      <div className="mb-3 rounded-xl px-3 py-2 border border-orange-500/50 bg-orange-500/15 text-orange-300 text-xs flex items-center gap-2 flex-wrap">
        <FlaskConical size={15} className="shrink-0" />
        <span className="flex-1 min-w-[200px]"><b className="tracking-wide">HOMOLOGAÇÃO (Sankhya)</b> — você está no banco de teste. Nada do que fizer aqui vai para a produção nem para o Zen.</span>
        <button onClick={() => trocarAmbiente(false)} className="px-2.5 py-1 rounded-lg bg-orange-500 text-white font-medium hover:bg-orange-600">Voltar para a produção</button>
      </div>
    );
  }
  return (
    <div className="mb-3 flex justify-end">
      <button onClick={() => trocarAmbiente(true)} className="text-[11px] px-2.5 py-1 rounded-lg border border-orange-500/40 text-orange-400 hover:bg-orange-500/10 inline-flex items-center gap-1.5">
        <FlaskConical size={13} />Entrar na homologação (Sankhya)
      </button>
    </div>
  );
}
