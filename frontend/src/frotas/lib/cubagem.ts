// Conta da Cubagem (Frotas › Cubagem, 10/12/2026).
// Regras combinadas com o Dhiefferton:
//  • aproveitamento do baú: 90% do volume interno;
//  • item com caixa secundária: caixas cheias com a medida/peso da caixa + o resto como unidades soltas;
//  • faltou medida (ou o produto não está no WMS): BLOQUEIA a conta;
//  • pode empilhar; no piso a caixa pode girar (comprimento × largura), a altura não muda.

export const APROVEITAMENTO = 0.9

export interface Medida { comprimentoCm: number | null; larguraCm: number | null; alturaCm: number | null; pesoKg: number | null }
export interface MedidaCaixa extends Medida { unidades: number }
export interface ProdutoMedidas { sku: string; descricao: string | null; unidade: Medida; caixa: MedidaCaixa | null }
export interface ItemCubagem { sku: string; descricao: string | null; quantidade: number }
export interface Bau { comprimentoM: number; larguraM: number; alturaM: number; cargaUtilKg: number }

export interface LinhaCalculada {
  sku: string
  descricao: string | null
  quantidade: number
  caixas: number
  soltas: number
  porCaixa: number | null
  volumeM3: number
  pesoKg: number
  /** Motivo do bloqueio (falta de medida / sem cadastro). */
  falta: string | null
  /** Volume (caixa ou unidade) que não passa no baú. */
  naoPassa: string | null
}

export interface Resultado {
  linhas: LinhaCalculada[]
  bloqueado: boolean
  volumeM3: number
  pesoKg: number
  capacidadeM3: number | null
  pctVolume: number | null
  pctPeso: number | null
  limitante: 'volume' | 'peso' | null
  cabe: boolean | null
  sobraM3: number | null
  sobraKg: number | null
}

const ok = (v: number | null | undefined) => typeof v === 'number' && v > 0
const completa = (m: Medida | null | undefined) => !!m && ok(m.comprimentoCm) && ok(m.larguraCm) && ok(m.alturaCm) && ok(m.pesoKg)
const vol = (m: Medida) => ((m.comprimentoCm as number) * (m.larguraCm as number) * (m.alturaCm as number)) / 1e6

/** O volume passa pela porta/baú? Altura fixa; no piso pode girar. */
function passa(m: Medida, bau: Bau) {
  const [a, b] = [m.comprimentoCm as number, m.larguraCm as number].sort((x, y) => y - x)
  const [ba, bb] = [bau.comprimentoM * 100, bau.larguraM * 100].sort((x, y) => y - x)
  return (m.alturaCm as number) <= bau.alturaM * 100 && a <= ba && b <= bb
}
const fmtMed = (m: Medida) => `${m.comprimentoCm}×${m.larguraCm}×${m.alturaCm} cm`

export function calcularLinha(item: ItemCubagem, p: ProdutoMedidas | undefined, bau: Bau | null): LinhaCalculada {
  const base = { sku: item.sku, descricao: p?.descricao ?? item.descricao, quantidade: item.quantidade }
  if (!p) return { ...base, caixas: 0, soltas: item.quantidade, porCaixa: null, volumeM3: 0, pesoKg: 0, falta: 'Produto não cadastrado no WMS', naoPassa: null }
  const porCaixa = p.caixa && p.caixa.unidades > 1 ? p.caixa.unidades : null
  const caixas = porCaixa ? Math.floor(item.quantidade / porCaixa) : 0
  const soltas = porCaixa ? item.quantidade - caixas * porCaixa : item.quantidade
  const faltas: string[] = []
  if (caixas > 0 && !completa(p.caixa)) faltas.push('medida/peso da caixa secundária')
  if (soltas > 0 && !completa(p.unidade)) faltas.push(porCaixa ? 'medida/peso da unidade (sobram unidades soltas)' : 'medida/peso da unidade')
  if (faltas.length) return { ...base, caixas, soltas, porCaixa, volumeM3: 0, pesoKg: 0, falta: `Falta ${faltas.join(' e ')} no WMS`, naoPassa: null }
  const volumeM3 = (caixas ? caixas * vol(p.caixa as Medida) : 0) + (soltas ? soltas * vol(p.unidade) : 0)
  const pesoKg = (caixas ? caixas * (p.caixa!.pesoKg as number) : 0) + (soltas ? soltas * (p.unidade.pesoKg as number) : 0)
  let naoPassa: string | null = null
  if (bau) {
    if (caixas > 0 && !passa(p.caixa as Medida, bau)) naoPassa = `A caixa (${fmtMed(p.caixa as Medida)}) não cabe no baú`
    else if (soltas > 0 && !passa(p.unidade, bau)) naoPassa = `A unidade (${fmtMed(p.unidade)}) não cabe no baú`
  }
  return { ...base, caixas, soltas, porCaixa, volumeM3, pesoKg, falta: null, naoPassa }
}

export function calcular(itens: ItemCubagem[], medidas: Map<string, ProdutoMedidas>, bau: Bau | null): Resultado {
  const linhas = itens.filter((i) => i.quantidade > 0).map((i) => calcularLinha(i, medidas.get(i.sku), bau))
  const bloqueado = linhas.some((l) => l.falta)
  const volumeM3 = linhas.reduce((a, l) => a + l.volumeM3, 0)
  const pesoKg = linhas.reduce((a, l) => a + l.pesoKg, 0)
  if (bloqueado || !bau || !linhas.length) {
    return { linhas, bloqueado, volumeM3, pesoKg, capacidadeM3: null, pctVolume: null, pctPeso: null, limitante: null, cabe: null, sobraM3: null, sobraKg: null }
  }
  const capacidadeM3 = bau.comprimentoM * bau.larguraM * bau.alturaM * APROVEITAMENTO
  const pctVolume = (volumeM3 / capacidadeM3) * 100
  const pctPeso = (pesoKg / bau.cargaUtilKg) * 100
  const limitante = pctVolume >= pctPeso ? 'volume' : 'peso'
  const cabe = pctVolume <= 100 && pctPeso <= 100 && !linhas.some((l) => l.naoPassa)
  return { linhas, bloqueado, volumeM3, pesoKg, capacidadeM3, pctVolume, pctPeso, limitante, cabe, sobraM3: capacidadeM3 - volumeM3, sobraKg: bau.cargaUtilKg - pesoKg }
}

/** Menor veículo (por volume do baú) que leva a carga inteira. */
export function sugerirVeiculo<T extends { id: string; placa: string; bau: Bau | null }>(
  veiculos: T[], itens: ItemCubagem[], medidas: Map<string, ProdutoMedidas>,
): T | null {
  const candidatos = veiculos
    .filter((v) => v.bau)
    .map((v) => ({ v, r: calcular(itens, medidas, v.bau), cap: v.bau!.comprimentoM * v.bau!.larguraM * v.bau!.alturaM }))
    .filter((x) => x.r.cabe)
    .sort((a, b) => a.cap - b.cap)
  return candidatos[0]?.v ?? null
}

export const fmt = (n: number | null | undefined, casas = 2) =>
  n == null || !isFinite(n) ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
