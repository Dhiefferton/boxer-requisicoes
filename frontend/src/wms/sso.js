// Login único do WMS dentro do Boxer Operações: pede ao servidor do Operações um código de uso único
// (POST /api/sso/codigo) que o WMS troca pela sessão dele (POST /auth/sso na API do WMS).
// O WMS liga as pessoas pelo e-mail (ou pelo vínculo em bx_sso_vinculos), igual ao "abrir em outra aba" de antes.
import apiOperacoes from '../services/api';

export async function codigoSsoOperacoes() {
    const { data } = await apiOperacoes.post('/sso/codigo', { destino: 'wms' }, { timeout: 15000, semAmbiente: true });
    if (!data?.codigo) throw new Error(data?.motivo || 'Login único do WMS indisponível.');
    return data.codigo;
}

// Dono da sessão do WMS guardada neste navegador: se outra pessoa entrar no Operações,
// a sessão antiga do WMS é descartada (cada um abre o WMS com o próprio usuário).
export function conferirDonoSessaoWms(usuarioId) {
    try {
        const dono = localStorage.getItem('wms_dono');
        if (String(dono || '') !== String(usuarioId || '')) {
            localStorage.removeItem('wms_token');
            localStorage.removeItem('wms_colaborador');
            localStorage.setItem('wms_dono', String(usuarioId || ''));
        }
    } catch { /* sem storage */ }
}

// Avisa a barra lateral do Operações que o colaborador do WMS mudou (para filtrar o menu do WMS)
export function avisarSessaoWms() {
    try { window.dispatchEvent(new Event('wms:sessao')); } catch { /* nada */ }
}
