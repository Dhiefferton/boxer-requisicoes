import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import routes from './routes/index.js';
import { errorHandler, notFound } from './middlewares/errorHandler.js';
import db from './config/db.js';
import { iniciarSyncErp } from './jobs/syncErpEstoque.js';
import erpRoutes from './routes/erp.js';
import apiV1 from './routes/apiV1.js';
import integracoesWms from './routes/integracoesWms.js';
import integracoesCrm from './routes/integracoesCrm.js';
import planilhasRoutes from './routes/planilhas.js';
import { marcarOrigem } from './integrations/usoPipefy.js';

const app  = express();
const PORT = process.env.PORT || 3001;

app.set('trust proxy', 1);
app.use(helmet());
// API pública (chave de API, só leitura): aceita qualquer origem — a segurança é a chave
// Preflight (OPTIONS) aceita Authorization; expõe Content-Disposition (nome do arquivo baixado).
// CORP cross-origin: o arquivo baixado pode ser lido por outro site (ex.: vitorassistencia.github.io).
app.use('/api/v1',
  cors({ origin: '*', allowedHeaders: ['Authorization', 'Content-Type'], exposedHeaders: ['Content-Disposition', 'Content-Length', 'Content-Type'], maxAge: 86400 }),
  (req, res, next) => { res.set('Cross-Origin-Resource-Policy', 'cross-origin'); next(); },
  apiV1);
// 03/12/2026: o site passou a ser boxer-operacoes.vercel.app (o endereço antigo boxer-requisicoes.vercel.app
// continua aceito). CORS_ORIGIN pode ter vários endereços separados por vírgula.
const ORIGENS = [...new Set([
  ...String(process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),
  'https://boxer-operacoes.vercel.app', 'https://boxer-requisicoes.vercel.app',
])];
app.use(cors({
  origin:      ORIGENS,
  credentials: true,
  exposedHeaders: ['Content-Disposition', 'x-ambiente'], // x-ambiente: produção ou homologação (Sankhya)
}));
app.use(express.json({ limit: '5mb' })); // anexos do card (PDF etc. até 2,5 MB em base64)
// Integração Boxer WMS (servidor a servidor, chave de API): separação da Lojinha concluída
app.use('/api/integracoes/wms', integracoesWms);
// Integração da Stegia com o CRM (criar/atualizar cards por chave de API) — 07/12/2026
app.use('/api/integracoes/crm', integracoesCrm);
app.use(marcarOrigem); // origem das chamadas ao Pipefy (relatório de uso)

app.locals.db = db;

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    app:    'Boxer Operacoes API',
    versao: '1.0.0',
    env:    process.env.NODE_ENV,
  });
});

app.use('/api', routes);
app.use('/api/erp', erpRoutes);
app.use('/api/planilhas', planilhasRoutes);
app.use(notFound);
app.use(errorHandler);

// Só sobe o servidor de verdade (escutando porta) e liga o sync
// automático de 5 em 5 minutos quando esse arquivo é executado
// direto - é o caso do Render/local hoje (node server.js). Quando é
// importado como módulo (o handler serverless do Vercel), não faz
// sentido nem escutar porta nem manter setInterval vivo - função
// serverless não tem processo contínuo. Nesse cenário o sync passa
// a ser disparado por um Cron Job do Vercel, chamando a rota
// GET /api/erp/cron (ver routes/erp.js) - por padrão 1x por dia,
// já que o plano gratuito não permite mais frequente.
if (import.meta.url === `file://${process.argv[1]}`) {
    app.listen(PORT, () => {
        console.log(`\nBoxer Operacoes API`);
        console.log(`   Rodando em: http://localhost:${PORT}`);
        console.log(`   Ambiente:   ${process.env.NODE_ENV || 'development'}\n`);
        iniciarSyncErp(db);
    });
}

export default app;
