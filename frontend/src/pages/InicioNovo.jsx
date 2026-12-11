// ============================================================
// pages/InicioNovo.jsx — Tela inicial do Boxer Operações
// ============================================================
// No topo, o desempenho de quem está logado (cada um vê o seu; o admin escolhe a pessoa)
// e um bloco por tela. Tela não liberada para o colaborador aparece apagada, com cadeado.
// Favoritas ficam guardadas neste navegador (por usuário).
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wrench, ShoppingBag, ShieldCheck, Kanban, Boxes, ClipboardList, History, LayoutDashboard, PackageOpen, Warehouse,
  Truck, BarChart3, ShoppingCart, Puzzle, Database, Video, Plus, Lock, Star,
  ArrowRightLeft, CheckCheck, ThumbsUp, FileCheck2, Timer,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTelas } from '../utils/nomesTelas';
import { veTela } from '../utils/telas';
import api from '../services/api';
import { Search, X, LayoutTemplate, Radar, Users, Fuel, FileText, UserCog, Settings } from 'lucide-react';
import { construtorService } from '../services/api';
import { ExternalLink, Gauge, ListChecks, RefreshCcw, PackageCheck, ScanLine, Smartphone, CarFront, CalendarDays, Route, ClipboardCheck, Calculator } from 'lucide-react';
import { useNotificacoes } from '../utils/notificacoes';
import { Sparkles } from 'lucide-react';
import { ICONES_MODULO, semAcento, SISTEMA, GRUPOS, CORES_MODULO, CORES_QUADROS, useSidebarNova, montarModulos, usePermissoesWms } from '../utils/menuSistema';

const AZUL = 'var(--c-destaque)';

const fmt = (v) => (v == null ? '—' : Number(v).toLocaleString('pt-BR'));
const saudacao = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };

function Variacao({ atual, antes, sufixo = '', menorMelhor = false, texto }) {
  if (atual == null || antes == null) return <p className="text-[11px] text-[var(--c-suave)] mt-0.5">&nbsp;</p>;
  const dif = atual - antes;
  if (!dif) return <p className="text-[11px] text-[var(--c-suave)] mt-0.5">igual ao anterior</p>;
  const bom = menorMelhor ? dif < 0 : dif > 0;
  return (
    <p className={`text-[11px] mt-0.5 ${bom ? 'text-emerald-400' : 'text-red-400'}`}>
      {dif > 0 ? '▲' : '▼'} {texto ? texto(Math.abs(dif)) : `${fmt(Math.abs(Math.round(dif * 10) / 10))}${sufixo}`}
    </p>
  );
}

function CardProd({ icon: Icon, titulo, valor, children }) {
  return (
    <div className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 min-w-0">
      <div className="flex items-center gap-2 text-xs text-[var(--c-suave)]">
        <span className="w-7 h-7 rounded-lg bg-[var(--c-borda)] flex items-center justify-center shrink-0"><Icon size={15} className="text-[var(--c-texto)]" /></span>
        <span className="leading-tight line-clamp-2 sm:line-clamp-none sm:truncate">{titulo}</span>
      </div>
      <p className="text-2xl sm:text-3xl font-extrabold text-[var(--c-texto)] mt-2">{valor}</p>
      {children}
    </div>
  );
}

export default function InicioNovo() {
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const { nomes, quadros } = useTelas();
  const admin = veTela(usuario, 'telas'); // "Criar tela": quem tem a tela Telas liberada
  const [dados, setDados] = useState(null);
  // Construtor de telas (beta): o servidor diz se este usuário vê (antes de ligar, só o dono)
  const [construtor, setConstrutor] = useState(false);
  useEffect(() => { construtorService.status().then(r => setConstrutor(!!r.data?.pode)).catch(() => {}); }, []);
  const [aba, setAba] = useState('telas');
  const [buscaTela, setBuscaTela] = useState('');
  const chaveFav = `boxer_favoritas_${usuario?.id || ''}`;
  const [favoritas, setFavoritas] = useState(() => { try { return JSON.parse(localStorage.getItem(chaveFav) || '[]'); } catch { return []; } });
  function alternarFavorita(chave) {
    setFavoritas(f => {
      const n = f.includes(chave) ? f.filter(x => x !== chave) : [...f, chave];
      try { localStorage.setItem(chaveFav, JSON.stringify(n)); } catch { /* sem storage */ }
      return n;
    });
  }

  // Admin: de quem ver o desempenho (vazio = o próprio)
  const [verDe, setVerDe] = useState('');
  useEffect(() => {
    const ler = () => api.get('/inicio/resumo', { timeout: 30000, params: verDe ? { usuario: verDe } : {} }).then(r => setDados(r.data)).catch(() => {});
    ler();
    const t = setInterval(() => { if (!document.hidden) ler(); }, 120000);
    return () => clearInterval(t);
  }, [verDe]);

  const blocos = useMemo(() => SISTEMA.flatMap(t => (t.quadros
    ? (quadros || []).filter(q => q.ativo !== false).map((q, i) => ({ grupo: t.grupo, chave: `quadro_${q.id}`, rota: `/quadro/${q.id}`, nome: q.nome, icon: Kanban, cor: CORES_QUADROS[i % CORES_QUADROS.length], conta: true }))
    : [{ ...t, nome: nomes?.[t.chave] || t.nome }]))
    .map(t => ({ ...t, liberada: veTela(usuario, t.chave) })),
  [quadros, nomes, usuario]);
  // Armazém (WMS) e Frotas: abrem dentro do Operações (/wms, /frotas)
  const permsWms = usePermissoesWms();
  const modulos = useMemo(() => montarModulos(usuario, permsWms), [usuario, permsWms]);
  const grupos = [...GRUPOS.map(g => ({ ...g, itens: blocos.filter(b => b.grupo === g.chave) })), ...modulos];
  const todos = grupos.flatMap(g => g.itens);
  const abrir = (b) => { if (!b.liberada) return; navigate(b.rota); };

  const p = dados?.produtividade || {};
  const pessoas = Array.isArray(dados?.pessoas) ? dados.pessoas : null;
  const outraPessoa = verDe && pessoas ? pessoas.find(x => String(x.id) === String(verDe)) : null;
  const primeiroNome = String(usuario?.nome || '').split(' ')[0];
  const sidebarNova = useSidebarNova();
  const { destaques, notificacoes } = useNotificacoes();

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto">
      <div>
        <div className="flex flex-wrap items-end gap-3">
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--c-texto)]">
            {saudacao()}, {primeiroNome} <span className="font-normal text-[var(--c-suave)]">· {outraPessoa ? `desempenho de ${outraPessoa.nome}` : 'seu desempenho'}</span>
          </h1>
          {pessoas && (
            <select value={verDe} onChange={e => setVerDe(e.target.value)} aria-label="Ver o desempenho de"
              className="ml-auto text-xs rounded-lg border border-[var(--c-borda)] bg-[var(--c-superficie)] text-[var(--c-texto)] px-2 py-1.5">
              <option value="">Meu desempenho</option>
              {pessoas.filter(x => String(x.id) !== String(usuario?.id)).map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* Telas novas em destaque (7 dias desde o lançamento) */}
      {destaques.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {destaques.map(d => (
            <div key={d.id} className="rounded-2xl border border-[#85B7EB] bg-[var(--c-superficie)] p-4 flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#E6ECF8] text-[#042f8e] flex items-center justify-center shrink-0"><Sparkles size={20} /></span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-[var(--c-texto)]">Novo: {d.titulo} <span className="ml-1 align-middle bg-amber-400 text-[#412402] text-[10px] font-bold rounded-full px-1.5 py-px">Novo</span></p>
                <p className="text-xs text-[var(--c-suave)] truncate">{notificacoes.find(n => n.id === d.id)?.texto || 'Tela nova no sistema'}</p>
              </div>
              {d.link && <button onClick={() => navigate(d.link)} className="px-4 py-2 rounded-xl bg-[#042f8e] text-white text-xs font-semibold hover:bg-[#0a3fb0] shrink-0">Abrir</button>}
            </div>
          ))}
        </div>
      )}

      {/* Desempenho de quem está logado (o que a pessoa fez nas telas) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <CardProd icon={ArrowRightLeft} titulo="Cards movidos hoje" valor={fmt(p.movidos_hoje)}>
          <Variacao atual={p.movidos_hoje} antes={p.movidos_ontem} texto={(d) => `${fmt(d)} vs ontem`} />
        </CardProd>
        <CardProd icon={CheckCheck} titulo="Concluídos na semana" valor={fmt(p.concluidos_semana)}>
          <Variacao atual={p.concluidos_semana} antes={p.concluidos_anterior} texto={(d) => `${fmt(d)} vs semana anterior`} />
        </CardProd>
        <CardProd icon={ThumbsUp} titulo="Cards preenchidos hoje" valor={fmt(p.campos_hoje)}>
          <Variacao atual={p.campos_hoje} antes={p.campos_ontem} texto={(d) => `${fmt(d)} vs ontem`} />
        </CardProd>
        <CardProd icon={FileCheck2} titulo="Liberados p/ faturamento (mês)" valor={fmt(p.faturamento_mes)}>
          <p className="text-[11px] text-[var(--c-suave)] mt-0.5">{p.faturamento_mes != null ? `Orçamento ${fmt(p.faturamento_orcamento)} · outras telas ${fmt(p.faturamento_mes - (p.faturamento_orcamento || 0))}` : '\u00a0'}</p>
        </CardProd>
        <CardProd icon={Timer} titulo="Média de cards movidos/dia" valor={p.media_dia != null ? String(p.media_dia).replace('.', ',') : '—'}>
          <Variacao atual={p.media_dia} antes={p.media_dia_anterior}
            texto={(d) => `${String(Math.round(d * 10) / 10).replace('.', ',')} vs 30 dias antes`} />
        </CardProd>
      </div>

      {/* Telas - com a sidebar nova (computador) os cards saem do centro; no celular continuam */}
      {/* Com a sidebar nova (computador e celular) as telas ficam no menu; o Início mostra só o desempenho */}
      <div className={sidebarNova ? 'hidden' : undefined}>
        <div className="flex items-end gap-6 border-b border-[var(--c-borda)] mb-4">
          {[['telas', 'Telas'], ['favoritas', 'Favoritas']].map(([k, t]) => (
            <button key={k} onClick={() => setAba(k)}
              className={`pb-2.5 text-sm -mb-px border-b-2 ${aba === k ? 'border-[var(--c-texto)] text-[var(--c-texto)] font-medium' : 'border-transparent text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>{t}</button>
          ))}
          <div className="ml-auto relative w-44 sm:w-64 -mt-1 mb-1.5">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)] pointer-events-none" />
            <input value={buscaTela} onChange={e => setBuscaTela(e.target.value)} placeholder="Buscar tela…" aria-label="Buscar tela"
              className="w-full pl-8 pr-7 py-1.5 rounded-full text-sm bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] placeholder:text-[var(--c-suave)] focus:outline-none focus:border-[var(--c-destaque)]" />
            {buscaTela && <button onClick={() => setBuscaTela('')} aria-label="Limpar busca" className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={13} /></button>}
          </div>
        </div>
        {buscaTela.trim() && !todos.some(b => semAcento(`${b.nome} ${b.desc || ''}`).includes(semAcento(buscaTela.trim()))) && !grupos.some(g => semAcento(g.nome).includes(semAcento(buscaTela.trim()))) && (
          <p className="text-sm text-[var(--c-suave)] py-8 text-center">Nenhuma tela encontrada para "{buscaTela.trim()}".</p>
        )}
        {!buscaTela.trim() && aba === 'favoritas' && !todos.some(b => favoritas.includes(b.chave)) && (
          <p className="text-sm text-[var(--c-suave)] py-8 text-center">Nenhuma favorita ainda. Clique na estrela de uma tela para fixar aqui.</p>
        )}
        <div className="space-y-6">
          {grupos.map((g, gi) => {
            const termo = semAcento(buscaTela.trim());
            const itens = (aba === 'favoritas' ? g.itens.filter(b => favoritas.includes(b.chave)) : g.itens)
              .filter(b => !termo || semAcento(`${b.nome} ${b.desc || ''} ${g.nome}`).includes(termo));
            if (!itens.length) return null;
            return (
              <section key={g.chave}>
                {grupos.length > 1 && (
                  <div className="flex items-center gap-2 mb-3 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ background: AZUL }} />
                    <h2 className="text-sm font-bold text-[var(--c-texto)] shrink-0">{g.nome}</h2>
                    <span className="text-xs text-[var(--c-suave)] truncate">{g.resumo}</span>
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4">
                  {itens.map(b => {
                    const Icon = b.icon;
                    const fav = favoritas.includes(b.chave);
                    const qtd = b.conta ? dados?.telas?.[b.chave] : undefined;
                    return (
                      <div key={b.chave} role="button" tabIndex={b.liberada ? 0 : -1}
                        onClick={() => abrir(b)}
                        onKeyDown={e => { if (e.key === 'Enter') abrir(b); }}
                        title={!b.liberada ? 'Você não tem acesso a esta tela' : `Abrir ${b.nome}`}
                        className={`group relative h-36 rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 flex flex-col transition-colors ${b.liberada ? 'cursor-pointer hover:border-[var(--c-destaque)] hover:shadow-sm' : 'cursor-not-allowed opacity-50 grayscale'}`}>
                        <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: b.liberada ? AZUL : '#4b5563' }}>
                          <Icon size={20} strokeWidth={1.75} className="text-white" />
                        </span>
                        {b.liberada && (
                          <button onClick={e => { e.stopPropagation(); alternarFavorita(b.chave); }} aria-label={fav ? 'Tirar das favoritas' : 'Favoritar'}
                            className={`absolute top-3 right-3 p-1 rounded-lg ${fav ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'}`}>
                            <Star size={16} className={fav ? 'text-amber-400 fill-amber-400' : 'text-[var(--c-suave)]'} />
                          </button>
                        )}
                        <span className="mt-auto flex items-center gap-1.5 text-sm font-semibold text-[var(--c-texto)] leading-tight">
                          <span className="line-clamp-2">{b.nome}</span>
                        </span>
                        <span className="text-[11px] text-[var(--c-suave)] mt-1 truncate">
                          {!b.liberada ? 'Sem acesso' : b.conta ? (qtd != null ? `${fmt(qtd)} card${qtd === 1 ? '' : 's'}` : '…') : b.desc}
                        </span>
                        {!b.liberada && (
                          <span className="absolute bottom-3 right-3 w-7 h-7 rounded-full bg-[var(--c-borda)] flex items-center justify-center"><Lock size={13} className="text-[var(--c-texto)]" /></span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
