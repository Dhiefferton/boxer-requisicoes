// ============================================================
// pages/operador/QuadroPersonalizado.jsx — Tela criada pelo admin (quadro de cards)
// ============================================================
// Mesmo quadro da Lojinha / Logística CIF: colunas e campos configuráveis na
// engrenagem (Formulário inicial = campos do "Novo card"), card que abre em 3
// partes, anexos/vídeos, histórico e mover entre colunas (arrastando ou no card).
// Acesso: admin; os outros conforme Admin > Usuários (Só ver / Ver e mexer).
// ============================================================
import { useEffect, useMemo, useState } from 'react';
import { useParams, Navigate, Link } from 'react-router-dom';
import { Search, Check, X, Settings, Activity, History, ArrowRight, ArrowLeft, Plus, Trash2, Pencil, CornerDownRight } from 'lucide-react';
import { quadroService } from '../../services/api';
import { Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { nivelTela } from '../../utils/telas';
import { useTelas } from '../../utils/nomesTelas';
import ConfigOrcamento, { campoDaConfig } from '../../components/operador/ConfigOrcamento';
import PainelMovimentacao from '../../components/operador/PainelMovimentacao';
import { FotosProvider, FaixaFotosCard, FotosCampo } from '../../components/operador/FotosOrcamento';
import { CardPedido } from './PedidosOrcamento';
import { pedidosOrcamentoService } from '../../services/api';
import { aplicarConfigOrcamento, CONFIG_ORCAMENTO } from '../../utils/fasesOrcamento';
import { useFasesPassadas, CaixaFase } from '../../components/operador/FaseAnterior';
import { Editor, Valor, SO_LEITURA, valorLista, obrigatorioAgora, visivelAgora, EtiquetasDoCard, lerRegistro, regraBloqueiaMover } from '../../components/operador/CamposCardOrcamento';
import { Pilula, Coluna } from './LojinhaBoxer';

import { destinosDoPerfil } from '../../utils/perfilAtual';
import { useAutoSalvar, StatusAutoSalvar } from '../../utils/autoSalvar';
const fmtData = (d) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function montarColunas(cfg) {
  const lista = cfg?.colunas?.length ? cfg.colunas : [{ chave: 'entrada', nome: 'Entrada', cor: '#3b82f6' }];
  return lista.map(c => ({
    status: c.chave, inclui: [c.chave], titulo: c.nome, hex: c.cor, admin: !!c.so_admin, arquivada: !!c.arquivada,
    destinos: destinosDoPerfil(c), regras: Array.isArray(c.regras) ? c.regras : null,
  }));
}
function combina(card, busca) {
  const termos = semAcento(busca).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const texto = semAcento([card.titulo, `#${card.id}`, card.origem_nome, ...(card.origem_dados?.dados || []).map(d => d.valor), ...Object.values(card.valores || {})].join(' '));
  return termos.every(t => texto.includes(t));
}

export default function QuadroPersonalizado() {
  const { id } = useParams();
  const qid = parseInt(id) || 0;
  const { usuario } = useAuth();
  const { quadros } = useTelas();
  const nivel = nivelTela(usuario, `quadro_${qid}`);
  if (!qid || nivel === 'nenhum') return <Navigate to="/catalogo" replace />;
  const nome = quadros.find(q => q.id === qid)?.nome;
  return <Quadro key={qid} qid={qid} nome={nome} podeEditar={nivel === 'editar'} admin={usuario?.perfil === 'admin'} />;
}

// Colunas marcadas como restritas: admin e operador movem cards para/delas
function useMoveRestrita() {
  const { usuario } = useAuth();
  return ['admin', 'operador'].includes(usuario?.perfil);
}

function Quadro({ qid, nome: nomeMenu, podeEditar, admin }) {
  const moveRestrita = useMoveRestrita(); // colunas "só admin": admin e operador movem
  const svc = useMemo(() => quadroService(qid), [qid]);
  const servicoFotos = useMemo(() => ({
    base: `/quadros/${qid}/fotos`, imagem: svc.imagem, enviarFoto: svc.enviarFoto, excluirFoto: svc.excluirFoto, criarOpcao: svc.criarOpcao,
  }), [qid, svc]);
  const servicoConfig = useMemo(() => ({ config: svc.config, salvarConfig: svc.salvarConfig }), [svc]);
  const [cards, setCards] = useState(null);
  const [quadro, setQuadro] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [erro, setErro] = useState('');
  // ?busca= vem da busca do topo da tela Início
  const [busca, setBusca] = useState(() => { try { return new URLSearchParams(window.location.search).get('busca') || ''; } catch { return ''; } });
  const [verConfig, setVerConfig] = useState(false);
  const [verMov, setVerMov] = useState(false);
  const [historico, setHistorico] = useState(null);
  const [novo, setNovo] = useState(false);
  const [abertoId, setAbertoId] = useState(null);
  const [arrastando, setArrastando] = useState(null);
  const [soltando, setSoltando] = useState(null);
  const [movendoId, setMovendoId] = useState(null);

  // Cópias fixas de cards do Orçamento: o card é desta tela; os campos/fases do Orçamento vêm da cópia guardada.
  // Só a estrutura dos campos (nomes das fases e campos) é lida da configuração do Orçamento.
  const [cfgOrc, setCfgOrc] = useState(CONFIG_ORCAMENTO.carregada);
  async function carregarOrigens(lista) {
    if (cfgOrc || !(lista || []).some(c => c.origem_dados?.snapshot)) return;
    try { aplicarConfigOrcamento((await pedidosOrcamentoService.config()).data); setCfgOrc(true); } catch { /* sem a estrutura: mostra o resumo */ }
  }
  async function carregar() {
    try { const { data } = await svc.cards(); setCards(data.cards); setQuadro(data.quadro); setErro(''); carregarOrigens(data.cards); }
    catch (e) { setErro(e.response?.data?.erro || 'Não consegui carregar a tela.'); setCards(c => c || []); }
  }
  useEffect(() => {
    svc.config().then(r => setCfg(r.data)).catch(() => {});
    carregar();
    const t = setInterval(() => { if (!document.hidden) carregar(); }, 60000);
    return () => clearInterval(t);
  }, [svc]); // eslint-disable-line react-hooks/exhaustive-deps

  const nome = quadro?.nome || nomeMenu || 'Tela';
  const lista = cards || [];
  const colunas = montarColunas(cfg);
  const aberto = abertoId ? lista.find(p => p.id === abertoId) : null;
  const ativos = lista.filter(p => !colunas.find(c => c.status === p.status)?.arquivada).length;
  const nomeStatus = Object.fromEntries(colunas.map(c => [c.status, c.titulo]));
  const corStatus = Object.fromEntries(colunas.map(c => [c.status, 'bg-[var(--c-borda)] text-[var(--c-texto)]']));

  function podeSoltar(p, col) {
    if (!podeEditar || !p || col.status === p.status) return false;
    const atual = colunas.find(c => c.status === p.status);
    if (Array.isArray(atual?.destinos) && !atual.destinos.includes(col.status)) return false;
    if (!moveRestrita && atual?.admin) return false; // restrita: só admin/operador tiram cards dela
    return true;
  }
  async function soltar(col) {
    const p = arrastando;
    setArrastando(null); setSoltando(null);
    if (!podeSoltar(p, col)) return;
    setMovendoId(p.id);
    try { await svc.mover(p.id, col.status); }
    catch (e) { alert(e.response?.data?.erro || 'Erro ao mover.'); }
    finally { setMovendoId(null); carregar(); }
  }

  return (
    <FotosProvider servico={servicoFotos}>
    <div className="space-y-5 xl:space-y-0 xl:flex xl:flex-col xl:gap-5 xl:h-[calc(100dvh-var(--topo-desktop,3.5rem)-2.25rem)]">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-[var(--c-texto)]">{nome}</h1>
          <p className="text-sm text-[var(--c-suave)] mt-0.5">{ativos} card{ativos !== 1 ? 's' : ''}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--c-suave)]" />
            <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar…"
              className="w-48 sm:w-60 pl-8 pr-7 py-2 rounded-xl text-xs bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:border-[var(--c-destaque)]" />
            {busca && <button onClick={() => setBusca('')} title="Limpar" className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={12} /></button>}
          </div>
          <button onClick={() => setVerMov(true)} title="Relatório de movimentação"
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-destaque)]">
            <Activity size={13} /> Movimentação
          </button>
          {admin && (
            <button onClick={() => setVerConfig(true)} title="Configurar colunas e campos"
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-destaque)]">
              <Settings size={13} /> Configurar
            </button>
          )}
          {podeEditar && (
            <button onClick={() => setNovo(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-destaque)] text-white hover:opacity-90">
              <Plus size={13} /> Novo card
            </button>
          )}
        </div>
      </div>
      {erro && <p className="text-xs text-red-400">{erro}</p>}

      {!cards ? (
        <div className="flex justify-center py-16"><Spinner className="text-[var(--c-destaque)]" /></div>
      ) : (
        <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory sm:snap-none scroll-px-3 -mx-3 px-3 sm:mx-0 sm:px-0 xl:flex-1 xl:min-h-0 [&::-webkit-scrollbar]:h-3 [&::-webkit-scrollbar-track]:bg-[var(--c-superficie)] [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--c-suave)] [&::-webkit-scrollbar-thumb]:rounded-full">
          {colunas.map(col => {
            const doStatus = lista.filter(p => p.status === col.status && combina(p, busca));
            return (
              <Coluna key={col.status} col={col} total={doStatus.length} arquivada={col.arquivada && !busca}
                onConfigurar={admin ? () => setVerConfig(col.status) : undefined}
                arraste={arrastando ? { pode: podeSoltar(arrastando, col), sobre: soltando === col.status } : null}
                onArrasteSobre={() => setSoltando(col.status)} onArrasteSai={() => setSoltando(s => (s === col.status ? null : s))}
                onSoltar={() => soltar(col)}>
                {doStatus.length === 0 ? (
                  <div className="border-2 border-dashed border-[var(--c-borda)] rounded-2xl py-8 text-center">
                    <p className="text-xs text-[var(--c-suave)]">{busca ? 'Nada encontrado' : 'Sem cards'}</p>
                  </div>
                ) : doStatus.map(p => (p.origem_tela === 'orcamentos' && p.origem_dados?.snapshot?.pedido && cfgOrc ? (
                  <CardEspelhoOrcamento key={p.id} p={p} qid={qid} nomeQuadro={nome} movendo={movendoId === p.id} podeArrastar={podeEditar}
                    onAbrirQuadro={() => setAbertoId(p.id)} onAtualizar={carregar}
                    cfg={cfg} colunas={colunas} svc={svc} podeEditar={podeEditar} admin={admin} servicoFotos={servicoFotos}
                    onHistoricoQuadro={() => setHistorico({ id: p.id, nome: p.titulo })}
                    onArrastar={() => setArrastando(p)} onFimArraste={() => { setArrastando(null); setSoltando(null); }} />
                ) : (
                  <CardQuadro key={p.id} p={p} cfg={cfg} movendo={movendoId === p.id} podeArrastar={podeEditar} onAbrir={() => setAbertoId(p.id)}
                    onArrastar={() => setArrastando(p)} onFimArraste={() => { setArrastando(null); setSoltando(null); }} />
                )))}
              </Coluna>
            );
          })}
        </div>
      )}

      {novo && <NovoCard svc={svc} cfg={cfg} nome={nome} onFechar={() => setNovo(false)} onConfigurar={admin ? () => { setNovo(false); setVerConfig('inicio'); } : null} onCriado={(c) => { setNovo(false); carregar(); setAbertoId(c.id); }} />}
      {aberto && (
        <CardAberto p={aberto} cfg={cfg} colunas={colunas} svc={svc} podeEditar={podeEditar} admin={admin} nomeQuadro={nome}
          carregar={carregar} onFechar={() => setAbertoId(null)}
          onConfigurar={admin ? () => { setAbertoId(null); setVerConfig(aberto.status); } : null}
          onHistorico={() => setHistorico({ id: aberto.id, nome: aberto.titulo })} />
      )}
      {verConfig && admin && (
        <ConfigOrcamento servico={servicoConfig} titulo={`Configurações — ${nome}`}
          colunaInicial={typeof verConfig === 'string' ? verConfig : null}
          onFechar={() => setVerConfig(false)} onSalvo={(data) => setCfg(data)} />
      )}
      {(verMov || historico) && (
        <PainelMovimentacao buscar={(params) => svc.movimentos(params)} nomeStatus={nomeStatus} corStatus={corStatus}
          titulo={`Movimentação — ${nome}`} arquivo={`movimentacao-${semAcento(nome).replace(/[^a-z0-9]+/g, '-')}`} pedidoInicial={historico}
          onFechar={() => { setVerMov(false); setHistorico(null); }} />
      )}
    </div>
    </FotosProvider>
  );
}

// Card copiado de outra tela (chegou em "Liberação de faturamento" lá): etiqueta de origem + resumo do card original
const docFmt = (d) => { const x = String(d || '').replace(/\D/g, '');
  return x.length === 14 ? x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : x.length === 11 ? x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; };
function OrigemCard({ p, completo = false }) {
  if (!p.origem_tela) return null;
  const dados = (p.origem_dados?.dados || []).filter(d => completo || !['Cliente', 'Card'].includes(d.rotulo)).slice(0, completo ? 20 : 3);
  return (
    <div className="space-y-1">
      {/* 18/12/2026: notas da Devolução (NF) do WMS não mostram a etiqueta "Veio de" */}
      {!['wms_devolucao', 'wms_devolucao_maq'].includes(p.origem_tela) && (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold rounded-full px-2 py-0.5 text-sky-300 bg-sky-500/15 border border-sky-500/30">
          <CornerDownRight size={10} /> Veio de: {p.origem_nome || p.origem_tela}
        </span>
      )}
      {dados.map(d => (
        <p key={d.rotulo} className="text-[11px] text-[var(--c-suave)] truncate"><span className="text-[var(--c-texto)]">{d.rotulo}:</span> {d.rotulo === 'CPF/CNPJ' ? docFmt(d.valor) : d.valor}</p>
      ))}
      {completo && p.origem_dados?.link && (
        <Link to={p.origem_dados.link} className="inline-block text-[11px] text-[var(--c-destaque-claro)] hover:underline">Abrir a tela de origem →</Link>
      )}
    </div>
  );
}

// Cópia de um card do Orçamento: o card original inteiro, igual à tela de Orçamento (abre o mesmo card,
// com fases, campos, fotos, peças, pedido/NF do Zen, Notas de serviço/Retorno de conserto e histórico).
// Arrastar muda só a coluna aqui; o card original continua na coluna dele no Orçamento.
function CardEspelhoOrcamento({ p, qid, nomeQuadro, movendo, podeArrastar, onAbrirQuadro, onAtualizar, onArrastar, onFimArraste,
  cfg, colunas, svc, podeEditar, admin, servicoFotos, onHistoricoQuadro }) {
  const snap = p.origem_dados.snapshot;
  // O card é desta tela: fotos copiadas para cá; campos do Orçamento só para ver (não muda o original)
  const pedido = useMemo(() => ({ ...snap.pedido, fotos_locais: p.fotos_locais || [] }), [snap, p.fotos_locais]);
  const fixo = useMemo(() => ({ movimentos: snap.movimentos || [], emails: snap.emails || null, baseNF: `/quadros/${qid}/cards/${p.id}` }), [snap, qid, p.id]);
  const botoes = { mover: false, configurar: false, historico: false, movimentacao: false, campos: false, editar_fase: false, pecas_zen: false };

  return (
    <div draggable={podeArrastar && !movendo}
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(p.id)); onArrastar?.(); }}
      onDragEnd={() => onFimArraste?.()}
      title={podeArrastar ? 'Segure e arraste para mudar de coluna nesta tela' : undefined}
      className={`${movendo ? 'opacity-50 pointer-events-none ' : ''}space-y-1 min-w-0`}>
      <div className="flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold rounded-full px-2 py-0.5 text-sky-300 bg-sky-500/15 border border-sky-500/30">
          <CornerDownRight size={10} /> Veio de: {p.origem_nome || 'Orçamentos'}
        </span>
        <button onClick={onAbrirQuadro} title={`Campos e histórico deste card em ${nomeQuadro}`}
          className="ml-auto text-[10px] font-semibold text-[var(--c-suave)] hover:text-[var(--c-destaque-claro)]">Campos de {nomeQuadro}</button>
      </div>
      <FotosProvider servico={servicoFotos}>
        <CardPedido pedido={pedido} espelho fixo={fixo} FaseExterna={FaseQuadro}
          faseExternaProps={{ p, cfg, colunas, svc, podeEditar, admin, servicoFotos, nomeQuadro, carregar: onAtualizar, onHistorico: onHistoricoQuadro }} botoes={botoes} podeEditar={false} onAtualizar={onAtualizar} />
      </FotosProvider>
    </div>
  );
}

// Fase do card nesta tela, para o card do Orçamento aberto aqui: campos da coluna atual (meio),
// botões de mover entre as colunas desta tela (direita) e as fases já passadas aqui (esquerda, histórico)
function FaseQuadro({ children, ...props }) { return children(useFaseQuadro(props)); }
function useFaseQuadro({ p, cfg, colunas, svc, podeEditar, admin, servicoFotos, nomeQuadro, carregar, onHistorico }) {
  const moveRestrita = useMoveRestrita(); // colunas "só admin": admin e operador movem
  const [rascunho, setRascunho] = useState({});
  const [movendo, setMovendo] = useState(false);
  const [erro, setErro] = useState('');
  const [abertas, setAbertas] = useState(() => new Set());
  // 30/11/2026: fases anteriores deste quadro (mostradas dentro do card de outra tela) também editáveis -
  // ex.: trocar o PDF da nota (excluir e subir de novo) depois que o card já saiu da Entrada
  const [editandoAnt, setEditandoAnt] = useState(() => new Set());
  const fasesPassadas = useFasesPassadas(() => svc.movimentos({ pedido: p.id }), `${p.id}-${p.status}`,
    p.status, colunas.map(c => c.status), p.criado_em);
  const atual = p.status;
  const colAtual = colunas.find(c => c.status === atual);
  const idx = colunas.findIndex(c => c.status === atual);
  const valores = p.valores || {};
  const valorDe = (id) => (id in rascunho ? rascunho[id] : valores[id]);
  const temFoto = (id) => (p.fotos_locais || []).some(f => f.campo === id);
  const sujo = Object.keys(rascunho).length > 0;
  const camposDe = (k) => (cfg?.campos || []).filter(c => c.coluna === k).map(c => campoDaConfig(c, 0, cfg?.campos || []));
  const camposAtuais = camposDe(atual).filter(c => visivelAgora(c, valorDe));
  const preenchido = (f) => valorLista(valorDe(f.id)).length || (f.tipo === 'attachment' && temFoto(f.id));

  // Grava sozinho (sem Salvar/Descartar)
  const auto = useAutoSalvar(rascunho, setRascunho, async (r) => { await svc.editarCampos(p.id, r); await carregar?.(); });
  const salvar = () => auto.salvarAgora();
  async function mover(status) {
    if (sujo && !(await salvar())) return;
    setMovendo(true); setErro('');
    try { await svc.mover(p.id, status); await carregar?.(); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao mover.'); }
    finally { setMovendo(false); }
  }
  const permitido = (c) => (!Array.isArray(colAtual?.destinos) || colAtual.destinos.includes(c.status))
    && !regraBloqueiaMover(colAtual, c.status, cfg?.campos, valorDe);
  const destinos = podeEditar ? colunas.filter(c => c.status !== atual && permitido(c) && !(colAtual?.admin && !moveRestrita)) : [];
  const proxima = destinos.find(c => colunas.indexOf(c) > idx) || null;
  const outros = destinos.filter(c => c !== proxima);

  const blocoCampo = (c, editavel) => (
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
  const passadas = colunas.filter(c => c.status !== atual && fasesPassadas.passou(c.status))
    // editando a fase: mostra também os campos vazios (ex.: o anexo depois de excluir o PDF, para subir outro)
    .map(c => ({ col: c, campos: camposDe(c.status).filter(f => visivelAgora(f, valorDe)).filter(f => editandoAnt.has(c.status) || preenchido(f)) }))
    .filter(g => g.campos.length);

  return {
    coluna: colAtual ? { titulo: `${colAtual.titulo} · ${nomeQuadro}`, hex: colAtual.hex } : null,
    conteudo: (
      <FotosProvider servico={servicoFotos}>
        <div className="space-y-4">
          {erro && <p className="text-xs text-red-400">{erro}</p>}
          {camposAtuais.length
            ? <dl className="flex flex-col gap-4">{camposAtuais.map(c => blocoCampo(c, podeEditar))}</dl>
            : <p className="text-xs text-[var(--c-suave)] py-2">Esta coluna de {nomeQuadro} não tem campos para preencher.</p>}
          <StatusAutoSalvar salvando={auto.salvando} pendente={sujo} salvoEm={auto.salvoEm} erro={auto.erroSalvar} onSalvar={auto.salvarAgora} onDescartar={auto.descartar} />
        </div>
      </FotosProvider>
    ),
    mover: (
      <div className="space-y-1.5">
        {proxima && botao(proxima, true)}
        {movendo && <p className="flex items-center gap-2 text-[11px] text-[var(--c-suave)]"><Spinner size={12} /> Movendo…</p>}
        {outros.length > 0 && <div className="space-y-1.5 pt-3 border-t border-[var(--c-borda)]">{outros.map(c => botao(c))}</div>}
        {!podeEditar && <p className="text-[11px] text-[var(--c-suave)]">Mover este card não está liberado para você.</p>}
        {podeEditar && !destinos.length && <p className="text-[11px] text-[var(--c-suave)]">Esta coluna não tem para onde mover.</p>}
        <p className="text-[10px] text-[var(--c-suave)] pt-1">Move só em {nomeQuadro}. O card no Orçamento não muda de fase.</p>
      </div>
    ),
    anteriores: passadas.length ? (
      <FotosProvider servico={servicoFotos}>
        {passadas.map(g => {
          const aberta = abertas.has(g.col.status);
          return (
            <CaixaFase key={`q-${g.col.status}`} titulo="" pilula={<Pilula col={{ ...g.col, titulo: `${g.col.titulo} · ${nomeQuadro}` }} />}
              tempo={fasesPassadas.tempo(g.col.status)} aberta={aberta}
              onAlternar={() => setAbertas(s => { const n = new Set(s); aberta ? n.delete(g.col.status) : n.add(g.col.status); return n; })}
              podeEditar={podeEditar} editando={podeEditar && editandoAnt.has(g.col.status)}
              onEditar={() => setEditandoAnt(s => { const n = new Set(s); n.has(g.col.status) ? n.delete(g.col.status) : n.add(g.col.status); return n; })}>
              <dl className="flex flex-col gap-3">{g.campos.map(c => blocoCampo(c, podeEditar && editandoAnt.has(g.col.status)))}</dl>
            </CaixaFase>
          );
        })}
      </FotosProvider>
    ) : null,
    historico: (
      <button onClick={onHistorico}
        className="w-full flex items-center gap-2 rounded-xl border border-[var(--c-borda)] px-3 py-2 text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40">
        <History size={13} /> <span className="flex-1 text-left">Histórico em {nomeQuadro}</span>
      </button>
    ),
  };
}

// Card do quadro: título, data, etiquetas, anexos e até 3 campos do formulário inicial
// 18/12/2026: card de máquina da Devolução (NF) do WMS — layout "máquina em destaque" (um card por serial)
function CorpoMaquinaDevolucao({ p }) {
  const d = p.origem_dados || {};
  const m = d.maquina || {}, n = d.nota || {}, pecas = Array.isArray(d.pecas) ? d.pecas : [];
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold rounded-full px-2 py-0.5 bg-indigo-500/15 text-indigo-400">NF {n.numero || '—'}</span>
        <span className="text-[10px] font-bold rounded-full px-2 py-0.5 bg-green-500/15 text-green-500">Recebida</span>
      </div>
      {n.cliente && <p className="font-semibold text-sm text-[var(--c-texto)] leading-snug">{n.cliente}</p>}
      <div className="rounded-lg border border-gray-300/60 bg-gray-400/10 px-2.5 py-1.5">
        <p className="font-mono text-base font-extrabold text-[var(--c-texto)] leading-tight">{m.serial}</p>
        <p className="text-[11px] text-[var(--c-texto)]"><span className="font-bold text-[var(--c-destaque-claro)]">{m.sku}</span>{m.descricao ? ` · ${m.descricao}` : ''}</p>
      </div>
      {pecas.length > 0 && (
        <p className="text-[11px] text-[var(--c-suave)]">+ {pecas.length} peça{pecas.length > 1 ? 's' : ''}: {pecas.slice(0, 3).map(x => `${x.sku || 's/ SKU'}${x.descricao ? ` ${String(x.descricao).slice(0, 28)}` : ''}`).join(' · ')}{pecas.length > 3 ? '…' : ''}</p>
      )}
      <p className="text-[11px] text-[var(--c-suave)] border-t border-dashed border-[var(--c-borda)] pt-1">Entrada da nota: <b className="text-[var(--c-texto)]">{n.entrada || '—'}</b></p>
    </>
  );
}

function CardQuadro({ p, cfg, movendo, podeArrastar, onAbrir, onArrastar, onFimArraste }) {
  const parar = (e) => e.stopPropagation();
  const valores = p.valores || {};
  const resumo = (cfg?.campos || []).filter(c => c.coluna === 'inicio' && !['anexo', 'etiquetas', 'longo'].includes(c.tipo))
    .map(c => campoDaConfig(c, 0, cfg?.campos || [])).filter(c => valorLista(valores[c.id]).length).slice(0, 3);
  return (
    <div onClick={onAbrir} title={podeArrastar ? 'Abrir card (segure e arraste para mudar de coluna)' : 'Abrir card'}
      draggable={podeArrastar && !movendo}
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(p.id)); onArrastar?.(); }}
      onDragEnd={() => onFimArraste?.()}
      className={`${movendo ? 'opacity-50 pointer-events-none ' : ''}p-3 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] space-y-1.5 min-w-0 break-words cursor-pointer hover:border-[var(--c-borda-forte)] transition-colors`}>
      {p.origem_tela === 'wms_devolucao_maq' && p.origem_dados?.maquina ? <CorpoMaquinaDevolucao p={p} /> : (<>
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold text-sm text-[var(--c-texto)]">{p.titulo}</span>
        <span className="text-[11px] text-[var(--c-suave)] shrink-0" title="Criado em">{fmtData(p.criado_em)}</span>
      </div>
      <OrigemCard p={p} />
      </>)}
      <EtiquetasDoCard campos={cfg?.campos || []} valorDe={(id) => valores[id]} />
      {resumo.map(c => (
        <p key={c.id} className="text-[11px] text-[var(--c-suave)] truncate"><span className="text-[var(--c-texto)]">{c.rotulo}:</span> {valorLista(valores[c.id]).join(', ')}</p>
      ))}
      <div onClick={parar}><FaixaFotosCard pedido={p} onVerTodas={onAbrir} /></div>
    </div>
  );
}

// Novo card: campos do Formulário inicial (anexos depois de criar). O título vem sozinho (cliente ou 1º campo preenchido)
function NovoCard({ svc, cfg, nome, onFechar, onCriado, onConfigurar = null }) {
  const [valores, setValores] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const todos = (cfg?.campos || []).filter(c => c.coluna === 'inicio').map(c => campoDaConfig(c, 0, cfg?.campos || []));
  const valorDe = (id) => valores[id];
  const campos = todos.filter(c => visivelAgora(c, valorDe));
  const temAnexo = campos.some(c => c.tipo === 'attachment');
  async function criar() {
    setSalvando(true); setErro('');
    try { const { data } = await svc.criar({ campos: valores }); onCriado(data.card); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao criar o card.'); }
    finally { setSalvando(false); }
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3" onClick={onFechar}>
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-[var(--c-fundo)] border border-[var(--c-borda)] rounded-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-base font-bold text-[var(--c-texto)]">Novo card — {nome}</p>
          <div className="flex items-center gap-1">
            {onConfigurar && (
              <button onClick={onConfigurar} title="Adicionar, tirar ou renomear campos"
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[var(--c-suave)] hover:text-[var(--c-destaque)]">
                <Settings size={12} /> Editar campos
              </button>
            )}
            <button onClick={onFechar} className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={18} /></button>
          </div>
        </div>
        {!todos.length && <p className="text-xs text-[var(--c-suave)]">Sem campos no Formulário inicial. O admin cria em Configurar → Formulário inicial.</p>}
        <dl className="flex flex-col gap-4">
          {campos.filter(c => c.tipo === 'id').map(c => (
            <div key={c.id}>
              <dt className="text-xs font-semibold text-[var(--c-texto)]">{c.rotulo}</dt>
              <dd className="mt-1 text-[11px] text-[var(--c-suave)]">Gerado automaticamente ao criar o card.</dd>
            </div>
          ))}
          {campos.filter(c => c.tipo !== 'attachment' && c.tipo !== 'id').map(c => (
            <div key={c.id}>
              <dt className="text-xs font-semibold text-[var(--c-texto)]">{obrigatorioAgora(c, valorDe) && <span className="text-red-400">* </span>}{c.rotulo}</dt>
              {c.descricao && <p className="text-[11px] text-[var(--c-suave)]">{c.descricao}</p>}
              <dd className="mt-1 text-xs"><Editor campo={c} valor={valores[c.id]} onChange={v => setValores(s => ({ ...s, [c.id]: v }))} /></dd>
            </div>
          ))}
        </dl>
        {temAnexo && <p className="text-[11px] text-[var(--c-suave)]">Fotos, arquivos e vídeos são anexados depois de criar o card.</p>}
        {erro && <p className="text-xs text-red-400">{erro}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onFechar} className="px-3 py-2 rounded-lg text-xs text-[var(--c-suave)] hover:text-[var(--c-texto)]">Cancelar</button>
          <button onClick={criar} disabled={salvando} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--c-destaque)] text-white disabled:opacity-40">
            {salvando ? <Spinner size={12} /> : <Plus size={12} />} Criar card
          </button>
        </div>
      </div>
    </div>
  );
}

// Card aberto: formulário inicial e fases anteriores | fase atual | mover
function CardAberto({ p, cfg, colunas, svc, podeEditar, admin, nomeQuadro, carregar, onFechar, onHistorico, onConfigurar = null }) {
  const moveRestrita = useMoveRestrita(); // colunas "só admin": admin e operador movem
  const [editandoFase, setEditandoFase] = useState(() => new Set());
  const [abertas, setAbertas] = useState(() => new Set(['inicio']));
  const [rascunho, setRascunho] = useState({});
  const [titulo, setTitulo] = useState(null);
  const [movendo, setMovendo] = useState(false);
  const [erro, setErro] = useState('');
  const fasesPassadas = useFasesPassadas(() => svc.movimentos({ pedido: p.id }), `${p.id}-${p.status}`,
    p.status, colunas.map(c => c.status), p.criado_em);

  const atual = p.status;
  const colAtual = colunas.find(c => c.status === atual);
  const idx = colunas.findIndex(c => c.status === atual);
  const valores = p.valores || {};
  const valorDe = (id) => (id in rascunho ? rascunho[id] : valores[id]);
  const temFoto = (id) => (p.fotos_locais || []).some(f => f.campo === id);
  const sujo = Object.keys(rascunho).length > 0 || (titulo !== null && titulo.trim() && titulo.trim() !== p.titulo);
  const camposDe = (k) => (cfg?.campos || []).filter(c => c.coluna === k).map(c => campoDaConfig(c, 0, cfg?.campos || []));
  const camposAtuais = camposDe(atual).filter(c => visivelAgora(c, valorDe));
  const preenchido = (f) => valorLista(valorDe(f.id)).length || (f.tipo === 'attachment' && temFoto(f.id));

  const grupos = [{ chave: 'inicio', titulo: 'Formulário inicial', col: null }, ...colunas.filter(c => c.status !== atual).map(c => ({ chave: c.status, col: c }))]
    .map(g => {
      const editando = podeEditar && editandoFase.has(g.chave);
      const todos = camposDe(g.chave).filter(f => visivelAgora(f, valorDe));
      return { ...g, editando, todos, campos: editando ? todos : todos.filter(preenchido) };
    })
    .filter(g => g.chave === 'inicio' || fasesPassadas.passou(g.chave))
    .filter(g => g.campos.length || (podeEditar && g.todos.length));

  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') fechar(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // Campos gravam sozinhos (sem Salvar/Descartar); o título grava ao sair do campo ou com Enter
  const auto = useAutoSalvar(rascunho, setRascunho, async (r) => { await svc.editarCampos(p.id, r); await carregar(); });
  async function salvarTitulo() {
    if (titulo === null) return true;
    if (!titulo.trim() || titulo.trim() === p.titulo) { setTitulo(null); return true; }
    try { await svc.editarCampos(p.id, {}, titulo); await carregar(); setTitulo(null); return true; }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao salvar o título.'); return false; }
  }
  async function salvar() {
    if (!(await salvarTitulo())) return false;
    return auto.salvarAgora();
  }
  async function fechar() {
    if (sujo && !(await salvar())) return;
    onFechar();
  }
  async function mover(status) {
    if (sujo && !(await salvar())) return;
    setMovendo(true); setErro('');
    try { await svc.mover(p.id, status); await carregar(); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao mover.'); }
    finally { setMovendo(false); }
  }
  async function excluir() {
    if (!confirm(`Excluir o card "${p.titulo}"? Os anexos também são apagados. Não dá para desfazer.`)) return;
    try { await svc.excluir(p.id); onFechar(); carregar(); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao excluir.'); }
  }

  const permitido = (c) => (!Array.isArray(colAtual?.destinos) || colAtual.destinos.includes(c.status))
    && !regraBloqueiaMover(colAtual, c.status, cfg?.campos, valorDe);
  const destinos = podeEditar ? colunas.filter(c => c.status !== atual && permitido(c) && !(colAtual?.admin && !moveRestrita)) : [];
  const proxima = destinos.find(c => colunas.indexOf(c) > idx) || null;
  const outros = destinos.filter(c => c !== proxima);

  // Tratativa do SAC, coluna "Em Trânsito": envia o card para Orçamentos ou Garantia (sai da tratativa)
  const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const emTransitoTratativa = podeEditar && /tratativa/.test(norm(nomeQuadro)) && /em transito/.test(norm(colAtual?.titulo));
  const textoDe = (re) => (cfg?.campos || []).map(c => campoDaConfig(c, 0, cfg?.campos || []))
    .filter(c => re.test(norm(c.rotulo))).map(c => valorLista(valorDe(c.id)).join(', ')).find(Boolean) || '';
  const destinoEnvio = (() => {
    if (!emTransitoTratativa) return null;
    const m = norm(textoDe(/^mover para/)), si = norm(textoDe(/^situacao/));
    if (/garantia/.test(m) && !/orcamento/.test(m)) return 'Garantia';
    if (/orcamento/.test(m)) return 'Orçamentos';
    if (si === 'garantia de conserto') return 'Garantia';
    if (/orcamento/.test(si) || si === 'retorno em garantia' || si === 'sos boxer') return 'Orçamentos';
    return null;
  })();
  async function enviarDestino() {
    if (sujo && !(await salvar())) return;
    if (!confirm(`Enviar "${p.titulo}" para ${destinoEnvio}? O card sai da tratativa.`)) return;
    setMovendo(true); setErro('');
    try {
      const { data } = await svc.encaminhar(p.id);
      alert(`Card enviado para ${data?.tela || destinoEnvio}${data?.id ? ` (#${data.id})` : ''}.`);
      onFechar(); carregar();
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao enviar.'); }
    finally { setMovendo(false); }
  }

  const blocoCampo = (c, editavel) => (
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
          {/* Esquerda */}
          <div className="lg:w-[38%] lg:min-w-[340px] lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-[var(--c-borda)] p-5 space-y-4">
            <div className="pb-3 border-b border-[var(--c-borda)] space-y-1">
              {titulo !== null
                ? <input autoFocus value={titulo} onChange={e => setTitulo(e.target.value)} onBlur={salvarTitulo}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); salvarTitulo(); } }}
                    className="w-full bg-[var(--c-fundo)] border border-[var(--c-destaque)] text-[var(--c-texto)] rounded-lg px-2 py-1 text-lg font-bold focus:outline-none" />
                : <p className="text-lg font-bold text-[var(--c-texto)] break-words flex items-start gap-2">
                    <span className="flex-1">{p.titulo}</span>
                    {podeEditar && <button onClick={() => setTitulo(p.titulo)} title="Editar título" className="mt-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><Pencil size={13} /></button>}
                  </p>}
              <span className="inline-block text-[10px] font-semibold rounded px-1.5 py-0.5 bg-[var(--c-borda)] text-[var(--c-suave)]">{nomeQuadro} · #{p.id}</span>
              <p className="text-[11px] text-[var(--c-suave)]">Criado em {fmtData(p.criado_em)} · por {p.criado_por_nome || '—'}</p>
              {p.origem_tela && <div className="pt-2"><OrigemCard p={p} completo /></div>}
            </div>
            {grupos.map(g => {
              const aberta = abertas.has(g.chave);
              return (
                <CaixaFase key={g.chave} titulo={g.col ? '' : g.titulo} pilula={g.col && <Pilula col={g.col} />}
                  tempo={g.col ? fasesPassadas.tempo(g.chave) : null}
                  aberta={aberta} onAlternar={() => alternar(g.chave, aberta)}
                  podeEditar={podeEditar} editando={g.editando}
                  onEditar={() => setEditandoFase(s => { const n = new Set(s); n.has(g.chave) ? n.delete(g.chave) : n.add(g.chave); return n; })}>
                  {g.campos.length
                    ? <dl className="flex flex-col gap-3">{g.campos.map(c => blocoCampo(c, g.editando))}</dl>
                    : <p className="text-xs text-[var(--c-suave)]">Nenhum campo preenchido.</p>}
                </CaixaFase>
              );
            })}
          </div>

          {/* Meio: fase atual */}
          <div className="flex-1 min-w-0 lg:overflow-y-auto p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--c-borda)]">
              <p className="text-sm font-bold text-[var(--c-texto)]">Fase atual</p>
              <Pilula col={colAtual} />
            </div>
            {erro && <p className="text-xs text-red-400">{erro}</p>}
            {camposAtuais.length
              ? <dl className="flex flex-col gap-4">{camposAtuais.map(c => blocoCampo(c, podeEditar))}</dl>
              : <p className="text-xs text-[var(--c-suave)] py-4">Esta coluna não tem campos para preencher.{admin ? ' Crie em Configurar (engrenagem da coluna).' : ''}</p>}
            <StatusAutoSalvar salvando={auto.salvando} pendente={Object.keys(rascunho).length > 0} salvoEm={auto.salvoEm} erro={auto.erroSalvar} onSalvar={auto.salvarAgora} onDescartar={auto.descartar} />
          </div>

          {/* Direita: mover, histórico, excluir */}
          <div className="lg:w-[270px] shrink-0 lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-[var(--c-borda)] p-5 space-y-4 bg-[var(--c-superficie)]/40">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-[var(--c-texto)]">Mover card para</p>
              <button onClick={fechar} aria-label="Fechar" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><X size={18} /></button>
            </div>
            {emTransitoTratativa && (destinoEnvio
              ? <button onClick={enviarDestino} disabled={movendo}
                  className="w-full flex items-center gap-2 rounded-xl border border-[var(--c-destaque)]/50 bg-[var(--c-destaque)]/15 px-3 py-2 text-xs font-semibold text-left text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25 disabled:opacity-40">
                  <span className="flex-1 truncate">Enviar para {destinoEnvio}</span><ArrowRight size={13} className="shrink-0" />
                </button>
              : <p className="text-[11px] text-[var(--c-suave)]">Preencha "Mover para" / "Situação" para enviar a Orçamentos ou Garantia.</p>)}
            {proxima && botao(proxima, true)}
            {movendo && <p className="flex items-center gap-2 text-[11px] text-[var(--c-suave)]"><Spinner size={12} /> Movendo…</p>}
            {outros.length > 0 && <div className="space-y-1.5 pt-3 border-t border-[var(--c-borda)]">{outros.map(c => botao(c))}</div>}
            {!destinos.length && !emTransitoTratativa && <p className="text-[11px] text-[var(--c-suave)]">{podeEditar ? 'Esta coluna não tem para onde mover.' : 'Você só pode visualizar esta tela.'}</p>}
            {onConfigurar && (
              <button onClick={onConfigurar} className="flex items-center gap-1.5 text-[11px] text-[var(--c-suave)] hover:text-[var(--c-destaque)]">
                <Settings size={12} /> Configurar colunas e campos
              </button>
            )}
            <div className="space-y-1.5 pt-3 border-t border-[var(--c-borda)]">
              <button onClick={onHistorico}
                className="w-full flex items-center gap-2 rounded-xl border border-[var(--c-borda)] px-3 py-2 text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40">
                <History size={13} /> <span className="flex-1 text-left">Histórico do card</span>
              </button>
              {admin && (
                <button onClick={excluir}
                  className="w-full flex items-center gap-2 rounded-xl border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/10">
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
