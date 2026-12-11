// ============================================================
// components/layout/SidebarBoxer.jsx — Sidebar nova (em teste, só o dono)
// ============================================================
// Estilo da sidebar do Boxer WMS, na cor da barra do Painel Logístico (#0f172a no tema
// claro, #080b12 no escuro), grupos que abrem e fecham, busca (Ctrl K),
// favoritas, usuário no rodapé e botão de recolher (só ícones).
// Computador: fixa à esquerda. Celular (10/12/2026): a MESMA sidebar abre como gaveta pelo botão ☰ da barra do topo.
// ============================================================
import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Search, Home, Star, ChevronDown, Truck, Boxes, Warehouse, CarFront, Settings, Plus, LayoutTemplate,
  Database, Sun, Moon, Lock, LogOut, PanelLeftClose, PanelLeftOpen, ShoppingCart, X, ExternalLink, ShieldCheck, CalendarCheck,
} from 'lucide-react';
import SinoNotificacoes from './SinoNotificacoes';
import { useNotificacoes, emDestaque } from '../../utils/notificacoes';
import { useAuth } from '../../context/AuthContext';
import { useTema } from '../../context/TemaContext';
import { veTela } from '../../utils/telas';
import api, { construtorService } from '../../services/api';
import { useGruposMenu, semAcento } from '../../utils/menuSistema';
import logoBoxer from '../../assets/logo-boxer.svg';

const ICONE_GRUPO = { logistica: Truck, almoxarifado: Boxes, wms: Warehouse, frotas: CarFront, sistema: Settings };
export const LARGURA_SIDEBAR = { aberta: 'md:pl-60', recolhida: 'md:pl-16' };

function lerJson(chave, padrao) { try { return JSON.parse(localStorage.getItem(chave) || 'null') ?? padrao; } catch { return padrao; } }
function gravar(chave, v) { try { localStorage.setItem(chave, JSON.stringify(v)); } catch { /* sem storage */ } }

export default function SidebarBoxer({ recolhida: recolhidaProp, onRecolher, onSair, carrinho, celular = false, aberta = false, onFechar }) {
  // Celular: gaveta sempre aberta por inteiro (nunca recolhida)
  const recolhida = celular ? false : recolhidaProp;
  const { usuario } = useAuth();
  const { tema, alternarTema } = useTema();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const grupos = useGruposMenu(usuario);
  const [construtor, setConstrutor] = useState(false);
  useEffect(() => { construtorService.status().then(r => setConstrutor(!!r.data?.pode)).catch(() => {}); }, []);

  // Grupo "Sistema": o que antes ficava na barra do topo
  const sistema = useMemo(() => ({
    chave: 'sistema', nome: 'Sistema',
    itens: [
      { chave: 'admin', rota: '/admin', nome: 'Admin', icon: ShieldCheck, liberada: veTela(usuario, 'admin') },
      { chave: 'integracoes', rota: '/integracoes', nome: 'Integrações', icon: Database, liberada: veTela(usuario, 'integracoes') },
      (construtor || veTela(usuario, 'telas')) && { chave: 'construtor', rota: '/construtor', nome: 'Construtor de telas', icon: LayoutTemplate, liberada: true },
    ].filter(Boolean),
  }), [usuario, construtor]);
  // 10/12/2026: telas sem acesso continuam na sidebar, apagadas e com cadeado (não abrem)
  const todosGrupos = useMemo(() => [...grupos, sistema].filter(g => g.itens.length), [grupos, sistema]);
  // Agenda Boxer: logo abaixo do Início, para todos (uso opcional); "Novo" enquanto estiver em destaque
  const { destaques } = useNotificacoes();
  const itemAgenda = { chave: 'agenda', rota: '/agenda', nome: 'Agenda Boxer', icon: CalendarCheck, liberada: veTela(usuario, 'agenda'), novo: emDestaque(destaques, 'agenda') };
  const todosItens = [itemAgenda, ...todosGrupos.flatMap(g => g.itens)];
  const itensLiberados = todosItens.filter(i => i.liberada);

  // Favoritas: a mesma lista da tela Início (por usuário, neste navegador)
  const chaveFav = `boxer_favoritas_${usuario?.id || ''}`;
  const [favoritas, setFavoritas] = useState(() => lerJson(chaveFav, []));
  useEffect(() => {
    const ler = () => setFavoritas(lerJson(chaveFav, []));
    window.addEventListener('storage', ler);
    window.addEventListener('boxer:favoritas', ler);
    return () => { window.removeEventListener('storage', ler); window.removeEventListener('boxer:favoritas', ler); };
  }, [chaveFav]);
  function alternarFavorita(chave) {
    const n = favoritas.includes(chave) ? favoritas.filter(x => x !== chave) : [...favoritas, chave];
    setFavoritas(n); gravar(chaveFav, n); window.dispatchEvent(new Event('boxer:favoritas'));
  }
  const itensFav = todosItens.filter(i => favoritas.includes(i.chave));

  // Grupos abertos (lembrado); abre sozinho o grupo da tela atual
  const ativo = (i) => i.rota && (pathname === i.rota || (!i.fim && pathname.startsWith(`${i.rota}/`)));
  const [abertos, setAbertos] = useState(() => lerJson('boxer_sidebar_grupos', { logistica: true }));
  useEffect(() => {
    const g = todosGrupos.find(gr => gr.itens.some(ativo));
    if (g && !abertos[g.chave]) setAbertos(a => { const n = { ...a, [g.chave]: true }; gravar('boxer_sidebar_grupos', n); return n; });
  }, [pathname, todosGrupos.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const alternarGrupo = (k) => setAbertos(a => { const n = { ...a, [k]: !a[k] }; gravar('boxer_sidebar_grupos', n); return n; });

  const abrir = (i) => { navigate(i.rota); if (celular) onFechar?.(); };

  // Busca (Ctrl K): telas + registros (cliente, CPF/CNPJ, NS, pedido, NF), igual à barra do topo
  const [buscando, setBuscando] = useState(false);
  useEffect(() => {
    if (celular) return undefined; // o atalho Ctrl K fica só com a sidebar do computador
    const f = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando(true); } };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  // Mesma cor da barra superior do Painel Logístico (29/11/2026): #0f172a no claro, #080b12 no escuro
  const fundo = tema === 'claro' ? '#0f172a' : '#080b12';
  const base = `group flex items-center gap-2.5 rounded-lg text-[13.5px] transition-colors ${recolhida ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2'}`;
  const corItem = (on) => (on ? 'bg-[rgba(79,110,247,0.2)] text-[#8fa3ff] font-semibold' : 'text-white/70 hover:bg-white/[0.07] hover:text-white');
  const iniciais = String(usuario?.nome || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();

  const Item = ({ i, sub }) => {
    const on = ativo(i);
    const fav = favoritas.includes(i.chave);
    if (!i.liberada) {
      return (
        <div className={`${base} text-white/35 cursor-not-allowed ${sub && !recolhida ? '!py-1.5 text-[13px]' : ''}`}
          title={recolhida ? `${i.nome} — sem acesso` : 'Você não tem acesso a esta tela. Peça a liberação ao administrador.'}>
          {(!sub || recolhida) && i.icon && <i.icon size={recolhida ? 18 : 16} className="shrink-0" />}
          {!recolhida && <span className="truncate flex-1">{i.nome}</span>}
          {!recolhida && <Lock size={12} className="shrink-0" />}
        </div>
      );
    }
    return (
      <div className={`${base} ${corItem(on)} cursor-pointer relative ${i.novo && !on ? 'ring-1 ring-amber-400/60 bg-white/[0.05]' : ''} ${sub && !recolhida ? '!py-1.5 text-[13px]' : ''}`}
        role="link" tabIndex={0} title={recolhida ? i.nome : undefined}
        onClick={() => abrir(i)} onKeyDown={e => { if (e.key === 'Enter') abrir(i); }}>
        {(!sub || recolhida) && i.icon && <i.icon size={recolhida ? 18 : 16} className="shrink-0" />}
        {!recolhida && <span className="truncate flex-1">{i.nome}</span>}
        {i.novo && (recolhida
          ? <span className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
          : <span className="shrink-0 bg-amber-400 text-[#412402] text-[10px] font-bold rounded-full px-1.5 py-px">Novo</span>)}
        {!recolhida && !i.novo && !['admin', 'integracoes', 'telas', 'construtor'].includes(i.chave) && (
          <button onClick={e => { e.stopPropagation(); alternarFavorita(i.chave); }} aria-label={fav ? 'Tirar das favoritas' : 'Favoritar'}
            className={`shrink-0 ${fav ? 'opacity-100' : 'opacity-0 group-hover:opacity-60 hover:!opacity-100'}`}>
            <Star size={13} className={fav ? 'text-amber-400 fill-amber-400' : ''} />
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      {celular && aberta && <div className="md:hidden fixed inset-0 z-50 bg-black/50" onClick={onFechar} aria-hidden="true" />}
      <aside style={{ background: fundo }}
        className={celular
          ? `md:hidden fixed inset-y-0 left-0 z-50 flex flex-col text-white w-[82vw] max-w-[300px] shadow-2xl transition-transform duration-200 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${aberta ? 'translate-x-0' : '-translate-x-full'}`
          : `hidden md:flex fixed inset-y-0 left-0 z-40 flex-col text-white transition-[width] duration-200 ${recolhida ? 'w-16' : 'w-60'}`}
        aria-hidden={celular && !aberta ? true : undefined}>
        <NavLink to="/inicio" onClick={() => celular && onFechar?.()} title="Ir para o início"
          className={`h-14 flex items-center gap-2.5 border-b border-white/[0.08] shrink-0 ${recolhida ? 'justify-center' : 'px-4'}`}>
          <img src={logoBoxer} alt="Boxer" className="w-8 h-8 shrink-0" />
          {!recolhida && <span className="font-semibold text-[15px] text-white truncate">Boxer Operações</span>}
        </NavLink>

        <nav className="flex-1 overflow-y-auto py-2 px-2.5 space-y-0.5 [scrollbar-width:thin]">
          <div className={`${base} ${corItem(false)} cursor-pointer`} role="button" tabIndex={0} title={recolhida ? 'Buscar (Ctrl K)' : undefined}
            onClick={() => setBuscando(true)} onKeyDown={e => { if (e.key === 'Enter') setBuscando(true); }}>
            <Search size={recolhida ? 18 : 16} className="shrink-0" />
            {!recolhida && <span className="flex-1">Buscar</span>}
          </div>
          <NavLink to="/inicio" onClick={() => celular && onFechar?.()} title={recolhida ? 'Início' : undefined} className={({ isActive }) => `${base} ${corItem(isActive)}`}>
            <Home size={recolhida ? 18 : 16} className="shrink-0" />{!recolhida && <span>Início</span>}
          </NavLink>
          {itemAgenda.liberada && <Item i={itemAgenda} />}
          <SinoNotificacoes variante="sidebar" recolhida={recolhida} aoAbrirLink={() => celular && onFechar?.()} />
          {carrinho && (
            <div className={`${base} ${corItem(false)} cursor-pointer relative`} role="button" tabIndex={0} onClick={() => { carrinho.abrir(); if (celular) onFechar?.(); }} title={recolhida ? 'Carrinho' : undefined}>
              <ShoppingCart size={recolhida ? 18 : 16} className="shrink-0" />
              {!recolhida && <span className="flex-1">Carrinho</span>}
              {carrinho.total > 0 && <span className={`bg-[#0005e1] text-white text-[10px] font-bold rounded-full px-1.5 ${recolhida ? 'absolute top-0.5 right-1.5' : ''}`}>{carrinho.total > 9 ? '9+' : carrinho.total}</span>}
            </div>
          )}

          {itensFav.length > 0 && (
            <>
              <div className="h-px bg-white/[0.08] mx-1.5 my-1.5" />
              {!recolhida && <p className="px-2.5 pt-1 pb-0.5 text-[11px] text-white/45 flex items-center gap-1.5"><Star size={11} /> Favoritas</p>}
              {itensFav.map(i => <Item key={`fav-${i.chave}`} i={i} />)}
            </>
          )}

          <div className="h-px bg-white/[0.08] mx-1.5 my-1.5" />
          {todosGrupos.map(g => {
            const Icone = ICONE_GRUPO[g.chave] || Boxes;
            const aberto = !!abertos[g.chave];
            const temAtivo = g.itens.some(ativo);
            if (recolhida) {
              return (
                <div key={g.chave} className="pt-1">
                  <div className="h-px bg-white/[0.06] mx-2 mb-1" />
                  {g.itens.map((i, n) => (
                    <div key={i.chave}>
                      {n > 0 && i.secao && i.secao !== g.itens[n - 1].secao && <div className="h-px bg-white/[0.12] mx-2 my-1" />}
                      <Item i={i} />
                    </div>
                  ))}
                </div>
              );
            }
            return (
              <div key={g.chave}>
                <div role="button" tabIndex={0} onClick={() => alternarGrupo(g.chave)} onKeyDown={e => { if (e.key === 'Enter') alternarGrupo(g.chave); }}
                  className={`${base} cursor-pointer ${temAtivo && !aberto ? 'text-[#8fa3ff]' : 'text-white/70 hover:bg-white/[0.07] hover:text-white'}`}>
                  <Icone size={16} className="shrink-0" />
                  <span className="flex-1 truncate">{g.nome}</span>
                  <ChevronDown size={14} className="shrink-0 opacity-60 transition-transform" style={{ transform: aberto ? 'none' : 'rotate(-90deg)' }} />
                </div>
                {aberto && (
                  <div className="ml-[19px] pl-2 border-l border-white/[0.09] space-y-0.5 mb-1">
                    {g.itens.map((i, n) => (
                      <div key={i.chave}>
                        {/* Linha separando partes do grupo (ex.: WMS: telas do dash em cima, coletor embaixo) */}
                        {n > 0 && i.secao && i.secao !== g.itens[n - 1].secao && (
                          <div className="pt-1.5 pb-0.5">
                            <div className="h-px bg-white/[0.12] mx-1" />
                            <p className="px-2.5 pt-1.5 text-[10.5px] uppercase tracking-wide text-white/40">{i.secao}</p>
                          </div>
                        )}
                        <Item i={i} sub />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.08] px-3 py-3 shrink-0">
          {!recolhida && (
            <div className="flex items-center gap-2.5 mb-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#0005e1] text-white text-xs font-bold flex items-center justify-center shrink-0">{iniciais}</div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-white truncate">{usuario?.nome}</p>
                <p className="text-xs text-white/50 capitalize truncate">{usuario?.perfil}{usuario?.departamento_nome ? ` · ${usuario.departamento_nome}` : ''}</p>
              </div>
            </div>
          )}
          <div className={`flex items-center ${recolhida ? 'flex-col gap-1' : 'gap-1'}`}>
            {[
              { t: tema === 'claro' ? 'Modo escuro' : 'Modo claro', I: tema === 'claro' ? Moon : Sun, f: alternarTema },
              { t: 'Trocar senha', I: Lock, f: () => { navigate('/minha-senha'); if (celular) onFechar?.(); } },
              { t: 'Sair', I: LogOut, f: onSair },
            ].map(b => (
              <button key={b.t} onClick={b.f} title={b.t} aria-label={b.t} className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.07]"><b.I size={16} /></button>
            ))}
            {celular ? (
              <button onClick={onFechar} title="Fechar menu" aria-label="Fechar menu" className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.07] ml-auto"><X size={16} /></button>
            ) : (
              <button onClick={onRecolher} title={recolhida ? 'Abrir menu' : 'Recolher menu'} aria-label={recolhida ? 'Abrir menu' : 'Recolher menu'}
                className={`p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.07] ${recolhida ? '' : 'ml-auto'}`}>
                {recolhida ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
              </button>
            )}
          </div>
        </div>
      </aside>

      {buscando && <BuscaSidebar itens={itensLiberados} usuario={usuario} onAbrirTela={(i) => { setBuscando(false); abrir(i); }} onFechar={() => setBuscando(false)} />}
    </>
  );
}

function BuscaSidebar({ itens, usuario, onAbrirTela, onFechar }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onFechar]);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRes(null); return undefined; }
    let vivo = true;
    const id = setTimeout(() => {
      api.get('/inicio/busca', { params: { q: t }, timeout: 20000 })
        .then(r => { if (vivo) setRes((r.data.resultados || []).filter(x => veTela(usuario, x.tela))); })
        .catch(() => { if (vivo) setRes([]); });
    }, 300);
    return () => { vivo = false; clearTimeout(id); };
  }, [q, usuario]);
  const termo = semAcento(q.trim());
  const telas = termo ? itens.filter(i => semAcento(i.nome).includes(termo)).slice(0, 6) : itens.slice(0, 6);
  const abrirRegistro = (r) => { onFechar(); navigate(`${r.rota}?busca=${encodeURIComponent(r.busca)}`); };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-[12vh] px-4" onMouseDown={onFechar}>
      <div className="w-full max-w-xl rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] shadow-2xl overflow-hidden" onMouseDown={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 border-b border-[var(--c-borda)]">
          <Search size={16} className="text-[var(--c-suave)]" />
          <input ref={ref} value={q} onChange={e => setQ(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { if (telas[0] && (!res || !res.length)) onAbrirTela(telas[0]); else if (res?.[0]) abrirRegistro(res[0]); } }}
            placeholder="Buscar tela, card, cliente, NS, pedido, NF…"
            className="flex-1 py-3.5 bg-transparent text-sm text-[var(--c-texto)] placeholder:text-[var(--c-suave)] focus:outline-none" />
          <button onClick={onFechar} aria-label="Fechar" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={15} /></button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-1.5">
          {telas.length > 0 && <p className="px-3 pt-2 pb-1 text-[11px] text-[var(--c-suave)]">Telas</p>}
          {telas.map(i => (
            <button key={i.chave} onClick={() => onAbrirTela(i)} className="w-full flex items-center gap-2.5 text-left px-3 py-2 rounded-xl hover:bg-[var(--c-borda)]">
              {i.icon && <i.icon size={15} className="text-[var(--c-suave)] shrink-0" />}
              <span className="text-sm text-[var(--c-texto)] truncate">{i.nome}</span>
            </button>
          ))}
          {q.trim().length >= 2 && (
            <>
              <p className="px-3 pt-2 pb-1 text-[11px] text-[var(--c-suave)]">Registros</p>
              {res == null && <p className="px-3 py-2 text-xs text-[var(--c-suave)]">Procurando…</p>}
              {res && !res.length && <p className="px-3 py-2 text-xs text-[var(--c-suave)]">Nada encontrado.</p>}
              {res?.map((r, i) => (
                <button key={i} onClick={() => abrirRegistro(r)} className="w-full text-left px-3 py-2 rounded-xl hover:bg-[var(--c-borda)]">
                  <p className="text-sm text-[var(--c-texto)] truncate">{r.titulo}</p>
                  <p className="text-[11px] text-[var(--c-suave)] truncate">{r.sub}</p>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
