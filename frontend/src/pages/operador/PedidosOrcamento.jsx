// ============================================================
// pages/operador/PedidosOrcamento.jsx
// ============================================================
// V1: estrutura básica (3 colunas: Solicitação -> Separando ->
// Finalizado). Ainda sem puxar dados do Pipefy nem gerar pedido no
// ZenERP — vem nos próximos passos.

import { useState, useEffect, useRef } from 'react';
import { Settings, ArrowRight, RefreshCw, Ban, FileText, DownloadCloud, ExternalLink, ChevronDown, ChevronRight, Archive, Scissors, PackageCheck, Activity, History, Search, X, ListTree, MoveRight, EyeOff, Eye, Plus } from 'lucide-react';
import { pedidosOrcamentoService } from '../../services/api';
import { Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { podeEditarOrcamentos } from '../../utils/acessoOrcamentos';
import { podeNaTela } from '../../utils/telas';
import PainelMovimentacao from '../../components/operador/PainelMovimentacao';
import { carregarEstrutura, valorLista, EtiquetasDoCard } from '../../components/operador/CamposCardOrcamento';
import CardAbertoOrcamento from '../../components/operador/CardAbertoOrcamento';
import ArquivosNota from '../../components/operador/ArquivosNota';
import { InfoLiberacao } from './LojinhaBoxer';
import EmailsFaturamento from '../../components/operador/EmailsFaturamento';
import NovoCardOrcamento from '../../components/operador/NovoCardOrcamento';
import { FaixaFotosCard } from '../../components/operador/FotosOrcamento';
import { COLUNAS_ORCAMENTO as COLUNAS, STATUS_SO_ADMIN, aplicarConfigOrcamento, CONFIG_ORCAMENTO } from '../../utils/fasesOrcamento';
import ConfigOrcamento from '../../components/operador/ConfigOrcamento';
import { NomeTela } from '../../utils/nomesTelas';
import { linkErp, nomeErp } from '../../lib/linksErp';
import { emHomologacao } from '../../lib/ambiente';

// Colunas: fases do Pipefy + Em Separação / Separado (utils/fasesOrcamento.js).
// Colunas novas só o admin move; o fluxo de sempre continua igual:
// Requisitar Peças -> Em Separação (cria no Zen). Concluído - Não Liberado (nota no Zen) segue o Pipefy.
const PROXIMA = { solicitacao: 'separando' };


// ── Busca: junta os textos do pedido (cliente, CNPJ, nº, peças…) sem acento ──
const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const IGNORAR_BUSCA = new Set(['pipefy_campos', 'id', 'criado_por', 'created_at', 'updated_at']);
function textoBusca(o, prof = 0) {
  if (o == null || prof > 3) return '';
  if (typeof o !== 'object') return String(o);
  if (Array.isArray(o)) return o.map(x => textoBusca(x, prof + 1)).join(' ');
  return Object.entries(o).filter(([k]) => !IGNORAR_BUSCA.has(k)).map(([, v]) => textoBusca(v, prof + 1)).join(' ');
}
function combinaBusca(pedido, busca) {
  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const texto = semAcento(textoBusca(pedido));
  const digitos = texto.replace(/\D/g, '');
  return termos.every(t => texto.includes(t) || (/^[\d./-]+$/.test(t) && t.replace(/\D/g, '') && digitos.includes(t.replace(/\D/g, ''))));
}

// Filtro de aprovação (campo "Aprovação" do card, vindo do Pipefy) — 15/12/2026
const FILTROS_APROVACAO = [
  { valor: '', rotulo: 'Todas as aprovações' },
  { valor: 'aprovado', rotulo: 'Aprovado' },
  { valor: 'parcial', rotulo: 'Aprovado parcialmente' },
  { valor: 'recusado', rotulo: 'Recusado' },
  { valor: 'sem', rotulo: 'Sem aprovação' },
];
function tipoAprovacao(pedido) {
  const a = semAcento(pedido?.aprovacao || '').trim();
  if (!a) return 'sem';
  if (a.includes('parcial')) return 'parcial';
  if (/recus|reprov/.test(a)) return 'recusado';
  if (a.startsWith('aprov')) return 'aprovado';
  return 'outro';
}
const combinaAprovacao = (pedido, filtro) => !filtro || tipoAprovacao(pedido) === filtro;

const brl = (v) => (v === null || v === undefined) ? '—'
  : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function formatarDoc(doc) {
  const d = String(doc || '').replace(/\D/g, '');
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return doc || null;
}

function formatarData(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Erro ao mover: quando o servidor não devolveu resposta (conexão caiu / demorou), confere se o card
// já foi para a coluna — criar e confirmar o pedido no ERP às vezes termina depois. Só avisa se não foi.
async function avisarErroMover(err, id, destino) {
  const msg = err?.response?.data?.erro;
  if (msg) { alert(msg); return; }
  for (let i = 0; i < 4; i++) {
    try {
      const { data } = await pedidosOrcamentoService.listar();
      const p = (data?.pedidos || []).find(x => x.id === id);
      if (p && p.status !== undefined && (p.status === destino || (destino === 'solicitacao' && p.status === 'separando'))) return;
    } catch { /* tenta de novo */ }
    await new Promise(r => setTimeout(r, 5000));
  }
  alert(err?.response ? `Erro ao mover (código ${err.response.status}).` : 'O servidor não respondeu a tempo. Atualize a tela e confira se o card mudou de coluna antes de tentar de novo.');
}

export default function PedidosOrcamento() {
  const { usuario } = useAuth();
  const podeEditar = podeEditarOrcamentos(usuario); // senão: somente visualização
  // Botões liberados para o colaborador (Admin > Usuários > Editar); admin tem todos
  const botoes = podeNaTela(usuario, 'orcamentos');
  const [pedidos, setPedidos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [msgSync, setMsgSync] = useState('');
  const [verMovimentacao, setVerMovimentacao] = useState(false);
  // "Trazer do Pipefy": lê só a fase Entrada do Pipefy (em lote) e cria aqui os cards que faltam
  const [trazendo, setTrazendo] = useState(false);
  const [avisoPipefy, setAvisoPipefy] = useState('');
  async function trazerDoPipefy() {
    setTrazendo(true); setAvisoPipefy('');
    try {
      const { data } = await pedidosOrcamentoService.importarEntrada();
      const ns = data.ns_atualizadas ? ` · NS de entrada atualizada em ${data.ns_atualizadas} card${data.ns_atualizadas > 1 ? 's' : ''}` : '';
      setAvisoPipefy((data.novos ? `${data.novos} card${data.novos > 1 ? 's' : ''} novo${data.novos > 1 ? 's' : ''} na Entrada` : 'Nenhum card novo na Entrada do Pipefy') + ns);
      if (data.novos || data.ns_atualizadas) await carregar();
    } catch (e) { setAvisoPipefy(e.response?.data?.erro || 'Não consegui ler o Pipefy agora.'); }
    finally { setTrazendo(false); setTimeout(() => setAvisoPipefy(''), 8000); }
  }
  // ?busca= vem da busca do topo da tela Início
  const [filtroAprovacao, setFiltroAprovacao] = useState('');
  const [busca, setBusca] = useState(() => { try { return new URLSearchParams(window.location.search).get('busca') || ''; } catch { return ''; } });
  // ?card=<id> (QR code da etiqueta de entrada): abre esse card direto
  const [cardDaUrl] = useState(() => { try { return Number(new URLSearchParams(window.location.search).get('card')) || null; } catch { return null; } });
  const [novoCard, setNovoCard] = useState(false);
  const [ocultarVazias, setOcultarVazias] = useState(false); // botão "Esconder vazias" retirado: todas as colunas aparecem
  function alternarVazias() {
    setOcultarVazias(v => { try { localStorage.setItem('orc_ocultar_vazias', v ? '0' : '1'); } catch { /* sem storage */ } return !v; });
  }

  async function carregar() {
    try {
      const { data } = await pedidosOrcamentoService.listar();
      setPedidos(data.pedidos);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }

  // Sincronização automática com o Pipefy/Zen: ao abrir a tela, a cada 30s com a
  // tela visível e ao voltar para a aba. Quem só visualiza recarrega a lista.
  const ultimaSyncRef = useRef(0);
  const syncRodandoRef = useRef(false);
  const falhasSyncRef = useRef(0);
  async function sincronizarPipefy() {
    if (syncRodandoRef.current) return;
    syncRodandoRef.current = true;
    setSincronizando(true);
    try {
      if (podeEditar) {
        await pedidosOrcamentoService.sincronizarPipefy();
        setMsgSync('');
      }
      await carregar();
      ultimaSyncRef.current = Date.now();
      falhasSyncRef.current = 0;
    } catch (err) {
      // Falha isolada (rede/lentidão) é silenciosa; só avisa se falhar 3 vezes seguidas
      falhasSyncRef.current += 1;
      if (falhasSyncRef.current >= 3) setMsgSync(err.response?.data?.erro || 'Não está conseguindo atualizar a tela (Zen) — tentando de novo a cada 30s.');
      await carregar();
    } finally {
      syncRodandoRef.current = false;
      setSincronizando(false);
    }
  }
  useEffect(() => {
    carregar();
    sincronizarPipefy();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') sincronizarPipefy(); }, 120000); // 2 min (11/12/2026: menos chamadas ao banco por aba aberta)
    const aoVoltar = () => { if (document.visibilityState === 'visible' && Date.now() - ultimaSyncRef.current > 60000) sincronizarPipefy(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', aoVoltar); };
  }, []);

  const ativos = pedidos.filter(p => !['finalizado', 'cancelado', 'sucata'].includes(p.status)).length;

  // Configuração do admin: colunas (nome, cor, ordem, colunas novas) e campos
  const [verConfig, setVerConfig] = useState(false);   // false | true | chave da coluna

  // Arrastar o card para outra coluna (admin; mesmas regras e avisos do "Mover para")
  const [arrastando, setArrastando] = useState(null);   // pedido sendo arrastado
  const [soltando, setSoltando] = useState(null);       // coluna sob o mouse
  const moverDoCard = useRef({});                       // id do pedido -> moverPara do card
  function podeSoltar(p, status) {
    if (!p || status === p.status) return false;
    const atual = COLUNAS.find(c => c.status === p.status);
    return !Array.isArray(atual?.destinos) || atual.destinos.includes(status);
  }
  function soltar(status) {
    const p = arrastando;
    setArrastando(null); setSoltando(null);
    if (podeSoltar(p, status)) moverDoCard.current[p.id]?.(status);
  }
  const [, setVersaoConfig] = useState(0);
  useEffect(() => {
    pedidosOrcamentoService.config()
      .then(({ data }) => { aplicarConfigOrcamento(data); setVersaoConfig(v => v + 1); })
      .catch(() => { /* sem configuração: colunas padrão */ });
  }, []);

  return (
    // Tela grande (5 colunas): tela travada na altura da janela (menos a barra do topo 3.5rem + margens da página 3rem) — assim a barra de rolagem horizontal fica sempre à vista no rodapé e cada coluna rola sozinha
    <div className="space-y-5 xl:space-y-0 xl:flex xl:flex-col xl:gap-5 xl:h-[calc(100dvh-var(--topo-desktop,3.5rem)-2.25rem)]">
      {/* ── Cabeçalho ───────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-[var(--c-texto)]"><NomeTela chave="orcamentos" padrao="Pedidos de Orçamento" /></h1>
          <p className="text-sm text-[var(--c-suave)] mt-0.5">
            {ativos} orçamento{ativos !== 1 ? 's' : ''} ativo{ativos !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--c-suave)]" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente, CNPJ, nº, peça…"
              className="w-56 sm:w-64 pl-8 pr-7 py-2 rounded-xl text-xs bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:border-[var(--c-destaque)]" />
            {busca && <button onClick={() => setBusca('')} title="Limpar" className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={12} /></button>}
          </div>
          <select value={filtroAprovacao} onChange={e => setFiltroAprovacao(e.target.value)} title="Filtrar pela aprovação do orçamento"
            className={`py-2 pl-2.5 pr-7 rounded-xl text-xs bg-[var(--c-superficie)] border text-[var(--c-texto)] focus:outline-none focus:border-[var(--c-destaque)] ${filtroAprovacao ? 'border-[var(--c-destaque)]' : 'border-[var(--c-borda)]'}`}>
            {FILTROS_APROVACAO.map(f => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
          </select>
          {botoes.novo_card && (
            <button onClick={() => setNovoCard(true)} title="Criar card aqui no B-Requisições"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-destaque)] text-white hover:bg-[var(--c-destaque-h)]">
              <Plus size={13} /> Novo card
            </button>
          )}
          {botoes.trazer_pipefy && avisoPipefy && <span className="text-[11px] text-[var(--c-suave)]">{avisoPipefy}</span>}
          {botoes.trazer_pipefy && (
            <button onClick={trazerDoPipefy} disabled={trazendo} title="Traz para a coluna Entrada os cards novos da fase Entrada do Pipefy (só leitura, uma consulta em lote)"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold
                bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-destaque)] transition-colors disabled:opacity-50">
              {trazendo ? <RefreshCw size={13} className="animate-spin" /> : <DownloadCloud size={13} />} {trazendo ? 'Trazendo…' : 'Trazer do Pipefy'}
            </button>
          )}
          {botoes.movimentacao && (
            <button onClick={() => setVerMovimentacao(true)} title="Relatório de movimentação"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold
                bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-destaque)] transition-colors">
              <Activity size={13} /> Movimentação
            </button>
          )}
        </div>
      </div>

      {verConfig && botoes.configurar && (
        <ConfigOrcamento colunaInicial={typeof verConfig === 'string' ? verConfig : null} onFechar={() => setVerConfig(false)} onSalvo={(data) => { aplicarConfigOrcamento(data); setVersaoConfig(v => v + 1); }} />
      )}
      {verMovimentacao && botoes.movimentacao && <PainelMovimentacao onFechar={() => setVerMovimentacao(false)} />}
      {novoCard && botoes.novo_card && <NovoCardOrcamento onFechar={() => setNovoCard(false)} onCriado={() => { setNovoCard(false); carregar(); }} />}

      {msgSync && <p className="text-xs text-amber-400 bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl px-3 py-2">{msgSync}</p>}

      {loading ? (
        <div className="flex justify-center py-16"><Spinner className="text-[var(--c-destaque)]" /></div>
      ) : (
        <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory sm:snap-none scroll-px-3 -mx-3 px-3 sm:mx-0 sm:px-0 xl:flex-1 xl:min-h-0 [&::-webkit-scrollbar]:h-3 [&::-webkit-scrollbar-track]:bg-[var(--c-superficie)] [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--c-suave)] [&::-webkit-scrollbar-thumb]:rounded-full">
          {COLUNAS.map(({ status, titulo, cor, badge, arquivada, admin, hex }) => {
            const itens = pedidos.filter(p => p.status === status && (p.id === cardDaUrl || (combinaBusca(p, busca) && combinaAprovacao(p, filtroAprovacao))));
            const filtrando = !!busca || !!filtroAprovacao || itens.some(p => p.id === cardDaUrl);
            // Requisitar Peças fica sempre visível (é onde o card entra para criar o pedido no Zen)
            if (ocultarVazias && !itens.length) return null;
            return (
              <Coluna key={`${status}${filtrando ? '-busca' : ''}`} titulo={titulo} cor={cor} badge={badge} hex={hex} total={itens.length} arquivada={arquivada && !filtrando} soAdmin={admin}
                onConfigurar={botoes.configurar ? () => setVerConfig(status) : undefined}
                arraste={arrastando ? { pode: podeSoltar(arrastando, status), sobre: soltando === status } : null}
                onArrasteSobre={() => setSoltando(status)} onArrasteSai={() => setSoltando(s => (s === status ? null : s))}
                onSoltar={() => soltar(status)}>
                {itens.length === 0 ? (
                  <div className="border-2 border-dashed border-[var(--c-borda)] rounded-2xl py-8 text-center">
                    <p className="text-xs text-[var(--c-suave)]">{filtrando ? 'Nada encontrado' : 'Sem pedidos'}</p>
                  </div>
                ) : (
                  itens.map(pedido => (
                    <CardPedido key={pedido.id} pedido={pedido} abrirAoCarregar={cardDaUrl === pedido.id} onAtualizar={carregar} podeEditar={podeEditar} botoes={botoes} onConfigurarColuna={(k) => setVerConfig(k)}
                      registrarMover={(fn) => { moverDoCard.current[pedido.id] = fn; }}
                      onArrastar={() => setArrastando(pedido)} onFimArraste={() => { setArrastando(null); setSoltando(null); }} />
                  ))
                )}
              </Coluna>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Coluna({ titulo, cor, badge, hex, total, arquivada = false, soAdmin = false, onConfigurar, arraste = null, onArrasteSobre, onArrasteSai, onSoltar, children }) {
  // Finalizado: arquivado — lista fechada, abre na seta
  const [aberta, setAberta] = useState(!arquivada);
  // Cor configurada pelo admin (hex) ou a padrão (classes)
  const pilula = hex
    ? <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium" style={{ background: `${hex}26`, color: hex }}>{titulo}</span>
    : <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${badge}`}>{titulo}</span>;
  // Durante o arraste: coluna que aceita fica destacada; a que não aceita fica apagada
  const realce = arraste ? (arraste.pode ? (arraste.sobre ? 'ring-2 ring-[var(--c-destaque)] bg-[var(--c-destaque)]/5' : 'ring-1 ring-[var(--c-destaque)]/40') : 'opacity-40') : '';
  return (
    <div className={`space-y-2 w-[86vw] max-w-[20rem] sm:w-[17.5rem] snap-start shrink-0 xl:min-h-0 xl:flex xl:flex-col rounded-2xl transition ${realce}`}
      onDragOver={e => { if (arraste?.pode) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; onArrasteSobre?.(); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) onArrasteSai?.(); }}
      onDrop={e => { e.preventDefault(); onSoltar?.(); }}>
      <div className={`flex items-center justify-between px-3 py-2 rounded-xl border ${hex ? '' : cor} bg-[var(--c-superficie)] xl:shrink-0`} style={hex ? { borderColor: `${hex}66` } : undefined}>
        {arquivada ? (
          <button onClick={() => setAberta(v => !v)} className="flex items-center gap-1.5 text-[var(--c-suave)] hover:text-[var(--c-texto)]">
            {aberta ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <Archive size={13} />
            {pilula}
          </button>
        ) : (
          <div className="flex items-center gap-2" title={soAdmin ? 'Coluna restrita — só admin e operador tiram cards daqui' : undefined}>{pilula}</div>
        )}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold text-[var(--c-suave)]">{total}</span>
          {onConfigurar && (
            <button onClick={onConfigurar} title="Editar esta coluna (nome, cor, campos)"
              className="p-1 rounded-lg text-[var(--c-suave)] hover:text-[var(--c-destaque)] hover:bg-[var(--c-borda)] transition-colors">
              <Settings size={13} />
            </button>
          )}
        </div>
      </div>
      {aberta ? (
        <div className="space-y-2 xl:flex-1 xl:min-h-0 xl:overflow-y-auto xl:pr-1 xl:-mr-1 xl:pb-2">{children}</div>
      ) : (
        <button onClick={() => setAberta(true)}
          className="w-full text-xs text-[var(--c-suave)] py-3 text-center rounded-2xl border-2 border-dashed border-[var(--c-borda)] hover:text-[var(--c-texto)]">
          {total} arquivado(s) — clique para ver
        </button>
      )}
    </div>
  );
}

// espelho: o mesmo card mostrado numa tela que recebeu a cópia (ex.: Notas de Serviços) — tudo igual, sem mover o original
export function CardPedido({ pedido, abrirAoCarregar = false, onAtualizar, podeEditar, botoes, onConfigurarColuna, registrarMover, onArrastar, onFimArraste, espelho = false, FaseExterna = null, faseExternaProps = null, fixo = null }) {
  // fixo: cópia fixa noutra tela { movimentos, emails, baseNF } — nada é lido do card original
  const baseNF = fixo?.baseNF || `/pedidos-orcamento/${pedido.id}`;
  // Card aberto noutra tela: <FaseExterna {...faseExternaProps}>{fx => …}</FaseExterna> dá a fase de lá (só monta quando abre)
  const ComFase = FaseExterna || SemFaseExterna;
  const [mudando, setMudando] = useState(false);
  // Peça vinda do campo "Registro" gravada antes da correção: mostra descrição e valor do registro
  const itens = (pedido.itens || []).map(it => {
    const t = [it?.codigo, it?.descricao].filter(Boolean).join(' ');
    if (!t.includes('"descricao"')) return it;
    let r = null;
    try { r = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { r = null; }
    if (!r?.descricao) {
      const d = t.match(/"descricao"\s*:\s*"((?:[^"\\]|\\.)*)"/), v = t.match(/"valor"\s*:\s*(-?[\d.]+)/);
      if (!d) return it;
      r = { descricao: d[1], valor: v ? Number(v[1]) : null };
    }
    const m = String(r.descricao).match(/^\s*([A-Za-z0-9./]*\d[A-Za-z0-9./]*)\s*-\s*(.*)$/s);
    return { ...it, codigo: m ? m[1].trim() : null, descricao: m ? m[2].trim() : r.descricao,
      valor_unitario: it.valor_unitario ?? (Number.isFinite(Number(r.valor)) ? Number(r.valor) : null) };
  });
  const totalItens = itens.reduce((t, it) => t + (Number(it.quantidade) || 0) * (Number(it.valor_unitario) || 0), 0);
  // Automáticos (sincronização a cada 30s): Separando -> Separado (reserva finalizada no Zen)
  // e -> Aprovado/Recusado (fase do card no Pipefy)
  const aprovacao = String(pedido.aprovacao || '').toLowerCase();
  // Aprovado Parcial: as peças do campo "Peças Recusadas" saem do pedido no Zen
  const parcial = aprovacao.includes('parcial');
  const codigosRecusados = separarCodigos(pedido.pecas_recusadas);
  const recusadosSet = new Set(codigosRecusados);
  // 30/11/2026: qualquer coluna depois da separação (inclusive Aguardando aprovação e colunas criadas aqui)
  const precisaRetirar = parcial && !['entrada', 'divergencia_entrada', 'liberado_orcar', 'orcando', 'solicitacao', 'separando', 'finalizado', 'sucata', 'cancelado'].includes(pedido.status)
    && !pedido.recusadas_retiradas_em && !!pedido.zen_pedido_id && !pedido.zen_nota_id;
  // Fase atual do card no Pipefy, quando é diferente da coluna daqui
  const colunaAtual = COLUNAS.find(c => c.status === pedido.status);
  // Pipefy desligado: a fase do Pipefy não é mais acompanhada (sem a etiqueta "No Pipefy")
  const faseDiferente = null;
  const itensRetirados = Array.isArray(pedido.itens_recusados) ? pedido.itens_recusados : [];
  const [retirando, setRetirando] = useState(false);
  const proxima = espelho || precisaRetirar || !PROXIMA[pedido.status] ? null : COLUNAS.find(c => c.status === PROXIMA[pedido.status]);
  const [movendoPara, setMovendoPara] = useState(false);
  const { usuario: eu } = useAuth();
  // Admin: mover para qualquer coluna
  registrarMover?.((st) => moverPara(st));
  async function moverPara(status) {
    if (!status || status === pedido.status) return;
    const destino = COLUNAS.find(c => c.status === status);
    const avisoZen = (status === 'separando' && pedido.status === 'solicitacao') || status === 'solicitacao' ? '\n\nIsso cria o pedido de venda e a ordem de separação no Zen (o card vai para Em Separação).'
      : ['nao_liberado', 'finalizado'].includes(status) && pedido.zen_ordem_separacao_id && !pedido.zen_nota_id
        ? '\n\nIsso fecha o romaneio e cria a nota fiscal no Zen.' : '';
    // Card criado aqui: avisa os campos obrigatórios da fase atual ainda vazios (como no Pipefy)
    let avisoCampos = '';
    // Admin voltando para uma coluna anterior: os obrigatórios da coluna atual não são exigidos
    const voltandoAdmin = eu?.perfil === 'admin' && COLUNAS.findIndex(c => c.status === status) < COLUNAS.findIndex(c => c.status === pedido.status);
    if (!pedido.pipefy_card_id && colunaAtual?.faseId && !voltandoAdmin) {
      try {
        const fases = await carregarEstrutura();
        const valores = Object.fromEntries((pedido.pipefy_campos || []).filter(c => c?.id).map(c => [c.id, c.valor]));
        const faltando = (fases.find(f => f.faseId === colunaAtual.faseId)?.campos || [])
          .filter(c => c.obrigatorio && !c.auto && c.tipo !== 'attachment' && !valorLista(valores[c.id]).length);
        if (faltando.length) avisoCampos = `\n\nCampos obrigatórios desta fase ainda vazios: ${faltando.slice(0, 12).map(c => c.rotulo).join(', ')}${faltando.length > 12 ? '…' : ''}`;
      } catch { /* sem estrutura: segue */ }
    }
    // Move direto, sem perguntar. Só confirma quando o movimento cria pedido/nota no Zen.
    if (avisoZen && !confirm(`Mover este card para "${destino?.titulo || status}"?${avisoZen}${avisoCampos}`)) return;
    setMovendoPara(true);
    try { await pedidosOrcamentoService.mover(pedido.id, status); onAtualizar(); }
    catch (err) { await avisarErroMover(err, pedido.id, status); onAtualizar(); }
    finally { setMovendoPara(false); }
  }

  async function avancar() {
    setMudando(true);
    try {
      await pedidosOrcamentoService.mover(pedido.id, proxima.status);
      onAtualizar();
    } catch (err) { await avisarErroMover(err, pedido.id, proxima.status); onAtualizar(); }
    finally { setMudando(false); }
  }

  async function retirarRecusadas() {
    const lista = codigosRecusados.join(', ');
    if (!confirm(
      `Retirar as peças recusadas (${lista}) do pedido no Zen?\n\n` +
      'A ordem de separação atual será cancelada (as peças voltam pro estoque), ' +
      'o pedido será aprovado de novo e uma nova ordem de separação será gerada só com as peças aprovadas. ' +
      'O card volta para "Em Separação".'
    )) return;
    setRetirando(true);
    try {
      const { data } = await pedidosOrcamentoService.retirarRecusadas(pedido.id);
      alert(`Pronto! Peças retiradas: ${(data.itens_retirados || []).join(', ') || lista}.\nNova ordem de separação: #${data.zen_ordem_separacao_id}.`);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao retirar as peças no Zen.'); onAtualizar(); }
    finally { setRetirando(false); }
  }

  // Adicionar peças no orçamento (campos "Adicionar peças no orçamento" = Sim e "Código das Peças")
  const adicionar = camposAdicionarPecas(pedido);
  const podeAdicionar = adicionar.quer && adicionar.codigos.length > 0 && !!pedido.zen_pedido_id && !pedido.zen_nota_id;
  const [adicionando, setAdicionando] = useState(false);
  async function adicionarPecas() {
    if (!confirm(
      `Adicionar as peças ${adicionar.codigos.join(', ')} no pedido #${pedido.zen_pedido_id} do Zen?\n\n` +
      'A ordem de separação atual será desfeita (as peças voltam pro estoque), as peças novas entram no pedido ' +
      '(preço da base de peças), o pedido é aprovado de novo e ganha uma nova ordem de separação. ' +
      'O card volta para "Em Separação".'
    )) return;
    setAdicionando(true);
    try {
      const { data } = await pedidosOrcamentoService.adicionarPecas(pedido.id);
      const lista = (data.adicionadas || []).map(p => `${p.codigo}${p.quantidade > 1 ? ` x${p.quantidade}` : ''}`).join(', ');
      alert(`Pronto! Peças adicionadas: ${lista}.\nNova ordem de separação: #${data.zen_ordem_separacao_id || '—'}.`);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao adicionar as peças no Zen.'); onAtualizar(); }
    finally { setAdicionando(false); }
  }

  // Alterar forma de pagamento (faturado) no pedido do Zen - fase Aguardando aprovação, sem mudar o card de fase
  const formaPgto = formaPagamentoDoCard(pedido);
  const prazoPgto = prazoDaForma(formaPgto);
  const podeAlterarPgto = botoes.forma_pagamento && pedido.status === 'aguardando_aprovacao' && !!pedido.zen_pedido_id && !pedido.zen_nota_id && !!prazoPgto;
  const pgtoPendente = podeAlterarPgto && String(pedido.prazo_pagamento_zen || '') !== prazoPgto;
  const [alterandoPgto, setAlterandoPgto] = useState(false);
  async function alterarFormaPagamento() {
    if (!confirm(
      `Gravar a forma de pagamento "${formaPgto}" (prazo ${prazoPgto} dias) no pedido #${pedido.zen_pedido_id} do Zen?\n\n` +
      'O Zen só aceita mudar o prazo em preparação: a ordem de separação atual é desfeita (as peças voltam pro estoque), ' +
      'o prazo é gravado e o pedido é preparado, aprovado e ganha uma nova ordem de separação — com as mesmas peças alocadas e a reserva finalizada de novo, sozinho. ' +
      'O card continua em "Aguardando aprovação".'
    )) return;
    setAlterandoPgto(true);
    try {
      const { data } = await pedidosOrcamentoService.alterarFormaPagamento(pedido.id);
      alert(data.sem_alteracao
        ? `O pedido já estava com prazo de ${data.prazo} dias no Zen — nada a mudar.`
        : `Pronto! Prazo de ${data.prazo} dias gravado no pedido.\nNova ordem de separação: #${data.zen_ordem_separacao_id || '—'}.`
          + (data.separacao?.erro ? `\n\nAtenção: não consegui refazer a separação sozinho (${data.separacao.erro}). Separe a ordem nova no WMS.`
            : data.separacao ? `\n${data.separacao.alocadas} un. alocadas de volta na reserva${data.separacao.finalizada ? ' e reserva finalizada' : ''}.`
              + (data.separacao.faltas?.length ? `\nAtenção, faltou alocar: ${data.separacao.faltas.join(', ')} — complete no WMS.` : '') : ''));
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao alterar a forma de pagamento no Zen.'); onAtualizar(); }
    finally { setAlterandoPgto(false); }
  }

  // Desconto no Zen (08/12/2026): valor TOTAL em R$, dividido entre as peças do pedido. Liberado para todos.
  const podeDesconto = pedido.status === 'aguardando_aprovacao' && !!pedido.zen_pedido_id && !pedido.zen_nota_id;
  const [dandoDesconto, setDandoDesconto] = useState(false);
  async function darDesconto() {
    const atual = Number(pedido.desconto_total) || 0;
    const txt = prompt(
      `Valor TOTAL do desconto em R$ para o pedido #${pedido.zen_pedido_id} do Zen` +
      `${atual > 0 ? ` (hoje: ${brl(atual)})` : ''}.\n\n` +
      'O desconto é dividido entre todas as peças do pedido, proporcional ao valor de cada uma. ' +
      'Digite 0 para tirar o desconto.', atual > 0 ? String(atual).replace('.', ',') : '');
    if (txt == null) return;
    const limpo = String(txt).trim().replace(/[^\d.,]/g, '');
    // "1.500,00" / "150,50" (padrão BR) ou "150.50"
    const valor = Number(limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo);
    if (!Number.isFinite(valor) || valor < 0 || String(txt).trim() === '') { alert('Informe um valor válido, ex.: 150,00'); return; }
    if (!confirm(
      `${valor > 0 ? `Dar ${brl(valor)} de desconto` : 'Tirar o desconto'} no pedido #${pedido.zen_pedido_id} do Zen?\n\n` +
      'O Zen só aceita mudar as peças em preparação: a ordem de separação atual é desfeita, o desconto é gravado em cada peça ' +
      'e o pedido é preparado, aprovado e ganha uma nova ordem de separação — com as mesmas peças alocadas de novo, sozinho. ' +
      'O card continua em "Aguardando aprovação".'
    )) return;
    setDandoDesconto(true);
    try {
      const { data } = await pedidosOrcamentoService.descontoZen(pedido.id, valor);
      alert(data.sem_alteracao
        ? `O pedido já estava com ${brl(data.desconto)} de desconto no Zen — nada a mudar.`
        : `Pronto! Desconto de ${brl(data.desconto)} gravado no pedido (peças ${brl(data.total_pecas)}).`
          + (data.itens?.length ? `\n\n${data.itens.map(i => `${i.codigo}: ${brl(i.desconto)}`).join('\n')}` : '')
          + `\n\nNova ordem de separação: #${data.zen_ordem_separacao_id || '—'}.`
          + (data.separacao?.erro ? `\n\nAtenção: não consegui refazer a separação sozinho (${data.separacao.erro}). Separe a ordem nova no WMS.`
            : data.separacao ? `\n${data.separacao.alocadas} un. alocadas de volta na reserva${data.separacao.finalizada ? ' e reserva finalizada' : ''}.`
              + (data.separacao.faltas?.length ? `\nAtenção, faltou alocar: ${data.separacao.faltas.join(', ')} — complete no WMS.` : '') : ''));
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao dar o desconto no Zen.'); onAtualizar(); }
    finally { setDandoDesconto(false); }
  }

  // Orçamento sem custo (18/12/2026): "Orçamento sem custo?" = Sim → pedido vira baixa de estoque no Zen. Todos podem usar.
  const semAcentoTxt = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const valorDoCampoCard = (c) => {
    const id = c.pipefy_campo || `bx_${c.id}`;
    const ed = pedido.campos_editados || {};
    const v = id in ed ? ed[id] : (Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).find(x => x?.id === id)?.valor;
    return valorLista(v);
  };
  const campoSemCusto = (CONFIG_ORCAMENTO.campos || []).find(c => /sem custo/.test(semAcentoTxt(c.rotulo)));
  const semCustoSim = !!campoSemCusto && valorDoCampoCard(campoSemCusto).some(v => /^sim\b/i.test(String(v)));
  const [convertendoSemCusto, setConvertendoSemCusto] = useState(false);
  async function converterSemCusto() {
    if (!confirm(
      `Trocar o pedido #${pedido.zen_pedido_id} do Zen para BAIXA DE ESTOQUE (orçamento sem custo)?\n\n` +
      'O sistema desfaz a nota em preparação e a ordem de separação, troca a operação do pedido para Baixa de Estoque ' +
      '(CFOP 5.927), coloca a observação do card na observação do pedido e finaliza de novo: prepara, aprova, gera a ordem, ' +
      'aloca as mesmas peças e gera a nota nova como baixa. O card continua na mesma coluna.'
    )) return;
    setConvertendoSemCusto(true);
    try {
      const { data } = await pedidosOrcamentoService.semCustoZen(pedido.id);
      alert(data.ja_convertido
        ? `O pedido já estava como baixa de estoque no Zen (nota #${data.zen_nota_id || '—'}).`
        : `Pronto! Pedido #${pedido.zen_pedido_id} trocado para baixa de estoque.\n\n${(data.passos || []).join('\n')}`
          + (data.separacao?.faltas?.length ? `\n\nAtenção, faltou alocar: ${data.separacao.faltas.join(', ')} — complete no WMS.` : '')
          + (data.aviso ? `\n\nAtenção: ${data.aviso}.` : ''));
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao trocar o pedido para baixa de estoque no Zen.'); onAtualizar(); }
    finally { setConvertendoSemCusto(false); }
  }

  // Ordem nova sem separação no Zen (08/12/2026): aloca as peças do pedido e finaliza a reserva
  const [finalizandoSep, setFinalizandoSep] = useState(false);
  async function finalizarSeparacao() {
    if (!confirm(`Finalizar a separação da ordem #${pedido.zen_ordem_separacao_id || '—'} no Zen?\n\n` +
      'O sistema aloca na reserva o estoque livre de cada peça do pedido e finaliza a reserva.')) return;
    setFinalizandoSep(true);
    try {
      const { data } = await pedidosOrcamentoService.finalizarSeparacaoZen(pedido.id);
      alert(data.jaFinalizada ? 'A separação já estava finalizada no Zen.'
        : `${data.alocadas} un. alocadas${data.finalizada ? ' e reserva finalizada' : ''}.`
          + (data.faltas?.length ? `\nAtenção, faltou alocar: ${data.faltas.join(', ')} — complete no WMS/Zen.` : ''));
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao finalizar a separação no Zen.'); onAtualizar(); }
    finally { setFinalizandoSep(false); }
  }

  const [cancelando, setCancelando] = useState(false);
  const [verHistorico, setVerHistorico] = useState(false);
  // Peças mudaram no Pipefy depois do pedido já estar no Zen
  const podeAtualizarItens = !!pedido.zen_pedido_id && ['separando', 'separado', 'aprovado_recusado'].includes(pedido.status);
  const itensAlterados = podeAtualizarItens && !!pedido.itens_alterados_em;
  const [atualizandoItens, setAtualizandoItens] = useState(false);
  async function atualizarItensZen() {
    if (!confirm(
      `Atualizar as peças do pedido #${pedido.zen_pedido_id} no Zen com as peças do card?\n\n` +
      'A ordem de separação atual será desfeita (as peças voltam pro estoque), o pedido recebe as peças do card ' +
      '(inclui, tira e corrige quantidades), é aprovado de novo e ganha uma nova ordem de separação. ' +
      'O card volta para "Em Separação".'
    )) return;
    setAtualizandoItens(true);
    try {
      const { data } = await pedidosOrcamentoService.atualizarItensZen(pedido.id);
      if (data.sem_alteracao) alert('As peças do Zen já estão iguais às do card — nada a alterar.');
      else {
        const partes = [];
        if (data.adicionados?.length) partes.push(`incluídas: ${data.adicionados.join(', ')}`);
        if (data.alterados?.length)   partes.push(`quantidade corrigida: ${data.alterados.join(', ')}`);
        if (data.removidos?.length)   partes.push(`retiradas: ${data.removidos.join(', ')}`);
        alert(`Pronto! ${partes.join(' · ')}.\nNova ordem de separação: #${data.zen_ordem_separacao_id}.`);
      }
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao atualizar as peças no Zen.'); onAtualizar(); }
    finally { setAtualizandoItens(false); }
  }
  // Orçamento recusado: cancela o pedido de venda no Zen e o card continua no quadro
  const recusado = /recus|reprov/.test(aprovacao) && !parcial;
  const [cancelandoZen, setCancelandoZen] = useState(false);
  async function cancelarZen() {
    if (!confirm(
      `Cancelar o pedido de venda #${pedido.zen_pedido_id} no Zen?\n\n` +
      'A ordem de separação é desfeita (as peças voltam pro estoque) e o pedido de venda é excluído no Zen. ' +
      'O card NÃO é excluído: continua aqui na mesma coluna.'
    )) return;
    setCancelandoZen(true);
    try {
      await pedidosOrcamentoService.cancelarZen(pedido.id);
      alert(`Pronto! Pedido #${pedido.zen_pedido_id} cancelado no Zen. O card continua no quadro.`);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao cancelar o pedido no Zen.'); onAtualizar(); }
    finally { setCancelandoZen(false); }
  }
  // Só admin, em qualquer fase: exclui SOMENTE o pedido de venda no Zen (o card continua no quadro)
  const [excluindoZen, setExcluindoZen] = useState(false);
  async function excluirZen() {
    if (!confirm(
      `Excluir o pedido de venda ${pedido.zen_venda_numero || pedido.zen_pedido_id} no Zen?\n\n` +
      'A ordem de separação é desfeita (as peças voltam pro estoque) e o pedido de venda é EXCLUÍDO no Zen. ' +
      'O card NÃO é excluído: continua aqui na mesma coluna, com os mesmos campos.'
    )) return;
    setExcluindoZen(true);
    try {
      await pedidosOrcamentoService.excluirZen(pedido.id);
      alert(`Pronto! Pedido ${pedido.zen_venda_numero || pedido.zen_pedido_id} excluído no Zen. O card continua no quadro.`);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao excluir o pedido no Zen.'); onAtualizar(); }
    finally { setExcluindoZen(false); }
  }
  async function cancelar() {
    const noZen = pedido.status === 'aprovado_recusado' && pedido.zen_pedido_id;
    const msg = noZen
      ? `Excluir este card?\n\nNo Zen, a separação será desfeita (as peças voltam pro estoque) e o pedido de venda #${pedido.zen_pedido_id} será EXCLUÍDO.`
      : 'Excluir este card do orçamento?';
    if (!confirm(msg)) return;
    setCancelando(true);
    try {
      await pedidosOrcamentoService.cancelar(pedido.id);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao excluir o card.'); onAtualizar(); }
    finally { setCancelando(false); }
  }

  const [aberto, setAberto] = useState(abrirAoCarregar);
  const parar = (e) => e.stopPropagation();

  // Caixa do Zen igual à da Lojinha: pedido de venda, ordem de separação e nota fiscal (+ PDF/XML faturada)
  const caixaZen = pedido.zen_ordem_separacao_id ? (
    <div onClick={parar}>
      <InfoLiberacao itens={[]} baseNF={baseNF}
        p={{ id: pedido.id, qtd_cards: 1, zen_pedido_id: pedido.zen_pedido_id, zen_venda_numero: pedido.zen_venda_numero,
          zen_ordem_separacao_id: pedido.zen_ordem_separacao_id, zen_nf_id: pedido.zen_nota_id, zen_nf_numero: pedido.zen_nf_numero }} />
    </div>
  ) : null;
  // Etiquetas do Zen / Pipefy (quadro e card aberto)
  const tagsZen = (
    <>
      {faseDiferente && (
        <span title={pedido.zen_erro ? 'Não seguiu o Pipefy por causa do erro do Zen — corrija que ele segue na próxima sincronização (até 30s)'
          : pedido.status === 'separando' ? 'Etapa do Zen — segue o Pipefy quando a separação terminar' : undefined}
          className="inline-block mr-1 text-[10px] font-semibold text-amber-300 bg-amber-500/15 rounded px-1.5 py-0.5">No Pipefy: {faseDiferente}</span>
      )}
      {pedido.zen_pedido_id && !caixaZen && (
        <a href={linkErp('pedido', pedido.zen_pedido_id)} target="_blank" rel="noreferrer" title={`Abrir pedido no ${nomeErp()}`} onClick={parar}
          className="inline-flex items-center gap-1 mr-1 text-[10px] font-semibold text-green-400 bg-green-500/10 hover:bg-green-500/20 rounded px-1.5 py-0.5">
          Pedido {nomeErp()} #{pedido.zen_pedido_id} <ExternalLink size={10} />
        </a>
      )}
      {!pedido.zen_pedido_id && pedido.zen_cancelado_id && (
        <span title={`Cancelado no Zen em ${formatarData(pedido.zen_cancelado_em)}`}
          className="inline-block mr-1 text-[10px] font-semibold text-red-400 bg-red-500/10 rounded px-1.5 py-0.5">
          Pedido Zen #{pedido.zen_cancelado_id} cancelado
        </span>
      )}
      {pedido.zen_ordem_separacao_id && !caixaZen && !emHomologacao() && (
        <a href={linkErp('ordem', pedido.zen_ordem_separacao_id)} target="_blank" rel="noreferrer" title={`Abrir ordem de separação no ${nomeErp()}`} onClick={parar}
          className="inline-flex items-center gap-1 mr-1 text-[10px] font-semibold text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 rounded px-1.5 py-0.5">
          Ordem de separação #{pedido.zen_ordem_separacao_id} <ExternalLink size={10} />
        </a>
      )}
      {pedido.zen_nota_id && !caixaZen && (
        <a href={linkErp('nota', pedido.zen_nota_id)} target="_blank" rel="noreferrer" title={`Abrir nota fiscal no ${nomeErp()}`} onClick={parar}
          className="inline-flex items-center gap-1 mr-1 text-[10px] font-semibold text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 rounded px-1.5 py-0.5">
          Nota fiscal #{pedido.zen_nota_id} <ExternalLink size={10} />
        </a>
      )}
    </>
  );
  const alertas = (
    <>
      {parcial && !pedido.recusadas_retiradas_em && (
        <div className="text-[11px] rounded-lg px-2 py-1.5 bg-amber-500/10 border border-amber-500/30 text-[var(--c-texto)]">
          <p className="font-semibold text-amber-400 mb-0.5">Peças recusadas</p>
          {codigosRecusados.length
            ? <p className="font-mono break-words">{codigosRecusados.join(', ')}</p>
            : <p className="text-[var(--c-suave)]">Campo "Peças Recusadas" vazio no Pipefy.</p>}
        </div>
      )}
      {pedido.recusadas_retiradas_em && (
        <div className="text-[11px] rounded-lg px-2 py-1.5 bg-[var(--c-fundo)] border border-[var(--c-borda)] text-[var(--c-suave)]">
          <p className="font-semibold text-[var(--c-texto)] mb-0.5">Peças recusadas retiradas do Zen em {formatarData(pedido.recusadas_retiradas_em)}</p>
          {(itensRetirados.length ? itensRetirados : codigosRecusados.map(c => ({ codigo: c }))).map((it, i) => (
            <p key={i} className="line-through">
              <span className="font-mono mr-1">{it.codigo}</span>{it.descricao} {it.quantidade != null && `(${it.quantidade})`}
            </p>
          ))}
        </div>
      )}
      {itensAlterados && (
        <div className="text-[11px] rounded-lg px-2 py-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-400">
          <p className="font-semibold">Peças alteradas no Pipefy</p>
          <p className="text-[var(--c-suave)]">O pedido no Zen ainda está com as peças antigas.</p>
        </div>
      )}
      {pedido.zen_erro && (
        <p className="text-[11px] text-red-400 bg-red-500/10 rounded-lg px-2 py-1 break-words">{/^(Reparo sem peças|Card sem peças com código)/.test(pedido.zen_erro) ? 'Reparo sem peças' : `ZenERP: ${pedido.zen_erro}`}</p>
      )}
    </>
  );
  const tabelaPecas = itens.length > 0 && (
    <div className="rounded-lg border border-[var(--c-borda)] overflow-hidden">
      <table className="w-full text-xs table-fixed">
        <thead className="bg-[var(--c-fundo)] text-[var(--c-suave)]">
          <tr>
            <th className="text-left font-medium px-2 py-1">Peça</th>
            <th className="text-right font-medium px-1.5 py-1 w-9">Qtd</th>
            <th className="text-right font-medium px-2 py-1 w-[5.5rem]">Valor</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((it, i) => (
            <tr key={i} className={`border-t border-[var(--c-borda)] ${
              !pedido.recusadas_retiradas_em && recusadosSet.has(String(it.codigo || '').trim().toUpperCase())
                ? 'text-red-400 line-through' : 'text-[var(--c-texto)]'}`}>
              <td className="px-2 py-1 break-words">
                {it.codigo && <span className="font-mono text-[var(--c-destaque)] mr-1 break-all">{it.codigo}</span>}
                {it.descricao}
              </td>
              <td className="px-1.5 py-1 text-right">{it.quantidade ?? '—'}</td>
              <td className="px-2 py-1 text-right whitespace-nowrap">{brl(it.valor_unitario)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-[var(--c-borda)] text-[var(--c-texto)] font-semibold">
            <td className="px-2 py-1" colSpan={2}>Total peças</td>
            <td className="px-2 py-1 text-right whitespace-nowrap">{brl(totalItens)}</td>
          </tr>
          {Number(pedido.desconto_total) > 0 && (
            <tr className="text-emerald-500 font-semibold" title={pedido.desconto_por ? `Desconto dado por ${pedido.desconto_por}` : ''}>
              <td className="px-2 py-1" colSpan={2}>Desconto (Zen)</td>
              <td className="px-2 py-1 text-right whitespace-nowrap">− {brl(pedido.desconto_total)}</td>
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );

  // Ações do Zen (card aberto, lado direito)
  const acoesZen = [];
  if (podeEditar && botoes.pecas_zen && podeAtualizarItens && (itensAlterados || !precisaRetirar)) {
    acoesZen.push({ id: 'zen', onClick: atualizarItensZen, ocupado: atualizandoItens, alerta: itensAlterados,
      texto: itensAlterados ? 'Atualizar peças no Zen' : 'Peças no Zen', textoOcupado: 'Atualizando no Zen…' });
  }
  if (podeAlterarPgto) {
    acoesZen.push({ id: 'forma_pagamento', onClick: alterarFormaPagamento, ocupado: alterandoPgto, alerta: pgtoPendente,
      texto: 'Alterar forma de pagamento', textoOcupado: 'Alterando no Zen…' });
  }
  if (pedido.separacao_pendente_zen && pedido.zen_pedido_id && !pedido.zen_nota_id) {
    acoesZen.push({ id: 'finalizar_sep', onClick: finalizarSeparacao, ocupado: finalizandoSep, alerta: true,
      texto: 'Finalizar separação no Zen', textoOcupado: 'Finalizando no Zen…' });
  }
  if (podeDesconto) { // todos os colaboradores
    acoesZen.push({ id: 'desconto', onClick: darDesconto, ocupado: dandoDesconto, alerta: false,
      texto: Number(pedido.desconto_total) > 0 ? `Desconto no Zen (${brl(pedido.desconto_total)})` : 'Desconto no Zen', textoOcupado: 'Gravando desconto no Zen…' });
  }
  if (semCustoSim && pedido.zen_pedido_id && !espelho) { // todos os colaboradores
    acoesZen.push({ id: 'sem_custo', onClick: converterSemCusto, ocupado: convertendoSemCusto, alerta: !pedido.sem_custo_zen_em,
      texto: pedido.sem_custo_zen_em ? 'Sem custo: baixa de estoque (feito)' : 'Sem custo: trocar para baixa de estoque', textoOcupado: 'Trocando no Zen…' });
  }
  if (podeAdicionar) { // todos os colaboradores
    acoesZen.push({ id: 'adicionar', onClick: adicionarPecas, ocupado: adicionando, alerta: true,
      texto: 'Adicionar peças no Zen', textoOcupado: 'Adicionando no Zen…' });
  }
  if (podeEditar && precisaRetirar && codigosRecusados.length) {
    acoesZen.push({ id: 'retirar', onClick: retirarRecusadas, ocupado: retirando, alerta: true,
      texto: 'Retirar peças recusadas no Zen', textoOcupado: 'Retirando no Zen…' });
  }
  if (podeEditar && recusado && pedido.zen_pedido_id && !pedido.zen_nota_id) {
    acoesZen.push({ id: 'cancelar_zen', onClick: cancelarZen, ocupado: cancelandoZen, alerta: true,
      texto: 'Cancelar pedido no Zen', textoOcupado: 'Cancelando no Zen…' });
  }
  if (eu?.perfil === 'admin' && pedido.zen_pedido_id && !pedido.zen_nota_id && !espelho) {
    acoesZen.push({ id: 'excluir_zen', onClick: excluirZen, ocupado: excluindoZen, alerta: true,
      texto: 'Excluir pedido no Zen', textoOcupado: 'Excluindo no Zen…' });
  }
  const temPecas = (pedido.itens || []).some(i => i?.codigo && Number(i.quantidade) > 0);
  const podeAvancar = !!proxima && !(proxima.status === 'separando' && !temPecas);
  const motivoSemAvancar = 'Sem peças — preencha as peças nos campos do card para ir para Em Separação.';

  return (
    <>
    <div onClick={() => setAberto(true)} title={botoes.mover ? 'Abrir card (segure e arraste para mudar de coluna)' : 'Abrir card'}
      draggable={botoes.mover && !movendoPara && !espelho}
      onDragStart={e => { if (espelho) return; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(pedido.id)); onArrastar?.(); }}
      onDragEnd={() => onFimArraste?.()}
      className={`${movendoPara ? 'opacity-50 pointer-events-none ' : ''}p-3 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] space-y-2 min-w-0 break-words cursor-pointer hover:border-[var(--c-borda-forte)] transition-colors`}>
      <div className="flex items-center gap-1.5">
        <FileText size={13} className="text-[var(--c-destaque)] shrink-0" />
        <p className="text-sm text-[var(--c-texto)] font-medium flex-1">{pedido.cliente_nome || pedido.referencia}</p>
        {pedido.pipefy_url && (
          <a href={pedido.pipefy_url} target="_blank" rel="noreferrer" title="Abrir no Pipefy" onClick={parar}
            className="text-[var(--c-suave)] hover:text-[var(--c-destaque)]"><ExternalLink size={13} /></a>
        )}
      </div>
      {espelho && !fixo && colunaAtual && (
        <span className="inline-block mr-1 text-[10px] font-semibold rounded px-1.5 py-0.5 border" style={{ color: colunaAtual.hex, borderColor: `${colunaAtual.hex}66`, background: `${colunaAtual.hex}1a` }}>No Orçamento: {colunaAtual.titulo}</span>
      )}
      {pedido.aprovacao && (
        <span className={`inline-block mr-1 text-[10px] font-bold uppercase rounded px-1.5 py-0.5 ${
          parcial ? 'text-amber-300 bg-amber-500/20'
          : aprovacao.startsWith('aprov') ? 'text-green-300 bg-green-500/20'
          : aprovacao.startsWith('recus') ? 'text-red-300 bg-red-500/20'
          : aprovacao.startsWith('não lib') || aprovacao.startsWith('nao lib') ? 'text-red-300 bg-red-500/20'
          : 'text-[var(--c-suave)] bg-[var(--c-borda)]'}`}>{pedido.aprovacao}</span>
      )}
      {pedido.pipefy_card_id && (
        <span className="inline-block mr-1 text-[10px] font-semibold text-[var(--c-destaque)] bg-[var(--c-destaque)]/10 rounded px-1.5 py-0.5">Pipefy #{pedido.pipefy_card_id}</span>
      )}
      {!pedido.pipefy_card_id && pedido.tratativa_card_id && (
        <span className="inline-block mr-1 text-[10px] font-semibold text-sky-400 bg-sky-500/15 rounded px-1.5 py-0.5">Tratativa do SAC #{pedido.tratativa_card_id}</span>
      )}
      {!pedido.pipefy_card_id && !pedido.tratativa_card_id && (
        <span className="inline-block mr-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 rounded px-1.5 py-0.5">Criado no B-Requisições</span>
      )}
      <EtiquetasDoCard campos={CONFIG_ORCAMENTO.campos} valorDe={(id) => {
        const ed = pedido.campos_editados || {};
        if (id in ed) return ed[id];
        return (Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : []).find(c => c?.id === id)?.valor;
      }} />
      {tagsZen}
      {caixaZen}
      {alertas}
      <div onClick={parar}><FaixaFotosCard pedido={pedido} onVerTodas={() => setAberto(true)} /></div>
      {(pedido.pipefy_card_id || pedido.cliente_cnpj || pedido.ns_entrada || tecnicoDoPedido(pedido)) && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <Info rotulo="CNPJ" valor={formatarDoc(pedido.cliente_cnpj)} />
          <Info rotulo="NS de entrada" valor={pedido.ns_entrada || (pedido.tratativa_card_id ? `#${pedido.tratativa_card_id}` : '')} />
          <Info rotulo="Técnico" valor={tecnicoDoPedido(pedido)} />
          <Info rotulo="Frete por conta" valor={pedido.frete_por_conta} />
          <Info rotulo="Entregue por" valor={pedido.entregue_por} />
        </dl>
      )}
      {tabelaPecas}
      {pedido.observacoes && <p className="text-xs text-[var(--c-suave)]">{pedido.observacoes}</p>}
      <p className="text-[11px] text-[var(--c-suave)]">{formatarData(pedido.created_at)} · por {pedido.criado_por_nome || '—'}</p>
      {(itensAlterados || precisaRetirar) && podeEditar && (
        <p className="text-[11px] font-semibold text-amber-400">Abra o card para resolver no Zen.</p>
      )}
    </div>

    {aberto && (
      <ComFase {...(faseExternaProps || {})}>{(faseExterna) => (
      <CardAbertoOrcamento pedido={pedido} botoes={botoes} podeEditar={podeEditar} faseExterna={faseExterna} movimentosFixos={fixo ? fixo.movimentos || [] : null}
        onFechar={() => setAberto(false)} onAtualizar={onAtualizar}
        resumo={(tagsZen || alertas || espelho) && (
          <div className="space-y-2">
            <div>{tagsZen}</div>
            {caixaZen}
            {/* Liberação de faturamento: e-mails mandados ao faturamento (como no Pipefy) */}
            {(espelho || /libera\w*\s+(de\s+|para\s+)?fatura/.test(String(colunaAtual?.titulo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()))
              && <EmailsFaturamento pedidoId={pedido.id} dadosFixos={fixo ? (fixo.emails || { enviados: [], pendentes: [] }) : null} />}
            {/* Nota do Zen sem ordem de separação (raro): PDF (DANFE) e XML */}
            {pedido.zen_nota_id && !caixaZen && (
              <div className="rounded-lg border border-[var(--c-borda)] p-2">
                <p className="text-[10px] uppercase tracking-wide text-[var(--c-suave)] mb-1">Nota fiscal #{pedido.zen_nota_id}</p>
                <ArquivosNota base={baseNF} />
              </div>
            )}
            {alertas}
          </div>
        )}
        moverPara={moverPara} avancar={avancar} proxima={proxima} mudando={mudando} movendoPara={movendoPara}
        podeAvancar={podeAvancar} motivoSemAvancar={motivoSemAvancar}
        cancelar={cancelar} cancelando={cancelando} acoesZen={acoesZen}
        onConfigurarMover={botoes.configurar && onConfigurarColuna ? () => { setAberto(false); onConfigurarColuna(pedido.status); } : null}
        onHistorico={botoes.historico ? () => setVerHistorico(true) : null} />
      )}</ComFase>
    )}
    {botoes.historico && verHistorico && (
      <PainelMovimentacao pedidoInicial={{ id: pedido.id, nome: pedido.cliente_nome || pedido.referencia }}
        onFechar={() => setVerHistorico(false)} />
    )}
    </>
  );
}

const SemFaseExterna = ({ children }) => children(null);

// "123, 456\n789" -> ['123', '456', '789'] (mesma regra do backend)
function separarCodigos(texto) {
  // "Peças Recusadas" é campo numérico no Pipefy: os códigos vêm separados por ponto (402086.701894)
  return [...new Set(String(texto || '').split(/[\s,;|/.]+/).map(c => c.trim().toUpperCase()).filter(Boolean))];
}

// Técnico do card: campo "Técnico" do Orçamento (preenchido aqui ou vindo do Pipefy); sem ele, o técnico importado
const textoRegistro = (v) => {
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return v.map(textoRegistro).filter(Boolean).join(', ');
  if (typeof v === 'object') return v.descricao || v.titulo || '';
  const t = String(v).trim();
  if (t.startsWith('{') || t.startsWith('[')) { try { return textoRegistro(JSON.parse(t)); } catch { /* texto */ } }
  return t;
};
// Campo "Forma de pagamento" do card e prazo quando é faturado ("Faturamento - 28Dias" -> "28")
function formaPagamentoDoCard(pedido) {
  const ed = pedido.campos_editados || {};
  const pf = Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [];
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  for (const c of (CONFIG_ORCAMENTO.campos || []).filter(x => x.ativo !== false && /^forma de pagamento/.test(norm(x.rotulo)))) {
    const id = c.pipefy_campo || `bx_${c.id}`;
    const v = textoRegistro(id in ed ? ed[id] : pf.find(x => x?.id === id)?.valor);
    if (v) return v;
  }
  return '';
}
function prazoDaForma(texto) {
  const t = String(texto || '');
  if (!/fatur/i.test(t)) return null;
  const m = t.match(/(\d+)\s*(dd|d\b|dias?)/i) || t.match(/(\d+)/);
  return m ? String(Number(m[1])) : null;
}

// Campos "Adicionar peças no orçamento" (Sim/Não) e "Código das Peças" do card
function camposAdicionarPecas(pedido) {
  const ed = pedido.campos_editados || {};
  const pf = Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [];
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const valor = (re) => {
    for (const c of (CONFIG_ORCAMENTO.campos || []).filter(x => x.ativo !== false && re.test(norm(x.rotulo)))) {
      const id = c.pipefy_campo || `bx_${c.id}`;
      const v = id in ed ? ed[id] : pf.find(x => x?.id === id)?.valor;
      if (v != null && String(v).trim() !== '') return String(v);
    }
    return '';
  };
  const codigos = [...new Set(valor(/^codigos? das pecas/).split(/[\s,;|/]+/).map(x => x.trim().toUpperCase()).filter(Boolean))];
  return { quer: /^sim/i.test(valor(/^adicionar pecas/).trim()), codigos };
}

function tecnicoDoPedido(pedido) {
  const ed = pedido.campos_editados || {};
  const pf = Array.isArray(pedido.pipefy_campos) ? pedido.pipefy_campos : [];
  for (const c of (CONFIG_ORCAMENTO.campos || []).filter(x => /^t[ée]cnico\b/i.test(String(x.rotulo || '').trim()))) {
    const id = c.pipefy_campo || `bx_${c.id}`;
    const v = textoRegistro(id in ed ? ed[id] : pf.find(x => x?.id === id)?.valor);
    if (v) return v;
  }
  return pedido.tecnico || '';
}

function Info({ rotulo, valor }) {
  return (
    <div className="min-w-0">
      <dt className="text-[var(--c-suave)]">{rotulo}</dt>
      <dd className="text-[var(--c-texto)] truncate" title={valor || ''}>{valor || '—'}</dd>
    </div>
  );
}
