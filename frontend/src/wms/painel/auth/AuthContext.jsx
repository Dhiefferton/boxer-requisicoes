import { createContext, useContext, useCallback, useEffect, useRef, useState } from 'react';
import { api, definirToken, limparToken } from '../api.js';
import { PADRAO_PERMISSOES } from './permissoesPadrao.js';
import { codigoSsoOperacoes, avisarSessaoWms } from '../../sso.js';

const AuthContext = createContext(null);

const CHAVE_TOKEN = 'wms_token';
const CHAVE_COLABORADOR = 'wms_colaborador';

export function AuthProvider({ children }) {
    const [colaborador, setColaborador] = useState(null);
    const [carregando, setCarregando] = useState(true);

    const sair = useCallback(() => {
        limparToken();
        localStorage.removeItem(CHAVE_TOKEN);
        localStorage.removeItem(CHAVE_COLABORADOR);
        setColaborador(null);
    }, []);

    // Dentro do Boxer Operações (igual ao Frotas): o WMS entra SEMPRE pelo login do Operações.
    // Não existe tela de login do WMS aqui: sem acesso, aparece o aviso (SemAcessoWms) com o motivo.
    const [erroAcesso, setErroAcesso] = useState(null);
    const ultimaTentativa = useRef(0);
    const entrarPeloOperacoes = useCallback(() => {
        ultimaTentativa.current = Date.now();
        setCarregando(true);
        setErroAcesso(null);
        return codigoSsoOperacoes()
            .then((codigo) => api.post('/auth/sso', { codigo }))
            .then((resposta) => {
                definirToken(resposta.token);
                localStorage.setItem(CHAVE_TOKEN, resposta.token);
                localStorage.setItem(CHAVE_COLABORADOR, JSON.stringify(resposta.colaborador));
                setColaborador(resposta.colaborador);
            })
            .catch((erro) => {
                limparToken();
                localStorage.removeItem(CHAVE_TOKEN);
                localStorage.removeItem(CHAVE_COLABORADOR);
                setColaborador(null);
                setErroAcesso(erro?.status === 403 || /colaborador ativo/i.test(erro?.message || '')
                    ? 'sem_perfil'
                    : (erro?.message || 'Não consegui abrir o WMS agora.'));
            })
            .finally(() => setCarregando(false));
    }, []);

    // Ao abrir: usa a sessão do WMS guardada (se ainda vale); senão entra pelo login do Operações.
    useEffect(() => {
        const tokenSalvo = localStorage.getItem(CHAVE_TOKEN);
        if (!tokenSalvo) {
            entrarPeloOperacoes();
            return;
        }
        definirToken(tokenSalvo);
        api.get('/auth/me')
            .then((dados) => {
                setColaborador(dados);
                localStorage.setItem(CHAVE_COLABORADOR, JSON.stringify(dados));
                setCarregando(false);
            })
            .catch(() => entrarPeloOperacoes());
    }, [entrarPeloOperacoes]);

    // Sessão do WMS expirou (401): entra de novo pelo login do Operações, sem tela de login.
    useEffect(() => {
        const aoExpirar = () => {
            if (Date.now() - ultimaTentativa.current < 30000) { sair(); return; }
            entrarPeloOperacoes();
        };
        window.addEventListener('wms:nao-autorizado', aoExpirar);
        return () => window.removeEventListener('wms:nao-autorizado', aoExpirar);
    }, [sair, entrarPeloOperacoes]);

    async function entrar(email, senha) {
        const resposta = await api.post('/auth/login', { email, senha });
        definirToken(resposta.token);
        localStorage.setItem(CHAVE_TOKEN, resposta.token);
        localStorage.setItem(CHAVE_COLABORADOR, JSON.stringify(resposta.colaborador));
        setColaborador(resposta.colaborador);
    }

    // Troca a propria senha (exige a atual). Ao terminar, tira a
    // marca de "precisa trocar senha" do colaborador em sessao -
    // libera o resto do sistema pra quem estava no primeiro acesso.
    async function trocarSenha(senhaAtual, novaSenha) {
        await api.patch('/auth/senha', { senhaAtual, novaSenha });
        setColaborador((atual) => {
            const atualizado = { ...atual, precisaTrocarSenha: false };
            localStorage.setItem(CHAVE_COLABORADOR, JSON.stringify(atualizado));
            return atualizado;
        });
    }

    // Mantém permissões e perfil em dia: o administrador pode mudar o acesso de
    // alguém a qualquer hora, e a pessoa não precisa sair e entrar de novo
    // (a API já aplica na hora - isto só atualiza menus e botões).
    useEffect(() => {
        if (!colaborador?.id) return undefined;
        const atualizar = () => {
            api.get('/auth/me')
                .then((dados) => {
                    setColaborador((atual) => {
                        if (!atual) return atual;
                        const novo = { ...atual, ...dados };
                        if (JSON.stringify(novo) === JSON.stringify(atual)) return atual;
                        localStorage.setItem(CHAVE_COLABORADOR, JSON.stringify(novo));
                        return novo;
                    });
                })
                .catch(() => {});
        };
        const intervalo = setInterval(atualizar, 120000);
        window.addEventListener('focus', atualizar);
        return () => {
            clearInterval(intervalo);
            window.removeEventListener('focus', atualizar);
        };
    }, [colaborador?.id]);

    // pode('produtos.editar'): a pessoa tem essa permissão? A API manda a lista
    // pronta em colaborador.permissoes ('*' = administrador). Se a API for
    // antiga e não mandar, vale o padrão do cargo (PADRAO_PERMISSOES, gerado a
    // partir do catálogo da API). A garantia de verdade é sempre a API.
    const pode = useCallback(
        (chave) => {
            if (!colaborador) return false;
            const lista = colaborador.permissoes;
            if (Array.isArray(lista)) return lista.includes('*') || lista.includes(chave);
            return colaborador.cargo === 'admin' || (PADRAO_PERMISSOES[chave] || []).includes(colaborador.cargo);
        },
        [colaborador]
    );

    // Engenharia de Produtos: cargo só de visualização, em qualquer
    // tela do dashboard - a garantia de verdade é no back-end
    // (bloquearEscritaSomenteLeitura, em wms-api/auth.js), isso aqui
    // é só pra cada página esconder/desabilitar os próprios botões
    // de criar/editar/excluir sem precisar checar o cargo na mão.
    // Legado (cargo fixo) - as telas agora usam pode('...') com a permissão da ação.
    const somenteLeitura = colaborador?.cargo === 'engenharia_produtos';

    // flag('minha_funcao'): a função está ligada pra essa pessoa? (Fase 5, painel
    // Controle de acesso > Funções.) A API manda { chave: true|false } já
    // resolvido pra pessoa; sem informação vale o `padrao` (desligada). Flag só
    // mostra ou esconde a função - quem protege de verdade é a API (exigirFlag +
    // permissões), e flag nunca dá permissão.
    const flag = useCallback(
        (chave, padrao = false) => {
            const v = colaborador?.flags?.[chave];
            return typeof v === 'boolean' ? v : padrao;
        },
        [colaborador]
    );

    useEffect(() => { avisarSessaoWms(); }, [colaborador]);

    return (
        <AuthContext.Provider value={{ colaborador, carregando, erroAcesso, entrarPeloOperacoes, entrar, sair, trocarSenha, somenteLeitura, pode, flag }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const contexto = useContext(AuthContext);
    if (!contexto) {
        throw new Error('useAuth precisa ser usado dentro de um <AuthProvider>');
    }
    return contexto;
}
