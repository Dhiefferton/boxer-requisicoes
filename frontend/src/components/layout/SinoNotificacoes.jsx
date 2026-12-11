// ============================================================
// components/layout/SinoNotificacoes.jsx — Sino com novidades do sistema e avisos pessoais
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Sparkles, CheckSquare, CalendarDays, X, CheckCheck } from 'lucide-react';
import { useNotificacoes, marcarLidas } from '../../utils/notificacoes';

const quando = (d) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return new Date(d).toLocaleDateString('pt-BR');
};
const icone = (n) => (n.tipo === 'tarefa' ? CheckSquare : n.tipo === 'compromisso' ? CalendarDays : Sparkles);

/** Botão do sino. variante: 'sidebar' (linha do menu escuro), 'escuro' (barra do celular) ou 'claro' (barra do topo). */
export default function SinoNotificacoes({ variante = 'claro', recolhida = false, aoAbrirLink }) {
  const { notificacoes, naoLidas } = useNotificacoes();
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState('todas');
  const caixa = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    if (!aberto) return undefined;
    const f = (e) => { if (caixa.current && !caixa.current.contains(e.target)) setAberto(false); };
    const k = (e) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', f);
    window.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', f); window.removeEventListener('keydown', k); };
  }, [aberto]);

  const lista = notificacoes.filter(n => aba === 'todas' || (aba === 'novidades' ? n.novidade : !n.novidade));
  function abrir(n) {
    marcarLidas([n.id]);
    setAberto(false);
    if (n.link) { navigate(n.link); aoAbrirLink?.(); }
  }
  const contador = naoLidas > 0 && (
    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{naoLidas > 9 ? '9+' : naoLidas}</span>
  );

  const botao = variante === 'sidebar' ? (
    <div role="button" tabIndex={0} onClick={() => setAberto(a => !a)} onKeyDown={e => { if (e.key === 'Enter') setAberto(a => !a); }}
      title={recolhida ? 'Novidades e avisos' : undefined}
      className={`group relative flex items-center gap-2.5 rounded-lg text-[13.5px] transition-colors cursor-pointer text-white/70 hover:bg-white/[0.07] hover:text-white ${recolhida ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2'}`}>
      <Bell size={recolhida ? 18 : 16} className="shrink-0" />
      {!recolhida && <span className="flex-1">Novidades</span>}
      {recolhida ? naoLidas > 0 && <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-red-500" /> : contador}
    </div>
  ) : (
    <button onClick={() => setAberto(a => !a)} aria-label="Novidades e avisos"
      className={`relative p-2.5 rounded-lg ${variante === 'escuro' ? 'text-white/80 hover:text-white hover:bg-white/[0.08]' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)] hover:bg-[var(--c-borda)]'}`}>
      <Bell size={20} />
      {naoLidas > 0 && <span className="absolute top-1 right-1">{contador}</span>}
    </button>
  );

  return (
    <div ref={caixa} className={variante === 'sidebar' ? 'relative' : 'relative shrink-0'}>
      {botao}
      {aberto && (
        <div className={`z-[60] w-[min(92vw,380px)] max-h-[70vh] flex flex-col rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] text-[var(--c-texto)] shadow-2xl
          ${variante === 'sidebar' ? 'fixed left-3 md:left-[calc(var(--sb,15rem)+0.5rem)] top-20' : 'absolute right-0 mt-2'}`}
          style={variante === 'sidebar' ? { '--sb': recolhida ? '4rem' : '15rem' } : undefined}>
          <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-[var(--c-borda)]">
            <p className="text-sm font-bold flex-1">Novidades e avisos</p>
            {naoLidas > 0 && (
              <button onClick={() => marcarLidas('todas')} className="flex items-center gap-1 text-[11px] text-[var(--c-suave)] hover:text-[var(--c-texto)]"><CheckCheck size={13} /> Marcar todas como lidas</button>
            )}
            <button onClick={() => setAberto(false)} aria-label="Fechar" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={16} /></button>
          </div>
          <div className="flex gap-1 px-3 py-2">
            {[['todas', 'Tudo'], ['avisos', 'Para mim'], ['novidades', 'Novidades do sistema']].map(([k, t]) => (
              <button key={k} onClick={() => setAba(k)}
                className={`px-2.5 py-1 rounded-full text-[11px] ${aba === k ? 'bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] font-semibold' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>{t}</button>
            ))}
          </div>
          <div className="overflow-y-auto px-2 pb-2 space-y-1">
            {!lista.length && <p className="text-xs text-[var(--c-suave)] text-center py-8">Nada por aqui.</p>}
            {lista.map(n => {
              const I = icone(n);
              return (
                <button key={n.id} onClick={() => abrir(n)}
                  className={`w-full text-left flex gap-3 rounded-xl px-3 py-2.5 hover:bg-[var(--c-borda)]/50 ${n.lida ? 'opacity-70' : 'bg-[var(--c-destaque)]/[0.06]'}`}>
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${n.novidade ? 'bg-amber-500/15 text-amber-600' : 'bg-[var(--c-destaque)]/15 text-[var(--c-destaque)]'}`}><I size={16} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="text-[13px] font-semibold leading-tight">{n.titulo}</span>
                      {!n.lida && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />}
                    </span>
                    {n.texto && <span className="block text-xs text-[var(--c-suave)] mt-0.5 line-clamp-3">{n.texto}</span>}
                    {n.como_usar && <span className="block text-xs mt-1"><b className="font-semibold">Como usar:</b> <span className="text-[var(--c-suave)]">{n.como_usar}</span></span>}
                    <span className="block text-[10px] text-[var(--c-suave)] mt-1">{quando(n.criado_em)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
