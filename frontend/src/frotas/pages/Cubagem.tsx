// Frotas › Cubagem (10/12/2026): informa os produtos (digitando ou puxando de uma nota de
// importação) e calcula se cabem no baú do caminhão, com as medidas do cadastro do WMS
// (unidade e caixa secundária). Conta em lib/cubagem.ts; dados pelo backend do Operações.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Plus, Trash2, FileDown, Save, AlertTriangle, CheckCircle2, XCircle, Ruler, History, Truck } from 'lucide-react'
import api from '../../services/api'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { useToast } from '../components/Toast'
import {
  calcular, sugerirVeiculo, arrumar, fmt,
  type Bau, type Arrumacao, type ItemCubagem, type ProdutoMedidas, type Resultado,
} from '../lib/cubagem'

interface VeiculoCub { id: string; placa: string; modelo: string; tipo: string | null; status: string | null; cubagemTexto: string | null; bau: (Bau & { atualizadoEm?: string; atualizadoPor?: string }) | null }
interface NotaImp { id: number; numero: string; data: string | null; fornecedor: string | null }
interface SimResumo { id: number; criado_em: string; criado_por: string | null; veiculo_placa: string | null; titulo: string | null; origem: string; nota_numero: string | null; resultado: Partial<Resultado> | null; itens?: ItemCubagem[] }

const msgErro = (e: unknown) => (e as { response?: { data?: { erro?: string } } })?.response?.data?.erro || (e as Error)?.message || 'Erro'
const inp = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-900 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-brand-400'
const btn2 = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-800 px-3 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-navy-950 disabled:opacity-50'
const btn1 = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50'

export function Cubagem() {
  const { show } = useToast()
  const [veiculos, setVeiculos] = useState<VeiculoCub[]>([])
  const [podeEditar, setPodeEditar] = useState(false)
  const [veiculoId, setVeiculoId] = useState('')
  const [editandoBau, setEditandoBau] = useState(false)
  const [origem, setOrigem] = useState<'manual' | 'nota'>('manual')
  const [itens, setItens] = useState<ItemCubagem[]>([])
  const [medidas, setMedidas] = useState<Map<string, ProdutoMedidas>>(new Map())
  const [carregandoMedidas, setCarregandoMedidas] = useState(false)
  const [notaNumero, setNotaNumero] = useState<string | null>(null)
  const [semCodigo, setSemCodigo] = useState<string[]>([])
  const [historico, setHistorico] = useState<SimResumo[]>([])
  const [salvando, setSalvando] = useState(false)

  async function carregarVeiculos() {
    try {
      const { data } = await api.get('/frotas/cubagem/veiculos')
      setVeiculos(data.veiculos || [])
      setPodeEditar(!!data.podeEditar)
      setVeiculoId((atual) => atual || data.veiculos?.find((v: VeiculoCub) => v.bau)?.id || data.veiculos?.[0]?.id || '')
    } catch (e) { show(msgErro(e), 'error') }
  }
  async function carregarHistorico() {
    try { const { data } = await api.get('/frotas/cubagem/simulacoes'); setHistorico(data || []) } catch { /* lista opcional */ }
  }
  useEffect(() => { carregarVeiculos(); carregarHistorico() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Medidas em lote sempre que entra SKU novo (uma chamada para todos os que faltam)
  const skus = useMemo(() => [...new Set(itens.map((i) => i.sku))], [itens])
  useEffect(() => {
    const faltam = skus.filter((s) => !medidas.has(s))
    if (!faltam.length) return
    let vivo = true
    setCarregandoMedidas(true)
    api.post('/frotas/cubagem/medidas', { skus: faltam })
      .then(({ data }) => {
        if (!vivo) return
        setMedidas((m) => {
          const n = new Map(m)
          for (const p of data as ProdutoMedidas[]) n.set(p.sku, p)
          // SKU sem cadastro no WMS fica marcado para não buscar de novo
          for (const s of faltam) if (!n.has(s)) n.set(s, undefined as unknown as ProdutoMedidas)
          return n
        })
      })
      .catch((e) => show(msgErro(e), 'error'))
      .finally(() => vivo && setCarregandoMedidas(false))
    return () => { vivo = false }
  }, [skus]) // eslint-disable-line react-hooks/exhaustive-deps

  const veiculo = veiculos.find((v) => v.id === veiculoId) || null
  const medidasValidas = useMemo(() => new Map([...medidas].filter(([, p]) => !!p)), [medidas])
  const resultado = useMemo(() => calcular(itens, medidasValidas, veiculo?.bau || null), [itens, medidasValidas, veiculo])
  const pendentesMedida = skus.some((s) => !medidas.has(s))
  const sugestao = useMemo(
    () => (!resultado.bloqueado && itens.length && !pendentesMedida ? sugerirVeiculo(veiculos, itens, medidasValidas) : null),
    [resultado.bloqueado, itens, veiculos, medidasValidas, pendentesMedida],
  )

  function adicionar(p: ProdutoMedidas, qtd: number) {
    setMedidas((m) => new Map(m).set(p.sku, p))
    setItens((lista) => {
      const i = lista.findIndex((x) => x.sku === p.sku)
      if (i >= 0) return lista.map((x, k) => (k === i ? { ...x, quantidade: x.quantidade + qtd } : x))
      return [...lista, { sku: p.sku, descricao: p.descricao, quantidade: qtd }]
    })
  }
  function limpar() { setItens([]); setNotaNumero(null); setSemCodigo([]) }

  async function salvar() {
    if (!itens.length) return
    setSalvando(true)
    try {
      await api.post('/frotas/cubagem/simulacoes', {
        veiculoId: veiculo?.id, veiculoPlaca: veiculo?.placa, origem, notaNumero,
        titulo: notaNumero ? `NF ${notaNumero}` : `${itens.length} produto(s)`,
        itens: itens.filter((i) => i.quantidade > 0), resultado: { ...resultado, linhas: undefined },
      })
      show('Simulação salva')
      carregarHistorico()
    } catch (e) { show(msgErro(e), 'error') } finally { setSalvando(false) }
  }

  async function excluirSimulacao(h: SimResumo) {
    if (!window.confirm(`Excluir a simulação "${h.titulo || `#${h.id}`}" de ${new Date(h.criado_em).toLocaleDateString('pt-BR')}? Não dá para desfazer.`)) return
    try { await api.delete(`/frotas/cubagem/simulacoes/${h.id}`); show('Simulação excluída'); carregarHistorico() }
    catch (e) { show(msgErro(e), 'error') }
  }
  async function abrirSimulacao(id: number) {
    try {
      const { data } = await api.get(`/frotas/cubagem/simulacoes/${id}`)
      setItens(data.itens || [])
      setOrigem(data.origem === 'nota' ? 'nota' : 'manual')
      setNotaNumero(data.nota_numero || null)
      if (data.veiculo_id && veiculos.some((v) => v.id === data.veiculo_id)) setVeiculoId(data.veiculo_id)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) { show(msgErro(e), 'error') }
  }

  return (
    <div>
      <PageHeader title="Cubagem da carga" subtitle="Informe os produtos e veja se cabem no baú. Usa as medidas do cadastro do WMS e a arrumação real (pilhas em pé, com o espaço morto da carga mista)." />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4 min-w-0">
          <Card className="p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Veículo</span>
                <select className={inp} value={veiculoId} onChange={(e) => { setVeiculoId(e.target.value); setEditandoBau(false) }}>
                  {veiculos.map((v) => <option key={v.id} value={v.id}>{v.placa} · {v.modelo}{v.bau ? '' : ' (sem medidas do baú)'}</option>)}
                </select>
              </label>
              <div className="block text-sm">
                <span className="mb-1 block font-medium text-slate-600 dark:text-slate-300">Produtos</span>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-navy-900 p-1">
                  {([['manual', 'Digitar produtos'], ['nota', 'Nota de importação']] as const).map(([k, t]) => (
                    <button key={k} onClick={() => setOrigem(k)}
                      className={`rounded-lg px-2 py-1.5 text-xs font-semibold ${origem === k ? 'bg-white dark:bg-navy-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'}`}>{t}</button>
                  ))}
                </div>
              </div>
            </div>
            <BauDoVeiculo veiculo={veiculo} podeEditar={podeEditar} editando={editandoBau} setEditando={setEditandoBau} aoSalvar={carregarVeiculos} />
          </Card>

          <Card className="p-4 sm:p-5">
            {origem === 'manual'
              ? <BuscaProduto aoAdicionar={adicionar} />
              : <PuxarNota aoPuxar={(lista, numero, sc) => { setItens(lista); setNotaNumero(numero); setSemCodigo(sc) }} />}

            {notaNumero && <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Itens puxados da NF de importação <b>{notaNumero}</b>. Dá para mudar as quantidades.</p>}
            {semCodigo.length > 0 && (
              <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">{semCodigo.length} item(ns) da nota sem código de produto ficaram de fora: {semCodigo.slice(0, 5).join(', ')}{semCodigo.length > 5 ? '…' : ''}</p>
            )}

            <TabelaItens resultado={resultado} medidas={medidas} carregando={carregandoMedidas}
              aoMudarQtd={(sku, q) => setItens((l) => l.map((x) => (x.sku === sku ? { ...x, quantidade: q } : x)))}
              aoRemover={(sku) => setItens((l) => l.filter((x) => x.sku !== sku))} />

            {itens.length > 0 && (
              <div className="mt-3 flex justify-end"><button className={btn2} onClick={limpar}><Trash2 size={14} /> Limpar lista</button></div>
            )}
          </Card>
        </div>

        <div className="space-y-4 min-w-0">
          <PainelResultado resultado={resultado} veiculo={veiculo} itens={itens.length} pendente={pendentesMedida}
            sugestao={sugestao && sugestao.id !== veiculo?.id ? sugestao : null} aoUsarSugestao={(id) => setVeiculoId(id)} />
          {veiculo?.bau && !resultado.bloqueado && !pendentesMedida && itens.length > 0 && (
            <VistaDeCima arrumacao={arrumar(resultado.linhas, medidasValidas, veiculo.bau)} />
          )}
          <div className="flex flex-wrap gap-2">
            {podeEditar && <button className={btn1} disabled={!itens.length || salvando || resultado.bloqueado} onClick={salvar}><Save size={15} /> {salvando ? 'Salvando…' : 'Salvar simulação'}</button>}
            <button className={btn2} disabled={!itens.length || resultado.bloqueado} onClick={() => imprimir(resultado, veiculo, notaNumero, veiculo?.bau ? arrumar(resultado.linhas, medidasValidas, veiculo.bau) : null)}><FileDown size={15} /> Gerar PDF</button>
          </div>
          <Card className="p-4">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200"><History size={15} /> Simulações salvas</p>
            {!historico.length && <p className="text-xs text-slate-500">Nenhuma ainda.</p>}
            <div className="max-h-96 space-y-1.5 overflow-y-auto">
              {historico.map((h) => (
                <div key={h.id} role="button" tabIndex={0} onClick={() => abrirSimulacao(h.id)} onKeyDown={(e) => { if (e.key === 'Enter') abrirSimulacao(h.id) }}
                  className="group relative block w-full cursor-pointer rounded-lg border border-slate-100 dark:border-slate-700/60 px-2.5 py-2 pr-9 text-left text-xs hover:bg-slate-100 dark:hover:bg-navy-900">
                  {podeEditar && (
                    <button onClick={(e) => { e.stopPropagation(); excluirSimulacao(h) }} aria-label="Excluir simulação" title="Excluir simulação"
                      className="absolute right-1.5 top-1.5 rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"><Trash2 size={14} /></button>
                  )}
                  <span className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-semibold text-slate-700 dark:text-slate-200">{h.titulo || `#${h.id}`} · {h.veiculo_placa || 'sem veículo'}</span>
                    <span className="shrink-0 text-slate-400">{new Date(h.criado_em).toLocaleDateString('pt-BR')}{h.criado_por ? ` · ${h.criado_por.split(' ')[0]}` : ''}</span>
                  </span>
                  {(h.itens || []).slice(0, 8).map((i) => (
                    <span key={i.sku} className="mt-0.5 flex gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="shrink-0 font-mono text-brand-600">{i.sku}</span>
                      <span className="min-w-0 flex-1 truncate">{i.descricao || '—'}</span>
                      <span className="shrink-0 font-semibold">{i.quantidade} un</span>
                    </span>
                  ))}
                  {(h.itens?.length || 0) > 8 && <span className="mt-0.5 block text-[11px] text-slate-400">+ {h.itens!.length - 8} produto(s)</span>}
                  {h.resultado?.volumeM3 != null && (
                    <span className="mt-1 block text-[11px] text-slate-500">{fmt(h.resultado.volumeM3)} m³ · {fmt(h.resultado.pesoKg, 0)} kg{h.resultado.cabe != null ? ` · ${h.resultado.cabe ? 'cabe' : 'não cabe'}` : ''}</span>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function BauDoVeiculo({ veiculo, podeEditar, editando, setEditando, aoSalvar }: {
  veiculo: VeiculoCub | null; podeEditar: boolean; editando: boolean; setEditando: (v: boolean) => void; aoSalvar: () => void
}) {
  const { show } = useToast()
  const [f, setF] = useState({ comprimentoM: '', larguraM: '', alturaM: '', cargaUtilKg: '' })
  const [salvando, setSalvando] = useState(false)
  useEffect(() => {
    const b = veiculo?.bau
    setF({ comprimentoM: b ? String(b.comprimentoM) : '', larguraM: b ? String(b.larguraM) : '', alturaM: b ? String(b.alturaM) : '', cargaUtilKg: b ? String(b.cargaUtilKg) : '' })
  }, [veiculo?.id, editando]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!veiculo) return <p className="mt-3 text-xs text-slate-500">Nenhum veículo cadastrado no Frotas.</p>
  const num = (s: string) => Number(String(s).replace(',', '.'))
  async function salvar() {
    setSalvando(true)
    try {
      await api.put(`/frotas/cubagem/veiculos/${encodeURIComponent(veiculo!.id)}/bau`, {
        comprimentoM: num(f.comprimentoM), larguraM: num(f.larguraM), alturaM: num(f.alturaM), cargaUtilKg: num(f.cargaUtilKg),
      })
      show('Medidas do baú salvas')
      setEditando(false)
      aoSalvar()
    } catch (e) { show(msgErro(e), 'error') } finally { setSalvando(false) }
  }
  if (editando) {
    return (
      <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
        <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Medidas INTERNAS do baú do {veiculo.placa}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([['comprimentoM', 'Comprimento (m)'], ['larguraM', 'Largura (m)'], ['alturaM', 'Altura (m)'], ['cargaUtilKg', 'Carga útil (kg)']] as const).map(([k, t]) => (
            <label key={k} className="text-xs text-slate-500">{t}
              <input inputMode="decimal" className={`${inp} mt-1`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <button className={btn2} onClick={() => setEditando(false)}>Cancelar</button>
          <button className={btn1} disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar baú'}</button>
        </div>
      </div>
    )
  }
  const b = veiculo.bau
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
      {b ? (
        <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><Truck size={14} />
          Baú {fmt(b.comprimentoM)} × {fmt(b.larguraM)} × {fmt(b.alturaM)} m · {fmt(b.comprimentoM * b.larguraM * b.alturaM)} m³ · carga útil {fmt(b.cargaUtilKg, 0)} kg
        </span>
      ) : (
        <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400"><AlertTriangle size={14} />
          Este veículo ainda não tem as medidas do baú{veiculo.cubagemTexto ? ` (cadastro antigo: "${veiculo.cubagemTexto}")` : ''}.
        </span>
      )}
      {podeEditar && <button className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline" onClick={() => setEditando(true)}><Ruler size={13} /> {b ? 'Editar baú' : 'Cadastrar baú'}</button>}
    </div>
  )
}

function BuscaProduto({ aoAdicionar }: { aoAdicionar: (p: ProdutoMedidas, qtd: number) => void }) {
  const [q, setQ] = useState('')
  const [qtd, setQtd] = useState('1')
  const [res, setRes] = useState<ProdutoMedidas[] | null>(null)
  const [escolhido, setEscolhido] = useState<ProdutoMedidas | null>(null)
  const timer = useRef<number>()
  useEffect(() => {
    window.clearTimeout(timer.current)
    if (escolhido || q.trim().length < 2) { setRes(null); return }
    timer.current = window.setTimeout(() => {
      api.get('/frotas/cubagem/produtos', { params: { q: q.trim() } }).then(({ data }) => setRes(data)).catch(() => setRes([]))
    }, 300)
  }, [q, escolhido])
  function confirmar() {
    const n = Math.floor(Number(qtd))
    if (!escolhido || !(n > 0)) return
    aoAdicionar(escolhido, n)
    setEscolhido(null); setQ(''); setQtd('1')
  }
  return (
    <div className="relative">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${inp} pl-9`} placeholder="Código ou descrição do produto (WMS)" value={escolhido ? `${escolhido.sku} · ${escolhido.descricao || ''}` : q}
            onChange={(e) => { setEscolhido(null); setQ(e.target.value) }} />
        </div>
        <input className={`${inp} sm:w-24`} inputMode="numeric" value={qtd} onChange={(e) => setQtd(e.target.value)} aria-label="Quantidade"
          onKeyDown={(e) => { if (e.key === 'Enter') confirmar() }} />
        <button className={btn1} disabled={!escolhido} onClick={confirmar}><Plus size={15} /> Adicionar</button>
      </div>
      {res && !escolhido && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-navy-800 p-1 shadow-popover">
          {!res.length && <p className="px-3 py-2 text-xs text-slate-500">Nenhum produto encontrado no WMS.</p>}
          {res.map((p) => (
            <button key={p.sku} onClick={() => { setEscolhido(p); setRes(null) }} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-navy-900">
              <span className="font-mono text-xs text-brand-600">{p.sku}</span> <span className="text-slate-700 dark:text-slate-200">{p.descricao}</span>
              {p.caixa && <span className="ml-1 text-[11px] text-slate-400">· {p.caixa.unidades} un/caixa</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function PuxarNota({ aoPuxar }: { aoPuxar: (itens: ItemCubagem[], numero: string, semCodigo: string[]) => void }) {
  const { show } = useToast()
  const [notas, setNotas] = useState<NotaImp[] | null>(null)
  const [sel, setSel] = useState('')
  const [puxando, setPuxando] = useState(false)
  useEffect(() => {
    api.get('/frotas/cubagem/notas').then(({ data }) => { setNotas(data); setSel(data?.[0] ? String(data[0].id) : '') })
      .catch((e) => { setNotas([]); show(msgErro(e), 'error') })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  async function puxar() {
    const n = notas?.find((x) => String(x.id) === sel)
    if (!n) return
    setPuxando(true)
    try {
      const { data } = await api.get(`/frotas/cubagem/notas/${n.id}/itens`)
      aoPuxar((data.itens || []).map((i: ItemCubagem) => ({ sku: i.sku, descricao: i.descricao, quantidade: Math.round(Number(i.quantidade) || 0) })), n.numero, data.semCodigo || [])
    } catch (e) { show(msgErro(e), 'error') } finally { setPuxando(false) }
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <select className={`${inp} flex-1`} value={sel} onChange={(e) => setSel(e.target.value)} disabled={!notas}>
        {!notas && <option>Buscando notas no Zen…</option>}
        {notas?.map((n) => (
          <option key={n.id} value={n.id}>NF {n.numero} · {n.fornecedor || 'fornecedor?'}{n.data ? ` · ${new Date(n.data).toLocaleDateString('pt-BR')}` : ''}</option>
        ))}
      </select>
      <button className={btn1} disabled={!sel || puxando} onClick={puxar}>{puxando ? 'Puxando…' : 'Puxar itens da nota'}</button>
    </div>
  )
}

function TabelaItens({ resultado, medidas, carregando, aoMudarQtd, aoRemover }: {
  resultado: Resultado; medidas: Map<string, ProdutoMedidas>; carregando: boolean
  aoMudarQtd: (sku: string, q: number) => void; aoRemover: (sku: string) => void
}) {
  if (!resultado.linhas.length) return <p className="mt-4 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 py-8 text-center text-sm text-slate-500">Nenhum produto ainda.</p>
  const faltas = resultado.linhas.filter((l) => l.falta)
  return (
    <div className="mt-4">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead><tr className="text-left text-xs text-slate-500">
            <th className="py-2 pr-2 font-medium">Produto</th><th className="px-2 font-medium">Qtd</th><th className="px-2 font-medium">Embalagem</th>
            <th className="px-2 text-right font-medium">Peso</th><th className="px-2 text-right font-medium">m³</th><th />
          </tr></thead>
          <tbody>
            {resultado.linhas.map((l) => {
              const p = medidas.get(l.sku)
              const aguardando = !medidas.has(l.sku)
              return (
                <tr key={l.sku} className="border-t border-slate-100 dark:border-slate-700/60 align-top">
                  <td className="py-2 pr-2">
                    <span className="font-mono text-xs text-brand-600">{l.sku}</span>
                    <span className="block text-xs text-slate-600 dark:text-slate-300">{l.descricao || '—'}</span>
                    {l.falta && <span className="mt-0.5 flex items-center gap-1 text-[11px] text-red-600 dark:text-red-400"><AlertTriangle size={11} /> {l.falta}</span>}
                    {l.naoPassa && <span className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400"><AlertTriangle size={11} /> {l.naoPassa}</span>}
                  </td>
                  <td className="px-2 py-2"><input className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-sm" inputMode="numeric" value={l.quantidade}
                    onChange={(e) => aoMudarQtd(l.sku, Math.max(0, Math.floor(Number(e.target.value) || 0)))} /></td>
                  <td className="px-2 py-2 text-xs text-slate-600 dark:text-slate-300">
                    {aguardando ? (carregando ? 'lendo medidas…' : '—') : l.porCaixa ? `${l.caixas} cx${l.soltas ? ` + ${l.soltas} un` : ''}` : `${l.soltas} un`}
                    {p?.caixa && <span className="block text-[11px] text-slate-400">{p.caixa.unidades} un/caixa</span>}
                  </td>
                  <td className="px-2 py-2 text-right text-xs">{l.falta ? '—' : `${fmt(l.pesoKg, 1)} kg`}</td>
                  <td className="px-2 py-2 text-right text-xs">{l.falta ? '—' : fmt(l.volumeM3, 3)}</td>
                  <td className="py-2 pl-1"><button onClick={() => aoRemover(l.sku)} aria-label="Tirar da lista" className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"><Trash2 size={14} /></button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {faltas.length > 0 && (
        <div className="mt-3 rounded-xl border border-red-300/60 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          Cálculo bloqueado: {faltas.length} produto(s) sem medida completa no WMS. Complete no cadastro do produto (dimensões e peso; se tiver caixa, a caixa secundária)
          {' '}e volte aqui. <Link to="/wms/produtos" className="font-semibold underline">Abrir Produtos do WMS</Link>
        </div>
      )}
    </div>
  )
}

function Barra({ pct }: { pct: number | null }) {
  const v = pct == null ? 0 : Math.min(pct, 100)
  const cor = pct == null ? 'bg-slate-300' : pct > 100 ? 'bg-red-500' : pct > 85 ? 'bg-amber-500' : 'bg-emerald-500'
  return <div className="mt-1.5 h-2 rounded-full bg-slate-200 dark:bg-navy-900"><div className={`h-2 rounded-full ${cor}`} style={{ width: `${v}%` }} /></div>
}

function PainelResultado({ resultado: r, veiculo, itens, pendente, sugestao, aoUsarSugestao }: {
  resultado: Resultado; veiculo: VeiculoCub | null; itens: number; pendente: boolean; sugestao: VeiculoCub | null; aoUsarSugestao: (id: string) => void
}) {
  let aviso: JSX.Element
  if (!itens) aviso = <p className="text-sm text-slate-500">Adicione produtos para calcular.</p>
  else if (pendente) aviso = <p className="text-sm text-slate-500">Lendo as medidas no WMS…</p>
  else if (r.bloqueado) aviso = <p className="flex items-center gap-1.5 text-sm font-semibold text-red-600 dark:text-red-400"><XCircle size={16} /> Cálculo bloqueado: falta medida no WMS.</p>
  else if (!veiculo?.bau) aviso = <p className="flex items-center gap-1.5 text-sm text-amber-600 dark:text-amber-400"><AlertTriangle size={16} /> Cadastre as medidas do baú deste veículo.</p>
  else if (r.cabe) aviso = <p className="flex items-center gap-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400"><CheckCircle2 size={16} /> Cabe. Quem limita é o {r.limitante === 'peso' ? 'peso' : 'espaço'} ({fmt(r.limitante === 'peso' ? r.pctPeso : r.pctComprimento, 0)}%). Sobram {fmt(r.sobraM3)} m³ livres no fundo do baú e {fmt(r.sobraKg, 0)} kg.</p>
  else aviso = <p className="flex items-center gap-1.5 text-sm font-semibold text-red-600 dark:text-red-400"><XCircle size={16} /> Não cabe{r.linhas.some((l) => l.naoPassa) ? ': tem volume maior que o baú' : (r.pctPeso ?? 0) > 100 ? ': passou da carga útil' : ': a arrumação passa do comprimento do baú'}.</p>
  const mostrarNumeros = itens > 0 && !pendente && !r.bloqueado
  return (
    <Card className="p-4 sm:p-5">
      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">{veiculo ? `${veiculo.placa} · ${veiculo.modelo}` : 'Sem veículo'}{r.capacidadeM3 != null && ` · baú de ${fmt(r.capacidadeM3)} m³`}</p>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-50 dark:bg-navy-900 p-3">
          <p className="text-xs text-slate-500">Espaço no baú (arrumação)</p>
          <p className="text-xl font-bold text-slate-900 dark:text-white">{mostrarNumeros && r.comprimentoUsadoM != null ? `${fmt(r.comprimentoUsadoM)} m` : '—'}</p>
          <Barra pct={mostrarNumeros ? r.pctComprimento : null} />
          <p className="mt-1 text-[11px] text-slate-500">{mostrarNumeros && r.pctComprimento != null ? `${fmt(r.pctComprimento, 0)}% do comprimento` : ' '}</p>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-navy-900 p-3">
          <p className="text-xs text-slate-500">Peso</p>
          <p className="text-xl font-bold text-slate-900 dark:text-white">{mostrarNumeros ? `${fmt(r.pesoKg, 0)} kg` : '—'}</p>
          <Barra pct={mostrarNumeros ? r.pctPeso : null} />
          <p className="mt-1 text-[11px] text-slate-500">{mostrarNumeros && r.pctPeso != null ? `${fmt(r.pctPeso, 0)}% da carga útil` : ' '}</p>
        </div>
      </div>
      {mostrarNumeros && r.ocupadoM3 != null && (
        <p className="mt-2 text-[11px] text-slate-500">Carga {fmt(r.volumeM3)} m³ + espaço morto {fmt(r.espacoMortoM3)} m³ = {fmt(r.ocupadoM3)} m³ ocupados de {fmt(r.capacidadeM3)} m³</p>
      )}
      <div className="mt-3">{aviso}</div>
      {sugestao && (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Menor veículo da frota que leva tudo: <b>{sugestao.placa}</b> ({sugestao.modelo}).{' '}
          <button className="font-semibold text-brand-600 hover:underline" onClick={() => aoUsarSugestao(sugestao.id)}>Usar este</button></p>
      )}
    </Card>
  )
}

// PDF: abre uma página simples e chama a impressão do navegador ("Salvar como PDF")
function imprimir(r: Resultado, v: VeiculoCub | null, nota: string | null, arr: Arrumacao | null) {
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
  const linhas = r.linhas.map((l) => `<tr><td>${esc(l.sku)}</td><td>${esc(l.descricao)}</td><td class="n">${l.quantidade}</td><td>${l.porCaixa ? `${l.caixas} cx${l.soltas ? ` + ${l.soltas} un` : ''}` : `${l.soltas} un`}</td><td class="n">${fmt(l.pesoKg, 1)}</td><td class="n">${fmt(l.volumeM3, 3)}</td></tr>`).join('')
  const b = v?.bau
  const w = window.open('', '_blank')
  if (!w) return
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cubagem${nota ? ` NF ${esc(nota)}` : ''}</title>
<style>body{font-family:Arial,sans-serif;color:#0f172a;margin:24px}h1{font-size:18px;margin:0 0 4px}p{margin:2px 0;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:12px;font-size:11px}th,td{border-bottom:1px solid #e2e8f0;padding:5px 4px;text-align:left}.n{text-align:right}.res{margin-top:12px;font-size:13px;font-weight:bold}</style></head><body>
<h1>Cubagem da carga — Boxer Soldas</h1>
<p>${new Date().toLocaleString('pt-BR')}${nota ? ` · NF de importação ${esc(nota)}` : ''}</p>
<p>Veículo: ${esc(v?.placa)} · ${esc(v?.modelo)}${b ? ` · baú ${fmt(b.comprimentoM)} × ${fmt(b.larguraM)} × ${fmt(b.alturaM)} m · carga útil ${fmt(b.cargaUtilKg, 0)} kg` : ''}</p>
<table><thead><tr><th>Código</th><th>Descrição</th><th class="n">Qtd</th><th>Embalagem</th><th class="n">Peso (kg)</th><th class="n">m³</th></tr></thead><tbody>${linhas}</tbody></table>
<p class="res">Espaço: ${fmt(r.comprimentoUsadoM)} m de ${fmt(b?.comprimentoM)} m do baú (${fmt(r.pctComprimento, 0)}%) · carga ${fmt(r.volumeM3)} m³ + espaço morto ${fmt(r.espacoMortoM3)} m³ · ${fmt(r.pesoKg, 0)} kg (${fmt(r.pctPeso, 0)}% da carga útil)</p>
<p class="res">${r.cabe ? 'CABE' : 'NÃO CABE'}</p>
${arr ? `<p>Arrumação aproximada (pilhas por produto, da cabine para a porta): usa ${fmt(arr.comprimentoUsadoCm / 100)} m de ${fmt(arr.comprimentoBauCm / 100)} m do baú · ${fmt(arr.pctPiso, 0)}% do piso${arr.cabe ? '' : ' · NÃO CABE nesta arrumação'}</p>` : ''}
<script>window.onload=function(){window.print()}<\/script></body></html>`)
  w.document.close()
}

const CORES = ['#2563eb', '#0d9488', '#d97706', '#9333ea', '#dc2626', '#0891b2', '#65a30d', '#db2777']

// Vista de cima do baú (10/12/2026): cabine à esquerda, porta à direita; cada retângulo é uma
// coluna de volumes empilhados do mesmo produto.
export function VistaDeCima({ arrumacao: a }: { arrumacao: Arrumacao | null }) {
  if (!a) {
    return (
      <Card className="p-4"><p className="text-xs text-slate-500">A vista de cima aparece quando todos os volumes passam no baú.</p></Card>
    )
  }
  const L = a.comprimentoBauCm, W = a.larguraBauCm
  const fimDesenho = Math.max(L, a.comprimentoUsadoCm)
  const rects: JSX.Element[] = []
  let total = 0
  for (const g of a.grupos) {
    for (let k = 0; k < g.colunas && total < 800; k++, total++) {
      const fil = Math.floor(k / g.porFileira), pos = k % g.porFileira
      const x = g.inicioCm + fil * g.profundidadeCm, y = pos * g.larguraCm
      const fora = x + g.profundidadeCm > L
      rects.push(<rect key={`${g.sku}-${g.tipo}-${k}`} x={x + 0.8} y={y + 0.8} width={Math.max(g.profundidadeCm - 1.6, 0.5)} height={Math.max(g.larguraCm - 1.6, 0.5)}
        rx={1.5} fill={CORES[g.cor % CORES.length]} fillOpacity={fora ? 0.25 : 0.75} stroke={fora ? '#dc2626' : 'none'} strokeWidth={fora ? 1.5 : 0} />)
    }
  }
  return (
    <Card className="p-4">
      <p className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">Vista de cima do baú</p>
      <svg viewBox={`-2 -14 ${fimDesenho + 4} ${W + 30}`} className="w-full" role="img" aria-label="Arrumação dos volumes no piso do baú">
        <text x={0} y={-4} fontSize={9} fill="currentColor" className="text-slate-400">Cabine</text>
        <text x={L} y={-4} fontSize={9} textAnchor="end" fill="currentColor" className="text-slate-400">Porta</text>
        <rect x={0} y={0} width={L} height={W} rx={3} fill="none" stroke="currentColor" strokeWidth={1.5} className="text-slate-400" />
        {rects}
        {a.comprimentoUsadoCm > L && <line x1={L} y1={-6} x2={L} y2={W + 6} stroke="#dc2626" strokeWidth={2} strokeDasharray="5 4" />}
        <text x={0} y={W + 13} fontSize={9} fill="currentColor" className="text-slate-500">
          {`Usa ${fmt(a.comprimentoUsadoCm / 100)} m de ${fmt(L / 100)} m de comprimento · ${fmt(a.pctPiso, 0)}% do piso`}
        </text>
      </svg>
      {!a.cabe && <p className="mt-1 text-xs font-semibold text-red-600 dark:text-red-400">Nesta arrumação passa {fmt((a.comprimentoUsadoCm - L) / 100)} m do baú ({a.volumesFora} volume(s) de fora).</p>}
      <div className="mt-2 space-y-1">
        {a.grupos.map((g) => (
          <p key={`${g.sku}-${g.tipo}`} className="flex items-start gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: CORES[g.cor % CORES.length] }} />
            <span><b className="font-mono">{g.sku}</b> {g.tipo === 'cx' ? 'caixas' : 'unidades'}: {g.volumes} em {g.colunas} pilha(s) de até {g.porColuna}
              {' '}· {g.porFileira} por fileira, {g.fileiras} fileira(s) · {fmt(g.larguraCm, 0)}×{fmt(g.profundidadeCm, 0)}×{fmt(g.alturaCm, 0)} cm</span>
          </p>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Arrumação: cada produto empilhado em pé até a altura do baú (máquina nunca deitada), um produto atrás do outro, da cabine para a porta. É ela que decide se cabe.</p>
    </Card>
  )
}
