// Tema do WMS dentro do Boxer Operações: é o mesmo do Operações (claro/escuro do menu do avatar).
// O CSS do WMS (estilos escopados em .wms-escopo) troca as cores pelo data-tema do <html>.
import { useTema as useTemaOperacoes } from '../../../context/TemaContext';

export function TemaProvider({ children }) {
    return children;
}

export function useTema() {
    const { tema, alternarTema } = useTemaOperacoes();
    return { tema, alternarTema };
}
