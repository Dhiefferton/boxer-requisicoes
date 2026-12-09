// ============================================================
// components/operador/CardAbertoOrcamento.jsx — Card aberto (igual ao Pipefy)
// ============================================================
// Abre ao clicar no card da tela de Orçamentos. Três partes:
//   esquerda: Formulário inicial + um bloco por fase anterior (só o preenchido)
//   meio    : fase atual — resumo (Zen, peças) e os campos para preencher
//   direita : mover o card (próxima fase em destaque) e ações
// Os campos ficam gravados só no B-Requisições (integração com o Pipefy desligada).
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import NomeCardEditavel from './NomeCardEditavel.jsx';
import { X, Settings, ArrowRight, ArrowLeft, ExternalLink, History, Ban, PackageCheck, Scissors, RotateCcw, Pencil, Check, Printer } from 'lucide-react';
import { pedidosOrcamentoService, tratativaService } from '../../services/api';
import { imprimirEtiquetaEntrada, dadosEtiqueta, textoCampo, campoPorRotulo, linkDoCard, abrirJanelaEtiqueta } from '../../utils/etiquetaEntrada';
import { Spinner } from '../ui';
import { useAutoSalvar, StatusAutoSalvar } from '../../utils/autoSalvar';
import { FotosCampo } from './FotosOrcamento';
import { carregarEstrutura, montarGrupos, valorLista, Valor, Editor, SO_LEITURA, obrigatorioAgora, visivelAgora, lerRegistro, regraBloqueiaMover } from './CamposCardOrcamento';
import { COLUNAS_ORCAMENTO, STATUS_SO_ADMIN, CONFIG_ORCAMENTO } from '../../utils/fasesOrcamento';
import { useFasesPassadas, CaixaFase } from './FaseAnterior';
import TratativaSAC from './TratativaSAC';

const ehLargo = (c) => c.tipo === 'long_text' || c.tipo === 'attachment';

function formatarData(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function Pilula({ coluna, grande = false }) {
  if (!coluna) return null;
  const cls = `inline-flex items-center rounded-md font-semibold ${grande ? 'px-2 py-0.5 text-xs' : 'px-1.5 py-0.5 text-[11px]'}`;
  return coluna.hex
    ? <span className={cls} style={{ background: `${coluna.hex}26`, color: coluna.hex }}>{coluna.titulo}</span>
    : <span className={`${cls} ${coluna.badge || ''}`}>{coluna.titulo}</span>;
}

export default function CardAbertoOrcamento({
  pedido, botoes = {}, podeEditar, onFechar, onAtualizar, resumo,
  // ações do card (mesmas regras do quadro)
  moverPara, avancar, proxima: proximaProp, mudando, movendoPara, podeAvancar, motivoSemAvancar,
  cancelar, cancelando, acoesZen, onHistorico, onConfigurarMover = null,
  // Cópia em outra tela (ex.: Notas de Serviços): a fase atual é a da outra tela; as do Orçamento ficam no histórico.
  // { coluna: {titulo, hex}, conteudo, mover, anteriores } (nós React)
  faseExterna = null,
  movimentosFixos = null, // cópia fixa: histórico guardado no card (sem ler o Orçamento)
}) {
  const [fases, setFases] = useState(null);
  const [erro, setErro] = useState('');
  const [editandoFase, setEditandoFase] = useState(() => new Set()); // fases anteriores em edição (admin)
  // Fases anteriores encolhidas por padrão (o Formulário inicial começa aberto)
  const [abertas, setAbertas] = useState(() => new Set());
  const [fechadas, setFechadas] = useState(() => new Set());
  const alternarFase = (id, aberta) => {
    setAbertas(s => { const n = new Set(s); aberta ? n.delete(id) : n.add(id); return n; });
    setFechadas(s => { const n = new Set(s); aberta ? n.add(id) : n.delete(id); return n; });
  };
  // Só as fases por onde o card já passou (histórico do card; sem histórico, as colunas antes da atual)
  const fasesPassadas = useFasesPassadas(movimentosFixos ? () => Promise.resolve({ data: { movimentos: movimentosFixos } })
    : botoes.historico || botoes.movimentacao ? () => pedidosOrcamentoService.movimentos({ pedido: pedido.id }) : null,
    `${pedido.id}-${pedido.status}`, pedido.status, COLUNAS_ORCAMENTO.map(c => c.status), pedido.created_at);
  const [rascunho, setRascunho] = useState({});
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    carregarEstrutura().then(setFases).catch(e => setErro(e.response?.data?.erro || 'Não consegui ler os campos das fases.'));
  }, []);
  // Esc fecha
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') fechar(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const colunaAtual = COLUNAS_ORCAMENTO.find(c => c.status === pedido.status);
  const grupos = useMemo(() => (fases ? montarGrupos(fases, pedido, pedido.status, colunaAtual?.faseId) : []),
    [fases, pedido, colunaAtual?.faseId]);

  // Veio do Pipefy ou da Tratativa do SAC do Boxer Operações: mostra o Formulário inicial com a tratativa
  const daTratativa = !!(pedido.pipefy_card_id || pedido.tratativa_card_id || pedido.tem_tratativa);
  const doPipefy = useMemo(() => Object.fromEntries((Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [])
    .filter(c => c?.id).map(c => [c.id, c.valor])), [pedido.pipefy_campos]);
  const editados = pedido.campos_editados || {};
  const valorDe = (id) => (id in rascunho ? rascunho[id] : id in editados ? editados[id] : doPipefy[id]);
  const temValor = (id) => valorLista(valorDe(id)).length > 0;
  const fotosLocais = (id) => (pedido.fotos_locais || []).some(f => f.campo === id);
  const sujo = Object.keys(rascunho).length > 0;

  // Meio: grupos da coluna atual; esquerda: os outros, na ordem das colunas (Formulário inicial primeiro)
  const atuais = faseExterna ? [] : grupos.filter(g => g.atual);
  const ordemCol = (k) => (k === 'inicio' ? -1 : k ? COLUNAS_ORCAMENTO.findIndex(c => c.status === k) : 999);
  // Fases anteriores: mostram os campos preenchidos; o admin clica em "Editar" na fase e edita todos os campos dela
  const anteriores = grupos.filter(g => faseExterna || !g.atual)
    .map(g => {
      const editando = botoes.editar_fase && editandoFase.has(g.faseId);
      return { ...g, editando, todos: g.campos.filter(c => c.tipo !== 'id' && visivelAgora(c, valorDe)),
        campos: editando ? g.campos.filter(c => c.tipo !== 'id' && visivelAgora(c, valorDe))
          : g.campos.filter(c => temValor(c.id) || (c.tipo === 'attachment' && fotosLocais(c.id))) };
    })
    .filter(g => g.faseId !== 'outros') // campos soltos (sem fase/coluna) não aparecem no card
    .filter(g => g.atual || !g.chave || fasesPassadas.passou(g.chave))
    .filter(g => g.campos.length || (botoes.editar_fase && String(g.faseId).startsWith('bx-') && g.todos.length))
    .sort((a, b) => ordemCol(a.chave) - ordemCol(b.chave));
  const camposAtuais = atuais.flatMap(g => g.campos).filter(c => visivelAgora(c, valorDe));
  // NS de entrada também no Formulário inicial (vem do campo "NS…" de qualquer fase ou do dado do card)
  const ehCampoNS = (c) => /^ns\b/i.test(String(c?.rotulo || '').trim());
  const campoNS = grupos.flatMap(g => g.campos).find(c => ehCampoNS(c) && temValor(c.id));
  const nsValor = campoNS ? valorLista(valorDe(campoNS.id)).join(', ') : String(pedido.ns_entrada || '').trim();
  const inicioJaTemNS = anteriores.some(g => g.chave === 'inicio' && g.campos.some(ehCampoNS));
  // "Registro de NS" (ex.: #1476521005) do Pipefy, quando vem nos campos do próprio card
  const registroNS = (Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [])
    .filter(c => /registro.*\bns\b/i.test(String(c?.nome || c?.rotulo || '')))
    .map(c => valorLista(c.valor).join(', ')).filter(Boolean).join(', ');
  const linhaNS = (nsValor && !inicioJaTemNS) || registroNS ? (
    <>
      {nsValor && !inicioJaTemNS && (
        <div>
          <dt className="text-[11px] text-[var(--c-suave)]">NS de entrada</dt>
          <dd className="text-[13px] font-semibold font-mono text-[var(--c-texto)]">{nsValor}</dd>
        </div>
      )}
      {registroNS && (
        <div className="mt-2">
          <dt className="text-[11px] text-[var(--c-suave)]">Registro de NS</dt>
          <dd className="text-[13px] font-semibold font-mono text-[var(--c-texto)]">{registroNS}</dd>
        </div>
      )}
    </>
  ) : null;

  // Etiqueta de entrada 10x15 (Argox): dados da fase Entrada (Modelo do card ou da tratativa)
  const [imprimindo, setImprimindo] = useState(false);
  async function imprimirEtiqueta() {
    const janela = abrirJanelaEtiqueta();
    if (!janela) return;
    // Janela aberta já no clique (senão o navegador bloqueia por causa da espera da tratativa)
    setImprimindo(true);
    try {
      const comValor = (lista) => lista.map(c => ({ rotulo: c.rotulo, valor: valorDe(c.id) }));
      const entrada = comValor(grupos.filter(g => g.chave === 'entrada').flatMap(g => g.campos));
      const todos = [...comValor(grupos.flatMap(g => g.campos)),
        ...(Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).map(c => ({ rotulo: c.nome || '', valor: c.valor }))];
      let modelo = textoCampo(campoPorRotulo(todos, /^modelo/));
      if (!modelo && daTratativa) {
        try {
          const { data } = await tratativaService.ver(pedido.id);
          const c = (data?.tratativa?.campos || []).find(x => /^modelo/i.test(String(x.nome || '').trim()));
          modelo = c ? (c.conectados?.[0]?.titulo || String(c.valor || '').trim()) : '';
        } catch { /* sem tratativa */ }
      }
      await imprimirEtiquetaEntrada({ ...dadosEtiqueta({ entrada, todos, cliente: pedido.cliente_nome || pedido.referencia, ns: nsValor, modelo }), link: linkDoCard('orcamento', pedido.id) }, janela);
    } finally { setImprimindo(false); }
  }
  const botaoEtiqueta = (
    <button type="button" onClick={imprimirEtiqueta} disabled={imprimindo}
      className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-[var(--c-borda)] px-3 py-2 text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40 disabled:opacity-40">
      <Printer size={13} /> {imprimindo ? 'Montando etiqueta…' : 'Imprimir etiqueta de entrada (10x15)'}
    </button>
  );

  // Grava sozinho (sem Salvar/Descartar)
  const auto = useAutoSalvar(rascunho, setRascunho, async (r) => {
    const { data } = await pedidosOrcamentoService.editarCampos(pedido.id, r);
    const pf = data?.pipefy;
    const linhas = [];
    if (pf?.so_local?.length) linhas.push({ ok: false, txt: `Só no B-Requisições: ${pf.so_local.join(', ')}.` });
    for (const e of pf?.erros || []) linhas.push({ ok: false, txt: `Pipefy recusou "${e.campo}": ${e.erro}. Ficou só no B-Requisições.` });
    setAviso(linhas.length ? linhas : null);
    await onAtualizar?.();
  });
  const salvar = () => auto.salvarAgora();
  async function fechar() {
    if (sujo && !(await salvar())) return;
    onFechar?.();
  }
  // Antes de mover, grava o que foi preenchido
  async function mover(fn) {
    if (sujo && !(await salvar())) return;
    fn();
  }

  // Botões de mover (direita)
  const idxAtual = COLUNAS_ORCAMENTO.findIndex(c => c.status === pedido.status);
  let proxima = proximaProp;
  // Configurar → "Pode mover cards desta coluna para" (sem lista = todas)
  // + Regras para mover: esconde o botão quando o campo da regra tem o valor marcado
  const permitido = (c) => (!Array.isArray(colunaAtual?.destinos) || colunaAtual.destinos.includes(c.status))
    && !regraBloqueiaMover(colunaAtual, c.status, CONFIG_ORCAMENTO.campos, valorDe);
  if (proxima && !permitido(proxima)) proxima = null;
  const destinos = botoes.mover
    ? COLUNAS_ORCAMENTO.filter(c => c.status !== pedido.status && permitido(c))
    : [];
  const destaque = proxima
    ? null
    : destinos.find(c => COLUNAS_ORCAMENTO.indexOf(c) > idxAtual) || null;
  const outros = destinos.filter(c => c !== destaque && c.status !== proxima?.status);
  const ocupado = mudando || movendoPara;
  const podeMoverAqui = !(STATUS_SO_ADMIN.includes(pedido.status) && !botoes.mover);

  const blocoCampo = (c, editavel) => (
    <div key={c.id} className="min-w-0">
      <dt className="text-xs font-semibold text-[var(--c-texto)] flex items-center gap-1">
        {obrigatorioAgora(c, valorDe) && <span className="text-red-400">*</span>}{c.rotulo}
        {c.id in editados && !(c.id in rascunho) && <span title="Editado no B-Requisições" className="text-[10px] font-normal text-amber-400">(editado)</span>}
        {editavel && c.id in editados && !(c.id in rascunho) && (
          <button title="Desfazer a edição local" onClick={() => setRascunho(r => ({ ...r, [c.id]: '' }))}
            className="text-[var(--c-suave)] hover:text-[var(--c-texto)]"><RotateCcw size={10} /></button>
        )}
      </dt>
      {c.descricao && <p className="text-[11px] text-[var(--c-suave)]">{c.descricao}</p>}
      <dd className="text-xs text-[var(--c-texto)] mt-1">
        {c.tipo === 'attachment'
          ? <FotosCampo pedido={pedido} campo={c} valor={valorDe(c.id)} podeEnviar={podeEditar} onMudou={onAtualizar} />
          : editavel && !SO_LEITURA.includes(c.tipo) && !(c.tipo !== 'registro' && lerRegistro(valorDe(c.id)))
          ? <Editor campo={c} valor={valorDe(c.id)} onChange={v => setRascunho(r => ({ ...r, [c.id]: v }))} />
          : <Valor campo={c} valor={valorDe(c.id)} />}
      </dd>
    </div>
  );

  const botaoMover = (c, principal = false) => {
    const antes = COLUNAS_ORCAMENTO.indexOf(c) < idxAtual;
    return (
      <button key={c.status} onClick={() => mover(() => moverPara(c.status))} disabled={ocupado}
        className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold text-left transition-colors disabled:opacity-40 ${
          principal ? 'border-[var(--c-destaque)]/50 bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25'
          : 'border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-borda-forte)] hover:bg-[var(--c-borda)]/40'}`}>
        {!principal && antes && <ArrowLeft size={13} className="shrink-0 text-[var(--c-suave)]" />}
        <span className="flex-1 truncate">{c.titulo}</span>
        {(principal || !antes) && <ArrowRight size={13} className="shrink-0" />}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-0 sm:p-4" onClick={fechar}>
      <div className="w-full max-w-[1320px] h-full sm:max-h-[94dvh] flex flex-col bg-[var(--c-fundo)] sm:border border-[var(--c-borda)] sm:rounded-2xl overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:p-0"
        onClick={e => e.stopPropagation()}>
        {/* Celular: tela cheia com o Fechar sempre visível no topo */}
        <div className="sm:hidden shrink-0 flex items-center justify-end px-3 py-1.5 border-b border-[var(--c-borda)]">
          <button onClick={fechar} aria-label="Fechar" className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-[var(--c-suave)] hover:text-[var(--c-texto)] hover:bg-[var(--c-borda)]"><X size={18} /> Fechar</button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">

          {/* ── Esquerda: Formulário inicial e fases anteriores ── */}
          <div className="lg:w-[38%] lg:min-w-[340px] lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-[var(--c-borda)] p-5 space-y-4">
            <div className="pb-3 border-b border-[var(--c-borda)]">
              <NomeCardEditavel nome={pedido.cliente_nome || pedido.referencia} podeEditar={!!podeEditar}
                onSalvar={async (n) => { await pedidosOrcamentoService.renomear(pedido.id, n); await onAtualizar?.(); }} />
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 bg-[var(--c-borda)] text-[var(--c-suave)]">Orçamento</span>
                {pedido.pipefy_card_id
                  ? <span className="text-[10px] font-semibold text-[var(--c-destaque)] bg-[var(--c-destaque)]/10 rounded px-1.5 py-0.5">Pipefy #{pedido.pipefy_card_id}</span>
                  : pedido.tratativa_card_id
                    ? <span className="text-[10px] font-semibold text-sky-400 bg-sky-500/15 rounded px-1.5 py-0.5">Tratativa do SAC #{pedido.tratativa_card_id}</span>
                    : <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 rounded px-1.5 py-0.5">Criado no B-Requisições</span>}
                {pedido.aprovacao && <span className="text-[10px] font-bold uppercase rounded px-1.5 py-0.5 text-[var(--c-texto)] bg-[var(--c-borda)]">{pedido.aprovacao}</span>}
              </div>
              <p className="text-[11px] text-[var(--c-suave)] mt-1.5">Criado em {formatarData(pedido.created_at)} · por {pedido.criado_por_nome || '—'}</p>
            </div>

            {!fases && !erro && <div className="flex justify-center py-10"><Spinner className="text-[var(--c-destaque)]" /></div>}
            {fases && !anteriores.length && !daTratativa && <p className="text-xs text-[var(--c-suave)]">Nenhum campo preenchido nas fases anteriores.</p>}
            {/* Card vindo do Pipefy sem campos no Formulário inicial: a tratativa do SAC fica numa caixa própria */}
            {/* Card criado aqui sem campos no Formulário inicial: mostra a NS numa caixa própria */}
            {fases && !daTratativa && linhaNS && !anteriores.some(g => g.chave === 'inicio') && (
              <CaixaFase titulo="Formulário inicial" aberta={!fechadas.has('inicio-ns')} onAlternar={() => alternarFase('inicio-ns', !fechadas.has('inicio-ns'))}>
                <dl>{linhaNS}</dl>
              </CaixaFase>
            )}
            {fases && daTratativa && !anteriores.some(g => g.chave === 'inicio') && (
              <CaixaFase titulo="Formulário inicial" aberta={!fechadas.has('inicio-sac')} onAlternar={() => alternarFase('inicio-sac', !fechadas.has('inicio-sac'))}>
                {linhaNS && <dl className="mb-3">{linhaNS}</dl>}
                <TratativaSAC pedido={pedido} semRegistroNS={!!registroNS} />
              </CaixaFase>
            )}
            {anteriores.map(g => {
              const col = g.chave && g.chave !== 'inicio' ? COLUNAS_ORCAMENTO.find(c => c.status === g.chave) : null;
              const aberta = abertas.has(g.faseId) || (g.chave === 'inicio' && !fechadas.has(g.faseId));
              return (
                <CaixaFase key={g.faseId} titulo={g.chave === 'inicio' ? 'Formulário inicial' : col ? '' : g.nome}
                  pilula={col && <Pilula coluna={col} />} tempo={g.chave && g.chave !== 'inicio' ? fasesPassadas.tempo(g.chave) : null}
                  aberta={aberta} onAlternar={() => alternarFase(g.faseId, aberta)}
                  podeEditar={botoes.editar_fase} editando={g.editando}
                  onEditar={() => setEditandoFase(s => { const n = new Set(s); n.has(g.faseId) ? n.delete(g.faseId) : n.add(g.faseId); return n; })}>
                  {g.chave === 'inicio' && linhaNS && <dl className="mb-3">{linhaNS}</dl>}
                  {g.chave === 'inicio' && <TratativaSAC pedido={pedido} semRegistroNS={!!registroNS} />}
                  {g.campos.length
                    ? <dl className="flex flex-col gap-3">{g.campos.map(c => blocoCampo(c, g.editando))}</dl>
                    : g.chave !== 'inicio' && <p className="text-xs text-[var(--c-suave)]">Nenhum campo preenchido.</p>}
                  {g.chave === 'entrada' && botaoEtiqueta}
                </CaixaFase>
              );
            })}
            {faseExterna?.anteriores}
          </div>

          {/* ── Meio: fase atual ── */}
          <div className="flex-1 min-w-0 lg:overflow-y-auto p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--c-borda)]">
              <p className="text-sm font-bold text-[var(--c-texto)]">Fase atual</p>
              <Pilula coluna={faseExterna ? faseExterna.coluna : colunaAtual} grande />
              {pedido.pipefy_url && (
                <a href={pedido.pipefy_url} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-[11px] text-[var(--c-suave)] hover:text-[var(--c-destaque)]">
                  Abrir no Pipefy <ExternalLink size={11} />
                </a>
              )}
            </div>

            {resumo}

            {erro && <p className="text-xs text-red-400">{erro}</p>}
            {aviso && (
              <div className="rounded-lg border border-[var(--c-borda)] p-2 space-y-0.5">
                {aviso.map((l, i) => <p key={i} className={`text-[11px] ${l.ok ? 'text-green-400' : 'text-amber-400'}`}>{l.txt}</p>)}
              </div>
            )}
            {faseExterna ? faseExterna.conteudo : fases && (camposAtuais.length
              ? <dl className="flex flex-col gap-4">{camposAtuais.map(c => blocoCampo(c, botoes.campos))}</dl>
              : <p className="text-xs text-[var(--c-suave)] py-4">Esta coluna não tem campos para preencher.</p>)}
            {!faseExterna && fases && pedido.status === 'entrada' && botaoEtiqueta}

            <StatusAutoSalvar salvando={auto.salvando} pendente={sujo} salvoEm={auto.salvoEm} erro={auto.erroSalvar} onSalvar={auto.salvarAgora} onDescartar={auto.descartar} />
          </div>

          {/* ── Direita: mover e ações ── */}
          <div className="lg:w-[270px] shrink-0 lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-[var(--c-borda)] p-5 space-y-4 bg-[var(--c-superficie)]/40">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[var(--c-texto)]">Mover card para fase</p>
              <button onClick={fechar} aria-label="Fechar" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={18} /></button>
            </div>

            {faseExterna ? faseExterna.mover : (<>
            {podeEditar && proxima && podeMoverAqui && (podeAvancar
              ? <button onClick={() => mover(avancar)} disabled={ocupado}
                  className="w-full flex items-center gap-2 rounded-xl border border-[var(--c-destaque)]/50 bg-[var(--c-destaque)]/15 px-3 py-2 text-xs font-semibold text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25 disabled:opacity-40">
                  <span className="flex-1 text-left">{mudando ? (proxima.status === 'separando' ? 'Criando pedido no Zen…' : 'Movendo…') : proxima.titulo}</span>
                  <ArrowRight size={13} />
                </button>
              : <p className="text-[11px] rounded-xl border border-[var(--c-borda)] px-3 py-2 text-[var(--c-suave)]">{motivoSemAvancar}</p>)}
            {destaque && botaoMover(destaque, true)}
            {movendoPara && <p className="flex items-center gap-2 text-[11px] text-[var(--c-suave)]"><Spinner size={12} /> Movendo…</p>}

            {outros.length > 0 && (
              <div className="space-y-1.5 pt-3 border-t border-[var(--c-borda)]">
                {outros.map(c => botaoMover(c))}
              </div>
            )}
            {!botoes.mover && !proxima && (
              <p className="text-[11px] text-[var(--c-suave)]">Mover este card não está liberado para você.</p>
            )}
            {botoes.mover && !proxima && !destaque && !outros.length && (
              <p className="text-[11px] text-[var(--c-suave)]">Esta coluna não tem para onde mover.</p>
            )}
            {onConfigurarMover && (
              <button onClick={onConfigurarMover} className="flex items-center gap-1.5 text-[11px] text-[var(--c-suave)] hover:text-[var(--c-destaque)]">
                <Settings size={12} /> Configurar mover cards
              </button>
            )}
            </>)}

            {(acoesZen?.length > 0 || podeEditar || onHistorico || faseExterna?.historico) && (
              <div className="space-y-1.5 pt-3 border-t border-[var(--c-borda)]">
                {faseExterna?.historico}
                {!faseExterna && acoesZen?.map(a => (
                  <button key={a.id} onClick={a.onClick} disabled={a.ocupado}
                    className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-40 ${
                      a.alerta ? 'bg-amber-500/15 text-amber-400 hover:bg-amber-500/25' : 'border border-[var(--c-borda)] text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40'}`}>
                    {a.id === 'retirar' ? <Scissors size={13} /> : a.id === 'cancelar_zen' ? <Ban size={13} /> : <PackageCheck size={13} />}
                    <span className="flex-1 text-left">{a.ocupado ? a.textoOcupado : a.texto}</span>
                  </button>
                ))}
                {onHistorico && (
                  <button onClick={onHistorico}
                    className="w-full flex items-center gap-2 rounded-xl border border-[var(--c-borda)] px-3 py-2 text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40">
                    <History size={13} /> <span className="flex-1 text-left">{faseExterna ? 'Histórico no Orçamento' : 'Histórico do card'}</span>
                  </button>
                )}
                {podeEditar && !faseExterna && (
                  <button onClick={cancelar} disabled={cancelando}
                    className="w-full flex items-center gap-2 rounded-xl border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/10 disabled:opacity-40">
                    <Ban size={13} /> <span className="flex-1 text-left">{cancelando ? 'Excluindo…' : 'Excluir Card'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
