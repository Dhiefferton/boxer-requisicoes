// Moldura das telas do painel do WMS dentro do Boxer Operações (rota /wms/...).
// O menu é a barra lateral do Operações (grupo Armazém (WMS)); aqui fica só o cabeçalho da tela:
// título, ações da tela (useAcoesTopo), Fluxo do sistema e a busca global (também no Ctrl+K).
import { useEffect, useState } from 'react';
import { Search, Workflow } from 'lucide-react';
import { useTituloPaginaAtual, useAcoesTopoAtuais } from '../contexts/TituloPaginaContext.jsx';
import FluxoSistema from './FluxoSistema.jsx';
import BuscaGlobal from './BuscaGlobal.jsx';

const botao = {
    display: 'flex', alignItems: 'center', gap: 8, height: 34, padding: '0 12px',
    border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-secondary)',
    borderRadius: 8, fontSize: 13, cursor: 'pointer', flexShrink: 0,
};

export default function LayoutWms({ children }) {
    const tituloPagina = useTituloPaginaAtual();
    const acoesTopo = useAcoesTopoAtuais();
    const [buscaAberta, setBuscaAberta] = useState(false);
    const [mostrandoFluxo, setMostrandoFluxo] = useState(false);

    useEffect(() => {
        function aoTeclar(e) {
            if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
                e.preventDefault();
                setBuscaAberta((v) => !v);
            }
        }
        window.addEventListener('keydown', aoTeclar);
        return () => window.removeEventListener('keydown', aoTeclar);
    }, []);

    return (
        <div className="wms-embutido">
            <header className="wms-embutido-topo">
                {tituloPagina && <h1 className="wms-shell-titulo">{tituloPagina}</h1>}
                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {acoesTopo}
                    <button type="button" onClick={() => setMostrandoFluxo(true)} title="Fluxo do sistema" aria-label="Fluxo do sistema" style={botao}>
                        <Workflow size={15} />
                    </button>
                    <button type="button" onClick={() => setBuscaAberta(true)} title="Buscar (Ctrl+K)" aria-label="Buscar" style={botao}>
                        <Search size={15} />
                        Buscar
                    </button>
                </div>
            </header>
            <main className="wms-embutido-conteudo">{children}</main>
            {mostrandoFluxo && <FluxoSistema aoFechar={() => setMostrandoFluxo(false)} />}
            <BuscaGlobal aberta={buscaAberta} aoFechar={() => setBuscaAberta(false)} />
        </div>
    );
}
