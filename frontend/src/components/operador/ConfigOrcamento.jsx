// ============================================================
// components/operador/ConfigOrcamento.jsx — Configurações da tela de Orçamentos
// ============================================================
// Só admin. Colunas (fases) da tela e os campos de cada uma, gravados no
// banco do B-Requisições (nada vai para o Pipefy). "Formulário inicial" =
// campos do botão Novo card. Tudo é editado aqui e gravado em "Salvar".
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import { campoAutoLogin, TIPOS_AUTO_LOGIN } from '../../lib/campoLogin';
import { X, Plus, Settings, ChevronUp, ChevronDown, Trash2, Pencil, Check, GripVertical, Tag, Copy } from 'lucide-react';
import { pedidosOrcamentoService, basesService } from '../../services/api';
import { Spinner } from '../ui';

// Valores da condição: texto (um) ou lista (vários)
const valoresCondicao = (v) => (Array.isArray(v) ? v : [v]).map(x => String(x ?? '').trim()).filter(Boolean);

export const TIPOS_CAMPO = [
  { tipo: 'texto', nome: 'Texto curto', sigla: 'Aa' },
  { tipo: 'longo', nome: 'Texto longo', sigla: '¶' },
  { tipo: 'anexo', nome: 'Fotos / anexo', sigla: 'IMG' },
  { tipo: 'checkbox', nome: 'Checkbox', sigla: '☐' },
  { tipo: 'responsavel', nome: 'Responsável', sigla: 'RS' },
  { tipo: 'data', nome: 'Data', sigla: 'DT' },
  { tipo: 'datahora', nome: 'Data e hora', sigla: 'DH' },
  { tipo: 'vencimento', nome: 'Data de vencimento', sigla: 'DV' },
  { tipo: 'etiquetas', nome: 'Etiquetas', sigla: '#' },
  { tipo: 'email', nome: 'E-mail', sigla: '@' },
  { tipo: 'telefone', nome: 'Telefone', sigla: 'TEL' },
  { tipo: 'lista', nome: 'Seleção de lista', sigla: '▾' },
  { tipo: 'unica', nome: 'Seleção de única opção', sigla: '◉' },
  { tipo: 'numero', nome: 'Numérico', sigla: '12' },
  { tipo: 'moeda', nome: 'Moeda', sigla: 'R$' },
  { tipo: 'documento', nome: 'CPF / CNPJ', sigla: 'DOC' },
  { tipo: 'conexao', nome: 'Lista do B-Requisições', sigla: '⇄', boxer: true },
  { tipo: 'registro', nome: 'Registro (descrição e valor)', sigla: '$', boxer: true },
  // Só nas telas criadas pelo admin (o servidor diz quais tipos aceita)
  { tipo: 'ns', nome: 'Nº de NS (automático)', sigla: 'NS', boxer: true, so: true },
];
const TIPO = Object.fromEntries(TIPOS_CAMPO.map(t => [t.tipo, t]));
const COM_OPCOES = ['lista', 'unica', 'checkbox', 'etiquetas'];
// Cores sugeridas para as etiquetas (cada opção nova pega a próxima)
export const CORES_ETIQUETA = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#64748b'];
function comOpcao(c, txt) {
  const t = String(txt || '').trim();
  if (!t || c.opcoes.includes(t)) return c;
  const n = { ...c, opcoes: [...c.opcoes, t] };
  if (c.tipo === 'etiquetas') n.cores = { ...(c.cores || {}), [t]: CORES_ETIQUETA[c.opcoes.length % CORES_ETIQUETA.length] };
  return n;
}
const CORES = ['#64748b', '#f43f5e', '#0ea5e9', '#6366f1', '#3b82f6', '#f59e0b', '#a855f7', '#14b8a6',
  '#eab308', '#06b6d4', '#f97316', '#ef4444', '#84cc16', '#22c55e', '#71717a', '#ec4899'];
const LISTAS = ['Modelos de máquina'];
// Tipo de campo do Pipefy → tipo daqui (para trazer os campos que já existem nas fases)
const TIPO_DO_PIPEFY = {
  short_text: 'texto', long_text: 'longo', attachment: 'anexo', checklist_vertical: 'checkbox', checklist_horizontal: 'checkbox',
  assignee_select: 'responsavel', date: 'data', datetime: 'datahora', due_date: 'vencimento', label_select: 'etiquetas',
  email: 'email', phone: 'telefone', select: 'lista', radio_vertical: 'unica', radio_horizontal: 'unica', number: 'numero',
  currency: 'moeda', cpf: 'documento', cnpj: 'documento', connector: 'conexao', time: 'texto',
};

let seq = 0;
const tempId = () => `novo_${Date.now().toString(36)}_${++seq}`;

const inp = 'w-full bg-[var(--c-fundo)] border border-[var(--c-borda)] rounded-lg px-2.5 py-2 text-sm text-[var(--c-texto)] focus:outline-none focus:border-[var(--c-destaque)]';

function Sigla({ tipo }) {
  return <span className="w-7 h-6 shrink-0 rounded-md bg-[var(--c-fundo)] text-[var(--c-destaque-claro)] text-[10px] font-bold flex items-center justify-center">{TIPO[tipo]?.sigla || '?'}</span>;
}

// Base de registros do campo "Registro" (ex.: Peças em Geral) — escolhe uma existente ou cria
function BaseDoCampo({ valor, onChange, inp, semValor = false }) {
  const [bases, setBases] = useState(null);
  const [nova, setNova] = useState('');
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => { basesService.listar().then(r => setBases(r.data.bases.filter(b => (b.com_valor !== false) !== semValor))).catch(e => setErro(e.response?.data?.erro || 'Não consegui carregar as bases.')); }, []);
  async function criar() {
    const nome = nova.replace(/\s+/g, ' ').trim();
    if (nome.length < 2) return;
    setCriando(true); setErro('');
    try {
      const { data } = await basesService.criar(nome, !semValor);
      const r = await basesService.listar(); setBases(r.data.bases.filter(b => (b.com_valor !== false) !== semValor));
      onChange(semValor ? `base:${data.base.id}` : String(data.base.id)); setNova('');
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao criar a base.'); }
    finally { setCriando(false); }
  }
  const idSel = Number(String(valor || '').replace(/^base:/, '')) || 0;
  const baseSel = (bases || []).find(b => b.id === idSel) || null;
  // Trazer do Pipefy a base de peças (descrição e preço), em partes até terminar
  const [trazendo, setTrazendo] = useState('');
  async function trazerPipefy() {
    if (!confirm('Trazer do Pipefy a base de peças (descrição e preço)?\n\nSó lê o Pipefy. Se a base já foi trazida antes, os registros são atualizados.')) return;
    setErro(''); setTrazendo('Lendo o Pipefy…');
    try {
      let cursor = null, baseId = baseSel?.pipefy_tabela ? baseSel.id : null, r;
      do {
        ({ data: r } = await basesService.importarPipefy(cursor, baseId));
        baseId = r.base.id; cursor = r.cursor;
        setTrazendo(`${r.total} registro(s) em "${r.base.nome}"…`);
      } while (!r.terminou);
      const l = await basesService.listar(); setBases(l.data.bases.filter(b => (b.com_valor !== false) !== semValor));
      onChange(String(r.base.id));
      setTrazendo(`Pronto: ${r.total} registro(s) em "${r.base.nome}".`);
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao trazer do Pipefy.'); setTrazendo(''); }
  }
  async function excluir() {
    if (!baseSel) return;
    if (!confirm(`Excluir ${semValor ? 'a lista' : 'a base'} "${baseSel.nome}" e os ${baseSel.registros} registro(s) dela? Os cards que já usaram continuam com o que foi escolhido.`)) return;
    setCriando(true); setErro('');
    try {
      await basesService.excluir(baseSel.id);
      const r = await basesService.listar(); setBases(r.data.bases.filter(b => (b.com_valor !== false) !== semValor));
      onChange(semValor ? 'Modelos de máquina' : null);
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao excluir.'); }
    finally { setCriando(false); }
  }
  return (
    <div className="space-y-1.5">
      <label className="block text-[11px] text-[var(--c-suave)] space-y-1">{semValor ? 'Lista' : 'Base dos registros'}
        <div className="flex gap-1.5">
        <select value={valor || ''} onChange={e => onChange(e.target.value || null)} className={inp}>
          <option value="">{bases ? (semValor ? 'Escolha a lista…' : 'Escolha a base…') : 'Carregando…'}</option>
          {semValor && <option value="Modelos de máquina">Modelos de máquina</option>}
          {(bases || []).map(b => <option key={b.id} value={semValor ? `base:${b.id}` : String(b.id)}>{b.nome} ({b.registros})</option>)}
        </select>
        {baseSel && (
          <button type="button" onClick={excluir} disabled={criando} title={`Excluir ${semValor ? 'a lista' : 'a base'} "${baseSel.nome}"`}
            className="shrink-0 px-2.5 rounded-lg border border-[var(--c-borda)] text-[var(--c-suave)] hover:text-red-400 hover:border-red-400/50 disabled:opacity-40"><Trash2 size={13} /></button>
        )}
        </div>
      </label>
      <div className="flex gap-1.5">
        <input value={nova} onChange={e => setNova(e.target.value)} placeholder={semValor ? 'Nova lista (ex.: Forma de envios)' : 'Nova base (ex.: Peças em Geral)'} className={inp}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); criar(); } }} />
        <button type="button" onClick={criar} disabled={criando || nova.trim().length < 2}
          className="px-3 rounded-lg border border-[var(--c-borda)] bg-[var(--c-cartao)] text-xs font-semibold text-[var(--c-destaque-claro)] disabled:opacity-40">{criando ? '...' : 'Criar'}</button>
      </div>
      {!semValor && (
        <button type="button" onClick={trazerPipefy} disabled={!!trazendo && !trazendo.startsWith('Pronto')}
          className="w-full px-3 py-1.5 rounded-lg border border-[var(--c-borda)] bg-[var(--c-cartao)] text-xs font-semibold text-[var(--c-destaque-claro)] disabled:opacity-50">
          {trazendo && !trazendo.startsWith('Pronto') ? trazendo : 'Trazer base de peças do Pipefy (descrição e preço)'}
        </button>
      )}
      {trazendo.startsWith('Pronto') && <p className="text-[11px] text-green-400">{trazendo}</p>}
      {erro && <p className="text-[11px] text-red-400">{erro}</p>}
      <p className="text-[10px] text-[var(--c-suave)]">{semValor
        ? 'No card, quem preenche escolhe um registro desta lista (só descrição) ou usa “+ Criar registro”. A mesma lista pode ser usada em outros campos, no Orçamento e na Lojinha.'
        : 'No card, quem preenche escolhe um registro (descrição e valor) desta base ou usa “+ Criar registro”. A mesma base pode ser usada em outros campos, no Orçamento e na Lojinha.'} Colunas, registros e valores: tela Databases.</p>
    </div>
  );
}

// Prévia do campo como ele aparece no card
function Previa({ campo }) {
  const ops = (campo.opcoes || []).join(' · ') || 'Selecione…';
  if (campo.tipo === 'longo') return <div className="h-14 rounded-lg bg-[var(--c-fundo)] border border-[var(--c-borda)]" />;
  if (campo.tipo === 'lista' || campo.tipo === 'unica') return <div className="h-8 rounded-lg bg-[var(--c-fundo)] border border-[var(--c-borda)] flex items-center justify-between px-2.5 text-[11px] text-[var(--c-suave)]"><span className="truncate">{ops}</span><span>▾</span></div>;
  if (campo.tipo === 'anexo') return <div className="h-12 rounded-lg border-2 border-dashed border-[var(--c-borda-forte)] flex items-center justify-center text-[11px] text-[var(--c-suave)]">Adicionar foto ou arquivo</div>;
  if (campo.tipo === 'etiquetas' && (campo.opcoes || []).length) return <div className="flex flex-wrap gap-1.5">{campo.opcoes.map(o => <span key={o} className="px-2 py-0.5 rounded-full text-[10px] font-semibold text-white" style={{ background: campo.cores?.[o] || '#64748b' }}>{o}</span>)}</div>;
  if (campo.tipo === 'checkbox' || campo.tipo === 'etiquetas') return <div className="flex items-center gap-2 text-[11px] text-[var(--c-suave)]"><span className="w-3.5 h-3.5 rounded border border-[var(--c-borda-forte)]" />{ops}</div>;
  if (campo.tipo === 'ns') return <div className="text-xs font-semibold font-mono text-[var(--c-destaque-claro)]">#123 · gerado pelo sistema</div>;
  if (campo.tipo === 'registro') return <div className="rounded-lg border border-[var(--c-borda)] p-2 text-[11px] text-[var(--c-suave)]"><span className="font-semibold text-[var(--c-texto)]">Descrição do registro</span> · Base · Valor R$</div>;
  if (campo.tipo === 'conexao' && campo.pipefy_campo) return <div className="text-xs font-semibold text-sky-400">Conexão do Pipefy</div>;
  if (campo.tipo === 'conexao') return <div className="text-xs font-semibold text-[var(--c-destaque-claro)]">+ Selecionar na lista{String(campo.lista || '').startsWith('base:') ? '' : ` “${campo.lista || LISTAS[0]}”`}</div>;
  return <div className="h-8 rounded-lg bg-[var(--c-fundo)] border border-[var(--c-borda)]" />;
}

// servico: { config(), salvarConfig(dados), estrutura?() } — padrão: Orçamentos.
// semInicio: esconde a aba "Formulário inicial" (quadros com formulário próprio, ex.: Lojinha).
export default function ConfigOrcamento({ onFechar, onSalvo, colunaInicial = null, servico = null, titulo = 'Configurações — Pedidos de Orçamento', semInicio = false }) {
  const svc = servico || pedidosOrcamentoService;
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [colunas, setColunas] = useState([]);   // { chave | chave_temp, nome, cor, so_admin, arquivada, sistema, zen, fase_pipefy }
  const [campos, setCampos] = useState([]);
  const [tiposServ, setTiposServ] = useState(null); // tipos que o servidor desta tela aceita     // { id | uid, coluna, tipo, rotulo, descricao, obrigatorio, opcoes, lista }
  const [aba, setAba] = useState(colunaInicial === 'inicio' && !semInicio ? 'inicio' : 'colunas');    // 'inicio' | 'colunas'
  const [colSel, setColSel] = useState(null);
  const [campoSel, setCampoSel] = useState(null);
  const [novaOpcao, setNovaOpcao] = useState('');
  const [nova, setNova] = useState(null);       // formulário "Incluir coluna nova"
  const [alterado, setAlterado] = useState(false);
  const [avisoImport, setAvisoImport] = useState('');

  // fases = estrutura do pipe (leitura): as colunas que ainda não trouxeram os campos
  // da sua fase do Pipefy recebem esses campos aqui, para editar (grava no Salvar)
  function carregarDe(data, fases = null) {
    const cols = data.colunas.map(c => ({ ...c }));
    const lista = data.campos.map(c => ({ ...c, uid: `id_${c.id}`, opcoes: Array.isArray(c.opcoes) ? c.opcoes : [],
      condicao: c.condicao?.campo ? { campo: `id_${c.condicao.campo}`, valor: valoresCondicao(c.condicao.valor) } : null,
      visivel: c.visivel?.campo ? { campo: `id_${c.visivel.campo}`, valor: valoresCondicao(c.visivel.valor) } : null }));
    const trazidas = [];
    if (Array.isArray(fases)) {
      for (const col of cols) {
        if (col.campos_importados || !col.fase_pipefy) continue;
        const fase = fases.find(f => String(f.faseId) === String(col.fase_pipefy));
        if (!fase) continue;
        const ja = new Set(lista.filter(c => c.coluna === col.chave).map(c => c.pipefy_campo).filter(Boolean));
        const novos = (fase.campos || []).filter(f => !f.boxer && TIPO_DO_PIPEFY[f.tipo] && !ja.has(f.id)).map(f => ({
          uid: tempId(), coluna: col.chave, tipo: TIPO_DO_PIPEFY[f.tipo], rotulo: f.rotulo || 'Campo', descricao: '',
          obrigatorio: !!f.obrigatorio, opcoes: Array.isArray(f.opcoes) ? f.opcoes.map(String) : [], lista: null, pipefy_campo: f.id,
        }));
        col.campos_importados = true;
        lista.push(...novos);
        if (novos.length) trazidas.push(col.nome);
      }
    }
    setColunas(cols);
    setCampos(lista);
    if (trazidas.length) { setAlterado(true); setAvisoImport(`Campos das fases do Pipefy carregados em: ${trazidas.join(', ')}. Clique em Salvar configuração para gravar.`); }
    setColSel(s => {
      const ok = k => k && data.colunas.some(c => c.chave === k);
      return ok(s) ? s : ok(colunaInicial) ? colunaInicial : data.colunas[0]?.chave || null;
    });
  }
  useEffect(() => {
    Promise.all([svc.config(), svc.estrutura ? svc.estrutura().then(r => r.data.fases).catch(() => null) : Promise.resolve(null)])
      .then(([{ data }, fases]) => { setTiposServ(Array.isArray(data?.tipos) ? data.tipos : null); carregarDe(data, fases); })
      .catch(e => setErro(e.response?.data?.erro || 'Não consegui carregar a configuração.'))
      .finally(() => setCarregando(false));
  }, []);

  const keyCol = (c) => c.chave || c.chave_temp;
  const colAtual = colunas.find(c => keyCol(c) === colSel) || null;
  const chaveAtual = aba === 'inicio' ? 'inicio' : colSel;
  const camposAtuais = useMemo(() => campos.filter(c => c.coluna === chaveAtual), [campos, chaveAtual]);
  const campoAtual = campos.find(c => c.uid === campoSel) || null;
  const qtdPorColuna = useMemo(() => campos.reduce((m, c) => ({ ...m, [c.coluna]: (m[c.coluna] || 0) + 1 }), {}), [campos]);

  const mudou = () => setAlterado(true);
  // Campo "Selecionar na lista" com lista salva (base:<id>): as opções são os registros da lista
  const baseDoCampo = (o) => (o?.tipo === 'conexao' && /^base:\d+$/.test(String(o.lista || '')) ? Number(String(o.lista).slice(5)) : 0);
  const [opcBase, setOpcBase] = useState({});
  useEffect(() => {
    const ids = [...new Set(campos.map(baseDoCampo).filter(Boolean))].filter(id => !(id in opcBase));
    for (const id of ids) {
      setOpcBase(m => ({ ...m, [id]: null }));
      basesService.registros(id)
        .then(r => setOpcBase(m => ({ ...m, [id]: [...new Set((r.data.registros || []).map(x => String(x.descricao || '').trim()).filter(Boolean))] })))
        .catch(() => setOpcBase(m => ({ ...m, [id]: [] })));
    }
  }, [campos]); // eslint-disable-line react-hooks/exhaustive-deps
  const opcoesDe = (o) => (baseDoCampo(o) ? opcBase[baseDoCampo(o)] || [] : o?.opcoes || []);
  // Campos com opções que podem condicionar outro: os desta coluna primeiro, depois os das outras colunas (o valor fica no card)
  const nomeColuna = (k) => colunas.find(c => keyCol(c) === k)?.nome || 'Formulário inicial';
  const refsCondicao = (alvo) => {
    const ok = campos.filter(o => o.uid !== alvo.uid && ((COM_OPCOES.includes(o.tipo) && (o.opcoes || []).length) || baseDoCampo(o)));
    return [...ok.filter(o => o.coluna === alvo.coluna), ...ok.filter(o => o.coluna !== alvo.coluna)];
  };
  const mudarCampo = (uid, fn) => { setCampos(l => l.map(c => (c.uid === uid ? fn({ ...c }) : c))); mudou(); };
  const mudarColuna = (k, fn) => { setColunas(l => l.map(c => (keyCol(c) === k ? fn({ ...c }) : c))); mudou(); };

  function addCampo(tipo) {
    if (!chaveAtual) return;
    const novo = { uid: tempId(), coluna: chaveAtual, tipo, rotulo: TIPO[tipo].nome, descricao: '', obrigatorio: false,
      opcoes: tipo === 'lista' || tipo === 'unica' ? ['Opção 1', 'Opção 2'] : tipo === 'checkbox' ? ['Sim'] : [],
      lista: tipo === 'conexao' ? LISTAS[0] : null };
    setCampos(l => [...l, novo]); setCampoSel(novo.uid); setNovaOpcao(''); mudou();
  }
  function moverCampo(uid, d) {
    setCampos(l => {
      const daCol = l.filter(c => c.coluna === chaveAtual);
      const i = daCol.findIndex(c => c.uid === uid), j = i + d;
      if (i < 0 || j < 0 || j >= daCol.length) return l;
      const a = daCol[i], b = daCol[j];
      return l.map(c => (c.uid === a.uid ? b : c.uid === b.uid ? a : c));
    });
    mudou();
  }
  // Arrastar e soltar: o campo arrastado vai para a posição do campo sob o mouse
  const [arrastando, setArrastando] = useState(null);
  function reposicionar(uid, alvo) {
    if (!uid || uid === alvo) return;
    setCampos(l => {
      const daCol = l.filter(c => c.coluna === chaveAtual);
      const de = daCol.findIndex(c => c.uid === uid), para = daCol.findIndex(c => c.uid === alvo);
      if (de < 0 || para < 0) return l;
      const nova = [...daCol];
      const [item] = nova.splice(de, 1);
      nova.splice(para, 0, item);
      let i = 0;
      return l.map(c => (c.coluna === chaveAtual ? nova[i++] : c));
    });
    mudou();
  }
  // Duplicar: cópia com tudo que já foi configurado (tipo, opções, cores, etiquetas, condições…), logo abaixo do original
  function duplicarCampo(uid) {
    const orig = campos.find(c => c.uid === uid);
    if (!orig) return;
    const copia = { ...JSON.parse(JSON.stringify(orig)), uid: tempId(), id: undefined, pipefy_campo: null, rotulo: `${orig.rotulo} (cópia)` };
    if (copia.tipo === 'conexao' && !copia.lista) copia.lista = LISTAS[0];
    setCampos(l => { const i = l.findIndex(c => c.uid === uid); const n = [...l]; n.splice(i + 1, 0, copia); return n; });
    setCampoSel(copia.uid); setNovaOpcao(''); mudou();
  }
  function removerCampo(uid) {
    setCampos(l => l.filter(c => c.uid !== uid)); if (campoSel === uid) setCampoSel(null); mudou();
  }
  function moverColuna(d) {
    setColunas(l => {
      const i = l.findIndex(c => keyCol(c) === colSel), j = i + d;
      if (i < 0 || j < 0 || j >= l.length) return l;
      const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n;
    });
    mudou();
  }
  function excluirColuna() {
    if (!colAtual || colAtual.sistema) return;
    if (!confirm(`Excluir a coluna "${colAtual.nome}"? Os campos dela também saem.`)) return;
    const k = keyCol(colAtual);
    setColunas(l => l.filter(c => keyCol(c) !== k));
    setCampos(l => l.filter(c => c.coluna !== k));
    const resto = colunas.filter(c => keyCol(c) !== k);
    setColSel(resto[0] ? keyCol(resto[0]) : null); setCampoSel(null); mudou();
  }
  function criarColuna() {
    const nome = (nova?.nome || '').trim();
    if (!nome) return;
    if (colunas.some(c => c.nome.trim().toLowerCase() === nome.toLowerCase())) { setErro(`Já existe uma coluna "${nome}".`); return; }
    const col = { chave_temp: tempId(), nome, cor: nova.cor, so_admin: nova.quem === 'admin', arquivada: false, sistema: false };
    setColunas(l => { const n = [...l]; n.splice(Number(nova.pos) + 1, 0, col); return n; });
    setColSel(col.chave_temp); setCampoSel(null); setNova(null); setAba('colunas'); setErro(''); mudou();
  }

  async function salvar() {
    setSalvando(true); setErro('');
    try {
      const { data } = await svc.salvarConfig({
        colunas: colunas.map(c => ({ chave: c.chave || null, chave_temp: c.chave_temp || null, nome: c.nome, cor: c.cor, so_admin: c.so_admin, arquivada: c.arquivada, campos_importados: !!c.campos_importados, destinos: Array.isArray(c.destinos) ? c.destinos : null,
          destinos_admin: c.destinos_admin === 'todas' || Array.isArray(c.destinos_admin) ? c.destinos_admin : null,
          regras: Array.isArray(c.regras) ? c.regras.filter(r => r?.destino && r?.campo && valoresCondicao(r.valores).length) : null })),
        campos: campos.map(c => ({ id: c.id || null, coluna: c.coluna, tipo: c.tipo, rotulo: c.rotulo, descricao: c.descricao, obrigatorio: c.obrigatorio, opcoes: c.opcoes, lista: c.lista, pipefy_campo: c.pipefy_campo || null, cria_opcoes: !!c.cria_opcoes, cores: c.tipo === 'etiquetas' ? c.cores || null : null, marcas: c.tipo !== 'etiquetas' && c.marcas && Object.keys(c.marcas).length ? c.marcas : null,
          auto_login: c.auto_login === true || c.auto_login === false ? c.auto_login : null,
          uid: c.uid, condicao: c.obrigatorio && c.condicao?.campo && valoresCondicao(c.condicao?.valor).length ? c.condicao : null,
          visivel: c.visivel?.campo && valoresCondicao(c.visivel?.valor).length && campos.some(o => o.uid === c.visivel.campo) ? c.visivel : null })),
      });
      // as colunas novas ganharam chave: mantém a seleção pela posição
      const pos = colunas.findIndex(c => keyCol(c) === colSel);
      carregarDe(data);
      if (pos >= 0 && data.colunas[pos]) setColSel(data.colunas[pos].chave);
      setCampoSel(null); setAlterado(false); setAvisoImport('');
      onSalvo?.(data);
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao salvar a configuração.'); }
    finally { setSalvando(false); }
  }
  function fechar() {
    if (alterado && !confirm('Há alterações não salvas. Fechar mesmo assim?')) return;
    onFechar?.();
  }

  const abaBtn = (id, nome) => (
    <button onClick={() => { setAba(id); setCampoSel(null); }}
      className={`px-4 py-3 text-sm whitespace-nowrap border-b-2 ${aba === id ? 'border-[var(--c-destaque)] text-[var(--c-texto)] font-semibold' : 'border-transparent text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>{nome}</button>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-stretch justify-center p-2 sm:p-4" onClick={fechar}>
      <div className="w-full max-w-[1400px] flex flex-col bg-[var(--c-fundo)] border border-[var(--c-borda)] rounded-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--c-borda)] bg-[var(--c-superficie)]">
          <div className="w-9 h-9 rounded-xl bg-[var(--c-destaque)]/15 text-[var(--c-destaque-claro)] flex items-center justify-center"><Settings size={18} /></div>
          <div className="flex-1 min-w-0">
            <p className="text-base font-bold text-[var(--c-texto)]">{titulo}</p>
            <p className="text-xs text-[var(--c-suave)]">Colunas da tela e os campos de cada uma · gravado só no B-Requisições</p>
          </div>
          <button onClick={fechar} aria-label="Fechar" className="p-2 rounded-lg text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={18} /></button>
        </div>
        <div className="flex gap-1 px-5 border-b border-[var(--c-borda)] bg-[var(--c-superficie)] overflow-x-auto">
          {!semInicio && abaBtn('inicio', 'Formulário inicial (Novo card)')}
          {abaBtn('colunas', 'Colunas e campos')}
        </div>

        {carregando ? <div className="flex-1 flex items-center justify-center"><Spinner /></div> : (
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* Faixa de colunas */}
          {aba === 'colunas' && (
            <div className="px-5 pt-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-2">
                <span className="text-[11px] text-[var(--c-suave)] whitespace-nowrap mr-1">Colunas na ordem da tela:</span>
                {colunas.map(c => {
                  const k = keyCol(c), ativa = k === colSel;
                  return (
                    <button key={k} onClick={() => { setColSel(k); setCampoSel(null); }}
                      style={{ borderColor: ativa ? c.cor : undefined, background: ativa ? `${c.cor}26` : undefined }}
                      className={`whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border ${ativa ? 'font-bold text-[var(--c-texto)]' : 'border-[var(--c-borda)] bg-[var(--c-superficie)] text-[var(--c-texto)] hover:border-[var(--c-destaque)]'}`}>
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: c.cor }} />{c.nome}
                      <span className="text-[10px] text-[var(--c-suave)]">{qtdPorColuna[k] || 0}</span>
                    </button>
                  );
                })}
                <button onClick={() => setNova({ nome: '', pos: String(Math.max(0, colunas.findIndex(c => keyCol(c) === colSel))), cor: '#64748b', quem: 'admin' })}
                  className="whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-dashed border-[var(--c-borda-forte)] text-[var(--c-destaque-claro)] hover:border-[var(--c-destaque)]">
                  <Plus size={13} /> Nova coluna
                </button>
              </div>
              {nova && (
                <div className="mt-2 rounded-2xl border border-[var(--c-destaque)]/50 bg-[var(--c-superficie)] p-4 space-y-3">
                  <p className="text-sm font-bold text-[var(--c-texto)]">Incluir coluna nova</p>
                  <div className="grid gap-3 md:grid-cols-[2fr_2fr_1.3fr]">
                    <label className="text-[11px] text-[var(--c-suave)] space-y-1">Nome da coluna
                      <input autoFocus value={nova.nome} onChange={e => setNova(n => ({ ...n, nome: e.target.value }))} placeholder="Ex.: Aguardando peça do fornecedor" className={inp}
                        onKeyDown={e => e.key === 'Enter' && criarColuna()} />
                    </label>
                    <label className="text-[11px] text-[var(--c-suave)] space-y-1">Posição na tela
                      <select value={nova.pos} onChange={e => setNova(n => ({ ...n, pos: e.target.value }))} className={inp}>
                        <option value="-1">No início (antes de todas)</option>
                        {colunas.map((c, i) => <option key={keyCol(c)} value={String(i)}>Depois de “{c.nome}”</option>)}
                      </select>
                    </label>
                    <label className="text-[11px] text-[var(--c-suave)] space-y-1">Quem tira cards dela
                      <select value={nova.quem} onChange={e => setNova(n => ({ ...n, quem: e.target.value }))} className={inp}>
                        <option value="admin">Só administrador e operador tiram cards dela</option>
                        <option value="todos">Todos que mexem na tela</option>
                      </select>
                    </label>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-[var(--c-suave)]">Cor da coluna</span>
                    <div className="flex flex-wrap gap-1.5">
                      {CORES.map(cor => <button key={cor} onClick={() => setNova(n => ({ ...n, cor }))} aria-label={cor} className="w-6 h-6 rounded-full border-2" style={{ background: cor, borderColor: nova.cor === cor ? 'var(--c-texto)' : 'transparent' }} />)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] text-[var(--c-suave)]">Prévia:</span>
                    <span className="px-3 py-1 rounded-xl text-xs font-bold text-[var(--c-texto)] border" style={{ borderColor: nova.cor, background: `${nova.cor}26` }}>{nova.nome.trim() || 'Nome da coluna'}</span>
                    <span className="flex-1" />
                    <button onClick={() => setNova(null)} className="px-3 py-2 rounded-lg text-xs text-[var(--c-suave)] hover:text-[var(--c-texto)]">Cancelar</button>
                    <button onClick={criarColuna} disabled={!nova.nome.trim()} className="px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--c-destaque)] text-white disabled:opacity-40">Criar coluna</button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-4 p-5 items-start">
            {/* Tipos de campo */}
            <div className="flex-[0_1_230px] min-w-[200px] rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-3">
              <p className="text-sm font-bold text-[var(--c-texto)]">Tipos de campo</p>
              <p className="text-[11px] text-[var(--c-suave)] mb-2">Clique para adicionar em <b className="text-[var(--c-texto)]">{aba === 'inicio' ? 'Formulário inicial' : colAtual?.nome || '—'}</b></p>
              <div className="space-y-1.5">
                {TIPOS_CAMPO.filter(t => !t.so || (tiposServ || []).includes(t.tipo)).map(t => (
                  <button key={t.tipo} onClick={() => addCampo(t.tipo)} disabled={!chaveAtual}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg border border-[var(--c-borda)] bg-[var(--c-cartao)] text-xs text-[var(--c-texto)] hover:border-[var(--c-destaque)] disabled:opacity-40">
                    <Sigla tipo={t.tipo} /><span className="flex-1 text-left">{t.nome}</span>
                    {t.boxer && <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/15 rounded px-1">B-REQ</span>}
                  </button>
                ))}
              </div>
            </div>

            {/* Campos da coluna */}
            <div className="flex-[999_1_460px] min-w-0 rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--c-borda)] flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-[11px] font-semibold text-[var(--c-suave)] mb-1">{aba === 'inicio' ? 'Formulário do Novo card' : 'Coluna'}</p>
                  {aba === 'inicio'
                    ? <span className="inline-block text-lg font-extrabold rounded-xl px-3 py-1.5 text-[var(--c-destaque-claro)] bg-[var(--c-destaque)]/10">Formulário inicial</span>
                    : colAtual && <span className="inline-block text-lg font-extrabold rounded-xl px-3 py-1.5" style={{ color: colAtual.cor, background: `${colAtual.cor}1f` }}>{colAtual.nome}</span>}
                </div>
                {aba === 'colunas' && colAtual?.zen && <span className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1">Zen: {colAtual.zen}</span>}
                {aba === 'colunas' && colAtual && (
                  <button onClick={() => setCampoSel(null)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--c-borda)] bg-[var(--c-cartao)] text-xs text-[var(--c-texto)] hover:border-[var(--c-destaque)]"><Pencil size={12} /> Configurar coluna</button>
                )}
              </div>
              <div className="p-4 space-y-2">
                <p className="text-[11px] text-[var(--c-suave)]">Campos: {camposAtuais.length} · clique num campo para editar · segure e arraste para mudar a ordem</p>
                {aba === 'inicio' && <p className="text-[11px] text-[var(--c-suave)]">Sem campos aqui, o Novo card continua com o formulário de hoje. O CPF/CNPJ do cliente (busca no Zen) aparece sempre.</p>}
                {!camposAtuais.length && <div className="border-2 border-dashed border-[var(--c-borda)] rounded-xl py-8 text-center text-xs text-[var(--c-suave)]">Nenhum campo. Escolha um tipo de campo à esquerda.</div>}
                {camposAtuais.map(c => (
                  <div key={c.uid} onClick={() => { setCampoSel(c.uid); setNovaOpcao(''); }}
                    draggable onDragStart={e => { setArrastando(c.uid); e.dataTransfer.effectAllowed = 'move'; }}
                    onDragOver={e => { e.preventDefault(); if (arrastando && arrastando !== c.uid) reposicionar(arrastando, c.uid); }}
                    onDragEnd={() => setArrastando(null)} onDrop={e => { e.preventDefault(); setArrastando(null); }}
                    className={`cursor-grab active:cursor-grabbing rounded-xl border p-3 ${arrastando === c.uid ? 'opacity-50 ' : ''}${campoSel === c.uid ? 'border-[var(--c-destaque)] bg-[var(--c-destaque)]/10' : 'border-[var(--c-borda)] bg-[var(--c-cartao)] hover:border-[var(--c-borda-forte)]'}`}>
                    <div className="flex items-start gap-2">
                      <GripVertical size={14} className="shrink-0 mt-1 text-[var(--c-suave)]" aria-label="Arraste para mudar a ordem" />
                      <Sigla tipo={c.tipo} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[var(--c-texto)]">{c.obrigatorio && <span className="text-red-400">* </span>}{c.rotulo}
                          {c.visivel?.campo && <span className="ml-1.5 align-middle text-[9px] font-bold uppercase tracking-wide text-sky-400 bg-sky-500/10 rounded px-1 py-0.5" title={`Aparece só quando "${campos.find(o => o.uid === c.visivel.campo)?.rotulo || '?'}" for "${valoresCondicao(c.visivel.valor).join('" ou "')}"`}>aparece se</span>}
                          {c.obrigatorio && c.condicao?.campo && <span className="ml-1.5 align-middle text-[9px] font-bold uppercase tracking-wide text-amber-400 bg-amber-500/10 rounded px-1 py-0.5" title={`Obrigatório só quando "${campos.find(o => o.uid === c.condicao.campo)?.rotulo || '?'}" for "${valoresCondicao(c.condicao.valor).join('" ou "')}"`}>condicional</span>}
                          {c.pipefy_campo && <span title="Campo que já existia na fase do Pipefy (o valor do card vem de lá)" className="ml-1.5 align-middle text-[9px] font-bold uppercase tracking-wide text-sky-400 bg-sky-500/10 rounded px-1 py-0.5">Pipefy</span>}</p>
                        {c.descricao && <p className="text-[11px] text-[var(--c-suave)]">{c.descricao}</p>}
                      </div>
                      <button onClick={e => { e.stopPropagation(); moverCampo(c.uid, -1); }} aria-label="Subir" className="p-1 rounded text-[var(--c-suave)] hover:text-[var(--c-texto)]"><ChevronUp size={14} /></button>
                      <button onClick={e => { e.stopPropagation(); moverCampo(c.uid, 1); }} aria-label="Descer" className="p-1 rounded text-[var(--c-suave)] hover:text-[var(--c-texto)]"><ChevronDown size={14} /></button>
                      <button onClick={e => { e.stopPropagation(); duplicarCampo(c.uid); }} aria-label="Duplicar" title="Duplicar campo" className="p-1 rounded text-[var(--c-suave)] hover:text-[var(--c-texto)]"><Copy size={14} /></button>
                      <button onClick={e => { e.stopPropagation(); removerCampo(c.uid); }} aria-label="Remover" className="p-1 rounded text-[var(--c-suave)] hover:text-red-400"><Trash2 size={14} /></button>
                    </div>
                    <div className="mt-2 ml-9"><Previa campo={c} /></div>
                  </div>
                ))}
              </div>
            </div>

            {/* Painel direito */}
            <div className="flex-[0_1_320px] min-w-[270px] rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 space-y-3">
              {campoAtual ? (
                <>
                  <div className="flex items-center gap-2"><Sigla tipo={campoAtual.tipo} /><p className="text-sm font-bold text-[var(--c-texto)]">Editar campo · {TIPO[campoAtual.tipo]?.nome}</p></div>
                  <label className="block text-[11px] text-[var(--c-suave)] space-y-1">Nome do campo
                    <input value={campoAtual.rotulo} onChange={e => mudarCampo(campoAtual.uid, c => ({ ...c, rotulo: e.target.value }))} className={inp} />
                  </label>
                  <label className="block text-[11px] text-[var(--c-suave)] space-y-1">Descrição (aparece embaixo do nome)
                    <input value={campoAtual.descricao || ''} onChange={e => mudarCampo(campoAtual.uid, c => ({ ...c, descricao: e.target.value }))} placeholder="Opcional" className={inp} />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--c-texto)] cursor-pointer">
                    <input type="checkbox" checked={!!campoAtual.obrigatorio} onChange={() => mudarCampo(campoAtual.uid, c => ({ ...c, obrigatorio: !c.obrigatorio }))} />
                    {aba === 'inicio' ? 'Obrigatório para criar o card' : 'Obrigatório para sair desta coluna'}
                  </label>
                  {TIPOS_AUTO_LOGIN.has(campoAtual.tipo) && !campoAtual.pipefy_campo && (
                    <div>
                      <label className="flex items-center gap-2 text-xs text-[var(--c-texto)] cursor-pointer">
                        <input type="checkbox" checked={campoAutoLogin(campoAtual)}
                          onChange={() => mudarCampo(campoAtual.uid, c => ({ ...c, auto_login: !campoAutoLogin(c) }))} />
                        Preencher com quem está logado
                      </label>
                      {campoAutoLogin(campoAtual) && <p className="text-[10px] text-[var(--c-suave)] mt-1 ml-5">
                        {aba === 'inicio' ? 'O sistema grava o nome de quem criou o card.' : 'O sistema grava o nome de quem tirou o card desta coluna.'} Ninguém edita o campo.
                      </p>}
                    </div>
                  )}
                  {(() => {
                    // Mostrar este campo só quando outro campo (com opções) desta coluna tiver um valor
                    const refs = refsCondicao(campoAtual);
                    const ref = refs.find(o => o.uid === campoAtual.visivel?.campo) || null;
                    if (!refs.length) return null;
                    return (
                      <div className="rounded-lg border border-[var(--c-borda)] bg-[var(--c-fundo)] p-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[var(--c-texto)]">Mostrar este campo</p>
                        <select value={ref ? ref.uid : ''} className={inp}
                          onChange={e => mudarCampo(campoAtual.uid, c => ({ ...c, visivel: e.target.value ? { campo: e.target.value, valor: opcoesDe(refs.find(o => o.uid === e.target.value)).slice(0, 1) } : null }))}>
                          <option value="">Sempre</option>
                          {refs.map(o => <option key={o.uid} value={o.uid}>Só quando "{o.rotulo}"{o.coluna !== campoAtual.coluna ? ` (${nomeColuna(o.coluna)})` : ''} for…</option>)}
                        </select>
                        {ref && (
                          <OpcoesCondicao opcoes={opcoesDe(ref)} valor={campoAtual.visivel?.valor}
                            onChange={v => mudarCampo(campoAtual.uid, c => ({ ...c, visivel: { ...c.visivel, valor: v } }))} />
                        )}
                        {ref && <p className="text-[10px] text-[var(--c-suave)]">Escondido, o campo não é obrigatório.</p>}
                      </div>
                    );
                  })()}
                  {campoAtual.obrigatorio && (() => {
                    // Obrigatório só quando outro campo (com opções) desta coluna tiver um valor
                    const refs = refsCondicao(campoAtual);
                    const ref = refs.find(o => o.uid === campoAtual.condicao?.campo) || null;
                    return (
                      <div className="rounded-lg border border-[var(--c-borda)] bg-[var(--c-fundo)] p-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[var(--c-texto)]">Quando é obrigatório</p>
                        <select value={ref ? ref.uid : ''} className={inp}
                          onChange={e => mudarCampo(campoAtual.uid, c => ({ ...c, condicao: e.target.value ? { campo: e.target.value, valor: opcoesDe(refs.find(o => o.uid === e.target.value)).slice(0, 1) } : null }))}>
                          <option value="">Sempre</option>
                          {refs.map(o => <option key={o.uid} value={o.uid}>Só quando "{o.rotulo}"{o.coluna !== campoAtual.coluna ? ` (${nomeColuna(o.coluna)})` : ''} for…</option>)}
                        </select>
                        {ref && (
                          <OpcoesCondicao opcoes={opcoesDe(ref)} valor={campoAtual.condicao?.valor}
                            onChange={v => mudarCampo(campoAtual.uid, c => ({ ...c, condicao: { ...c.condicao, valor: v } }))} />
                        )}
                        {!refs.length && <p className="text-[10px] text-[var(--c-suave)]">Para condicionar, crie antes um campo com opções (lista, única opção ou checkbox).</p>}
                      </div>
                    );
                  })()}
                  {COM_OPCOES.includes(campoAtual.tipo) && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-[var(--c-suave)]">Opções</p>
                      {campoAtual.opcoes.map((o, i) => (
                        <div key={`${o}-${i}`} className="space-y-1">
                        <div className="flex items-center gap-2 rounded-lg border border-[var(--c-borda)] bg-[var(--c-fundo)] px-2.5 py-1.5 text-xs text-[var(--c-texto)]">
                          {campoAtual.tipo === 'etiquetas' && (
                            <label title="Cor da etiqueta" className="relative w-4 h-4 shrink-0 rounded-full cursor-pointer ring-1 ring-white/20" style={{ background: campoAtual.cores?.[o] || '#64748b' }}>
                              <input type="color" value={campoAtual.cores?.[o] || '#64748b'} className="absolute inset-0 opacity-0 cursor-pointer"
                                onChange={e => mudarCampo(campoAtual.uid, c => ({ ...c, cores: { ...(c.cores || {}), [o]: e.target.value } }))} />
                            </label>
                          )}
                          <span className="flex-1">{o}</span>
                          {campoAtual.tipo !== 'etiquetas' && (
                            <button title="Etiqueta no card quando esta opção for escolhida" aria-label="Etiqueta no card"
                              onClick={() => mudarCampo(campoAtual.uid, c => {
                                const m = { ...(c.marcas || {}) };
                                if (m[o]) delete m[o]; else m[o] = { texto: '', cor: '#f59e0b' };
                                return { ...c, marcas: m };
                              })}
                              className={campoAtual.marcas?.[o] ? 'text-amber-400' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}><Tag size={12} /></button>
                          )}
                          <button onClick={() => mudarCampo(campoAtual.uid, c => ({ ...c, opcoes: c.opcoes.filter((_, n) => n !== i) }))} aria-label="Remover opção" className="text-[var(--c-suave)] hover:text-red-400"><X size={12} /></button>
                        </div>
                        {campoAtual.tipo !== 'etiquetas' && campoAtual.marcas?.[o] && (
                          <div className="ml-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-2 py-1.5">
                            <label title="Cor da etiqueta" className="relative w-4 h-4 shrink-0 rounded-full cursor-pointer ring-1 ring-white/20" style={{ background: campoAtual.marcas[o].cor || '#f59e0b' }}>
                              <input type="color" value={campoAtual.marcas[o].cor || '#f59e0b'} className="absolute inset-0 opacity-0 cursor-pointer"
                                onChange={e => mudarCampo(campoAtual.uid, c => ({ ...c, marcas: { ...c.marcas, [o]: { ...c.marcas[o], cor: e.target.value } } }))} />
                            </label>
                            <input value={campoAtual.marcas[o].texto || ''} placeholder="Etiqueta no card (ex.: Sem pedido de venda)" className="flex-1 min-w-0 bg-transparent text-[11px] text-[var(--c-texto)] outline-none"
                              onChange={e => mudarCampo(campoAtual.uid, c => ({ ...c, marcas: { ...c.marcas, [o]: { ...c.marcas[o], texto: e.target.value } } }))} />
                          </div>
                        )}
                        </div>
                      ))}
                      <div className="flex gap-1.5">
                        <div className="relative flex-1">
                          <input value={novaOpcao} onChange={e => setNovaOpcao(e.target.value)} placeholder="Nova opção" className={`${inp} pr-7`}
                            onKeyDown={e => { if (e.key === 'Enter' && novaOpcao.trim()) { mudarCampo(campoAtual.uid, c => comOpcao(c, novaOpcao)); setNovaOpcao(''); } }} />
                          {novaOpcao && <button onClick={() => setNovaOpcao('')} title="Limpar" className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--c-suave)]"><X size={12} /></button>}
                        </div>
                        <button onClick={() => { if (!novaOpcao.trim()) return; mudarCampo(campoAtual.uid, c => comOpcao(c, novaOpcao)); setNovaOpcao(''); }}
                          className="px-3 rounded-lg border border-[var(--c-borda)] bg-[var(--c-cartao)] text-xs font-semibold text-[var(--c-destaque-claro)]">Adicionar</button>
                      </div>
                    </div>
                  )}
                  {campoAtual.pipefy_campo && <p className="text-[11px] text-sky-400">Campo que já existia na fase do Pipefy: o valor do card continua o mesmo. Nome, descrição, obrigatório, ordem e opções mudam só aqui no B-Requisições.</p>}
                  {campoAtual.tipo === 'registro' && <BaseDoCampo valor={campoAtual.lista} inp={inp} onChange={v => mudarCampo(campoAtual.uid, c => ({ ...c, lista: v }))} />}
                  {campoAtual.tipo === 'conexao' && !campoAtual.pipefy_campo && (
                    <BaseDoCampo semValor valor={campoAtual.lista || LISTAS[0]} inp={inp} onChange={v => mudarCampo(campoAtual.uid, c => ({ ...c, lista: v || LISTAS[0] }))} />
                  )}
                  <div className="flex justify-end pt-2 border-t border-[var(--c-borda)]">
                    <button onClick={() => setCampoSel(null)} className="mt-2 px-3 py-1.5 rounded-lg text-xs text-[var(--c-suave)] hover:text-[var(--c-texto)]">Fechar</button>
                  </div>
                </>
              ) : aba === 'inicio' ? (
                <>
                  <p className="text-sm font-bold text-[var(--c-texto)]">Formulário inicial</p>
                  <p className="text-xs text-[var(--c-suave)] leading-relaxed">Campos do botão <b className="text-[var(--c-texto)]">Novo card</b>. O card criado entra na primeira coluna.</p>
                </>
              ) : colAtual ? (
                <>
                  <p className="text-sm font-bold text-[var(--c-texto)]">Configurar coluna</p>
                  <label className="block text-[11px] text-[var(--c-suave)] space-y-1">Nome da coluna
                    <input value={colAtual.nome} onChange={e => mudarColuna(colSel, c => ({ ...c, nome: e.target.value }))} className={inp} />
                  </label>
                  <div className="space-y-1">
                    <span className="text-[11px] text-[var(--c-suave)]">Cor</span>
                    <div className="flex flex-wrap gap-1.5">
                      {CORES.map(cor => <button key={cor} onClick={() => mudarColuna(colSel, c => ({ ...c, cor }))} aria-label={cor} className="w-6 h-6 rounded-full border-2" style={{ background: cor, borderColor: colAtual.cor === cor ? 'var(--c-texto)' : 'transparent' }} />)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => moverColuna(-1)} className="flex-1 py-2 rounded-lg border border-[var(--c-borda)] bg-[var(--c-cartao)] text-xs text-[var(--c-texto)] hover:border-[var(--c-destaque)]">← Mover antes</button>
                    <button onClick={() => moverColuna(1)} className="flex-1 py-2 rounded-lg border border-[var(--c-borda)] bg-[var(--c-cartao)] text-xs text-[var(--c-texto)] hover:border-[var(--c-destaque)]">Mover depois →</button>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[var(--c-texto)] cursor-pointer">
                    <input type="checkbox" checked={!!colAtual.so_admin} onChange={() => mudarColuna(colSel, c => ({ ...c, so_admin: !c.so_admin }))} />
                    Só administrador e operador movem os cards desta coluna para outra
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--c-texto)] cursor-pointer">
                    <input type="checkbox" checked={!!colAtual.arquivada} onChange={() => mudarColuna(colSel, c => ({ ...c, arquivada: !c.arquivada }))} />
                    Coluna arquivada (lista fechada na tela)
                  </label>
                  {/* Para onde os cards desta coluna podem ir (igual "Configurar mover cards" do Pipefy) — colaboradores e admin separados */}
                  {[
                    { campo: 'destinos', titulo: 'Colaboradores podem mover cards desta coluna para' },
                    { campo: 'destinos_admin', titulo: 'Admin pode mover cards desta coluna para', admin: true },
                  ].map(({ campo, titulo, admin }) => {
                    const todas = colunas.filter(x => keyCol(x) !== colSel).map(keyCol);
                    const doColab = Array.isArray(colAtual.destinos) ? colAtual.destinos : todas;
                    // Admin: null = igual aos colaboradores, 'todas' = todas, lista = só as marcadas
                    const v = colAtual[campo];
                    const igual = admin && v == null;
                    const lista = admin ? (v === 'todas' ? todas : Array.isArray(v) ? v : doColab) : doColab;
                    const vazioTodas = admin ? 'todas' : null;
                    return (
                      <div key={campo} className={`rounded-lg border p-2.5 space-y-1.5 ${admin ? 'border-amber-500/30 bg-amber-500/5' : 'border-[var(--c-borda)] bg-[var(--c-fundo)]'}`}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="flex-1 text-[11px] font-semibold text-[var(--c-texto)]">{titulo}</p>
                          <button onClick={() => mudarColuna(colSel, c => ({ ...c, [campo]: vazioTodas }))} className="text-[10px] text-[var(--c-destaque-claro)] hover:underline">todas</button>
                          <button onClick={() => mudarColuna(colSel, c => ({ ...c, [campo]: [] }))} className="text-[10px] text-[var(--c-suave)] hover:underline">nenhuma</button>
                          {admin && <button onClick={() => mudarColuna(colSel, c => ({ ...c, destinos_admin: null }))} className={`text-[10px] hover:underline ${igual ? 'text-amber-400 font-semibold' : 'text-[var(--c-suave)]'}`}>igual aos colaboradores</button>}
                        </div>
                        {colunas.filter(o => keyCol(o) !== colSel).map(o => {
                          const k = keyCol(o);
                          return (
                            <label key={k} className="flex items-center gap-2 text-xs text-[var(--c-texto)] cursor-pointer">
                              <input type="checkbox" checked={lista.includes(k)} onChange={() => mudarColuna(colSel, c => {
                                const n = lista.includes(k) ? lista.filter(x => x !== k) : [...lista, k];
                                return { ...c, [campo]: !admin && n.length === todas.length ? null : n };
                              })} />
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: o.cor }} />{o.nome}
                            </label>
                          );
                        })}
                        <p className="text-[10px] text-[var(--c-suave)]">
                          {admin ? (igual ? 'Hoje o admin segue a lista dos colaboradores. Marque/desmarque para ter uma lista só do admin.' : 'Vale só para o admin.')
                            : 'Vale para todos que não são admin. Os botões de mover do card mostram só as colunas marcadas. Movimentos automáticos (Zen) não mudam.'}
                        </p>
                      </div>
                    );
                  })}
                  {/* Regras para mover: esconde o botão de uma coluna conforme o valor de um campo */}
                  {(() => {
                    // Todo campo salvo entra na lista (os sem opções usam "preenchido" / "vazio"); os ainda não salvos aparecem avisando
                    const refs = campos.filter(c => c.id);
                    const naoSalvos = campos.filter(c => !c.id && String(c.rotulo || '').trim());
                    const regras = Array.isArray(colAtual.regras) ? colAtual.regras : [];
                    const outras = colunas.filter(o => keyCol(o) !== colSel);
                    const nomeDaColuna = (k) => (k === 'inicio' ? 'Formulário inicial' : colunas.find(o => keyCol(o) === k)?.nome || k);
                    const mudarRegra = (i, fn) => mudarColuna(colSel, c => ({ ...c, regras: (c.regras || []).map((r, j) => (j === i ? fn({ ...r }) : r)) }));
                    return (
                      <div className="rounded-lg border border-[var(--c-borda)] bg-[var(--c-fundo)] p-2.5 space-y-2">
                        <p className="text-[11px] font-semibold text-[var(--c-texto)]">Regras para mover</p>
                        {regras.map((r, i) => {
                          const ref = refs.find(c => Number(c.id) === Number(r.campo)) || null;
                          return (
                            <div key={i} className="rounded-lg border border-[var(--c-borda)] p-2 space-y-1.5">
                              <div className="flex items-center gap-2">
                                <select value={['esconder', 'somente'].includes(r.modo) ? r.modo : 'mostrar'} className="flex-1 bg-transparent text-[11px] text-[var(--c-texto)] focus:outline-none"
                                  onChange={e => mudarRegra(i, x => ({ ...x, modo: e.target.value }))}>
                                  <option value="mostrar">Mostrar o botão para</option>
                                  <option value="esconder">Esconder o botão para</option>
                                  <option value="somente">Só deixar mover para</option>
                                </select>
                                <button onClick={() => mudarColuna(colSel, c => ({ ...c, regras: (c.regras || []).filter((_, j) => j !== i) }))} aria-label="Remover regra" className="text-[var(--c-suave)] hover:text-red-400"><Trash2 size={12} /></button>
                              </div>
                              <select value={r.destino || ''} className={inp} onChange={e => mudarRegra(i, x => ({ ...x, destino: e.target.value }))}>
                                {outras.map(o => <option key={keyCol(o)} value={keyCol(o)}>{o.nome}</option>)}
                              </select>
                              <p className="text-[11px] text-[var(--c-suave)]">{r.modo === 'esconder' || r.modo === 'somente' ? 'quando o campo' : 'só quando o campo'}</p>
                              <select value={r.campo || ''} className={inp}
                                onChange={e => mudarRegra(i, x => ({ ...x, campo: Number(e.target.value) || null, valores: (() => { const f = refs.find(c => String(c.id) === e.target.value); const ops = f && COM_OPCOES.includes(f.tipo) ? (f.opcoes || []) : []; return ops.length ? ops.slice(0, 1) : ['(preenchido)']; })() }))}>
                                <option value="">Escolha o campo…</option>
                                {refs.map(c => <option key={c.id} value={c.id}>{nomeDaColuna(c.coluna)} › {c.rotulo}</option>)}
                                {naoSalvos.map(c => <option key={c.uid} value="" disabled>{nomeDaColuna(c.coluna)} › {c.rotulo} (salve a configuração para usar)</option>)}
                              </select>
                              {ref && <><p className="text-[11px] text-[var(--c-suave)]">for</p>
                                <OpcoesCondicao opcoes={['(preenchido)', '(vazio)', ...(COM_OPCOES.includes(ref.tipo) || baseDoCampo(ref) ? opcoesDe(ref) : [])]} valor={r.valores} onChange={v => mudarRegra(i, x => ({ ...x, valores: v }))} /></>}
                              {ref && (() => {
                                // 2ª condição opcional (E) - 03/12/2026
                                const ref2 = refs.find(c => Number(c.id) === Number(r.campo2)) || null;
                                return (<>
                                  <p className="text-[11px] text-[var(--c-suave)]">e o campo (opcional)</p>
                                  <select value={r.campo2 || ''} className={inp}
                                    onChange={e => mudarRegra(i, x => { const id = Number(e.target.value) || null; if (!id) { const { campo2, valores2, ...resto } = x; return resto; }
                                      const f = refs.find(c => c.id === id); const ops = f && COM_OPCOES.includes(f.tipo) ? (f.opcoes || []) : [];
                                      return { ...x, campo2: id, valores2: ops.length ? ops.slice(0, 1) : ['(preenchido)'] }; })}>
                                    <option value="">Sem segunda condição</option>
                                    {refs.map(c => <option key={c.id} value={c.id}>{nomeDaColuna(c.coluna)} › {c.rotulo}</option>)}
                                  </select>
                                  {ref2 && <><p className="text-[11px] text-[var(--c-suave)]">for</p>
                                    <OpcoesCondicao opcoes={['(preenchido)', '(vazio)', ...(COM_OPCOES.includes(ref2.tipo) || baseDoCampo(ref2) ? opcoesDe(ref2) : [])]} valor={r.valores2} onChange={v => mudarRegra(i, x => ({ ...x, valores2: v }))} /></>}
                                </>);
                              })()}
                            </div>
                          );
                        })}
                        <button disabled={!outras.length}
                          onClick={() => mudarColuna(colSel, c => ({ ...c, regras: [...(c.regras || []), { destino: keyCol(outras[0]), campo: null, valores: [], modo: 'mostrar' }] }))}
                          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-dashed border-[var(--c-borda)] text-[11px] text-[var(--c-texto)] hover:border-[var(--c-destaque)] disabled:opacity-40">
                          <Plus size={12} /> Nova regra
                        </button>
                        <p className="text-[10px] text-[var(--c-suave)]">Mostrar: o botão só aparece quando o campo tem um dos valores marcados (vazio = não aparece). Esconder: o botão some quando tem. Só deixar mover para: quando o campo (e o 2º, se houver) bate, só esse botão aparece, inclusive para o admin. Fora da regra, o sistema não deixa mover para essa coluna (nem arrastando). Campo criado agora: salve antes para usar numa regra.</p>
                      </div>
                    );
                  })()}
                  <div className="text-[11px] text-[var(--c-suave)] rounded-lg border border-[var(--c-borda)] bg-[var(--c-fundo)] p-2.5 leading-relaxed">
                    <b className="text-[var(--c-texto)]">Ação no Zen</b><br />{colAtual.zen || 'Nenhuma. O card só muda de coluna.'}
                    {colAtual.fase_pipefy && <><br /><b className="text-[var(--c-texto)]">Pipefy</b><br />Segue a fase do Pipefy desta coluna.</>}
                  </div>
                  {colAtual.sistema
                    ? <p className="text-[11px] text-[var(--c-suave)]">Coluna do sistema: não pode ser excluída.</p>
                    : <button onClick={excluirColuna} className="w-full py-2 rounded-lg border border-red-500/40 bg-red-500/10 text-xs font-semibold text-red-400">Excluir coluna</button>}
                </>
              ) : <p className="text-xs text-[var(--c-suave)]">Escolha uma coluna.</p>}
            </div>
          </div>
        </div>
        )}

        {/* Rodapé */}
        <div className="flex items-center gap-3 px-5 py-3 border-t border-[var(--c-borda)] bg-[var(--c-superficie)]">
          {erro ? <p className="flex-1 text-xs text-red-400">{erro}</p> : <p className={`flex-1 text-[11px] ${avisoImport ? 'text-sky-400' : 'text-[var(--c-suave)]'}`}>{avisoImport || (alterado ? 'Alterações não salvas.' : 'Tudo salvo.')}</p>}
          <button onClick={fechar} className="px-4 py-2 rounded-lg text-xs text-[var(--c-suave)] hover:text-[var(--c-texto)]">Fechar</button>
          <button onClick={salvar} disabled={salvando || !alterado}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--c-destaque)] text-white disabled:opacity-40">
            {salvando ? <Spinner size={12} /> : <Check size={13} />} Salvar configuração
          </button>
        </div>
      </div>
    </div>
  );
}

// Condição com uma ou mais opções (ex.: "Aprovado" ou "Aprovado parcialmente")
function OpcoesCondicao({ opcoes, valor, onChange }) {
  const sel = valoresCondicao(valor);
  if (!opcoes.length) return <p className="text-[11px] text-[var(--c-suave)]">Carregando as opções da lista…</p>;
  opcoes = [...sel.filter(o => !opcoes.includes(o)), ...opcoes];
  const alternar = (o) => onChange(sel.includes(o) ? sel.filter(x => x !== o) : [...sel, o]);
  return (
    <div className="rounded-lg border border-[var(--c-borda)] px-2.5 py-1.5 space-y-1 max-h-56 overflow-y-auto">
      {opcoes.map(o => (
        <label key={o} className="flex items-center gap-2 text-xs text-[var(--c-texto)] cursor-pointer">
          <input type="checkbox" checked={sel.includes(o)} onChange={() => alternar(o)} />
          <span className="truncate">{o === '(preenchido)' ? 'Tem algum valor (preenchido)' : o === '(vazio)' ? 'Está sem valor (vazio)' : o}</span>
        </label>
      ))}
      <p className="text-[10px] text-[var(--c-suave)]">{sel.length ? `Vale quando for ${sel.map(x => `"${x === '(preenchido)' ? 'preenchido' : x === '(vazio)' ? 'vazio' : x}"`).join(' ou ')}.` : 'Marque uma ou mais opções.'}</p>
    </div>
  );
}

// Campo configurado → formato usado pelos campos do card (Editor / FotosCampo)
const TIPO_EDITOR = {
  texto: 'short_text', longo: 'long_text', anexo: 'attachment', checkbox: 'checklist_vertical', responsavel: 'short_text',
  data: 'date', datahora: 'datetime', vencimento: 'due_date', etiquetas: 'label_select', email: 'email', telefone: 'phone',
  lista: 'select', unica: 'radio_vertical', numero: 'number', moeda: 'currency', documento: 'short_text', conexao: 'connector', registro: 'registro',
  ns: 'id', // gerado pelo sistema (nº do card), só leitura
};
export function campoDaConfig(c, _i, todos = []) {
  // Obrigatório só quando outro campo tiver um valor (condição gravada com o id do outro campo)
  const ref = c.condicao?.campo ? (todos || []).find(x => Number(x.id) === Number(c.condicao.campo)) : null;
  const quando = ref ? { id: ref.pipefy_campo || `bx_${ref.id}`, valor: c.condicao.valor } : null;
  // Aparece só quando outro campo tem um valor (cadeia: o outro também precisa estar aparecendo)
  const cadeia = (x, n = 0) => {
    if (!x?.visivel?.campo || n > 10) return null;
    const r = (todos || []).find(y => Number(y.id) === Number(x.visivel.campo));
    return r ? { id: r.pipefy_campo || `bx_${r.id}`, valor: x.visivel.valor, pai: cadeia(r, n + 1) } : null;
  };
  const mostrar = cadeia(c);
  return { quando, mostrar, id: c.pipefy_campo || `bx_${c.id}`, pipefy_campo: c.pipefy_campo || null, rotulo: c.rotulo, tipo: TIPO_EDITOR[c.tipo] || 'short_text', opcoes: Array.isArray(c.opcoes) ? c.opcoes : [],
    obrigatorio: !!c.obrigatorio, lista: c.pipefy_campo ? null : c.lista || null, descricao: c.descricao || '', boxer: !c.pipefy_campo,
    cfg_id: c.id, cria_opcoes: c.tipo === 'lista' && !!c.cria_opcoes, cores: c.tipo === 'etiquetas' && c.cores ? c.cores : null, marcas: c.marcas || null,
    // Preenchido pelo login (travado): o sistema grava ao sair da coluna / ao criar o card
    auto: campoAutoLogin(c), auto_inicio: c.coluna === 'inicio' };
}
