// ============================================================
// pages/operador/LogisticaCif.jsx — Logística CIF (Enviar)
// ============================================================
// Continuação da Lojinha Boxer: o pedido que chega em Finalizado entra aqui
// sozinho na coluna "Aguardando envio" (e continua em Finalizado na Lojinha).
// Mesmo quadro da Lojinha: colunas e campos configuráveis (engrenagem),
// card que abre em 3 partes, fotos/arquivos e o histórico inteiro do pedido
// (Lojinha + CIF). Os campos da Lojinha aparecem só para consulta.
// ============================================================
import { useEffect, useState } from 'react';
import NomeCardEditavel from '../../components/operador/NomeCardEditavel.jsx';
import { Search, Check, X, Settings, Activity, History, ArrowRight, ArrowLeft, ExternalLink, DownloadCloud, RefreshCw, FileText, Trash2, Printer, Download } from 'lucide-react';
import { cifService, tratativaService } from '../../services/api';
import { imprimirEtiquetaEntrada, dadosEtiqueta, textoCampo, campoPorRotulo, linkDoCard, abrirJanelaEtiqueta } from '../../utils/etiquetaEntrada';
import { Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { podeNaTela } from '../../utils/telas';
import ConfigOrcamento, { campoDaConfig } from '../../components/operador/ConfigOrcamento';
import PainelMovimentacao from '../../components/operador/PainelMovimentacao';
import { FotosProvider, FaixaFotosCard, FotosCampo } from '../../components/operador/FotosOrcamento';
import { useFasesPassadas, CaixaFase } from '../../components/operador/FaseAnterior';
import TratativaSAC from '../../components/operador/TratativaSAC';
import LaudoTecnico, { baixarLaudo, imprimirLaudo } from '../../components/operador/LaudoTecnico';
import { Editor, Valor, SO_LEITURA, valorLista, obrigatorioAgora, visivelAgora, EtiquetasDoCard, lerRegistro, regraBloqueiaMover } from '../../components/operador/CamposCardOrcamento';
import { combinaBusca, montarColunas as colunasLojinha, Pilula, Coluna, InfoLiberacao, DadosPedido } from './LojinhaBoxer';
import { NomeTela } from '../../utils/nomesTelas';

import { destinosDoPerfil } from '../../utils/perfilAtual';
import { useAutoSalvar, StatusAutoSalvar } from '../../utils/autoSalvar';
import { linkErp, nomeErp } from '../../lib/linksErp';
const fmtData = (d) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');

// Card trazido do Pipefy (pipe Garantia): campos guardados como vieram de lá (só consulta)
const ehPipefy = (p) => !!p?.pipefy_garantia_id;
function textoPipefy(v) {
  if (v == null) return '';
  const t = String(v).trim();
  if (t.startsWith('[')) { try { const a = JSON.parse(t); if (Array.isArray(a)) return a.map(String); } catch { /* texto */ } }
  return t;
}
const camposPipefy = (p) => (Array.isArray(p?.pipefy_garantia_campos?.campos) ? p.pipefy_garantia_campos.campos : [])
  .map(f => ({ ...f, texto: textoPipefy(f.valor) }))
  .filter(f => (Array.isArray(f.texto) ? f.texto.length : f.texto));
const valorPipefy = (p, ...ids) => {
  for (const id of ids) {
    const f = camposPipefy(p).find(x => x.id === id);
    if (f) return Array.isArray(f.texto) ? f.texto.join(', ') : f.texto;
  }
  return '';
};
// Número da remessa de conserto (campo "Remessa de conserto Nº" do formulário do Pipefy) — achado pelo nome do campo
const remessaPipefy = (p) => {
  const f = camposPipefy(p).find(x => /remessa/i.test(String(x.nome || '')) || /^remessa/i.test(String(x.id || '')));
  return f ? (Array.isArray(f.texto) ? f.texto.join(', ') : f.texto) : '';
};
// Rótulo pequeno em cima e valor embaixo — mesmo visual das informações do card de Orçamento
function InfoCard({ rotulo, valor }) {
  return (
    <div className="min-w-0">
      <dt className="text-[var(--c-suave)]">{rotulo}</dt>
      <dd className="text-[var(--c-texto)] truncate" title={valor || ''}>{valor || '—'}</dd>
    </div>
  );
}

function CamposPipefy({ p }) {
  const lista = camposPipefy(p);
  if (!lista.length) return <p className="text-xs text-[var(--c-suave)]">Nenhum campo preenchido no Pipefy.</p>;
  return (
    <dl className="flex flex-col gap-2.5">
      {lista.map((f, i) => (
        <div key={`${f.id}-${i}`}>
          <dt className="text-[11px] text-[var(--c-suave)]">{f.nome}</dt>
          <dd className="text-[13px] text-[var(--c-texto)] break-words">
            {(Array.isArray(f.texto) ? f.texto : [f.texto]).map((t, n) => (/^https?:\/\//.test(t)
              ? <a key={n} href={t} target="_blank" rel="noreferrer" className="block text-[var(--c-destaque-claro)] hover:underline">{decodeURIComponent(t.split('?')[0].split('/').pop() || `Anexo ${n + 1}`)}</a>
              : <span key={n} className="block whitespace-pre-line">{t}</span>))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const SERVICO_FOTOS = {
  base: '/logistica-cif/fotos',
  imagem: (url) => cifService.imagem(url),
  enviarFoto: (id, dados) => cifService.enviarFoto(id, dados),
  excluirFoto: (fotoId) => cifService.excluirFoto(fotoId),
  criarOpcao: (campoId, opcao) => cifService.criarOpcao(campoId, opcao),
};
const SERVICO_CONFIG = { config: () => cifService.quadroConfig(), salvarConfig: (d) => cifService.salvarQuadroConfig(d) };
const buscarMovimentos = (params) => cifService.movimentos(params);

// Colunas do CIF (configuração) — mesmo formato das colunas da Lojinha
function colunasCif(cfg) {
  const lista = cfg?.colunas?.length ? cfg.colunas : [{ chave: 'aguardando_envio', nome: 'Aguardando envio', cor: '#3b82f6' }];
  return lista.map(c => ({
    status: c.chave, inclui: [c.chave], titulo: c.nome, hex: c.cor, admin: !!c.so_admin, arquivada: !!c.arquivada,
    destinos: destinosDoPerfil(c), regras: Array.isArray(c.regras) ? c.regras : null,
  }));
}
// Campos do CIF: ids com prefixo "cif_" (os valores ficam separados dos da Lojinha)
const pref = (id) => (id ? `cif_${id}` : id);
function prefixarCadeia(m) { return m ? { ...m, id: pref(m.id), pai: prefixarCadeia(m.pai) } : m; }
function campoCif(c, i, todos) {
  const x = campoDaConfig(c, i, todos);
  return { ...x, id: pref(x.id), quando: x.quando ? { ...x.quando, id: pref(x.quando.id) } : null, mostrar: prefixarCadeia(x.mostrar) };
}

export default function LogisticaCif() {
  const { usuario } = useAuth();
  const botoes = podeNaTela(usuario, 'logistica_cif');
  const [pedidos, setPedidos] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [cfgLoj, setCfgLoj] = useState(null);
  // ?busca= vem da busca do topo da tela Início
  const [busca, setBusca] = useState(() => { try { return new URLSearchParams(window.location.search).get('busca') || ''; } catch { return ''; } });
  const [verConfig, setVerConfig] = useState(false);
  const [verMov, setVerMov] = useState(false);
  const [historico, setHistorico] = useState(null);
  // ?card=<id> (QR code da etiqueta de entrada): abre esse card direto
  const [abertoId, setAbertoId] = useState(() => { try { return Number(new URLSearchParams(window.location.search).get('card')) || null; } catch { return null; } });
  const [arrastando, setArrastando] = useState(null);
  const [soltando, setSoltando] = useState(null);
  const [movendoId, setMovendoId] = useState(null);

  // "Trazer do Pipefy" (igual ao Orçamento): lê só a fase Entrada do pipe Garantia e cria aqui os cards que faltam
  const [trazendo, setTrazendo] = useState(false);
  const [avisoPipefy, setAvisoPipefy] = useState('');
  async function trazerDoPipefy() {
    setTrazendo(true); setAvisoPipefy('');
    try {
      const { data } = await cifService.importarEntrada();
      setAvisoPipefy(data.novos ? `${data.novos} card${data.novos > 1 ? 's' : ''} novo${data.novos > 1 ? 's' : ''} na Entrada` : `Nenhum card novo na fase ${data.fase || 'Entrada'} do Pipefy`);
      if (data.novos) await carregar();
    } catch (e) { setAvisoPipefy(e.response?.data?.erro || 'Não consegui ler o Pipefy agora.'); }
    finally { setTrazendo(false); setTimeout(() => setAvisoPipefy(''), 8000); }
  }
  async function carregar() {
    try { const { data } = await cifService.pedidos(); setPedidos(data.pedidos); }
    catch { setPedidos(p => p || []); }
  }
  useEffect(() => {
    cifService.quadroConfig().then(r => setCfg(r.data)).catch(() => {});
    cifService.lojinhaConfig().then(r => setCfgLoj(r.data)).catch(() => {});
    carregar();
    const t = setInterval(() => { if (!document.hidden) carregar(); }, 60000);
    return () => clearInterval(t);
  }, []);

  const lista = pedidos || [];
  const colunas = colunasCif(cfg);
  const colLoj = colunasLojinha(cfgLoj);
  const aberto = abertoId ? lista.find(p => p.id === abertoId) : null;
  const ativos = lista.filter(p => !colunas.find(c => c.status === p.cif_status)?.arquivada).length;
  // Nomes das colunas no histórico: Lojinha + CIF
  const nomeStatus = Object.fromEntries([...colLoj, ...colunas].map(c => [c.status, c.titulo]));
  const corStatus = Object.fromEntries([...colLoj, ...colunas].map(c => [c.status, 'bg-[var(--c-borda)] text-[var(--c-texto)]']));

  function podeSoltar(p, col) {
    if (!p || col.status === p.cif_status) return false;
    const atual = colunas.find(c => c.status === p.cif_status);
    if (Array.isArray(atual?.destinos) && !atual.destinos.includes(col.status)) return false;
    if (!botoes.mover_admin && atual?.admin) return false; // restrita: só admin/operador tiram cards dela
    return true;
  }
  async function soltar(col) {
    const p = arrastando;
    setArrastando(null); setSoltando(null);
    if (!podeSoltar(p, col)) return;
    setMovendoId(p.id);
    try { await cifService.mover(p.id, col.status); }
    catch (e) { alert(e.response?.data?.erro || 'Erro ao mover.'); }
    finally { setMovendoId(null); carregar(); }
  }

  return (
    <FotosProvider servico={SERVICO_FOTOS}>
    <div className="space-y-5 xl:space-y-0 xl:flex xl:flex-col xl:gap-5 xl:h-[calc(100dvh-var(--topo-desktop,3.5rem)-2.25rem)]">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-[var(--c-texto)]"><NomeTela chave="logistica_cif" padrao="Garantia - Boxer Soldas" /></h1>
          <p className="text-sm text-[var(--c-suave)] mt-0.5">
            {ativos} pedido{ativos !== 1 ? 's' : ''}
            {avisoPipefy && <span className="ml-2 text-[var(--c-destaque-claro)]">· {avisoPipefy}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--c-suave)]" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar cliente, CNPJ, nº, peça…"
              className="w-56 sm:w-64 pl-8 pr-7 py-2 rounded-xl text-xs bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:border-[var(--c-destaque)]" />
            {busca && <button onClick={() => setBusca('')} title="Limpar" className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={12} /></button>}
          </div>
          {botoes.trazer_pipefy && (
            <button onClick={trazerDoPipefy} disabled={trazendo} title="Lê só a fase Entrada do pipe Garantia no Pipefy (não altera nada lá) e cria aqui os cards que faltam"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-destaque)] transition-colors disabled:opacity-50">
              {trazendo ? <RefreshCw size={13} className="animate-spin" /> : <DownloadCloud size={13} />} {trazendo ? 'Trazendo…' : 'Trazer do Pipefy'}
            </button>
          )}
          {botoes.movimentacao && (
            <button onClick={() => setVerMov(true)} title="Relatório de movimentação"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-destaque)] transition-colors">
              <Activity size={13} /> Movimentação
            </button>
          )}
        </div>
      </div>

      {!pedidos ? (
        <div className="flex justify-center py-16"><Spinner className="text-[var(--c-destaque)]" /></div>
      ) : (
        <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory sm:snap-none scroll-px-3 -mx-3 px-3 sm:mx-0 sm:px-0 xl:flex-1 xl:min-h-0 [&::-webkit-scrollbar]:h-3 [&::-webkit-scrollbar-track]:bg-[var(--c-superficie)] [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--c-suave)] [&::-webkit-scrollbar-thumb]:rounded-full">
          {colunas.map(col => {
            const doStatus = lista.filter(p => p.cif_status === col.status && combinaBusca(p, busca));
            return (
              <Coluna key={col.status} col={col} total={doStatus.length} arquivada={col.arquivada && !busca}
                onConfigurar={botoes.configurar ? () => setVerConfig(col.status) : undefined}
                arraste={arrastando ? { pode: podeSoltar(arrastando, col), sobre: soltando === col.status } : null}
                onArrasteSobre={() => setSoltando(col.status)} onArrasteSai={() => setSoltando(s => (s === col.status ? null : s))}
                onSoltar={() => soltar(col)}>
                {doStatus.length === 0 ? (
                  <div className="border-2 border-dashed border-[var(--c-borda)] rounded-2xl py-8 text-center">
                    <p className="text-xs text-[var(--c-suave)]">{busca ? 'Nada encontrado' : 'Sem pedidos'}</p>
                  </div>
                ) : doStatus.map(p => (
                  <CardCif key={p.id} p={p} campos={cfg?.campos || []} movendo={movendoId === p.id} onAbrir={() => setAbertoId(p.id)}
                    onArrastar={() => setArrastando(p)} onFimArraste={() => { setArrastando(null); setSoltando(null); }} />
                ))}
              </Coluna>
            );
          })}
        </div>
      )}

      {aberto && (
        <CardAbertoCif p={aberto} cfg={cfg} cfgLoj={cfgLoj} colunas={colunas} colLoj={colLoj} botoes={botoes} carregar={carregar}
          onFechar={() => setAbertoId(null)}
          onConfigurarMover={botoes.configurar ? () => { setAbertoId(null); setVerConfig(aberto.cif_status); } : null}
          onHistorico={() => setHistorico({ id: aberto.id, nome: `Pedido ${aberto.numero_pedido} — ${aberto.cliente_nome}` })} />
      )}
      {verConfig && botoes.configurar && (
        <ConfigOrcamento servico={SERVICO_CONFIG} titulo="Configurações — Garantia - Boxer Soldas" semInicio
          colunaInicial={typeof verConfig === 'string' ? verConfig : null}
          onFechar={() => setVerConfig(false)} onSalvo={(data) => setCfg(data)} />
      )}
      {(verMov || historico) && (
        <PainelMovimentacao buscar={buscarMovimentos} nomeStatus={nomeStatus} corStatus={corStatus}
          titulo="Movimentação — Lojinha e Garantia" arquivo="movimentacao-logistica-cif" pedidoInicial={historico}
          onFechar={() => { setVerMov(false); setHistorico(null); }} />
      )}
    </div>
    </FotosProvider>
  );
}

// Técnico do card: campo "Técnico" da Garantia (lista/database) ou o "Técnico" do Pipefy
const textoRegistro = (v) => {
  if (v == null || v === '') return '';
  if (Array.isArray(v)) return v.map(textoRegistro).filter(Boolean).join(', ');
  if (typeof v === 'object') return v.descricao || v.titulo || '';
  const t = String(v).trim();
  if (t.startsWith('{') || t.startsWith('[')) { try { return textoRegistro(JSON.parse(t)); } catch { /* texto */ } }
  return t;
};
function tecnicoDoCard(p, campos, valores) {
  const c = (campos || []).find(x => /^t[ée]cnico\b/i.test(String(x.rotulo || '').trim()));
  const v = c ? textoRegistro(valores[campoCif(c, 0, campos).id]) : '';
  return v || valorPipefy(p, 't_cnico');
}

// Laudo técnico no card fechado: baixar ou imprimir a última versão sem abrir o card
function ChipLaudo({ p }) {
  const [ocupado, setOcupado] = useState(false);
  if (!p.laudo) return null;
  const nome = `Laudo tecnico ${p.id} v${p.laudo.versao}.pdf`;
  const fazer = async (e, fn) => { e.stopPropagation(); if (ocupado) return; setOcupado(true); try { await fn(); } catch { alert('Não foi possível abrir o PDF do laudo.'); } finally { setOcupado(false); } };
  return (
    <div onClick={e => e.stopPropagation()} className="flex items-center gap-1.5 rounded-lg border border-green-500/30 bg-green-500/10 px-2 py-1 text-[11px] font-semibold text-green-600">
      <FileText size={12} /> <span className="flex-1">Laudo técnico v{p.laudo.versao}</span>
      {ocupado ? <Spinner size={11} /> : <>
        <button onClick={e => fazer(e, () => baixarLaudo(p.laudo.id, nome))} title="Baixar PDF" className="p-0.5 hover:text-green-800"><Download size={12} /></button>
        <button onClick={e => fazer(e, () => imprimirLaudo(p.laudo.id))} title="Imprimir" className="p-0.5 hover:text-green-800"><Printer size={12} /></button>
      </>}
    </div>
  );
}

// Card do quadro
function CardCif({ p, campos, movendo, onAbrir, onArrastar, onFimArraste }) {
  const parar = (e) => e.stopPropagation();
  const valores = p.cif_valores || {};
  const arrasto = {
    onClick: onAbrir, title: 'Abrir pedido (segure e arraste para mudar de coluna)',
    draggable: !movendo,
    onDragStart: e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(p.id)); onArrastar?.(); },
    onDragEnd: () => onFimArraste?.(),
  };
  // Card que veio do Pipefy (Garantia): mesmo modelo do card de Orçamento —
  // nome do cliente com link do Pipefy, etiqueta, fotos, grade de informações e rodapé com data e autor
  if (ehPipefy(p)) {
    return (
      <div {...arrasto}
        className={`${movendo ? 'opacity-50 pointer-events-none ' : ''}p-3 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] space-y-2 min-w-0 break-words cursor-pointer hover:border-[var(--c-borda-forte)] transition-colors`}>
        <div className="flex items-center gap-1.5">
          <FileText size={13} className="text-[var(--c-destaque)] shrink-0" />
          <p className="text-sm text-[var(--c-texto)] font-medium flex-1">{p.cliente_nome || `Garantia ${p.pipefy_garantia_id}`}</p>
          {p.pipefy_garantia_url && (
            <a href={p.pipefy_garantia_url} target="_blank" rel="noreferrer" title="Abrir no Pipefy" onClick={parar}
              className="text-[var(--c-suave)] hover:text-[var(--c-destaque)]"><ExternalLink size={13} /></a>
          )}
        </div>
        <span className="inline-block mr-1 text-[10px] font-semibold text-[var(--c-destaque)] bg-[var(--c-destaque)]/10 rounded px-1.5 py-0.5">Pipefy #{p.pipefy_garantia_id}</span>
        <EtiquetasDoCard campos={campos} valorDe={(id) => valores[pref(id)]} />
        <ChipLaudo p={p} />
        <div onClick={parar}><FaixaFotosCard pedido={p} onVerTodas={onAbrir} /></div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <InfoCard rotulo="NS de entrada" valor={valorPipefy(p, 'ns_entrada_1', 'ns_entrada') || (p.tratativa_card_id ? `#${p.tratativa_card_id}` : '')} />
          <InfoCard rotulo="Modelo da máquina" valor={valorPipefy(p, 'modelo_m_quina')} />
          <InfoCard rotulo="Situação p/" valor={valorPipefy(p, 'situa_o_p')} />
          <InfoCard rotulo="Remessa de conserto Nº" valor={remessaPipefy(p)} />
          <InfoCard rotulo="Frete por conta" valor={valorPipefy(p, 'frete_por_conta')} />
          <InfoCard rotulo="Técnico" valor={tecnicoDoCard(p, campos, valores)} />
        </dl>
        <p className="text-[11px] text-[var(--c-suave)]" title="Entrou na Garantia">{fmtData(p.cif_entrou_em)} · por {p.criado_por_nome || '—'}</p>
      </div>
    );
  }
  // Pedido da Lojinha que veio para a Garantia: mantém o card de antes
  return (
    <div {...arrasto}
      className={`${movendo ? 'opacity-50 pointer-events-none ' : ''}p-3 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] space-y-1.5 min-w-0 break-words cursor-pointer hover:border-[var(--c-borda-forte)] transition-colors`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono font-semibold text-sm text-[var(--c-texto)]">Pedido {p.numero_pedido}</span>
        <span className="text-[11px] text-[var(--c-suave)]" title="Entrou na Garantia">{fmtData(p.cif_entrou_em)}</span>
      </div>
      {p.zen_ordem_separacao_id && <div onClick={parar}><InfoLiberacao p={p} itens={Array.isArray(p.itens) ? p.itens : []} baseNF={`/logistica-cif/pedidos/${p.id}`} /></div>}
      <EtiquetasDoCard campos={campos} valorDe={(id) => valores[pref(id)]} />
      <ChipLaudo p={p} />
      <div onClick={parar}><FaixaFotosCard pedido={p} onVerTodas={onAbrir} /></div>
      <DadosPedido p={p} />
    </div>
  );
}

// Card aberto: dados, fases da Lojinha e do CIF | fase atual | mover
function CardAbertoCif({ p, cfg, cfgLoj, colunas, colLoj, botoes = {}, carregar, onFechar, onHistorico, onConfigurarMover = null }) {
  const { usuario: usuarioAtual } = useAuth();
  const isAdmin = usuarioAtual?.perfil === 'admin';
  const [editandoFase, setEditandoFase] = useState(() => new Set());
  const [abertas, setAbertas] = useState(() => new Set());
  const [rascunho, setRascunho] = useState({});
  const [movendo, setMovendo] = useState(false);
  const [erro, setErro] = useState('');
  const norm = (s) => (s === 'liberacao' ? 'entrada' : s);
  // Fases por onde o pedido passou (histórico inteiro: Lojinha + CIF)
  const fasesPassadas = useFasesPassadas(() => cifService.movimentos({ pedido: p.id }), `${p.id}-${p.cif_status}`,
    p.cif_status, [...colLoj.map(c => c.status), ...colunas.map(c => c.status)], p.criado_em || p.created_at, norm);

  const atual = p.cif_status;
  const colAtual = colunas.find(c => c.status === atual);
  const idx = colunas.findIndex(c => c.status === atual);
  const valoresCif = p.cif_valores || {};
  const valorCif = (id) => (id in rascunho ? rascunho[id] : valoresCif[id]);
  const valorLoj = (id) => (p.campos || {})[id];
  const temFoto = (id) => (p.fotos_locais || []).some(f => f.campo === id);
  const sujo = Object.keys(rascunho).length > 0;
  const camposCif = cfg?.campos || [];
  const camposCifDe = (k) => camposCif.filter(c => c.coluna === k).map(c => campoCif(c, 0, camposCif));
  const camposLoj = cfgLoj?.campos || [];
  const camposLojDe = (k) => camposLoj.filter(c => c.coluna === k).map(c => campoDaConfig(c, 0, camposLoj));
  const camposAtuais = camposCifDe(atual).filter(c => visivelAgora(c, valorCif));

  // Lojinha: fases por onde passou (só consulta) — inclui Finalizado
  // NS de entrada no topo do formulário do card (Pipefy, campos da Garantia ou da Lojinha)
  const ehNS = (r) => /^ns\b/i.test(String(r || '').trim());
  const nsGarantia = (() => {
    const pf = camposPipefy(p).find(f => ehNS(f.nome));
    if (pf) return Array.isArray(pf.texto) ? pf.texto.join(', ') : pf.texto;
    const cc = camposCif.map(c => campoCif(c, 0, camposCif)).find(f => ehNS(f.rotulo) && valorLista(valorCif(f.id)).length);
    if (cc) return valorLista(valorCif(cc.id)).join(', ');
    const cl = camposLoj.map(c => campoDaConfig(c, 0, camposLoj)).find(f => ehNS(f.rotulo) && valorLista(valorLoj(f.id)).length);
    if (cl) return valorLista(valorLoj(cl.id)).join(', ');
    return '';
  })();
  const registroNS = (() => {
    const f = camposPipefy(p).find(x => /registro.*\bns\b/i.test(String(x.nome || '')));
    return f ? (Array.isArray(f.texto) ? f.texto.join(', ') : f.texto) : '';
  })();
  const linhaNS = nsGarantia || registroNS ? (
    <div className="pb-2 mb-1 border-b border-[var(--c-borda)] space-y-1.5">
      {nsGarantia && <div>
        <p className="text-[11px] text-[var(--c-suave)]">NS de entrada</p>
        <p className="text-[13px] font-semibold font-mono text-[var(--c-texto)]">{nsGarantia}</p>
      </div>}
      {registroNS && <div>
        <p className="text-[11px] text-[var(--c-suave)]">Registro de NS</p>
        <p className="text-[13px] font-semibold font-mono text-[var(--c-texto)]">{registroNS}</p>
      </div>}
    </div>
  ) : null;
  const fasesLoj = colLoj
    .map(c => ({ col: c, campos: camposLojDe(c.status).filter(f => visivelAgora(f, valorLoj))
      .filter(f => valorLista(valorLoj(f.id)).length || (f.tipo === 'attachment' && temFoto(f.id))) }))
    .filter(g => !ehPipefy(p) && (fasesPassadas.passou(g.col.status) || g.col.status === 'finalizado' || g.campos.length));
  // CIF: fases anteriores (editáveis com o botão "Editar fases anteriores")
  const anteriores = colunas.filter(c => c.status !== atual)
    .map(c => {
      const editando = botoes.editar_fase && editandoFase.has(c.status);
      const todos = camposCifDe(c.status).filter(f => visivelAgora(f, valorCif));
      return { col: c, editando, todos, campos: editando ? todos : todos.filter(f => valorLista(valorCif(f.id)).length || (f.tipo === 'attachment' && temFoto(f.id))) };
    })
    .filter(g => fasesPassadas.passou(g.col.status))
    .filter(g => g.campos.length || (botoes.editar_fase && g.todos.length));

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') fechar(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // Etiqueta de entrada 10x15 (Argox): dados da fase Entrada da Garantia
  const ehEntrada = (status) => {
    const c = colunas.find(x => x.status === status);
    return status === 'entrada' || /^entrada/i.test(String(c?.titulo || '').trim());
  };
  // Em Manutenção: laudo técnico (obrigatório para sair da fase)
  const ehManutencao = (status) => status === 'col_mw0zir4c_2'
    || /^em manuten/.test(String(colunas.find(x => x.status === status)?.titulo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim());
  const [imprimindo, setImprimindo] = useState(false);
  async function imprimirEtiqueta() {
    const janela = abrirJanelaEtiqueta();
    if (!janela) return;
    setImprimindo(true);
    try {
      const comValor = (lista, valorDe) => lista.map(c => ({ rotulo: c.rotulo, valor: valorDe(c.id) }));
      const statusEntrada = colunas.find(c => ehEntrada(c.status))?.status;
      const entrada = statusEntrada ? comValor(camposCifDe(statusEntrada), valorCif) : [];
      const todos = [
        ...comValor(camposCif.map(c => campoCif(c, 0, camposCif)), valorCif),
        ...camposPipefy(p).map(f => ({ rotulo: f.nome || '', valor: Array.isArray(f.texto) ? f.texto.join(', ') : f.texto })),
        ...comValor(camposLoj.map(c => campoDaConfig(c, 0, camposLoj)), valorLoj),
      ];
      let modelo = textoCampo(campoPorRotulo(todos, /^modelo/));
      if (!modelo) {
        try {
          const { data } = await tratativaService.verCif(p.id);
          const c = (data?.tratativa?.campos || []).find(x => /^modelo/i.test(String(x.nome || '').trim()));
          modelo = c ? (c.conectados?.[0]?.titulo || String(c.valor || '').trim()) : '';
        } catch { /* sem tratativa */ }
      }
      await imprimirEtiquetaEntrada({ ...dadosEtiqueta({ entrada, todos, cliente: p.cliente_nome, ns: nsGarantia, modelo }), link: linkDoCard('garantia', p.id) }, janela);
    } finally { setImprimindo(false); }
  }
  const botaoEtiqueta = (
    <button type="button" onClick={imprimirEtiqueta} disabled={imprimindo}
      className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-[var(--c-borda)] px-3 py-2 text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40 disabled:opacity-40">
      <Printer size={13} /> {imprimindo ? 'Montando etiqueta…' : 'Imprimir etiqueta de entrada (10x15)'}
    </button>
  );

  // Grava sozinho (sem Salvar/Descartar)
  const auto = useAutoSalvar(rascunho, setRascunho, async (r) => { await cifService.editarCampos(p.id, r); await carregar(); });
  const salvar = () => auto.salvarAgora();
  async function fechar() {
    if (sujo && !(await salvar())) return;
    onFechar();
  }
  async function mover(status) {
    if (sujo && !(await salvar())) return;
    setMovendo(true); setErro('');
    try { await cifService.mover(p.id, status); await carregar(); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao mover.'); }
    finally { setMovendo(false); }
  }

  const permitido = (c) => (!Array.isArray(colAtual?.destinos) || colAtual.destinos.includes(c.status))
    && !regraBloqueiaMover(colAtual, c.status, camposCif, valorCif, (x) => `cif_${x.pipefy_campo || `bx_${x.id}`}`);
  async function excluir() {
    if (!confirm(`Excluir o card "${p.cliente_nome || p.numero_pedido}" da Garantia? Ele sai do quadro (o histórico fica guardado).`)) return;
    try { await cifService.excluir(p.id); onFechar(); carregar(); }
    catch (e) { alert(e.response?.data?.erro || 'Erro ao excluir o card.'); }
  }
  // "Manutenção" = "Perda de Garantia": botão para criar o card em Orçamentos (tratativa + dados da Garantia)
  const semAcento = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const perdaGarantia = camposCif.map(c => campoCif(c, 0, camposCif))
    .some(f => /^manuten/.test(semAcento(f.rotulo)) && valorLista(valorCif(f.id)).some(v => /perda de garantia/.test(semAcento(v))));
  const [criandoOrc, setCriandoOrc] = useState(false);
  async function criarOrcamento() {
    if (sujo && !(await salvar())) return;
    if (!confirm(`Criar um card em Orçamentos para "${p.cliente_nome || p.numero_pedido}" com a tratativa e os dados da Garantia?`)) return;
    setCriandoOrc(true); setErro('');
    try { const { data } = await cifService.orcamentoPerda(p.id); alert(`Card #${data.id} criado em Orçamentos, na fase Liberado p/ Orçar.`); await carregar(); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao criar o orçamento.'); }
    finally { setCriandoOrc(false); }
  }
  const destinos = colunas.filter(c => c.status !== atual && permitido(c) && !(colAtual?.admin && !botoes.mover_admin));
  const proxima = destinos.find(c => colunas.indexOf(c) > idx) || null;
  const outros = destinos.filter(c => c !== proxima);

  const blocoCampo = (c, editavel, valorDe = valorCif) => (
    <div key={c.id} className="min-w-0">
      <dt className="text-xs font-semibold text-[var(--c-texto)]">{editavel && obrigatorioAgora(c, valorDe) && <span className="text-red-400">* </span>}{c.rotulo}</dt>
      {c.descricao && editavel && <p className="text-[11px] text-[var(--c-suave)]">{c.descricao}</p>}
      <dd className="text-xs text-[var(--c-texto)] mt-1">
        {c.tipo === 'attachment'
          ? <FotosCampo pedido={p} campo={c} valor={null} podeEnviar={editavel} onMudou={carregar} />
          : editavel && !SO_LEITURA.includes(c.tipo) && !(c.tipo !== 'registro' && lerRegistro(valorDe(c.id)))
          ? <Editor campo={c} valor={valorDe(c.id)} onChange={v => setRascunho(r => ({ ...r, [c.id]: v }))} />
          : <Valor campo={c} valor={valorDe(c.id)} />}
      </dd>
    </div>
  );
  const botao = (c, principal = false) => {
    const antes = colunas.indexOf(c) < idx;
    return (
      <button key={c.status} onClick={() => mover(c.status)} disabled={movendo}
        className={`w-full flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold text-left transition-colors disabled:opacity-40 ${
          principal ? 'border-[var(--c-destaque)]/50 bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25'
          : 'border-[var(--c-borda)] text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40'}`}>
        {!principal && antes && <ArrowLeft size={13} className="shrink-0 text-[var(--c-suave)]" />}
        <span className="flex-1 truncate">{c.titulo}</span>
        {(principal || !antes) && <ArrowRight size={13} className="shrink-0" />}
      </button>
    );
  };
  const alternar = (k, aberta) => setAbertas(s => { const n = new Set(s); aberta ? n.delete(k) : n.add(k); return n; });

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-0 sm:p-4" onClick={fechar}>
      <div className="w-full max-w-[1320px] h-full sm:max-h-[94dvh] flex flex-col bg-[var(--c-fundo)] sm:border border-[var(--c-borda)] sm:rounded-2xl overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:p-0" onClick={e => e.stopPropagation()}>
        {/* Celular: tela cheia com o Fechar sempre visível no topo */}
        <div className="sm:hidden shrink-0 flex items-center justify-end px-3 py-1.5 border-b border-[var(--c-borda)]">
          <button onClick={fechar} aria-label="Fechar" className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-[var(--c-suave)] hover:text-[var(--c-texto)] hover:bg-[var(--c-borda)]"><X size={18} /> Fechar</button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
          {/* Esquerda: dados do pedido, fases da Lojinha e fases anteriores do CIF */}
          <div className="lg:w-[38%] lg:min-w-[340px] lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-[var(--c-borda)] p-5 space-y-4">
            <div className="pb-3 border-b border-[var(--c-borda)]">
              {ehPipefy(p) ? <>
                <NomeCardEditavel nome={p.cliente_nome} onSalvar={async (n) => { await cifService.renomear(p.id, n); await carregar(); }} />
                <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 bg-sky-500/15 text-sky-400">Pipefy (Garantia) → Garantia</span>
                {p.pipefy_garantia_url && (
                  <a href={p.pipefy_garantia_url} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-[11px] text-[var(--c-destaque-claro)] hover:underline">Abrir no Pipefy <ExternalLink size={10} /></a>
                )}
              </> : p.tratativa_card_id ? <>
                <NomeCardEditavel nome={p.cliente_nome} onSalvar={async (n) => { await cifService.renomear(p.id, n); await carregar(); }} />
                <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 bg-sky-500/15 text-sky-400">Tratativa do SAC → Garantia</span>
              </> : <>
                <p className="text-lg font-bold font-mono text-[var(--c-texto)]">Pedido {p.numero_pedido}</p>
                <span className="text-[10px] font-semibold rounded px-1.5 py-0.5 bg-[var(--c-borda)] text-[var(--c-suave)]">Lojinha Boxer → Garantia</span>
              </>}
            </div>
            {(ehPipefy(p) || p.tratativa_card_id) && (
              <CaixaFase titulo="Formulário inicial"
                aberta={!abertas.has('pipefy-fechado')} onAlternar={() => alternar('pipefy-fechado', abertas.has('pipefy-fechado'))}>
                {linhaNS}
                <TratativaSAC pedido={p} cif semRegistroNS={!!registroNS} />
                {ehPipefy(p) && <CamposPipefy p={p} />}
              </CaixaFase>
            )}
            {!ehPipefy(p) && !p.tratativa_card_id && <div className="rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 space-y-1.5">
              <p className="text-sm font-bold text-[var(--c-texto)] mb-1">Dados do pedido</p>
              {linhaNS}
              <DadosPedido p={p} sempreProdutos />
              {p.zen_pedido_id && (
                <a href={linkErp('pedido', p.zen_pedido_id)} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-green-400 hover:underline">Pedido {nomeErp()} #{p.zen_pedido_id} <ExternalLink size={10} /></a>
              )}
            </div>}
            {fasesLoj.length > 0 && <p className="text-[10px] uppercase tracking-wide text-[var(--c-suave)] pt-1">Lojinha Boxer</p>}
            {fasesLoj.map(g => {
              const k = `loj-${g.col.status}`;
              const aberta = abertas.has(k);
              return (
                <CaixaFase key={k} titulo="" pilula={<Pilula col={g.col} />} tempo={fasesPassadas.tempo(g.col.status)}
                  aberta={aberta} onAlternar={() => alternar(k, aberta)}>
                  {g.campos.length
                    ? <dl className="flex flex-col gap-3">{g.campos.map(c => blocoCampo(c, false, valorLoj))}</dl>
                    : <p className="text-xs text-[var(--c-suave)]">Nenhum campo preenchido.</p>}
                </CaixaFase>
              );
            })}
            {anteriores.length > 0 && <p className="text-[10px] uppercase tracking-wide text-[var(--c-suave)] pt-1">Garantia</p>}
            {anteriores.map(g => {
              const k = `cif-${g.col.status}`;
              const aberta = abertas.has(k);
              return (
                <CaixaFase key={k} titulo="" pilula={<Pilula col={g.col} />} tempo={fasesPassadas.tempo(g.col.status)}
                  aberta={aberta} onAlternar={() => alternar(k, aberta)}
                  podeEditar={botoes.editar_fase} editando={g.editando}
                  onEditar={() => setEditandoFase(s => { const n = new Set(s); n.has(g.col.status) ? n.delete(g.col.status) : n.add(g.col.status); return n; })}>
                  {g.campos.length
                    ? <dl className="flex flex-col gap-3">{g.campos.map(c => blocoCampo(c, g.editando))}</dl>
                    : <p className="text-xs text-[var(--c-suave)]">Nenhum campo preenchido.</p>}
                  {ehEntrada(g.col.status) && botaoEtiqueta}
                </CaixaFase>
              );
            })}
          </div>

          {/* Meio: fase atual do CIF */}
          <div className="flex-1 min-w-0 lg:overflow-y-auto p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--c-borda)]">
              <p className="text-sm font-bold text-[var(--c-texto)]">Fase atual</p>
              <Pilula col={colAtual} />
            </div>
            {erro && <p className="text-xs text-red-400">{erro}</p>}
            {camposAtuais.length
              ? <dl className="flex flex-col gap-4">{camposAtuais.map(c => blocoCampo(c, true))}</dl>
              : <p className="text-xs text-[var(--c-suave)] py-4">Esta coluna não tem campos para preencher.{botoes.configurar ? ' Crie em Configurar (engrenagem da coluna).' : ''}</p>}
            {ehEntrada(atual) && botaoEtiqueta}
            {ehManutencao(atual) && <LaudoTecnico p={p} antesDeGerar={async () => !sujo || await salvar()} onMudou={carregar} opcional={perdaGarantia} />}
            {!ehManutencao(atual) && p.laudo && <LaudoTecnico p={p} somenteVer podeExcluir={isAdmin} onMudou={carregar} />}
            <StatusAutoSalvar salvando={auto.salvando} pendente={sujo} salvoEm={auto.salvoEm} erro={auto.erroSalvar} onSalvar={auto.salvarAgora} onDescartar={auto.descartar} />
          </div>

          {/* Direita: mover e histórico */}
          <div className="lg:w-[270px] shrink-0 lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-[var(--c-borda)] p-5 space-y-4 bg-[var(--c-superficie)]/40">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[var(--c-texto)]">Mover pedido para</p>
              <button onClick={fechar} aria-label="Fechar" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={18} /></button>
            </div>
            {proxima && botao(proxima, true)}
            {movendo && <p className="flex items-center gap-2 text-[11px] text-[var(--c-suave)]"><Spinner size={12} /> Movendo…</p>}
            {outros.length > 0 && <div className="space-y-1.5 pt-3 border-t border-[var(--c-borda)]">{outros.map(c => botao(c))}</div>}
            {!destinos.length && <p className="text-[11px] text-[var(--c-suave)]">Esta coluna não tem para onde mover.{botoes.configurar ? ' Crie colunas na engrenagem.' : ''}</p>}
            {onConfigurarMover && (
              <button onClick={onConfigurarMover} className="flex items-center gap-1.5 text-[11px] text-[var(--c-suave)] hover:text-[var(--c-destaque)]">
                <Settings size={12} /> Configurar colunas e campos
              </button>
            )}
            {perdaGarantia && (botoes.orcamento_perda || p.orcamento_perda_id > 0) && (p.orcamento_perda_id > 0
              ? <a href={`/pedidos-orcamento?card=${p.orcamento_perda_id}&busca=${encodeURIComponent(p.cliente_nome || '')}`}
                  className="w-full flex items-center gap-2 rounded-xl border border-green-500/40 bg-green-500/10 px-3 py-2 text-xs font-semibold text-green-600">
                  <Check size={13} /> <span className="flex-1 text-left">Orçamento #{p.orcamento_perda_id} criado</span><ExternalLink size={12} />
                </a>
              : <button onClick={criarOrcamento} disabled={criandoOrc}
                  className="w-full flex items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-600 hover:bg-amber-500/20 disabled:opacity-50">
                  {criandoOrc ? <Spinner size={13} /> : <FileText size={13} />} <span className="flex-1 text-left">Criar orçamento (perda de garantia)</span>
                </button>)}
            <div className="space-y-1.5 pt-3 border-t border-[var(--c-borda)]">
              <button onClick={onHistorico}
                className="w-full flex items-center gap-2 rounded-xl border border-[var(--c-borda)] px-3 py-2 text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40">
                <History size={13} /> <span className="flex-1 text-left">Histórico do pedido</span>
              </button>
              {botoes.excluir && (
                <button onClick={excluir}
                  className="w-full flex items-center gap-2 rounded-xl border border-red-500/40 px-3 py-2 text-xs font-semibold text-red-500 hover:bg-red-500/10">
                  <Trash2 size={13} /> <span className="flex-1 text-left">Excluir card</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
