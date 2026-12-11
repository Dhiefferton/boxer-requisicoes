// ============================================================
// controllers/laudoGarantiaController.js — Laudo técnico da Garantia (fase "Em Manutenção")
// ============================================================
// O laudo segue o modelo oficial (LAUDO TÉCNICO OFICIAL, Excel): cabeçalho Tekweld/Boxer,
// dados do cliente, dados do equipamento, análise técnica e responsável técnico (Rafael Cavalheri).
//  • Análise técnica: o texto padrão da "Causa identificada" (colunas "Defeito constatado" e
//    "Causas do defeito" da database) — ou o que o colaborador escreveu nos campos do card.
//  • Estado físico: campo de seleção única do card (Bom / Regular / Ruim).
//  • Nº de série: o "Número de Série do Equipamento" digitado no card.
//  • Nº de serviço: o número do card da Garantia.
// Cada geração vira uma versão guardada (PDF + dados). O card só sai de "Em Manutenção" com um
// laudo gerado depois da última mudança dos dados que vão nele.
// ============================================================
import crypto from 'crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { query } from '../config/db.js';
import { lerConfigCif, idCampoCif, invalidarConfigCif } from './logisticaCifController.js';
import { registrarMovLoj } from './lojinhaController.js';
import { LOGO_PNG, ASSINATURA_PNG } from '../data/laudoImagens.js';
import TEXTOS_LAUDOS from '../data/laudoCausas.js';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const COLUNA_PADRAO = 'col_mw0zir4c_2'; // "Em Manutenção"
const BASE_CAUSAS_PADRAO = 20;           // database "Causa identificada"
const COL_DEFEITO = 'cdefeito';
const COL_CAUSAS = 'ccausas';
const RESPONSAVEL = { nome: 'Rafael Cavalheri', sac: '+55 19 99646-0708', fixo: '+55 19 3469-1876' };
export const ROTULO_ESTADO = 'Estado físico do equipamento';
export const ROTULO_DEFEITO = 'Defeito constatado (laudo)';
export const ROTULO_CAUSAS = 'Causas do defeito (laudo)';

function legivel(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(legivel).filter(Boolean).join(', ');
  if (typeof v === 'object') return String(v.descricao ?? v.titulo ?? v.nome ?? v.title ?? '').trim();
  const t = String(v).trim();
  if (/^[\[{]/.test(t)) { try { return legivel(JSON.parse(t)); } catch { /* texto */ } }
  return t;
}

// ── Estrutura: tabela das versões, campos novos do card e textos da database ──
let estrutura = null;
export function garantirLaudo() {
  if (!estrutura) {
    estrutura = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS cif_laudos (
          id          SERIAL PRIMARY KEY,
          pedido_id   INTEGER NOT NULL,
          versao      INTEGER NOT NULL,
          hash        VARCHAR(64) NOT NULL,
          dados       JSONB NOT NULL,
          pdf         BYTEA NOT NULL,
          criado_por_id   INTEGER,
          criado_por_nome VARCHAR(120),
          criado_em   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (pedido_id, versao)
        );
        CREATE INDEX IF NOT EXISTS idx_cif_laudos_pedido ON cif_laudos (pedido_id);
        CREATE TABLE IF NOT EXISTS cif_laudo_config (
          chave VARCHAR(60) PRIMARY KEY,
          valor JSONB,
          atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );`);
      // Campos novos na fase "Em Manutenção" (uma vez só: se alguém tirar no Configurar, não volta)
      const feito = (await query(`SELECT 1 FROM cif_laudo_config WHERE chave = 'campos_v1'`)).rows[0];
      if (!feito) {
        const cfg = await lerConfigCif();
        const coluna = colunaManutencao(cfg);
        const novos = [
          { tipo: 'unica', rotulo: ROTULO_ESTADO, obrigatorio: true, opcoes: ['Bom', 'Regular', 'Ruim'], descricao: 'Vai no laudo técnico.' },
          { tipo: 'longo', rotulo: ROTULO_DEFEITO, obrigatorio: false, opcoes: null,
            descricao: 'Só se precisar trocar o texto padrão da Causa identificada. Em branco = usa o texto padrão.' },
          { tipo: 'longo', rotulo: ROTULO_CAUSAS, obrigatorio: false, opcoes: null,
            descricao: 'Só se precisar trocar o texto padrão da Causa identificada. Em branco = usa o texto padrão.' },
        ];
        const ord = (await query(`SELECT COALESCE(MAX(ordem), 0)::int AS m FROM cif_campos WHERE coluna = $1`, [coluna])).rows[0].m;
        let i = 0;
        for (const c of novos) {
          const ja = (await query(`SELECT 1 FROM cif_campos WHERE coluna = $1 AND lower(rotulo) = lower($2)`, [coluna, c.rotulo])).rows[0];
          if (ja) continue;
          i += 10;
          await query(`INSERT INTO cif_campos (coluna, tipo, rotulo, descricao, obrigatorio, opcoes, ordem) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
            [coluna, c.tipo, c.rotulo, c.descricao, c.obrigatorio, c.opcoes ? JSON.stringify(c.opcoes) : null, ord + i]);
        }
        await query(`INSERT INTO cif_laudo_config (chave, valor) VALUES ('campos_v1', 'true'::jsonb) ON CONFLICT (chave) DO NOTHING`);
        invalidarConfigCif();
      }
      // Textos dos laudos oficiais → colunas da database "Causa identificada" (uma vez; depois valem as edições da tela Databases)
      const importado = (await query(`SELECT 1 FROM cif_laudo_config WHERE chave = 'textos_v1'`)).rows[0];
      if (!importado) {
        const base = (await query(`SELECT id, colunas FROM bx_bases WHERE id = $1`, [BASE_CAUSAS_PADRAO])).rows[0];
        if (base) {
          const colunas = Array.isArray(base.colunas) ? [...base.colunas] : [];
          if (!colunas.some(c => c.id === COL_DEFEITO)) colunas.push({ id: COL_DEFEITO, nome: 'Defeito constatado (laudo)', tipo: 'texto', opcoes: [] });
          if (!colunas.some(c => c.id === COL_CAUSAS)) colunas.push({ id: COL_CAUSAS, nome: 'Causas do defeito (laudo)', tipo: 'texto', opcoes: [] });
          await query(`UPDATE bx_bases SET colunas = $2::jsonb WHERE id = $1`, [base.id, JSON.stringify(colunas)]);
          const linhas = Object.entries(TEXTOS_LAUDOS).map(([id, t]) => ({ id: Number(id), d: t.defeito_constatado.slice(0, 1000), c: t.causas_defeito.slice(0, 1000) }));
          // Um comando só; não apaga o que já estiver preenchido
          await query(`UPDATE bx_base_registros g SET dados = jsonb_build_object($2::text, x.d, $3::text, x.c) || COALESCE(g.dados, '{}'::jsonb)
                         FROM jsonb_to_recordset($1::jsonb) AS x(id int, d text, c text)
                        WHERE g.id = x.id AND g.base_id = $4`, [JSON.stringify(linhas), COL_DEFEITO, COL_CAUSAS, base.id]);
        }
        await query(`INSERT INTO cif_laudo_config (chave, valor) VALUES ('textos_v1', 'true'::jsonb) ON CONFLICT (chave) DO NOTHING`);
      }
    })().catch(e => { estrutura = null; throw e; });
  }
  return estrutura;
}

export function colunaManutencao(cfg) {
  return cfg.colunas.find(c => c.chave === COLUNA_PADRAO)?.chave
    || cfg.colunas.find(c => /^em manutencao/.test(norm(c.nome)))?.chave || COLUNA_PADRAO;
}

// Campo do card pelo id conhecido ou pelo nome
function campo(cfg, { id, re }) {
  return cfg.campos.find(c => id && c.id === id && (!re || re.test(norm(c.rotulo)))) || cfg.campos.find(c => re && re.test(norm(c.rotulo))) || null;
}
const valorCampo = (cfg, valores, def) => { const c = campo(cfg, def); return c ? legivel(valores?.[idCampoCif(c)]) : ''; };

// Cliente: card → tratativa do SAC (cadastro do cliente no Pipefy) → Zen
function doRegistroCliente(t) {
  const campos = Array.isArray(t?.campos) ? t.campos : [];
  const c = campos.find(x => /^\s*cliente\s*$/i.test(String(x?.nome || ''))) || campos.find(x => /^\s*cliente/i.test(String(x?.nome || '')));
  const reg = Array.isArray(c?.conectados) ? c.conectados[0] : null;
  const de = (re) => String((reg?.campos || []).find(f => re.test(norm(f?.nome)))?.valor || '').replace(/^\[|\]$/g, '').replace(/"/g, '').trim();
  return { documento: de(/cpf|cnpj/).replace(/\D/g, ''), email: de(/e-?mail/), telefone: de(/telefone|celular|fone|whats/) };
}
function achar(obj, reChave, ok, prof = 0) {
  if (!obj || typeof obj !== 'object' || prof > 4) return '';
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && reChave.test(k) && ok(v)) return v.trim();
  }
  for (const v of Object.values(obj)) { const r = achar(v, reChave, ok, prof + 1); if (r) return r; }
  return '';
}
async function doZen(p, documento) {
  if (!p.cliente_id_zen && !documento) return {};
  try {
    const { buscarPessoaZen } = await import('../integrations/zenLojinha.js');
    const pessoa = await Promise.race([buscarPessoaZen({ ...p, documento }), new Promise((_, r) => setTimeout(() => r(new Error('tempo')), 8000))]);
    return {
      email: achar(pessoa, /mail/i, v => /\S+@\S+\.\S+/.test(v)),
      telefone: achar(pessoa, /phone|fone|cell|mobile/i, v => (v.match(/\d/g) || []).length >= 8),
      documento: String(pessoa?.documentNumber || '').replace(/\D/g, ''),
    };
  } catch { return {}; }
}

const fmtDoc = (d) => { d = String(d || '').replace(/\D/g, '');
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
    : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; };

/** Dados do laudo a partir do card (e o hash do que importa para o laudo ficar em dia). */
async function montarDados(p, { comContato = true } = {}) {
  const cfg = await lerConfigCif();
  const v = p.cif_valores || {};
  const serie = valorCampo(cfg, v, { id: 51, re: /numero de serie do equip/ });
  const estado = valorCampo(cfg, v, { re: /^estado fisico/ });
  const causa = valorCampo(cfg, v, { id: 55, re: /causa identificada/ });
  const acessorios = valorCampo(cfg, v, { id: 13, re: /^acessorios/ });
  const defeitoManual = valorCampo(cfg, v, { re: /^defeito constatado/ });
  const causasManual = valorCampo(cfg, v, { re: /^causas do defeito/ });
  // Texto padrão da causa (database "Causa identificada")
  const cCausa = campo(cfg, { id: 55, re: /causa identificada/ });
  const baseId = Number(String(cCausa?.lista || '').replace('base:', '')) || BASE_CAUSAS_PADRAO;
  let reg = null;
  if (causa) {
    const nomes = causa.split(/\s*,\s*(?=\S)/).length > 1 ? [causa, causa.split(',')[0]] : [causa];
    reg = (await query(`SELECT id, descricao, dados FROM bx_base_registros WHERE base_id = $1 AND ativo AND lower(trim(descricao)) = ANY($2::text[]) ORDER BY id LIMIT 1`,
      [baseId, nomes.map(n => n.toLowerCase().trim())])).rows[0] || null;
  }
  const defeito = defeitoManual || String(reg?.dados?.[COL_DEFEITO] || '').trim();
  const causas = causasManual || String(reg?.dados?.[COL_CAUSAS] || '').trim();
  // Modelo: item do pedido ou "Modelo Máquina" do Pipefy
  const itens = Array.isArray(p.itens) ? p.itens : [];
  const doPipefy = (Array.isArray(p.pipefy_garantia_campos?.campos) ? p.pipefy_garantia_campos.campos : []);
  const modeloPf = legivel(doPipefy.find(f => /^modelo/.test(norm(f?.nome)))?.valor);
  const modelo = modeloPf || itens.map(i => i?.descricao || i?.nome || '').filter(Boolean).join(', ');
  const semAcess = !acessorios || /^sem acess/.test(norm(acessorios)) || /^nao$/.test(norm(acessorios));
  const tr = doRegistroCliente(p.tratativa);
  let documento = String(p.documento || '').replace(/\D/g, '') || tr.documento;
  let email = tr.email, telefone = tr.telefone;
  if (comContato && (!email || !telefone || !documento)) {
    const z = await doZen(p, documento);
    email ||= z.email || ''; telefone ||= z.telefone || ''; documento ||= z.documento || '';
  }
  // Nº de serviço = NS de entrada (Pipefy ou campo "NS de Entrada" da Garantia); sem NS, o número do card
  const nsPf = legivel(doPipefy.find(f => /^ns\b/.test(norm(f?.nome)) && legivel(f?.valor))?.valor);
  const cNs = cfg.campos.find(c => /^ns\b/.test(norm(c.rotulo)) && legivel(v[idCampoCif(c)]));
  const ns = nsPf || (cNs ? legivel(v[idCampoCif(cNs)]) : '');
  const dados = {
    servico: ns || String(p.id), cliente: p.cliente_nome || '', documento: fmtDoc(documento), email, telefone,
    modelo, serie, estado, acessorios: semAcess ? '' : acessorios, acompanha: !semAcess,
    causa, causa_id: reg?.id || null, defeito, causas, defeito_manual: !!defeitoManual, causas_manual: !!causasManual,
  };
  const chave = { servico: dados.servico, cliente: dados.cliente, modelo, serie, estado, acessorios: dados.acessorios, causa, defeito, causas };
  const hash = crypto.createHash('sha256').update(JSON.stringify(chave)).digest('hex');
  const faltando = [];
  if (!ns) faltando.push('NS de entrada (Nº de serviço do laudo)');
  if (!serie) faltando.push('Número de Série do Equipamento');
  if (!estado) faltando.push(ROTULO_ESTADO);
  if (!causa) faltando.push('Causa identificada');
  if (!defeito) faltando.push('Defeito constatado (a causa escolhida não tem texto padrão: escreva no card)');
  if (!causas) faltando.push('Causas do defeito (a causa escolhida não tem texto padrão: escreva no card)');
  return { dados, hash, faltando };
}

// ── PDF no layout do laudo oficial (A4) ──
const AZUL = rgb(0x04 / 255, 0x2f / 255, 0x8e / 255);
const CINZA = rgb(0xd0 / 255, 0xce / 255, 0xce / 255);
const PRETO = rgb(0, 0, 0);
const BRANCO = rgb(1, 1, 1);
// WinAnsi (fontes padrão do PDF): troca o que não existe nela
const seguro = (s) => String(s ?? '').replace(/[‘’´]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
  .replace(/ /g, ' ').replace(/[^\x20-\x7e¡-ÿ]/g, '');

export async function gerarPdf(d) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Laudo técnico ${d.servico}`); pdf.setAuthor('Boxer Soldas'); pdf.setCreator('Boxer Operações');
  const page = pdf.addPage([595.28, 841.89]);
  const H = 841.89;
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(Buffer.from(LOGO_PNG, 'base64'));
  const assin = await pdf.embedPng(Buffer.from(ASSINATURA_PNG, 'base64'));
  const X0 = 54, X1 = 545, W = X1 - X0;
  // y medido de cima para baixo
  const rect = (x, y, w, h, o = {}) => page.drawRectangle({ x, y: H - y - h, width: w, height: h, color: o.cor, borderColor: o.borda === false ? undefined : PRETO, borderWidth: o.borda === false ? 0 : 0.6 });
  const linha = (x1, y, x2, esp = 0.5) => page.drawLine({ start: { x: x1, y: H - y }, end: { x: x2, y: H - y }, thickness: esp, color: PRETO });
  const txt = (s, x, y, o = {}) => {
    const fonte = o.b ? fb : f; const t = seguro(s); const tam = o.t || 8;
    let xx = x; if (o.centro) xx = x - fonte.widthOfTextAtSize(t, tam) / 2; if (o.dir) xx = x - fonte.widthOfTextAtSize(t, tam);
    page.drawText(t, { x: xx, y: H - y, size: tam, font: fonte, color: o.cor || PRETO });
  };
  const quebrar = (s, largura, tam, fonte = f) => {
    const out = [];
    for (const par of seguro(s).split(/\n+/)) {
      let atual = '';
      for (const p of par.split(/\s+/).filter(Boolean)) {
        const t = atual ? `${atual} ${p}` : p;
        if (fonte.widthOfTextAtSize(t, tam) <= largura) atual = t; else { if (atual) out.push(atual); atual = p; }
      }
      if (atual) out.push(atual);
    }
    return out;
  };
  const campoLinha = (rot, valor, x, y, largura) => {
    txt(rot, x, y, { t: 7 });
    const xv = x + f.widthOfTextAtSize(seguro(rot), 7) + 3;
    linha(xv, y + 1.5, x + largura);
    if (valor) txt(valor, xv + 2, y - 0.5, { t: 7.5 });
  };
  const caixa = (x, y, marcado) => { rect(x, y - 7, 7, 7, { cor: BRANCO }); if (marcado) txt('X', x + 1.3, y - 1, { t: 7, b: true }); };

  // Cabeçalho
  rect(X0, 54, W, 59, { cor: AZUL, borda: false });
  page.drawImage(logo, { x: X0 + 2, y: H - 54 - 50, width: 96, height: 31.3 });
  const cx = 335;
  txt('TEKWELD IMPORTACAO E COMERCIO DE MAQUINAS INDUSTRIAIS LTDA.', cx, 66, { t: 9.5, centro: true, cor: BRANCO });
  txt('Rodovia Arnaldo Julio Mauerberg nº 36.', cx, 77, { t: 6.5, centro: true, cor: BRANCO });
  txt('Distrito Industrial Experts (Condominio Industrial Expert Parque Anhanguera).', cx, 85, { t: 6.5, centro: true, cor: BRANCO });
  txt('NOVA ODESSA - SP', cx, 93, { t: 6.5, centro: true, cor: BRANCO });
  txt('Cep: 13387-739', cx, 101, { t: 6.5, centro: true, cor: BRANCO });

  txt('LAUDO TÉCNICO', X0 + 2, 131, { t: 8.5, b: true });
  txt('Nº DE SERVIÇO:', 298, 131, { t: 8.5, b: true });
  linha(370, 133, 500); txt(d.servico, 374, 130.5, { t: 9, b: true });

  // Dados do cliente
  let y = 149;
  rect(X0, y, W, 57); rect(X0, y, W, 12, { cor: CINZA }); txt('DADOS DO CLIENTE', X0 + 3, y + 9, { t: 7.5 });
  campoLinha('NOME/RAZÃO SOCIAL:', d.cliente, X0 + 2, y + 27, 250);
  campoLinha('CPF/CNPJ:', d.documento, 312, y + 27, 230);
  campoLinha('E-MAIL:', d.email, X0 + 2, y + 47, 195);
  campoLinha('TELEFONE:', d.telefone, 330, y + 47, 155);

  // Dados do equipamento
  y = 216;
  rect(X0, y, W, 82); rect(X0, y, W, 12, { cor: CINZA }); txt('DADOS DO EQUIPAMENTO', X0 + 3, y + 9, { t: 7.5 });
  campoLinha('MODELO:', d.modelo, X0 + 2, y + 27, 175);
  campoLinha('Nº DE SÉRIE:', d.serie, 298, y + 27, 160);
  const est = norm(d.estado);
  txt('ESTADO FISICO:', X0 + 2, y + 46, { t: 7 });
  caixa(116, y + 46, est === 'bom'); txt('BOM', 125, y + 46, { t: 7 });
  caixa(146, y + 46, est === 'regular'); txt('REGULAR', 155, y + 46, { t: 7 });
  caixa(196, y + 46, est === 'ruim'); txt('RUIM', 205, y + 46, { t: 7 });
  txt('ACOMPANHA ACESSÓRIOS:', 298, y + 46, { t: 7 });
  caixa(399, y + 46, d.acompanha); txt('SIM', 408, y + 46, { t: 7 });
  caixa(426, y + 46, !d.acompanha); txt('NÃO', 435, y + 46, { t: 7 });
  txt('OBS:', X0 + 2, y + 60, { t: 4.5 }); linha(X0 + 16, y + 61, 225); linha(X0 + 16, y + 70, 225);
  txt('OBS:', 298, y + 60, { t: 4.5 }); linha(312, y + 61, 480); linha(312, y + 70, 480);
  if (d.acessorios) quebrar(d.acessorios, 166, 6.5).slice(0, 2).forEach((l, i) => txt(l, 314, y + 59.5 + i * 9, { t: 6.5 }));

  txt('ANÁLISE TÉCNICA', 297, 310, { t: 8.5, b: true, centro: true });

  // Blocos da análise (linhas pautadas; cresce se o texto for maior)
  const RL = 17.4, LX = X0 + 51;
  const bloco = (y0, titulo, instrucao, rotulo, texto) => {
    const linhas = quebrar(texto, X1 - LX - 6, 7.5);
    const n = Math.max(6, linhas.length);
    const alt = 20 + 19 + n * RL;
    rect(X0, y0, W, alt);
    rect(X0, y0, W, 20, { cor: CINZA }); txt(titulo, X0 + 3, y0 + 13, { t: 7.5 });
    rect(X0, y0 + 20, 51, alt - 20, { cor: CINZA });
    txt('Instrução de', X0 + 25.5, y0 + 28, { t: 5.5, centro: true }); txt('preenchimento', X0 + 25.5, y0 + 35.5, { t: 5.5, centro: true });
    linha(LX, y0 + 39, X1); page.drawLine({ start: { x: LX, y: H - y0 - 20 }, end: { x: LX, y: H - y0 - alt }, thickness: 0.6, color: PRETO });
    txt(instrucao, LX + 2, y0 + 31.5, { t: 5.5 });
    const meio = y0 + 39 + (n * RL) / 2;
    const rl = rotulo.split('\n');
    rl.forEach((r, i) => txt(r, X0 + 25.5, meio - (rl.length - 1) * 4.5 + i * 9, { t: 5.8, centro: true }));
    for (let i = 0; i < n; i++) {
      if (i > 0) linha(LX, y0 + 39 + i * RL, X1, 0.4);
      if (linhas[i]) txt(linhas[i], LX + 2, y0 + 39 + i * RL + 11.5, { t: 7.5 });
    }
    return y0 + alt;
  };
  y = bloco(323, 'INFORMAÇÕES SOBRE O FUNCIONAMENTO DO EQUIPAMENTO:',
    'Relatar o problema apresentado pelo equipamento com informações sobre o atual estado de funcionamento',
    'Informações\nsobre o defeito\nconstatado', d.defeito);
  y = bloco(y + 15, 'ANÁLISE TÉCNICA DO PROBLEMA:', 'Descrever a análise sobre: Circuitos afetados e outras informações relevantes.',
    'Causas do\ndefeito', d.causas);

  // Responsável técnico
  y += 15;
  const altR = 124;
  rect(X0, y, W, altR); rect(X0, y, W, 17, { cor: CINZA }); txt('RESPONSÁVEL TÉCNICO', 297, y + 11.5, { t: 7.5, centro: true });
  txt(`Nome: ${RESPONSAVEL.nome}`, X0 + 2, y + 36, { t: 7.5 });
  txt('Contatos:', X0 + 2, y + 54, { t: 7.5 });
  txt(`SAC: ${RESPONSAVEL.sac}`, X0 + 2, y + 72, { t: 7.5 });
  txt(`FIXO: ${RESPONSAVEL.fixo}`, X0 + 2, y + 90, { t: 7.5 });
  page.drawImage(assin, { x: 418, y: H - (y + 82), width: 70, height: 36 });
  linha(410, y + 82, 520);
  txt(RESPONSAVEL.nome, 465, y + 92, { t: 7.5, centro: true });
  txt('Responsável Técnico', 465, y + 102, { t: 7.5, centro: true });
  txt('Estou ciente das implicações administrativas e judiciais em virtude da não veracidade das informações acima declaradas.', 297, y + 118, { t: 6.5, centro: true });
  return Buffer.from(await pdf.save());
}

// ── Rotas ──
async function cardGarantia(id) {
  return (await query(`SELECT * FROM lojinha_boxer_pedidos WHERE id = $1 AND cif_status IS NOT NULL AND cif_status <> '_excluido'`, [parseInt(id) || 0])).rows[0];
}
// Contato do cliente digitado na última versão (vale quando o card não tem)
async function completarContato(pedidoId, dados) {
  const u = (await query(`SELECT dados FROM cif_laudos WHERE pedido_id = $1 ORDER BY versao DESC LIMIT 1`, [pedidoId])).rows[0]?.dados;
  for (const k of ['documento', 'email', 'telefone']) if (!dados[k] && u?.[k]) dados[k] = u[k];
}
const versoesDe = async (pedidoId) => (await query(
  `SELECT id, versao, hash, criado_por_nome, criado_em, octet_length(pdf) AS tamanho FROM cif_laudos WHERE pedido_id = $1 ORDER BY versao DESC`, [pedidoId])).rows;

/** Situação do laudo do card (para a trava de sair de "Em Manutenção"). */
export async function situacaoLaudo(p) {
  await garantirLaudo();
  const { hash, faltando } = await montarDados(p, { comContato: false });
  const ultimo = (await query(`SELECT versao, hash FROM cif_laudos WHERE pedido_id = $1 ORDER BY versao DESC LIMIT 1`, [p.id])).rows[0];
  return { tem: !!ultimo, emDia: !!ultimo && ultimo.hash === hash, faltando };
}

// GET /logistica-cif/pedidos/:id/laudo — prévia dos dados + versões
export async function verLaudoCif(req, res, next) {
  try {
    await garantirLaudo();
    const p = await cardGarantia(req.params.id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado na Garantia.' });
    const { dados, hash, faltando } = await montarDados(p);
    await completarContato(p.id, dados);
    const versoes = await versoesDe(p.id);
    res.json({ dados, faltando, em_dia: !!versoes[0] && versoes[0].hash === hash, versoes: versoes.map(({ hash: h, ...v }) => ({ ...v, em_dia: h === hash })) });
  } catch (err) { next(err); }
}

// POST /logistica-cif/pedidos/:id/laudo { email?, telefone?, documento? } — gera uma versão nova
export async function gerarLaudoCif(req, res, next) {
  try {
    await garantirLaudo();
    const p = await cardGarantia(req.params.id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado na Garantia.' });
    const { dados, hash, faltando } = await montarDados(p);
    if (faltando.length) return res.status(400).json({ erro: `Preencha no card antes de gerar o laudo: ${faltando.join('; ')}.`, faltando });
    await completarContato(p.id, dados);
    // Contato do cliente: o colaborador pode completar/corrigir na hora de gerar
    const lim = (v, m) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, m);
    for (const [k, m] of [['email', 120], ['telefone', 40], ['documento', 20]]) {
      if (req.body?.[k] !== undefined) dados[k] = k === 'documento' ? fmtDoc(lim(req.body[k], m)) : lim(req.body[k], m);
    }
    const pdf = await gerarPdf(dados);
    const r = await query(
      `INSERT INTO cif_laudos (pedido_id, versao, hash, dados, pdf, criado_por_id, criado_por_nome)
       VALUES ($1, COALESCE((SELECT MAX(versao) FROM cif_laudos WHERE pedido_id = $1), 0) + 1, $2, $3::jsonb, $4, $5, $6)
       RETURNING id, versao, criado_em, criado_por_nome`,
      [p.id, hash, JSON.stringify(dados), pdf, req.usuario?.id || null, req.usuario?.nome || null]);
    await registrarMovLoj(p, 'cif_laudo', { usuario: req.usuario, descricao: `Laudo técnico gerado (versão ${r.rows[0].versao})`, detalhes: { laudo_id: r.rows[0].id } }).catch(() => {});
    res.status(201).json({ laudo: { ...r.rows[0], tamanho: pdf.length, em_dia: true } });
  } catch (err) { next(err); }
}

// GET /logistica-cif/laudos/:laudoId/pdf[?baixar=1] — o PDF (na tela/impressão ou para baixar)
export async function pdfLaudoCif(req, res, next) {
  try {
    await garantirLaudo();
    const l = (await query(`SELECT l.id, l.versao, l.pdf, l.pedido_id, l.dados, p.cliente_nome FROM cif_laudos l JOIN lojinha_boxer_pedidos p ON p.id = l.pedido_id WHERE l.id = $1`,
      [parseInt(req.params.laudoId) || 0])).rows[0];
    if (!l) return res.status(404).json({ erro: 'Laudo não encontrado.' });
    const nome = `Laudo tecnico ${String(l.dados?.servico || l.pedido_id).replace(/[^\w.-]/g, '')} v${l.versao}.pdf`;
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `${req.query.baixar === '1' ? 'attachment' : 'inline'}; filename="${nome}"`);
    res.set('Cache-Control', 'private, max-age=300');
    res.send(l.pdf);
  } catch (err) { next(err); }
}

// DELETE /logistica-cif/laudos/:laudoId — apaga uma versão do laudo (fora de "Em Manutenção", só admin)
export async function excluirLaudoCif(req, res, next) {
  try {
    await garantirLaudo();
    const l = (await query(`SELECT l.id, l.versao, l.pedido_id FROM cif_laudos l WHERE l.id = $1`, [parseInt(req.params.laudoId) || 0])).rows[0];
    if (!l) return res.status(404).json({ erro: 'Laudo não encontrado.' });
    const p = await cardGarantia(l.pedido_id);
    if (!p) return res.status(404).json({ erro: 'Card não encontrado na Garantia.' });
    const cfg = await lerConfigCif();
    if (p.cif_status !== colunaManutencao(cfg) && req.usuario?.perfil !== 'admin') {
      return res.status(403).json({ erro: 'Depois que o card sai de Em Manutenção, só o admin exclui o laudo.' });
    }
    await query(`DELETE FROM cif_laudos WHERE id = $1`, [l.id]);
    await registrarMovLoj(p, 'cif_laudo_excluido', { usuario: req.usuario, descricao: `Laudo técnico excluído (versão ${l.versao})`, detalhes: { laudo_id: l.id } }).catch(() => {});
    res.json({ ok: true });
  } catch (err) { next(err); }
}
