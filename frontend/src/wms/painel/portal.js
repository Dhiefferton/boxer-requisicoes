// Janelas por cima da tela (busca, menus de ação) dentro do Boxer Operações: ficam num <div class="wms-portal">
// no <body>, para pegarem as cores e estilos do WMS (que são escopados).
export function alvoPortalWms() {
    let el = document.getElementById('wms-portal');
    if (!el) {
        el = document.createElement('div');
        el.id = 'wms-portal';
        el.className = 'wms-portal';
        document.body.appendChild(el);
    }
    return el;
}
