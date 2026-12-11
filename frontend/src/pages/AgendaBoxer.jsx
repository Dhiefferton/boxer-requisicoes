// ============================================================
// pages/AgendaBoxer.jsx — Agenda Boxer: tarefas entre colaboradores + agenda de compromissos
// ============================================================
// Uso opcional. Cada pessoa vê só o que cria, o que está com ela e o que foi compartilhado com ela.
// Tarefas: quadro A fazer / Em andamento / Aguardando / Concluído (arrastar no computador; no celular
// troca a fase dentro da tarefa). Redirecionar passa a tarefa para outra pessoa, com recado.
// Agenda: dia / semana / mês, compromissos com convidados e os prazos das tarefas.
// ============================================================
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, X, CalendarCheck, CalendarDays, CheckSquare, Paperclip, MessageSquare, ArrowRightLeft, Check, Trash2,
  ChevronLeft, ChevronRight, Clock, MapPin, Users, Download, Search, Flag, History, Send,
} from 'lucide-react';
import { agendaService } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Spinner } from '../components/ui';

const NAVY = '#042f8e';
const COLUNAS = [
  { chave: 'a_fazer', nome: 'A fazer' },
  { chave: 'andamento', nome: 'Em andamento' },
  { chave: 'aguardando', nome: 'Aguardando' },
  { chave: 'concluido', nome: 'Concluído' },
];
const PRIORIDADES = {
  baixa: { nome: 'Baixa', cls: 'bg-slate-500/15 text-slate-500' },
  media: { nome: 'Média', cls: 'bg-amber-500/15 text-amber-600' },
  alta: { nome: 'Alta', cls: 'bg-orange-500/15 text-orange-600' },
  urgente: { nome: 'Urgente', cls: 'bg-red-500/15 text-red-600' },
};
const FILTROS = [['todas', 'Tudo'], ['minhas', 'Minhas'], ['compartilhadas', 'Compartilhadas comigo'], ['enviadas', 'Que eu enviei']];
const CORES_AV = ['bg-indigo-500/15 text-indigo-600', 'bg-emerald-500/15 text-emerald-700', 'bg-amber-500/20 text-amber-700', 'bg-rose-500/15 text-rose-600', 'bg-sky-500/15 text-sky-700', 'bg-violet-500/15 text-violet-700'];
const iniciais = (n) => String(n || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const erroDe = (e, padrao) => e?.response?.data?.erro || padrao;
const pad = (n) => String(n).padStart(2, '0');
const paraInput = (d) => { if (!d) return ''; const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`; };
const deInput = (v) => (v ? new Date(v).toISOString() : null);
const fmtData = (d, hora = true) => (d ? new Date(d).toLocaleString('pt-BR', hora ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' }) : '');
const fmtHora = (d) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const mesmoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const inicioDia = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const somaDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const inicioSemana = (d) => { const x = inicioDia(d); const dia = (x.getDay() + 6) % 7; return somaDias(x, -dia); };
const inputCls = 'w-full rounded-lg border border-[var(--c-borda)] bg-[var(--c-fundo)] text-[var(--c-texto)] px-3 py-2 text-sm focus:outline-none focus:border-[var(--c-destaque)]';
const btnCls = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--c-borda)] px-3 py-2 text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40 disabled:opacity-40';
const btnPrim = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50';

function prazoInfo(t) {
  if (!t.prazo || t.status === 'concluido') return null;
  const p = new Date(t.prazo); const hoje = new Date();
  if (p < hoje && !mesmoDia(p, hoje)) return { txt: `venceu ${fmtData(p, false)}`, cls: 'text-red-600' };
  if (mesmoDia(p, hoje)) return { txt: `vence hoje ${fmtHora(p)}`, cls: 'text-amber-600' };
  return { txt: fmtData(p), cls: 'text-[var(--c-suave)]' };
}

function Avatar({ nome, id, tam = 'w-6 h-6 text-[10px]' }) {
  return <span title={nome} className={`${tam} rounded-full inline-flex items-center justify-center font-bold shrink-0 ${CORES_AV[(Number(id) || 0) % CORES_AV.length]}`}>{iniciais(nome)}</span>;
}

function Janela({ titulo, onFechar, children, largura = 'max-w-2xl' }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onFechar]);
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4" onClick={onFechar}>
      <div className={`w-full ${largura} max-h-[94dvh] sm:max-h-[90dvh] flex flex-col bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-t-2xl sm:rounded-2xl shadow-2xl pb-[env(safe-area-inset-bottom)]`} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-5 py-3 border-b border-[var(--c-borda)]">
          <p className="text-sm font-bold text-[var(--c-texto)] flex-1 truncate">{titulo}</p>
          <button onClick={onFechar} aria-label="Fechar" className="p-1.5 rounded-lg text-[var(--c-suave)] hover:text-[var(--c-texto)] hover:bg-[var(--c-borda)]"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

// Escolher pessoas (busca por nome / setor)
function SeletorPessoas({ usuarios, valor, onChange, excluir = [], placeholder = 'Adicionar pessoa…', unico = false }) {
  const [q, setQ] = useState('');
  const [aberto, setAberto] = useState(false);
  const caixa = useRef(null);
  useEffect(() => {
    const f = (e) => { if (caixa.current && !caixa.current.contains(e.target)) setAberto(false); };
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, []);
  const tira = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const opcoes = usuarios.filter(u => !valor.includes(u.id) && !excluir.includes(u.id) && tira(`${u.nome} ${u.departamento || ''}`).includes(tira(q))).slice(0, 30);
  const escolhidos = valor.map(id => usuarios.find(u => u.id === id)).filter(Boolean);
  return (
    <div ref={caixa} className="space-y-2">
      {!unico && escolhidos.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {escolhidos.map(u => (
            <span key={u.id} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--c-borda)]/60 pl-1 pr-2 py-0.5 text-xs text-[var(--c-texto)]">
              <Avatar nome={u.nome} id={u.id} tam="w-5 h-5 text-[9px]" /> {u.nome}
              <button onClick={() => onChange(valor.filter(x => x !== u.id))} aria-label={`Tirar ${u.nome}`} className="text-[var(--c-suave)] hover:text-red-500"><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)] pointer-events-none" />
        <input value={q} onChange={e => { setQ(e.target.value); setAberto(true); }} onFocus={() => setAberto(true)} placeholder={placeholder} className={`${inputCls} pl-8`} />
        {aberto && (
          <div className="absolute z-20 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] shadow-xl p-1">
            {!opcoes.length && <p className="px-3 py-2 text-xs text-[var(--c-suave)]">Ninguém encontrado.</p>}
            {opcoes.map(u => (
              <button key={u.id} onClick={() => { onChange(unico ? [u.id] : [...valor, u.id]); setQ(''); setAberto(false); }}
                className="w-full flex items-center gap-2 text-left px-2.5 py-1.5 rounded-lg hover:bg-[var(--c-borda)]/50">
                <Avatar nome={u.nome} id={u.id} />
                <span className="flex-1 min-w-0"><span className="block text-sm text-[var(--c-texto)] truncate">{u.nome}</span>
                  {u.departamento && <span className="block text-[11px] text-[var(--c-suave)] truncate">{u.departamento}</span>}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Nova tarefa ───────────────────────────────────────────────
function NovaTarefa({ usuarios, eu, onFechar, onCriada }) {
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [responsavel, setResponsavel] = useState([eu.id]);
  const [pessoas, setPessoas] = useState([]);
  const [prazo, setPrazo] = useState('');
  const [prioridade, setPrioridade] = useState('media');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function salvar() {
    if (!titulo.trim()) { setErro('Dê um título para a tarefa.'); return; }
    setSalvando(true); setErro('');
    try {
      const { data } = await agendaService.criarTarefa({ titulo, descricao, responsavel_id: responsavel[0] || eu.id, pessoas, prazo: deInput(prazo), prioridade });
      onCriada(data.tarefa);
    } catch (e) { setErro(erroDe(e, 'Erro ao criar a tarefa.')); } finally { setSalvando(false); }
  }
  const resp = usuarios.find(u => u.id === responsavel[0]);
  return (
    <Janela titulo="Nova tarefa" onFechar={onFechar} largura="max-w-lg">
      <div className="space-y-4">
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Título *</label>
          <input autoFocus value={titulo} onChange={e => { setTitulo(e.target.value); setErro(''); }} className={`${inputCls} mt-1`} placeholder="Cotar frete com a Rodo Cargo" /></div>
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Descrição</label>
          <textarea value={descricao} onChange={e => setDescricao(e.target.value)} rows={3} className={`${inputCls} mt-1`} /></div>
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Responsável</label>
          {resp && <div className="flex items-center gap-2 mt-1 mb-1.5 text-sm text-[var(--c-texto)]"><Avatar nome={resp.nome} id={resp.id} /> {resp.id === eu.id ? `${resp.nome} (eu)` : resp.nome}</div>}
          <SeletorPessoas usuarios={usuarios} valor={[]} onChange={(v) => setResponsavel(v.slice(-1))} unico placeholder="Trocar responsável…" /></div>
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Compartilhar com</label>
          <div className="mt-1"><SeletorPessoas usuarios={usuarios} valor={pessoas} onChange={setPessoas} excluir={[responsavel[0], eu.id]} /></div></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="text-xs font-semibold text-[var(--c-texto)]">Prazo</label>
            <input type="datetime-local" value={prazo} onChange={e => setPrazo(e.target.value)} className={`${inputCls} mt-1`} /></div>
          <div><label className="text-xs font-semibold text-[var(--c-texto)]">Prioridade</label>
            <select value={prioridade} onChange={e => setPrioridade(e.target.value)} className={`${inputCls} mt-1`}>
              {Object.entries(PRIORIDADES).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}
            </select></div>
        </div>
        {erro && <p className="text-xs text-red-500">{erro}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onFechar} className={btnCls}>Cancelar</button>
          <button onClick={salvar} disabled={salvando} className={btnPrim} style={{ background: NAVY }}>{salvando ? <Spinner size={13} /> : <Plus size={14} />} Criar tarefa</button>
        </div>
      </div>
    </Janela>
  );
}

// ── Tarefa aberta ─────────────────────────────────────────────
function TarefaAberta({ id, usuarios, eu, onFechar, onMudou }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [redir, setRedir] = useState(null); // { para: [], recado }
  const [comentario, setComentario] = useState('');
  const [novoItem, setNovoItem] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const arquivo = useRef(null);
  async function carregar() {
    try {
      const { data } = await agendaService.tarefa(id);
      setD(data); setTitulo(data.tarefa.titulo); setDescricao(data.tarefa.descricao || '');
    } catch (e) { setErro(erroDe(e, 'Não foi possível abrir a tarefa.')); }
  }
  useEffect(() => { carregar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function salvar(campos) {
    setErro('');
    try { await agendaService.editarTarefa(id, campos); await carregar(); onMudou(); }
    catch (e) { setErro(erroDe(e, 'Erro ao salvar.')); }
  }
  async function acao(nome, fn) {
    setOcupado(nome); setErro('');
    try { await fn(); await carregar(); onMudou(); } catch (e) { setErro(erroDe(e, 'Não deu certo.')); } finally { setOcupado(''); }
  }
  if (!d) {
    return <Janela titulo="Tarefa" onFechar={onFechar}>{erro ? <p className="text-sm text-red-500">{erro}</p> : <div className="flex justify-center py-10"><Spinner size={24} /></div>}</Janela>;
  }
  const t = d.tarefa;
  const souCriador = t.criado_por === eu.id;
  const podeCompartilhar = souCriador || t.responsavel_id === eu.id;
  const checklist = Array.isArray(t.checklist) ? t.checklist : [];
  const feitos = checklist.filter(c => c.feito).length;
  const comentarios = d.eventos.filter(e => e.tipo === 'comentario');
  const historico = d.eventos.filter(e => e.tipo !== 'comentario');
  function enviarArquivo(ev) {
    const f = ev.target.files?.[0];
    ev.target.value = '';
    if (!f) return;
    if (f.size > 2.5 * 1024 * 1024) { setErro('O arquivo pode ter até 2,5 MB.'); return; }
    const r = new FileReader();
    r.onload = () => acao('anexo', () => agendaService.anexar(id, f.name, r.result));
    r.readAsDataURL(f);
  }
  async function baixar(a) {
    try {
      const { data } = await agendaService.baixarAnexo(a.id);
      const url = URL.createObjectURL(data);
      const l = document.createElement('a'); l.href = url; l.download = a.nome || 'arquivo'; document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { setErro('Não foi possível baixar o anexo.'); }
  }
  return (
    <Janela titulo={`Tarefa #${t.id}`} onFechar={onFechar} largura="max-w-3xl">
      <div className="space-y-5">
        <input value={titulo} onChange={e => setTitulo(e.target.value)} onBlur={() => titulo.trim() && titulo !== t.titulo && salvar({ titulo })}
          className="w-full bg-transparent text-lg font-bold text-[var(--c-texto)] focus:outline-none border-b border-transparent focus:border-[var(--c-borda)]" />
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <div>
            <p className="text-[11px] text-[var(--c-suave)] mb-1">Responsável</p>
            <div className="flex items-center gap-2 flex-wrap">
              <Avatar nome={t.responsavel_nome} id={t.responsavel_id} /> <span className="text-[var(--c-texto)]">{t.responsavel_nome}{t.responsavel_id === eu.id ? ' (eu)' : ''}</span>
              <button onClick={() => setRedir({ para: [], recado: '' })} className={`${btnCls} !py-1 ml-auto`}><ArrowRightLeft size={13} /> Redirecionar</button>
            </div>
          </div>
          <div>
            <p className="text-[11px] text-[var(--c-suave)] mb-1">Fase</p>
            <select value={t.status} onChange={e => salvar({ status: e.target.value })} className={inputCls}>
              {COLUNAS.map(c => <option key={c.chave} value={c.chave}>{c.nome}</option>)}
            </select>
          </div>
          <div>
            <p className="text-[11px] text-[var(--c-suave)] mb-1">Prazo</p>
            <input type="datetime-local" defaultValue={paraInput(t.prazo)} key={t.prazo || 'sem'} onBlur={e => { const v = deInput(e.target.value); if ((v || null) !== (t.prazo ? new Date(t.prazo).toISOString() : null)) salvar({ prazo: v }); }} className={inputCls} />
          </div>
          <div>
            <p className="text-[11px] text-[var(--c-suave)] mb-1">Prioridade</p>
            <select value={t.prioridade} onChange={e => salvar({ prioridade: e.target.value })} className={inputCls}>
              {Object.entries(PRIORIDADES).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <p className="text-[11px] text-[var(--c-suave)] mb-1">Compartilhada com {podeCompartilhar ? '' : '(quem criou ou o responsável alteram)'}</p>
            {podeCompartilhar
              ? <SeletorPessoas usuarios={usuarios} valor={(t.pessoas || []).map(p => p.id)} onChange={(v) => salvar({ pessoas: v })} excluir={[t.responsavel_id, t.criado_por]} />
              : <div className="flex flex-wrap gap-1.5">{(t.pessoas || []).map(p => <span key={p.id} className="inline-flex items-center gap-1 text-xs"><Avatar nome={p.nome} id={p.id} tam="w-5 h-5 text-[9px]" />{p.nome}</span>)}{!(t.pessoas || []).length && <span className="text-xs text-[var(--c-suave)]">Ninguém</span>}</div>}
          </div>
        </div>
        <p className="text-[11px] text-[var(--c-suave)]">Criada por {t.criado_por_nome}{souCriador ? ' (eu)' : ''} em {fmtData(t.criado_em)}</p>

        <div>
          <p className="text-xs font-semibold text-[var(--c-texto)] mb-1">Descrição</p>
          <textarea value={descricao} onChange={e => setDescricao(e.target.value)} onBlur={() => descricao !== (t.descricao || '') && salvar({ descricao })} rows={3} className={inputCls} placeholder="Detalhes da tarefa…" />
        </div>

        <div>
          <p className="text-xs font-semibold text-[var(--c-texto)] mb-1.5 flex items-center gap-1.5"><CheckSquare size={14} /> Checklist {checklist.length > 0 && <span className="font-normal text-[var(--c-suave)]">({feitos} de {checklist.length})</span>}</p>
          {checklist.length > 0 && <div className="h-1.5 rounded bg-[var(--c-borda)] mb-2"><div className="h-1.5 rounded" style={{ width: `${(feitos / checklist.length) * 100}%`, background: NAVY }} /></div>}
          <div className="space-y-1">
            {checklist.map(c => (
              <div key={c.id} className="flex items-center gap-2 group">
                <input type="checkbox" checked={c.feito} onChange={() => salvar({ checklist: checklist.map(x => (x.id === c.id ? { ...x, feito: !x.feito } : x)) })} />
                <span className={`flex-1 text-sm ${c.feito ? 'line-through text-[var(--c-suave)]' : 'text-[var(--c-texto)]'}`}>{c.texto}</span>
                <button onClick={() => salvar({ checklist: checklist.filter(x => x.id !== c.id) })} aria-label="Tirar item" className="opacity-0 group-hover:opacity-100 text-[var(--c-suave)] hover:text-red-500"><X size={13} /></button>
              </div>
            ))}
          </div>
          <div className="flex gap-2 mt-2">
            <input value={novoItem} onChange={e => setNovoItem(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && novoItem.trim()) { salvar({ checklist: [...checklist, { texto: novoItem.trim(), feito: false }] }); setNovoItem(''); } }} placeholder="Novo item do checklist…" className={inputCls} />
            <button onClick={() => { if (novoItem.trim()) { salvar({ checklist: [...checklist, { texto: novoItem.trim(), feito: false }] }); setNovoItem(''); } }} className={btnCls}><Plus size={14} /></button>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-[var(--c-texto)] mb-1.5 flex items-center gap-1.5"><Paperclip size={14} /> Anexos</p>
          <div className="space-y-1">
            {d.anexos.map(a => (
              <div key={a.id} className="flex items-center gap-2 text-sm">
                <button onClick={() => baixar(a)} className="flex items-center gap-1.5 text-[var(--c-destaque)] hover:underline truncate"><Download size={13} /> {a.nome}</button>
                <span className="text-[11px] text-[var(--c-suave)] truncate">{a.usuario_nome} · {fmtData(a.criado_em)}</span>
                <button onClick={() => confirm(`Excluir o anexo "${a.nome}"?`) && acao('ex-anexo', () => agendaService.excluirAnexo(a.id))} aria-label="Excluir anexo" className="ml-auto text-[var(--c-suave)] hover:text-red-500"><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
          <input ref={arquivo} type="file" className="hidden" onChange={enviarArquivo} />
          <button onClick={() => arquivo.current?.click()} disabled={ocupado === 'anexo'} className={`${btnCls} mt-2`}>{ocupado === 'anexo' ? <Spinner size={13} /> : <Plus size={13} />} Anexar arquivo (até 2,5 MB)</button>
        </div>

        <div>
          <p className="text-xs font-semibold text-[var(--c-texto)] mb-1.5 flex items-center gap-1.5"><MessageSquare size={14} /> Comentários</p>
          <div className="space-y-2">
            {comentarios.map(c => (
              <div key={c.id} className="flex gap-2">
                <Avatar nome={c.usuario_nome} id={c.usuario_id} />
                <div className="flex-1 rounded-xl bg-[var(--c-fundo)] border border-[var(--c-borda)] px-3 py-2">
                  <p className="text-[11px] text-[var(--c-suave)]"><b className="text-[var(--c-texto)]">{c.usuario_nome}</b> · {fmtData(c.criado_em)}</p>
                  <p className="text-sm text-[var(--c-texto)] whitespace-pre-wrap">{c.texto}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2 mt-2">
            <textarea value={comentario} onChange={e => setComentario(e.target.value)} rows={2} placeholder="Escreva um comentário…" className={inputCls} />
            <button onClick={() => comentario.trim() && acao('coment', async () => { await agendaService.comentar(id, comentario); setComentario(''); })} disabled={ocupado === 'coment' || !comentario.trim()} className={`${btnPrim} self-end`} style={{ background: NAVY }}>{ocupado === 'coment' ? <Spinner size={13} /> : <Send size={13} />}</button>
          </div>
        </div>

        <details>
          <summary className="text-xs font-semibold text-[var(--c-texto)] cursor-pointer flex items-center gap-1.5"><History size={14} /> Histórico ({historico.length})</summary>
          <div className="mt-2 space-y-1.5 border-l-2 border-[var(--c-borda)] pl-3">
            {historico.map(h => (
              <div key={h.id} className="text-xs">
                <p className="text-[var(--c-texto)]"><b>{h.usuario_nome || 'Sistema'}</b> — {h.texto}</p>
                {h.detalhes?.recado && <p className="text-[var(--c-suave)] italic">"{h.detalhes.recado}"</p>}
                <p className="text-[10px] text-[var(--c-suave)]">{fmtData(h.criado_em)}</p>
              </div>
            ))}
          </div>
        </details>

        {erro && <p className="text-xs text-red-500">{erro}</p>}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--c-borda)]">
          {t.status !== 'concluido'
            ? <button onClick={() => salvar({ status: 'concluido' })} className={btnPrim} style={{ background: '#15803d' }}><Check size={14} /> Concluir</button>
            : <button onClick={() => salvar({ status: 'a_fazer' })} className={btnCls}>Reabrir</button>}
          {souCriador && (
            <button onClick={() => confirm(`Excluir a tarefa "${t.titulo}"? Ela some para todos.`) && acao('excluir', async () => { await agendaService.excluirTarefa(id); onFechar(); })}
              className={`${btnCls} !text-red-500 !border-red-500/40 ml-auto`}><Trash2 size={13} /> Excluir</button>
          )}
        </div>
      </div>

      {redir && (
        <Janela titulo="Redirecionar tarefa" onFechar={() => setRedir(null)} largura="max-w-md">
          <div className="space-y-3">
            <p className="text-xs text-[var(--c-suave)]">A tarefa passa para a pessoa escolhida. Você continua vendo a tarefa (fica compartilhada com você).</p>
            {redir.para[0] && (() => { const u = usuarios.find(x => x.id === redir.para[0]); return u && <div className="flex items-center gap-2 text-sm text-[var(--c-texto)]"><Avatar nome={u.nome} id={u.id} /> {u.nome}</div>; })()}
            <SeletorPessoas usuarios={usuarios} valor={[]} onChange={(v) => setRedir(r => ({ ...r, para: v.slice(-1) }))} unico excluir={[t.responsavel_id]} placeholder="Para quem?" />
            <textarea value={redir.recado} onChange={e => setRedir(r => ({ ...r, recado: e.target.value }))} rows={3} placeholder="Recado (opcional)" className={inputCls} />
            <div className="flex justify-end gap-2">
              <button onClick={() => setRedir(null)} className={btnCls}>Cancelar</button>
              <button disabled={!redir.para[0] || ocupado === 'redir'} onClick={() => acao('redir', async () => { await agendaService.redirecionar(id, redir.para[0], redir.recado); setRedir(null); })}
                className={btnPrim} style={{ background: NAVY }}>{ocupado === 'redir' ? <Spinner size={13} /> : <ArrowRightLeft size={13} />} Redirecionar</button>
            </div>
          </div>
        </Janela>
      )}
    </Janela>
  );
}

// ── Cartão da tarefa no quadro ─────────────────────────────────
function CartaoTarefa({ t, eu, onAbrir, onArrastar }) {
  const pz = prazoInfo(t);
  const checklist = Array.isArray(t.checklist) ? t.checklist : [];
  const feitos = checklist.filter(c => c.feito).length;
  const origem = t.criado_por === eu.id ? (t.responsavel_id === eu.id ? null : `enviei para ${String(t.responsavel_nome || '').split(' ')[0]}`) : `de ${String(t.criado_por_nome || '').split(' ')[0]}`;
  return (
    <div draggable onDragStart={e => { e.dataTransfer.setData('text/plain', String(t.id)); onArrastar(t.id); }} onClick={onAbrir}
      className={`rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-3 space-y-2 cursor-pointer hover:border-[var(--c-destaque)] transition-colors ${t.status === 'concluido' ? 'opacity-70' : ''}`}>
      <p className={`text-sm font-semibold text-[var(--c-texto)] leading-snug ${t.status === 'concluido' ? 'line-through' : ''}`}>{t.titulo}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {t.prioridade !== 'media' && <span className={`text-[10px] font-semibold rounded-full px-2 py-0.5 ${PRIORIDADES[t.prioridade]?.cls}`}>{PRIORIDADES[t.prioridade]?.nome}</span>}
        {pz && <span className={`text-[11px] flex items-center gap-1 ${pz.cls}`}><Clock size={11} /> {pz.txt}</span>}
      </div>
      {checklist.length > 0 && (
        <div>
          <div className="h-1 rounded bg-[var(--c-borda)]"><div className="h-1 rounded" style={{ width: `${(feitos / checklist.length) * 100}%`, background: NAVY }} /></div>
          <p className="text-[10px] text-[var(--c-suave)] mt-0.5">{feitos} de {checklist.length} do checklist</p>
        </div>
      )}
      <div className="flex items-center gap-2 text-[11px] text-[var(--c-suave)]">
        {origem && <span className="truncate">{origem}</span>}
        {t.anexos > 0 && <span className="flex items-center gap-0.5"><Paperclip size={11} />{t.anexos}</span>}
        {t.comentarios > 0 && <span className="flex items-center gap-0.5"><MessageSquare size={11} />{t.comentarios}</span>}
        <span className="ml-auto flex -space-x-1.5">
          <Avatar nome={t.responsavel_nome} id={t.responsavel_id} />
          {(t.pessoas || []).slice(0, 2).map(p => <Avatar key={p.id} nome={p.nome} id={p.id} />)}
        </span>
      </div>
    </div>
  );
}

function AbaTarefas({ usuarios, eu, abrirId, setAbrirId }) {
  const [filtro, setFiltro] = useState('todas');
  const [tarefas, setTarefas] = useState(null);
  const [erro, setErro] = useState('');
  const [nova, setNova] = useState(false);
  const [arrastando, setArrastando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const [busca, setBusca] = useState('');
  async function carregar() {
    try { const { data } = await agendaService.tarefas(filtro); setTarefas(data.tarefas); setErro(''); }
    catch (e) { setErro(erroDe(e, 'Erro ao carregar as tarefas.')); }
  }
  useEffect(() => { setTarefas(null); carregar(); }, [filtro]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) carregar(); }, 60000); return () => clearInterval(t); }, [filtro]); // eslint-disable-line react-hooks/exhaustive-deps
  async function soltar(col) {
    const id = arrastando; setArrastando(null); setSobre(null);
    const t = (tarefas || []).find(x => x.id === id);
    if (!t || t.status === col) return;
    setTarefas(l => l.map(x => (x.id === id ? { ...x, status: col } : x)));
    try { await agendaService.editarTarefa(id, { status: col }); } catch (e) { alert(erroDe(e, 'Erro ao mover.')); }
    carregar();
  }
  const tira = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const visiveis = (tarefas || []).filter(t => !busca.trim() || tira(`${t.titulo} ${t.responsavel_nome} ${t.criado_por_nome}`).includes(tira(busca.trim())));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl bg-[var(--c-borda)]/40 p-1">
          {FILTROS.map(([k, n]) => (
            <button key={k} onClick={() => setFiltro(k)} className={`px-3 py-1.5 rounded-lg text-xs ${filtro === k ? 'bg-[var(--c-superficie)] text-[var(--c-texto)] font-semibold shadow-sm' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>{n}</button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-56">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)]" />
          <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar tarefa…" className={`${inputCls} pl-8 !py-1.5`} />
        </div>
        <button onClick={() => setNova(true)} className={btnPrim} style={{ background: NAVY }}><Plus size={14} /> Nova tarefa</button>
      </div>
      {erro && <p className="text-xs text-red-500">{erro}</p>}
      {!tarefas ? <div className="flex justify-center py-10"><Spinner size={24} /></div> : (
        <div className="flex lg:grid lg:grid-cols-4 gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-3 px-3 sm:mx-0 sm:px-0">
          {COLUNAS.map(c => {
            const itens = visiveis.filter(t => t.status === c.chave);
            return (
              <div key={c.chave} onDragOver={e => { e.preventDefault(); setSobre(c.chave); }} onDragLeave={() => setSobre(s => (s === c.chave ? null : s))} onDrop={() => soltar(c.chave)}
                className={`snap-start shrink-0 w-[82vw] sm:w-72 lg:w-auto rounded-2xl p-2.5 space-y-2 min-h-[160px] transition-colors ${sobre === c.chave ? 'bg-[var(--c-destaque)]/10' : 'bg-[var(--c-borda)]/30'}`}>
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-[var(--c-texto)]">{c.nome}</span>
                  <span className="text-[11px] text-[var(--c-suave)]">{itens.length}</span>
                </div>
                {itens.map(t => <CartaoTarefa key={t.id} t={t} eu={eu} onAbrir={() => setAbrirId(t.id)} onArrastar={setArrastando} />)}
                {!itens.length && <p className="text-[11px] text-[var(--c-suave)] text-center py-6">{c.chave === 'a_fazer' && filtro === 'todas' && !tarefas.length ? 'Nenhuma tarefa ainda. Clique em "Nova tarefa".' : 'Vazio'}</p>}
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-[var(--c-suave)]">Concluídas aparecem por 30 dias. No computador dá para arrastar os cards entre as colunas; no celular, troque a fase dentro da tarefa.</p>
      {nova && <NovaTarefa usuarios={usuarios} eu={eu} onFechar={() => setNova(false)} onCriada={() => { setNova(false); carregar(); }} />}
      {abrirId && <TarefaAberta id={abrirId} usuarios={usuarios} eu={eu} onFechar={() => { setAbrirId(null); carregar(); }} onMudou={carregar} />}
    </div>
  );
}

// ── Compromisso (novo / editar / ver) ─────────────────────────
function JanelaCompromisso({ comp, dia, usuarios, eu, onFechar, onSalvo }) {
  const novo = !comp;
  const meu = novo || comp.criado_por === eu.id;
  // Novo: no dia escolhido às 9h; sem dia, na próxima hora cheia
  const base = new Date(dia || Date.now());
  if (dia && !mesmoDia(new Date(dia), new Date())) base.setHours(9, 0, 0, 0);
  else { base.setHours(base.getHours() + 1, 0, 0, 0); }
  const [titulo, setTitulo] = useState(comp?.titulo || '');
  const [inicio, setInicio] = useState(paraInput(comp?.inicio || base));
  const [fim, setFim] = useState(paraInput(comp?.fim || new Date(base.getTime() + 3600000)));
  const [diaInteiro, setDiaInteiro] = useState(!!comp?.dia_inteiro);
  const [local, setLocal] = useState(comp?.local || '');
  const [descricao, setDescricao] = useState(comp?.descricao || '');
  const [pessoas, setPessoas] = useState((comp?.pessoas || []).map(p => p.id));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  async function salvar() {
    if (!titulo.trim()) { setErro('Dê um título.'); return; }
    setSalvando(true); setErro('');
    const dados = { titulo, inicio: deInput(inicio), fim: deInput(fim), dia_inteiro: diaInteiro, local, descricao, pessoas };
    try { if (novo) await agendaService.criarCompromisso(dados); else await agendaService.editarCompromisso(comp.id, dados); onSalvo(); }
    catch (e) { setErro(erroDe(e, 'Erro ao salvar.')); } finally { setSalvando(false); }
  }
  async function excluir() {
    if (!confirm(meu ? `Cancelar o compromisso "${comp.titulo}"? Os convidados recebem o aviso.` : `Sair do compromisso "${comp.titulo}"? Ele some da sua agenda.`)) return;
    try { await agendaService.excluirCompromisso(comp.id); onSalvo(); } catch (e) { setErro(erroDe(e, 'Erro.')); }
  }
  if (!meu) {
    return (
      <Janela titulo="Compromisso" onFechar={onFechar} largura="max-w-md">
        <div className="space-y-3 text-sm text-[var(--c-texto)]">
          <p className="text-lg font-bold">{comp.titulo}</p>
          <p className="flex items-center gap-2"><Clock size={15} /> {comp.dia_inteiro ? `${fmtData(comp.inicio, false)} (dia inteiro)` : `${fmtData(comp.inicio)} – ${fmtHora(comp.fim)}`}</p>
          {comp.local && <p className="flex items-center gap-2"><MapPin size={15} /> {comp.local}</p>}
          {comp.descricao && <p className="whitespace-pre-wrap text-[var(--c-suave)]">{comp.descricao}</p>}
          <p className="flex items-start gap-2"><Users size={15} className="mt-0.5" /> <span>{comp.criado_por_nome} (organizador){(comp.pessoas || []).map(p => `, ${p.nome}`).join('')}</span></p>
          {erro && <p className="text-xs text-red-500">{erro}</p>}
          <div className="flex justify-end"><button onClick={excluir} className={`${btnCls} !text-red-500`}>Sair do compromisso</button></div>
        </div>
      </Janela>
    );
  }
  return (
    <Janela titulo={novo ? 'Novo compromisso' : 'Editar compromisso'} onFechar={onFechar} largura="max-w-lg">
      <div className="space-y-4">
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Título *</label>
          <input autoFocus value={titulo} onChange={e => setTitulo(e.target.value)} className={`${inputCls} mt-1`} placeholder="Reunião de alinhamento" /></div>
        <label className="flex items-center gap-2 text-xs text-[var(--c-texto)]"><input type="checkbox" checked={diaInteiro} onChange={e => setDiaInteiro(e.target.checked)} /> Dia inteiro</label>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="text-xs font-semibold text-[var(--c-texto)]">Início</label>
            <input type="datetime-local" value={inicio} onChange={e => { setInicio(e.target.value); if (e.target.value && (!fim || new Date(fim) <= new Date(e.target.value))) setFim(paraInput(new Date(new Date(e.target.value).getTime() + 3600000))); }} className={`${inputCls} mt-1`} /></div>
          <div><label className="text-xs font-semibold text-[var(--c-texto)]">Fim</label>
            <input type="datetime-local" value={fim} onChange={e => setFim(e.target.value)} className={`${inputCls} mt-1`} /></div>
        </div>
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Local ou link</label>
          <input value={local} onChange={e => setLocal(e.target.value)} className={`${inputCls} mt-1`} placeholder="Sala de reunião / link do Teams" /></div>
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Participantes</label>
          <div className="mt-1"><SeletorPessoas usuarios={usuarios} valor={pessoas} onChange={setPessoas} excluir={[eu.id]} placeholder="Convidar pessoa…" /></div></div>
        <div><label className="text-xs font-semibold text-[var(--c-texto)]">Descrição / pauta</label>
          <textarea value={descricao} onChange={e => setDescricao(e.target.value)} rows={3} className={`${inputCls} mt-1`} /></div>
        {erro && <p className="text-xs text-red-500">{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {!novo && <button onClick={excluir} className={`${btnCls} !text-red-500 mr-auto`}><Trash2 size={13} /> Cancelar compromisso</button>}
          <button onClick={onFechar} className={btnCls}>Fechar</button>
          <button onClick={salvar} disabled={salvando} className={btnPrim} style={{ background: NAVY }}>{salvando ? <Spinner size={13} /> : <Check size={14} />} Salvar</button>
        </div>
      </div>
    </Janela>
  );
}

function ChipEvento({ e, onClick, compacto }) {
  const prazo = e.__prazo;
  return (
    <button onClick={onClick} title={e.titulo}
      className={`w-full text-left rounded-md px-1.5 py-1 text-[11px] leading-tight truncate ${prazo ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400' : 'bg-[#E6ECF8] text-[#042f8e] dark:bg-sky-500/15 dark:text-sky-300'}`}>
      {prazo ? <Flag size={10} className="inline mr-0.5 -mt-0.5" /> : null}
      {!compacto && !e.dia_inteiro && <b className="font-semibold">{fmtHora(prazo ? e.prazo : e.inicio)} </b>}
      {prazo ? `Prazo: ${e.titulo}` : e.titulo}
    </button>
  );
}

function AbaAgenda({ usuarios, eu, abrirTarefa, abrirCompId, setAbrirCompId }) {
  const [modo, setModo] = useState(() => (window.innerWidth < 640 ? 'dia' : 'semana'));
  const [ref, setRef] = useState(() => inicioDia(new Date()));
  const [dados, setDados] = useState(null);
  const [janela, setJanela] = useState(null); // { comp } | { dia }
  const intervalo = useMemo(() => {
    if (modo === 'dia') return [ref, somaDias(ref, 1)];
    if (modo === 'semana') { const i = inicioSemana(ref); return [i, somaDias(i, 7)]; }
    const i = new Date(ref.getFullYear(), ref.getMonth(), 1); const ini = inicioSemana(i);
    return [ini, somaDias(ini, 42)];
  }, [modo, ref]);
  async function carregar() {
    try { const { data } = await agendaService.compromissos(intervalo[0].toISOString(), intervalo[1].toISOString()); setDados(data); } catch { setDados({ compromissos: [], prazos: [] }); }
  }
  useEffect(() => { carregar(); }, [intervalo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!abrirCompId || !dados) return;
    const c = dados.compromissos.find(x => String(x.id) === String(abrirCompId));
    if (c) { setJanela({ comp: c }); setAbrirCompId(null); }
  }, [abrirCompId, dados]); // eslint-disable-line react-hooks/exhaustive-deps
  const eventosDoDia = (d) => [
    ...(dados?.compromissos || []).filter(c => inicioDia(c.inicio) <= d && inicioDia(c.fim) >= d),
    ...(dados?.prazos || []).filter(p => mesmoDia(new Date(p.prazo), d)).map(p => ({ ...p, __prazo: true })),
  ].sort((a, b) => new Date(a.__prazo ? a.prazo : a.inicio) - new Date(b.__prazo ? b.prazo : b.inicio));
  const clicar = (e) => (e.__prazo ? abrirTarefa(e.id) : setJanela({ comp: e }));
  const passo = (n) => setRef(r => (modo === 'dia' ? somaDias(r, n) : modo === 'semana' ? somaDias(r, 7 * n) : new Date(r.getFullYear(), r.getMonth() + n, 1)));
  const titulo = modo === 'mes' ? ref.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
    : modo === 'semana' ? `${intervalo[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} – ${somaDias(intervalo[1], -1).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}`
    : ref.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
  const hoje = new Date();
  const dias = modo === 'dia' ? [ref] : Array.from({ length: modo === 'semana' ? 7 : 42 }, (_, i) => somaDias(intervalo[0], i));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button onClick={() => passo(-1)} aria-label="Anterior" className={btnCls}><ChevronLeft size={15} /></button>
          <button onClick={() => setRef(inicioDia(new Date()))} className={btnCls}>Hoje</button>
          <button onClick={() => passo(1)} aria-label="Próximo" className={btnCls}><ChevronRight size={15} /></button>
        </div>
        <p className="text-sm font-semibold text-[var(--c-texto)]">{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</p>
        <div className="ml-auto flex gap-1 rounded-xl bg-[var(--c-borda)]/40 p-1">
          {[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([k, n]) => (
            <button key={k} onClick={() => setModo(k)} className={`px-3 py-1.5 rounded-lg text-xs ${modo === k ? 'bg-[var(--c-superficie)] text-[var(--c-texto)] font-semibold shadow-sm' : 'text-[var(--c-suave)]'}`}>{n}</button>
          ))}
        </div>
        <button onClick={() => setJanela({ dia: modo === 'dia' ? ref : new Date() })} className={btnPrim} style={{ background: NAVY }}><Plus size={14} /> Compromisso</button>
      </div>
      {!dados ? <div className="flex justify-center py-10"><Spinner size={24} /></div> : modo === 'dia' ? (
        <div className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-3 space-y-2 min-h-[240px]">
          {!eventosDoDia(ref).length && <p className="text-sm text-[var(--c-suave)] text-center py-10">Nada marcado para este dia.</p>}
          {eventosDoDia(ref).map(e => (
            <button key={`${e.__prazo ? 't' : 'c'}${e.id}`} onClick={() => clicar(e)} className={`w-full text-left rounded-xl px-3 py-2.5 border ${e.__prazo ? 'border-amber-500/30 bg-amber-500/10' : 'border-[#85B7EB]/50 bg-[#E6ECF8]/60 dark:bg-sky-500/10'}`}>
              <p className="text-xs text-[var(--c-suave)]">{e.__prazo ? `Prazo da tarefa · ${fmtHora(e.prazo)} · ${e.responsavel_nome || ''}` : e.dia_inteiro ? 'Dia inteiro' : `${fmtHora(e.inicio)} – ${fmtHora(e.fim)}`}</p>
              <p className="text-sm font-semibold text-[var(--c-texto)]">{e.titulo}</p>
              {!e.__prazo && (e.local || e.pessoas?.length > 0) && <p className="text-[11px] text-[var(--c-suave)] truncate">{e.local}{e.local && e.pessoas?.length ? ' · ' : ''}{e.pessoas?.length ? `${e.pessoas.length + 1} participantes` : ''}</p>}
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] overflow-x-auto">
          <div className="grid grid-cols-7 min-w-[640px]">
            {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((n, i) => (
              <div key={n} className="px-2 py-2 text-[11px] font-semibold text-[var(--c-suave)] border-b border-[var(--c-borda)]">{n}{modo === 'semana' && ` ${dias[i].getDate()}`}</div>
            ))}
            {dias.map(d => {
              const evs = eventosDoDia(d);
              const foraMes = modo === 'mes' && d.getMonth() !== ref.getMonth();
              return (
                <div key={d.toISOString()} onDoubleClick={() => setJanela({ dia: d })}
                  className={`border-b border-r border-[var(--c-borda)] p-1.5 space-y-1 ${modo === 'semana' ? 'min-h-[300px]' : 'min-h-[96px]'} ${foraMes ? 'opacity-40' : ''}`}>
                  {modo === 'mes' && <p className={`text-[11px] w-6 h-6 rounded-full flex items-center justify-center ${mesmoDia(d, hoje) ? 'bg-[#042f8e] text-white font-bold' : 'text-[var(--c-suave)]'}`}>{d.getDate()}</p>}
                  {modo === 'semana' && mesmoDia(d, hoje) && <div className="h-0.5 rounded bg-[#042f8e]" />}
                  {evs.slice(0, modo === 'mes' ? 3 : 20).map(e => <ChipEvento key={`${e.__prazo ? 't' : 'c'}${e.id}`} e={e} compacto={modo === 'mes'} onClick={() => clicar(e)} />)}
                  {modo === 'mes' && evs.length > 3 && <button onClick={() => { setModo('dia'); setRef(inicioDia(d)); }} className="text-[10px] text-[var(--c-destaque)]">+{evs.length - 3} mais</button>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--c-suave)]">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-[#E6ECF8] border border-[#85B7EB]" /> Compromisso / reunião</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500/20 border border-amber-500/40" /> Prazo de tarefa</span>
        <span>Clique duas vezes num dia para marcar um compromisso.</span>
      </div>
      {janela && <JanelaCompromisso comp={janela.comp} dia={janela.dia} usuarios={usuarios} eu={eu} onFechar={() => setJanela(null)} onSalvo={() => { setJanela(null); carregar(); }} />}
    </div>
  );
}

export default function AgendaBoxer() {
  const { usuario } = useAuth();
  const [params, setParams] = useSearchParams();
  const aba = params.get('aba') === 'agenda' || params.get('compromisso') ? 'agenda' : 'tarefas';
  const [usuarios, setUsuarios] = useState([]);
  const [abrirId, setAbrirIdState] = useState(() => Number(params.get('tarefa')) || null);
  const [abrirCompId, setAbrirCompId] = useState(() => params.get('compromisso') || null);
  useEffect(() => { agendaService.usuarios().then(r => setUsuarios(r.data.usuarios || [])).catch(() => {}); }, []);
  // Link do sino (/agenda?tarefa=12) chegando com a tela já aberta
  useEffect(() => {
    const t = Number(params.get('tarefa'));
    if (t) setAbrirIdState(t);
    if (params.get('compromisso')) setAbrirCompId(params.get('compromisso'));
  }, [params]);
  const setAbrirId = (id) => {
    setAbrirIdState(id);
    if (!id && params.get('tarefa')) { const p = new URLSearchParams(params); p.delete('tarefa'); setParams(p, { replace: true }); }
  };
  const trocarAba = (a) => { const p = new URLSearchParams(); if (a === 'agenda') p.set('aba', 'agenda'); setParams(p, { replace: true }); };
  const eu = { id: usuario?.id, nome: usuario?.nome };
  return (
    <div className="space-y-5 max-w-[1500px] mx-auto">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center text-white" style={{ background: NAVY }}><CalendarCheck size={20} /></span>
        <div>
          <h1 className="text-lg font-bold text-[var(--c-texto)]">Agenda Boxer</h1>
          <p className="text-xs text-[var(--c-suave)]">Tarefas e compromissos entre colaboradores · você vê só o que é seu ou compartilhado com você</p>
        </div>
        <div className="flex gap-1 rounded-xl bg-[var(--c-borda)]/40 p-1 sm:ml-6">
          {[['tarefas', 'Tarefas', CheckSquare], ['agenda', 'Agenda', CalendarDays]].map(([k, n, I]) => (
            <button key={k} onClick={() => trocarAba(k)} className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-sm ${aba === k ? 'bg-[var(--c-superficie)] text-[var(--c-texto)] font-semibold shadow-sm' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}><I size={15} /> {n}</button>
          ))}
        </div>
      </div>
      {aba === 'tarefas'
        ? <AbaTarefas usuarios={usuarios} eu={eu} abrirId={abrirId} setAbrirId={setAbrirId} />
        : <AbaAgenda usuarios={usuarios} eu={eu} abrirTarefa={(id) => { trocarAba('tarefas'); setAbrirIdState(id); }} abrirCompId={abrirCompId} setAbrirCompId={setAbrirCompId} />}
    </div>
  );
}
