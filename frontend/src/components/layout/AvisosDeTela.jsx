// ============================================================
// components/layout/AvisosDeTela.jsx — Boas-vindas de tela nova e aviso de mudança na tela aberta
// ============================================================
// Tela nova (novidade 'tela_nova' não lida desta tela): janela de boas-vindas. Com "Não mostrar de
// novo" marcado, fica lida e não volta. Mudança (novidade comum não lida desta tela): aviso pequeno no
// canto com o que mudou e como usar; some ao fechar (fica lida).
// ============================================================
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sparkles, X, CheckCircle2 } from 'lucide-react';
import { useNotificacoes, marcarLidas, rotaDaTelaModulo } from '../../utils/notificacoes';
import { telaDaRota } from '../../utils/telas';

export default function AvisosDeTela() {
  const { pathname } = useLocation();
  const tela = telaDaRota(pathname);
  const { notificacoes } = useNotificacoes();
  const [naoMostrar, setNaoMostrar] = useState(true);
  const [fechadas, setFechadas] = useState(() => new Set());
  // Tela aberta: chave do sistema ou, no WMS/Frotas, a rota da tela do módulo
  const ehDaTela = (n) => n.tela === tela || (() => { const r = rotaDaTelaModulo(n.tela); return !!r && (pathname === r || (r !== '/wms' && r !== '/frotas' && pathname.startsWith(`${r}/`))); })();
  const daTela = notificacoes.filter(n => n.novidade && n.tela && ehDaTela(n) && !n.lida && !fechadas.has(n.id));
  if (!daTela.length) return null;
  const boasVindas = daTela.find(n => n.tipo === 'tela_nova');
  const mudancas = daTela.filter(n => n.tipo !== 'tela_nova');
  const fechar = (n, lida = true) => { setFechadas(s => new Set(s).add(n.id)); if (lida) marcarLidas([n.id]); };

  if (boasVindas) {
    const itens = Array.isArray(boasVindas.itens) ? boasVindas.itens : [];
    return (
      <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[var(--c-superficie)] border border-[var(--c-borda)] shadow-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-[#042f8e] text-white flex items-center justify-center"><Sparkles size={22} /></span>
            <h2 className="text-lg font-bold text-[var(--c-texto)]">Bem-vindo à {boasVindas.titulo}</h2>
          </div>
          {boasVindas.texto && <p className="text-sm text-[var(--c-texto)] leading-relaxed">{boasVindas.texto}</p>}
          {itens.length > 0 && (
            <ul className="space-y-2">
              {itens.map((t, i) => (
                <li key={i} className="flex gap-2 text-sm text-[var(--c-texto)]"><CheckCircle2 size={17} className="shrink-0 text-[#042f8e] dark:text-sky-400 mt-0.5" /> {t}</li>
              ))}
            </ul>
          )}
          {boasVindas.como_usar && <p className="text-xs text-[var(--c-suave)]"><b className="text-[var(--c-texto)]">Como usar:</b> {boasVindas.como_usar}</p>}
          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-[var(--c-suave)] cursor-pointer">
              <input type="checkbox" checked={naoMostrar} onChange={e => setNaoMostrar(e.target.checked)} /> Não mostrar de novo
            </label>
            <button onClick={() => fechar(boasVindas, naoMostrar)} className="px-5 py-2 rounded-xl bg-[#042f8e] text-white text-sm font-semibold hover:bg-[#0a3fb0]">Começar</button>
          </div>
        </div>
      </div>
    );
  }
  if (!mudancas.length) return null;
  const n = mudancas[0];
  return (
    <div className="fixed z-[65] bottom-4 right-4 left-4 sm:left-auto sm:w-[360px] rounded-2xl border border-amber-500/40 bg-[var(--c-superficie)] shadow-2xl p-4">
      <div className="flex items-start gap-3">
        <span className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0"><Sparkles size={16} /></span>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold text-amber-600">Novo nesta tela{mudancas.length > 1 ? ` (1 de ${mudancas.length})` : ''}</p>
          <p className="text-sm font-bold text-[var(--c-texto)] leading-tight">{n.titulo}</p>
          {n.texto && <p className="text-xs text-[var(--c-suave)] mt-1">{n.texto}</p>}
          {n.como_usar && <p className="text-xs mt-1.5"><b className="text-[var(--c-texto)]">Como usar:</b> <span className="text-[var(--c-suave)]">{n.como_usar}</span></p>}
        </div>
        <button onClick={() => fechar(n)} aria-label="Entendi" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={16} /></button>
      </div>
      <div className="flex justify-end mt-2"><button onClick={() => fechar(n)} className="text-xs font-semibold text-[var(--c-destaque)] hover:underline">Entendi</button></div>
    </div>
  );
}
