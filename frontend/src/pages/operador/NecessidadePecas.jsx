// ============================================================
// pages/operador/NecessidadePecas.jsx
// ============================================================
// Fluxo em 3 colunas: Solicitado -> Em andamento (revisão: define
// frete marítimo/aéreo) -> Aprovado (envia pra outro sistema —
// destino ainda não definido, por enquanto só prepara o pacote).

import { useState, useEffect, useRef } from 'react';
import { Plus, Ship, Plane, Check, X, RefreshCw, Ban, Package, FileDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { necessidadesPecasService, materiaisService } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { temBotao } from '../../utils/telas';
import { Spinner } from '../../components/ui';
import { NomeTela } from '../../utils/nomesTelas';

function formatarData(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatarDataHora(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Monta e baixa o Excel de um relatório (lote) da coluna Aprovado
function baixarExcelRelatorio({ relatorio, itens }) {
  const linhas = itens.map(i => ({
    'Código':        i.codigo,
    'Descrição':     i.descricao,
    'Quantidade':    i.quantidade,
    'Frete':         [i.frete_maritimo && 'Marítimo', i.frete_aereo && 'Aéreo'].filter(Boolean).join(' / ') || '—',
    'Observações':   i.observacoes || '',
    'Solicitado por': i.solicitado_por_nome || '',
    'Solicitado em': formatarData(i.solicitado_em),
    'Aprovado por':  i.aprovado_por_nome || '',
    'Aprovado em':   formatarData(i.aprovado_em),
  }));
  const ws = XLSX.utils.json_to_sheet(linhas);
  ws['!cols'] = [{ wch: 16 }, { wch: 45 }, { wch: 11 }, { wch: 16 }, { wch: 35 }, { wch: 22 }, { wch: 13 }, { wch: 22 }, { wch: 13 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Relatorio ${relatorio.id}`);
  const data = new Date(relatorio.gerado_em).toLocaleDateString('pt-BR').replace(/\//g, '-');
  XLSX.writeFile(wb, `necessidade-pecas-relatorio-${relatorio.id}-${data}.xlsx`);
}

export default function NecessidadePecas() {
  // A tela é aberta a admin ou setor Sac / Suporte, mas as ações de
  // Em andamento e Aprovado (revisar, editar, aprovar, recusar, enviar)
  // são restritas a admin.
  const { usuario } = useAuth();
  const podeRevisar = temBotao(usuario, 'nec_revisar');
  const podeComex = temBotao(usuario, 'nec_comex');

  const [itens,       setItens]       = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [arquivadosAbertos, setArquivadosAbertos] = useState(false);
  const [relatorios,  setRelatorios]  = useState([]);
  const [gerando,     setGerando]     = useState(false);
  const [baixandoId,  setBaixandoId]  = useState(null);

  async function carregar() {
    try {
      const { data } = await necessidadesPecasService.listar();
      setItens(data.necessidades);
      if (podeRevisar) {
        const r = await necessidadesPecasService.listarRelatorios();
        setRelatorios(r.data.relatorios);
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }

  async function gerarRelatorio() {
    if (!confirm(`Enviar ao Comex os ${aprovados.length} item(ns) aprovado(s)?\n\nA planilha é gerada como antes (fica no histórico de relatórios) e os cards vão para a coluna Acompanhamento Comex.`)) return;
    setGerando(true);
    try {
      const { data } = await necessidadesPecasService.gerarRelatorio();
      baixarExcelRelatorio(data);
      await carregar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao gerar o relatório.'); }
    finally { setGerando(false); }
  }

  async function baixarDeNovo(id) {
    setBaixandoId(id);
    try {
      const { data } = await necessidadesPecasService.detalharRelatorio(id);
      baixarExcelRelatorio(data);
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao baixar o relatório.'); }
    finally { setBaixandoId(null); }
  }

  useEffect(() => { carregar(); }, []);

  const solicitados  = itens.filter(i => i.status === 'solicitado');
  const emAndamento  = itens.filter(i => i.status === 'em_andamento');
  const aprovados    = itens.filter(i => i.status === 'aprovado');
  const recusados    = itens.filter(i => i.status === 'recusado');
  // Acompanhamento Comex: pendentes primeiro; os já pedidos ao fornecedor somem da coluna depois de 30 dias
  const limiteComex  = Date.now() - 30 * 24 * 3600 * 1000;
  const noComex      = itens.filter(i => i.status === 'comex' && (!i.comex_solicitado_em || new Date(i.comex_solicitado_em).getTime() >= limiteComex))
    .sort((a, b) => (a.comex_solicitado_em ? 1 : 0) - (b.comex_solicitado_em ? 1 : 0) || new Date(a.comex_em || 0) - new Date(b.comex_em || 0));
  const comexPendentes = noComex.filter(i => !i.comex_solicitado_em).length;
  const ativas       = solicitados.length + emAndamento.length + aprovados.length;

  return (
    <div className="space-y-5">
      {/* ── Cabeçalho ───────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-[var(--c-texto)]"><NomeTela chave="necessidade_pecas" padrao="Necessidade de Peças" /></h1>
          <p className="text-sm text-[var(--c-suave)] mt-0.5">
            {ativas} necessidade{ativas !== 1 ? 's' : ''} ativa{ativas !== 1 ? 's' : ''}
          </p>
        </div>
        <button onClick={carregar} disabled={loading} title="Atualizar"
          className="p-2 rounded-xl text-[var(--c-suave)] hover:text-[var(--c-texto)] hover:bg-[var(--c-borda)] transition-colors">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* ── Cards de resumo ──────────────────────────────── */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        {[
          { label: 'Solicitados',   total: solicitados.length },
          { label: 'Em andamento',  total: emAndamento.length },
          { label: 'Aprovados',     total: aprovados.length },
          { label: 'Comex (a pedir)', total: comexPendentes },
          { label: 'Relatórios',    total: relatorios.length },
          { label: 'Recusados',     total: recusados.length },
        ].map(({ label, total }) => (
          <div key={label} className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl p-3 text-center">
            <p className="text-xl font-bold text-[var(--c-texto)]">{total}</p>
            <p className="text-[10px] text-[var(--c-suave)] mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      <FormNovaSolicitacao onCriado={carregar} />

      {loading ? (
        <div className="flex justify-center py-16"><Spinner className="text-[var(--c-destaque)]" /></div>
      ) : (
        <div className="grid lg:grid-cols-2 xl:grid-cols-4 gap-4">
          <Coluna titulo="Solicitados" cor="border-blue-500/40" badge="bg-blue-500/15 text-blue-400" itens={solicitados}
            vazio="Nenhuma solicitação aberta.">
            {solicitados.map(item => (
              <CardSolicitado key={item.id} item={item} podeRevisar={podeRevisar} onAtualizar={carregar} />
            ))}
          </Coluna>

          <Coluna titulo="Em andamento" cor="border-amber-500/40" badge="bg-amber-500/15 text-amber-400" itens={emAndamento}
            vazio="Nenhum item em revisão.">
            {emAndamento.map(item => (
              <CardEmAndamento key={item.id} item={item} podeRevisar={podeRevisar} onAtualizar={carregar} />
            ))}
          </Coluna>

          <Coluna titulo="Aprovado" cor="border-green-500/40" badge="bg-green-500/15 text-green-400" itens={aprovados}
            vazio="Nenhum item aprovado ainda."
            acao={podeRevisar && aprovados.length > 0 && (
              <button onClick={gerarRelatorio} disabled={gerando}
                className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-lg bg-green-500/15 text-green-400 hover:bg-green-500/25 disabled:opacity-40">
                {gerando
                  ? <><RefreshCw size={13} className="animate-spin" /> Gerando relatório...</>
                  : <><FileDown size={13} /> Enviar ao Comex e gerar planilha ({aprovados.length})</>}
              </button>
            )}>
            {aprovados.map(item => (
              <CardAprovado key={item.id} item={item} />
            ))}
          </Coluna>

          <Coluna titulo="Acompanhamento Comex" cor="border-indigo-500/40" badge="bg-indigo-500/15 text-indigo-400" itens={noComex}
            vazio="Nada no Comex. Os aprovados chegam aqui ao gerar a planilha.">
            {noComex.map(item => (
              <CardComex key={item.id} item={item} podeComex={podeComex} onAtualizar={carregar} />
            ))}
          </Coluna>
        </div>
      )}

      {!loading && (
        <div className="pt-2">
          <button onClick={() => setArquivadosAbertos(!arquivadosAbertos)}
            className="flex items-center gap-1.5 text-xs text-[var(--c-suave)] hover:text-[var(--c-texto)] transition-colors">
            {arquivadosAbertos ? '▾' : '▸'} Arquivados ({recusados.length + relatorios.length})
          </button>
          {arquivadosAbertos && (
            <div className="mt-2 space-y-1.5">
              {podeRevisar && (
                <>
                  <p className="text-[11px] font-semibold text-[var(--c-suave)] uppercase tracking-wide pt-1">Relatórios gerados</p>
                  {relatorios.length === 0 ? (
                    <p className="text-xs text-[var(--c-suave)] py-4 text-center bg-[var(--c-superficie)] rounded-xl border border-[var(--c-borda)]">Nenhum relatório gerado ainda.</p>
                  ) : relatorios.map(r => (
                    <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--c-superficie)] border border-[var(--c-borda)] text-xs">
                      <div className="min-w-0 break-words">
                        <span className="font-semibold text-green-400 mr-2">Relatório #{r.id}</span>
                        <span className="text-[var(--c-texto)]">{r.total_itens} item(ns)</span>
                        <span className="text-[var(--c-suave)]"> · {formatarDataHora(r.gerado_em)} por {r.gerado_por_nome || '—'}</span>
                      </div>
                      <button onClick={() => baixarDeNovo(r.id)} disabled={baixandoId === r.id}
                        className="shrink-0 ml-2 flex items-center gap-1 text-[var(--c-destaque)] hover:underline disabled:opacity-40">
                        <FileDown size={12} /> {baixandoId === r.id ? 'Baixando...' : 'Baixar'}
                      </button>
                    </div>
                  ))}
                  <p className="text-[11px] font-semibold text-[var(--c-suave)] uppercase tracking-wide pt-2">Recusados</p>
                </>
              )}
              {recusados.length === 0 ? (
                <p className="text-xs text-[var(--c-suave)] py-4 text-center bg-[var(--c-superficie)] rounded-xl border border-[var(--c-borda)]">Nenhum item recusado.</p>
              ) : (
                recusados.map(item => (
                  <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 px-3 py-2 rounded-lg bg-[var(--c-superficie)] border border-[var(--c-borda)] text-xs">
                    <div className="min-w-0 break-words">
                      <span className="font-mono text-[var(--c-destaque)] mr-2">{item.codigo}</span>
                      <span className="text-[var(--c-texto)]">{item.descricao}</span>
                      <span className="text-[var(--c-suave)]"> · Qtd: {item.quantidade}</span>
                      {item.motivo_recusa ? (
                        <p className="mt-0.5 text-red-400"><span className="font-semibold">Motivo:</span> {item.motivo_recusa}</p>
                      ) : item.observacoes ? (
                        <p className="mt-0.5 text-[var(--c-suave)]"><span className="font-semibold">Observação da revisão:</span> {item.observacoes}</p>
                      ) : (
                        <p className="mt-0.5 text-[var(--c-suave)] italic">Motivo não informado (recusado antes do campo existir)</p>
                      )}
                    </div>
                    <span className="text-[var(--c-suave)] sm:shrink-0 sm:text-right">recusado em {formatarData(item.revisado_em)} por {item.revisado_por_nome || '—'}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================
// Formulário de nova solicitação
// ============================================================
function FormNovaSolicitacao({ onCriado }) {
  const [codigo,      setCodigo]      = useState('');
  const [quantidade,  setQuantidade]  = useState('');
  const [sugestao,    setSugestao]    = useState(null); // material encontrado
  const [buscando,    setBuscando]    = useState(false);
  const [enviando,    setEnviando]    = useState(false);
  const [erro,        setErro]        = useState('');
  const debounceRef = useRef(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSugestao(null);
    if (!codigo.trim()) return;
    debounceRef.current = setTimeout(async () => {
      setBuscando(true);
      try {
        const { data } = await materiaisService.listar({ busca: codigo.trim(), limite: 5 });
        const encontrado = data.materiais?.find(m => m.codigo.toLowerCase() === codigo.trim().toLowerCase());
        setSugestao(encontrado || null);
      } catch { setSugestao(null); }
      finally { setBuscando(false); }
    }, 400);
    return () => clearTimeout(debounceRef.current);
  }, [codigo]);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro('');
    const qtd = parseInt(quantidade, 10);
    if (!codigo.trim()) { setErro('Informe o código.'); return; }
    if (!qtd || qtd <= 0) { setErro('Informe uma quantidade válida.'); return; }

    setEnviando(true);
    try {
      await necessidadesPecasService.criar(codigo.trim(), qtd);
      setCodigo(''); setQuantidade(''); setSugestao(null);
      onCriado();
    } catch (err) {
      setErro(err.response?.data?.erro || 'Erro ao registrar a necessidade.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="p-4 rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] space-y-2">
      <p className="text-xs font-medium text-[var(--c-suave)]">Registrar nova necessidade</p>
      <div className="grid sm:grid-cols-[180px_120px_1fr_auto] gap-2 items-start">
        <div>
          <input type="text" placeholder="Código" value={codigo} onChange={e => setCodigo(e.target.value)}
            className="w-full bg-[var(--c-fundo)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-lg px-3 py-2 text-sm" />
          {codigo.trim() && (
            <p className="text-[10px] mt-1">
              {buscando ? <span className="text-[var(--c-suave)]">buscando...</span>
                : sugestao ? <span className="text-green-400">✓ {sugestao.descricao}</span>
                : <span className="text-red-400">código não encontrado no catálogo</span>}
            </p>
          )}
        </div>
        <input type="number" min="1" placeholder="Quantidade" value={quantidade} onChange={e => setQuantidade(e.target.value)}
          className="bg-[var(--c-fundo)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-lg px-3 py-2 text-sm" />
        <div className="flex items-center text-xs text-[var(--c-suave)] px-1 py-2">
          Descrição e data são preenchidas automaticamente
        </div>
        <button type="submit" disabled={enviando || !sugestao}
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--c-destaque)] text-white hover:bg-[var(--c-destaque-h)] disabled:opacity-40 transition-colors whitespace-nowrap">
          <Plus size={15} /> {enviando ? 'Enviando...' : 'Registrar'}
        </button>
      </div>
      {erro && <p className="text-xs text-red-400">{erro}</p>}
    </form>
  );
}

// ============================================================
// Coluna do kanban
// ============================================================
function Coluna({ titulo, cor, badge, itens, vazio, acao, children }) {
  return (
    <div className="space-y-2">
      <div className={`flex items-center justify-between px-3 py-2 rounded-xl border ${cor} bg-[var(--c-superficie)]`}>
        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${badge}`}>{titulo}</span>
        <span className="text-xs font-bold text-[var(--c-suave)]">{itens.length}</span>
      </div>
      {acao}
      {itens.length === 0 ? (
        <div className="border-2 border-dashed border-[var(--c-borda)] rounded-2xl py-8 text-center">
          <p className="text-xs text-[var(--c-suave)]">{vazio}</p>
        </div>
      ) : (
        <div className="space-y-2">{children}</div>
      )}
    </div>
  );
}

function CabecalhoCard({ item }) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-mono text-[var(--c-destaque)]">{item.codigo}</span>
      </div>
      <p className="text-sm text-[var(--c-texto)]">{item.descricao}</p>
      <p className="text-[11px] text-[var(--c-suave)]">Qtd: {item.quantidade} · {formatarData(item.solicitado_em)} · por {item.solicitado_por_nome || '—'}</p>
    </div>
  );
}

// ============================================================
// Card — Solicitado
// ============================================================
function CardSolicitado({ item, podeRevisar, onAtualizar }) {
  const [carregando, setCarregando] = useState(false);

  async function iniciar() {
    setCarregando(true);
    try {
      await necessidadesPecasService.iniciarRevisao(item.id);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao iniciar revisão.'); }
    finally { setCarregando(false); }
  }

  async function cancelar() {
    if (!confirm('Cancelar esta solicitação?')) return;
    try {
      await necessidadesPecasService.cancelar(item.id);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao cancelar.'); }
  }

  return (
    <div className="p-3 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] space-y-2">
      <CabecalhoCard item={item} />
      <div className="flex gap-2 pt-1">
        {podeRevisar && (
          <button onClick={iniciar} disabled={carregando}
            className="flex-1 text-xs font-semibold py-1.5 rounded-lg bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 disabled:opacity-40">
            {carregando ? 'Abrindo...' : 'Iniciar revisão →'}
          </button>
        )}
        <button onClick={cancelar} title="Cancelar" className="p-1.5 rounded-lg text-[var(--c-suave)] hover:text-red-400 hover:bg-red-500/10">
          <Ban size={14} />
        </button>
      </div>
    </div>
  );
}

// ============================================================
// Card — Em andamento (revisão: frete + observações, editável)
// ============================================================
function CardEmAndamento({ item, podeRevisar, onAtualizar }) {
  const [maritimo,   setMaritimo]   = useState(item.frete_maritimo);
  const [aereo,      setAereo]      = useState(item.frete_aereo);
  const [obs,        setObs]        = useState(item.observacoes || '');
  const [quantidade, setQuantidade] = useState(String(item.quantidade));
  const [salvando,   setSalvando]   = useState(false);
  const [decidindo,  setDecidindo]  = useState(false);

  async function salvar(campos) {
    setSalvando(true);
    try {
      await necessidadesPecasService.editar(item.id, campos);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao salvar.'); }
    finally { setSalvando(false); }
  }

  function salvarQuantidade() {
    const qtd = parseInt(quantidade, 10);
    if (!qtd || qtd <= 0) { setQuantidade(String(item.quantidade)); return; }
    if (qtd === item.quantidade) return;
    salvar({ quantidade: qtd });
  }

  async function aprovar() {
    const qtdTela = parseInt(quantidade, 10);
    const qtd = qtdTela > 0 ? qtdTela : item.quantidade;
    if (!confirm(`Aprovar esta necessidade de peça?\n\nA quantidade será multiplicada por 6: ${qtd} → ${qtd * 6}.`)) return;
    setDecidindo(true);
    try {
      await necessidadesPecasService.aprovar(item.id, qtd);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao aprovar.'); }
    finally { setDecidindo(false); }
  }

  async function recusar() {
    const motivo = prompt('Por que esta necessidade de peça foi recusada?\n(o motivo aparece em Recusados)', '');
    if (motivo == null) return;
    if (!motivo.trim()) { alert('Informe o motivo da recusa.'); return; }
    setDecidindo(true);
    try {
      await necessidadesPecasService.recusar(item.id, motivo.trim());
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao recusar.'); }
    finally { setDecidindo(false); }
  }

  return (
    <div className="p-3 rounded-xl border border-amber-500/20 bg-[var(--c-superficie)] space-y-2">
      <CabecalhoCard item={item} />

      {podeRevisar ? (
        <>
          <div className="flex items-center gap-2">
            <label className="text-[11px] text-[var(--c-suave)] shrink-0">Quantidade:</label>
            <input type="number" min="1" value={quantidade}
              onChange={e => setQuantidade(e.target.value)}
              onBlur={salvarQuantidade}
              className="w-20 bg-[var(--c-fundo)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-lg px-2 py-1 text-xs" />
          </div>

          <div className="flex gap-2">
            <button onClick={() => { setMaritimo(!maritimo); salvar({ frete_maritimo: !maritimo }); }}
              className={`flex-1 flex items-center justify-center gap-1.5 text-[11px] font-medium py-1.5 rounded-lg border transition-colors ${maritimo ? 'bg-blue-500/15 border-blue-500/30 text-blue-400' : 'border-[var(--c-borda)] text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>
              <Ship size={13} /> Marítimo
            </button>
            <button onClick={() => { setAereo(!aereo); salvar({ frete_aereo: !aereo }); }}
              className={`flex-1 flex items-center justify-center gap-1.5 text-[11px] font-medium py-1.5 rounded-lg border transition-colors ${aereo ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400' : 'border-[var(--c-borda)] text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>
              <Plane size={13} /> Aéreo
            </button>
          </div>

          <textarea placeholder="Observações da revisão..." value={obs}
            onChange={e => setObs(e.target.value)}
            onBlur={() => salvar({ observacoes: obs })}
            rows={2}
            className="w-full bg-[var(--c-fundo)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-lg px-2.5 py-1.5 text-xs resize-none" />

          <div className="flex gap-2">
            <button onClick={aprovar} disabled={decidindo}
              className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold py-1.5 rounded-lg bg-green-500/15 text-green-400 hover:bg-green-500/25 disabled:opacity-40">
              <Check size={13} /> Aprovar
            </button>
            <button onClick={recusar} disabled={decidindo}
              className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold py-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-40">
              <X size={13} /> Recusado
            </button>
          </div>
        </>
      ) : (
        <div className="flex gap-2 text-[11px] text-[var(--c-suave)]">
          {item.frete_maritimo && <span className="flex items-center gap-1"><Ship size={12} /> Marítimo</span>}
          {item.frete_aereo && <span className="flex items-center gap-1"><Plane size={12} /> Aéreo</span>}
          {!item.frete_maritimo && !item.frete_aereo && <span>Em revisão...</span>}
        </div>
      )}
      {salvando && <p className="text-[10px] text-[var(--c-suave)]">salvando...</p>}
    </div>
  );
}

// ============================================================
// Card — Aprovado
// ============================================================
function CardAprovado({ item }) {
  return (
    <div className="p-3 rounded-xl border border-green-500/20 bg-[var(--c-superficie)] space-y-2">
      <CabecalhoCard item={item} />
      <div className="flex gap-2 text-[11px] text-[var(--c-suave)]">
        {item.frete_maritimo && <span className="flex items-center gap-1"><Ship size={12} /> Marítimo</span>}
        {item.frete_aereo && <span className="flex items-center gap-1"><Plane size={12} /> Aéreo</span>}
      </div>
    </div>
  );
}

// Card — Acompanhamento Comex (08/12/2026): o Comex informa se já pediu a peça ao fornecedor
function CardComex({ item, podeComex, onAtualizar }) {
  const [salvando, setSalvando] = useState(false);
  const pedido = !!item.comex_solicitado_em;
  async function marcar(solicitado) {
    let obs = item.comex_obs || '';
    if (solicitado) {
      const r = prompt('Peça solicitada ao fornecedor.\nObservação (opcional): fornecedor, nº do pedido, previsão de chegada...', obs);
      if (r == null) return;
      obs = r;
    } else if (!confirm('Desmarcar "solicitado ao fornecedor"?')) return;
    setSalvando(true);
    try {
      await necessidadesPecasService.comex(item.id, solicitado, obs);
      onAtualizar();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao salvar.'); }
    finally { setSalvando(false); }
  }
  return (
    <div className={`p-3 rounded-xl border bg-[var(--c-superficie)] space-y-2 ${pedido ? 'border-green-500/30' : 'border-indigo-500/30'}`}>
      <CabecalhoCard item={item} />
      <div className="flex flex-wrap gap-2 text-[11px] text-[var(--c-suave)]">
        {item.frete_maritimo && <span className="flex items-center gap-1"><Ship size={12} /> Marítimo</span>}
        {item.frete_aereo && <span className="flex items-center gap-1"><Plane size={12} /> Aéreo</span>}
        {item.relatorio_id && <span>Planilha #{item.relatorio_id}</span>}
        {item.comex_em && <span>no Comex desde {formatarData(item.comex_em)}</span>}
      </div>
      {pedido ? (
        <div className="text-[11px] rounded-lg bg-green-500/10 text-green-500 px-2.5 py-1.5">
          <p className="font-semibold">✓ Solicitado ao fornecedor em {formatarData(item.comex_solicitado_em)}{item.comex_por ? ` por ${item.comex_por}` : ''}</p>
          {item.comex_obs && <p className="text-[var(--c-texto)] mt-0.5">{item.comex_obs}</p>}
        </div>
      ) : (
        <p className="text-[11px] font-semibold text-indigo-400">Aguardando o Comex pedir ao fornecedor</p>
      )}
      {podeComex && (
        pedido ? (
          <button onClick={() => marcar(false)} disabled={salvando}
            className="w-full text-[11px] py-1.5 rounded-lg border border-[var(--c-borda)] text-[var(--c-suave)] hover:text-[var(--c-texto)] disabled:opacity-40">
            Desmarcar
          </button>
        ) : (
          <button onClick={() => marcar(true)} disabled={salvando}
            className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold py-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 disabled:opacity-40">
            <Check size={13} /> {salvando ? 'Salvando...' : 'Já solicitado ao fornecedor'}
          </button>
        )
      )}
    </div>
  );
}
