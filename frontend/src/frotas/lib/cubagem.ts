// Conta da Cubagem (Frotas › Cubagem, 10/12/2026).
// Regras combinadas com o Dhiefferton:
//  • 10/12/2026: cabe / não cabe vem da ARRUMAÇÃO no baú (pilhas por produto, vista de cima), que conta
//    o espaço morto (vãos entre volumes de tamanhos diferentes e topo das pilhas) da carga mista;
//    o volume da carga é só informação;
//  • máquinas sempre em pé: empilhadas na vertical, nunca deitadas (a altura nunca gira);
//  • item com caixa secundária: caixas cheias com a medida/peso da caixa + o resto como unidades soltas;
//  • faltou medida (ou o produto não está no WMS): BLOQUEIA a conta;
//  • pode empilhar; no piso a caixa pode girar (comprimento × largura), a altura não muda.

/** Antigo: aproveitamento fixo do volume (não decide mais o cabe / não cabe). */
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
  limitante: 'espaco' | 'peso' | null
  cabe: boolean | null
  sobraM3: number | null
  sobraKg: number | null
  /** Arrumação: comprimento do baú usado, volume ocupado (com espaço morto) e o espaço morto. */
  comprimentoUsadoM: number | null
  pctComprimento: number | null
  ocupadoM3: number | null
  espacoMortoM3: number | null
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
    return { linhas, bloqueado, volumeM3, pesoKg, capacidadeM3: null, pctVolume: null, pctPeso: null, limitante: null, cabe: null, sobraM3: null, sobraKg: null,
      comprimentoUsadoM: null, pctComprimento: null, ocupadoM3: null, espacoMortoM3: null }
  }
  const capacidadeM3 = bau.comprimentoM * bau.larguraM * bau.alturaM
  const pctVolume = (volumeM3 / capacidadeM3) * 100
  const pctPeso = (pesoKg / bau.cargaUtilKg) * 100
  const arr = arrumar(linhas, medidas, bau)
  const comprimentoUsadoM = arr ? arr.comprimentoUsadoCm / 100 : null
  const pctComprimento = arr ? (arr.comprimentoUsadoCm / arr.comprimentoBauCm) * 100 : null
  const ocupadoM3 = comprimentoUsadoM != null ? Math.min(comprimentoUsadoM, bau.comprimentoM) * bau.larguraM * bau.alturaM : null
  const espacoMortoM3 = ocupadoM3 != null ? Math.max(0, Math.min(comprimentoUsadoM as number, bau.comprimentoM) * bau.larguraM * bau.alturaM - volumeM3) : null
  const limitante = (pctComprimento ?? 0) >= pctPeso ? 'espaco' : 'peso'
  const cabe = !!arr && arr.cabe && pctPeso <= 100 && !linhas.some((l) => l.naoPassa)
  return { linhas, bloqueado, volumeM3, pesoKg, capacidadeM3, pctVolume, pctPeso, limitante, cabe,
    sobraM3: ocupadoM3 != null ? capacidadeM3 - ocupadoM3 : null, sobraKg: bau.cargaUtilKg - pesoKg,
    comprimentoUsadoM, pctComprimento, ocupadoM3, espacoMortoM3 }
}

/** Menor veículo (por volume do baú) que leva a carga inteira (pela arrumação). */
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

// ── Arrumação no baú (vista de cima) — 10/12/2026 ──────────────────────────
// Heurística simples e explicável:
//  1. cada volume (caixa ou unidade) é empilhado em colunas até a altura do baú (pode empilhar);
//  2. as colunas de um mesmo produto formam fileiras atravessando a largura do baú,
//     no sentido (girando no piso) que gasta menos comprimento;
//  3. os produtos vão um atrás do outro, da cabine para a porta, maiores primeiro.
// Cabe se o comprimento usado não passa do comprimento do baú.

export interface GrupoArrumado {
  sku: string
  descricao: string | null
  tipo: 'cx' | 'un'
  volumes: number
  porColuna: number
  colunas: number
  porFileira: number
  fileiras: number
  /** Medidas do volume no piso já giradas: atravessando a largura (cm) e ao longo do baú (cm). */
  larguraCm: number
  profundidadeCm: number
  alturaCm: number
  /** Onde começa, a partir da cabine (cm). */
  inicioCm: number
  cor: number
}
export interface Arrumacao {
  grupos: GrupoArrumado[]
  comprimentoUsadoCm: number
  comprimentoBauCm: number
  larguraBauCm: number
  cabe: boolean
  pctPiso: number
  /** Volumes que não couberam além do fim do baú. */
  volumesFora: number
}

export function arrumar(linhas: LinhaCalculada[], medidas: Map<string, ProdutoMedidas>, bau: Bau): Arrumacao | null {
  const L = bau.comprimentoM * 100, W = bau.larguraM * 100, H = bau.alturaM * 100
  interface Bruto { sku: string; descricao: string | null; tipo: 'cx' | 'un'; volumes: number; alturaCm: number; c: number; l: number }
  const brutos: Bruto[] = []
  for (const ln of linhas) {
    if (ln.falta || ln.naoPassa) return null
    const p = medidas.get(ln.sku)
    if (!p) return null
    if (ln.caixas > 0 && p.caixa) brutos.push({ sku: ln.sku, descricao: ln.descricao, tipo: 'cx', volumes: ln.caixas, alturaCm: p.caixa.alturaCm as number, c: p.caixa.comprimentoCm as number, l: p.caixa.larguraCm as number })
    if (ln.soltas > 0) brutos.push({ sku: ln.sku, descricao: ln.descricao, tipo: 'un', volumes: ln.soltas, alturaCm: p.unidade.alturaCm as number, c: p.unidade.comprimentoCm as number, l: p.unidade.larguraCm as number })
  }
  if (!brutos.length) return null
  // Maiores (área do piso) primeiro
  brutos.sort((a, b) => b.c * b.l - a.c * a.l)
  let cursor = 0
  let fora = 0
  let areaUsada = 0
  const grupos: GrupoArrumado[] = brutos.map((g, i) => {
    const porColuna = Math.max(1, Math.floor(H / g.alturaCm))
    const colunas = Math.ceil(g.volumes / porColuna)
    // Sentido (girando no piso) que gasta menos comprimento do baú
    const opcoes = [{ w: g.c, d: g.l }, { w: g.l, d: g.c }]
      .filter((o) => o.w <= W && o.d <= L)
      .map((o) => ({ ...o, por: Math.floor(W / o.w) }))
      .sort((a, b) => Math.ceil(colunas / a.por) * a.d - Math.ceil(colunas / b.por) * b.d || b.por - a.por)
    const o = opcoes[0] || { w: Math.min(g.c, g.l), d: Math.max(g.c, g.l), por: 1 }
    const porFileira = Math.max(1, o.por)
    const fileiras = Math.ceil(colunas / porFileira)
    const inicioCm = cursor
    cursor += fileiras * o.d
    // Volumes que passaram do fim do baú
    const fileirasDentro = Math.max(0, Math.floor((L - inicioCm) / o.d))
    if (fileiras > fileirasDentro) {
      const colunasDentro = Math.min(colunas, fileirasDentro * porFileira)
      fora += Math.max(0, g.volumes - colunasDentro * porColuna)
    }
    areaUsada += colunas * o.w * o.d
    return { sku: g.sku, descricao: g.descricao, tipo: g.tipo, volumes: g.volumes, alturaCm: g.alturaCm, porColuna, colunas, porFileira, fileiras, larguraCm: o.w, profundidadeCm: o.d, inicioCm, cor: i }
  })
  return { grupos, comprimentoUsadoCm: cursor, comprimentoBauCm: L, larguraBauCm: W, cabe: cursor <= L, pctPiso: (areaUsada / (L * W)) * 100, volumesFora: fora }
}
