// ============================================================
// BarraHomologacao — faixa laranja da homologação (Sankhya) e botão para entrar/sair
// ============================================================
// Só aparece para quem o servidor libera (admin + módulo ligado na Vercel: usuario.homologacao).
// Na homologação tudo usa o banco de teste: nada vai para a produção nem para o Zen.
import { useState } from 'react';
import { FlaskConical, PlugZap, CheckCircle2, XCircle, X } from 'lucide-react';
import { emHomologacao, trocarAmbiente } from '../../lib/ambiente';
import api from '../../services/api';

// Teste de conexão com o Sankhya: autentica e só LÊ empresas e locais de estoque
function TesteSankhya() {
  const [rodando, setRodando] = useState(false);
  const [res, setRes] = useState(null);
  async function testar() {
    setRodando(true); setRes(null);
    try { const { data } = await api.get('/sankhya/testar'); setRes(data); }
    catch (e) { setRes({ ok: false, etapas: [{ nome: 'Chamada à API', ok: false, erro: e.response?.data?.erro || e.message }] }); }
    finally { setRodando(false); }
  }
  return (
    <>
      <button onClick={testar} disabled={rodando} className="px-2.5 py-1 rounded-lg border border-orange-500 text-orange-600 bg-[var(--c-superficie)] font-medium hover:bg-orange-500/10 inline-flex items-center gap-1.5 disabled:opacity-50">
        <PlugZap size={13} />{rodando ? 'Testando…' : 'Testar conexão Sankhya'}
      </button>
      {res && (
        <div className="w-full mt-2 rounded-lg border border-[var(--c-borda)] bg-[var(--c-superficie)] p-2.5 text-xs text-[var(--c-texto)] space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold">
            {res.ok ? <CheckCircle2 size={13} className="text-green-600" /> : <XCircle size={13} className="text-red-600" />}
            {res.configurado === false ? `Sankhya não configurado na Vercel (faltam: ${(res.faltam || []).join(', ')})` : res.ok ? 'Conectado ao Sankhya' : 'Falhou'}
            {res.base && <span className="font-normal text-[var(--c-suave)]">· {res.base}</span>}
            <button onClick={() => setRes(null)} className="ml-auto opacity-70 hover:opacity-100"><X size={12} /></button>
          </div>
          {(res.etapas || []).map((e, i) => (
            <div key={i}>
              <span className={e.ok ? 'text-green-600 font-medium' : 'text-red-600 font-medium'}>{e.ok ? '✓' : '✗'} {e.nome}</span>
              {e.ms != null && <span className="text-[var(--c-suave)]"> · {e.ms} ms</span>}
              {e.erro && <div className="text-red-600 break-words">{e.erro}</div>}
              {e.total_na_pagina != null && <span className="text-[var(--c-suave)]"> · {e.total_na_pagina} registro(s)</span>}
              {e.exemplo && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md border border-[var(--c-borda)] bg-[var(--c-fundo)] p-2 font-mono text-[11px] text-[var(--c-texto)]">{JSON.stringify(e.exemplo, null, 1)}</pre>}
              {e.resposta && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md border border-[var(--c-borda)] bg-[var(--c-fundo)] p-2 font-mono text-[11px] text-[var(--c-texto)]">{JSON.stringify(e.resposta, null, 1)}</pre>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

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
        <span data-texto-original className="flex-1 min-w-[200px]"><b className="tracking-wide">HOMOLOGAÇÃO (Sankhya)</b> — você está no banco de teste. Nada do que fizer aqui vai para a produção nem para o Zen.</span>
        <TesteSankhya />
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
