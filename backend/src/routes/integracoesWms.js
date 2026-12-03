// ============================================================
// routes/integracoesWms.js — chamadas do Boxer WMS (escrita), por chave de API
// A chave (bx_...) precisa ter a tela "lojinha" liberada (Admin > Chaves de API).
// ============================================================
import { Router } from 'express';
import { autenticarChave } from '../controllers/apiPublicaController.js';
import { separacaoConcluidaWms } from '../controllers/lojinhaController.js';
import { fotoCatalogo } from '../controllers/recebimentoImportacaoController.js';
import { receberTemposWms } from '../integrations/temposPedidos.js';
import { receberEntregaWms } from '../integrations/entregaEnvioWms.js';

const router = Router();
router.use(autenticarChave);
router.post('/separacao', (req, res, next) => {
  if (!Array.isArray(req.chaveApi?.telas) || !req.chaveApi.telas.includes('lojinha')) {
    return res.status(403).json({ erro: 'Esta chave não tem a tela "lojinha".' });
  }
  return separacaoConcluidaWms(req, res, next);
});

// POST /api/integracoes/wms/tempos (01/12/2026) - tempos de separação e conferência das ordens
// (planilhas Pedidos e Conferência). Mesma chave da separação da Lojinha.
router.post('/tempos', (req, res, next) => {
  if (!Array.isArray(req.chaveApi?.telas) || !req.chaveApi.telas.includes('lojinha')) {
    return res.status(403).json({ erro: 'Esta chave não tem a tela "lojinha".' });
  }
  return receberTemposWms(req, res, next);
});

// GET /api/integracoes/wms/catalogo/:sku/foto?tam=mini (leitura) - foto do catálogo
// (catalogo_fotos / PDM), usada na Conferência do Almoxarifado do WMS. Mesma foto
// da tela Recebimento/Importação. Chave com a tela "estoque" ou "lojinha".
router.get('/catalogo/:sku/foto', (req, res, next) => {
  const telas = Array.isArray(req.chaveApi?.telas) ? req.chaveApi.telas : [];
  if (!telas.includes('estoque') && !telas.includes('lojinha')) {
    return res.status(403).json({ erro: 'Esta chave não tem a tela "estoque".' });
  }
  return fotoCatalogo(req, res, next);
});
// POST /api/integracoes/wms/entrega (03/12/2026) - envio de cliente que retira concluído no WMS:
// acha os cards pela NF na coluna "Período de entrega" (Orçamentos, Lojinha, Garantia), preenche e conclui.
router.post('/entrega', (req, res, next) => {
  if (!Array.isArray(req.chaveApi?.telas) || !req.chaveApi.telas.includes('lojinha')) {
    return res.status(403).json({ erro: 'Esta chave não tem a tela "lojinha".' });
  }
  return receberEntregaWms(req, res, next);
});
export default router;
