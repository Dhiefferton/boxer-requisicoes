// Rotas do coletor do WMS dentro do Boxer Operações (endereço base /wms/coletor).
// As telas foram feitas para rodar na raiz ("/pedidos", navigate('/')...). Este arquivo
// repassa tudo do react-router-dom, mas prefixa o endereço base nos caminhos absolutos
// (navigate, Link, NavLink) e tira o prefixo do pathname em useLocation — assim o código
// das telas fica igual ao do WMS original.
import { forwardRef, useCallback, useMemo } from 'react';
import * as RR from 'react-router-dom';

export * from 'react-router-dom';

export const BASE = '/wms/coletor';
export function comBase(to) {
    if (typeof to === 'string') return to.startsWith('/') ? (to === '/' ? BASE : BASE + to) : to;
    if (to && typeof to === 'object' && typeof to.pathname === 'string' && to.pathname.startsWith('/')) {
        return { ...to, pathname: to.pathname === '/' ? BASE : BASE + to.pathname };
    }
    return to;
}
function semBase(pathname) {
    if (pathname === BASE) return '/';
    return pathname.startsWith(BASE + '/') ? pathname.slice(BASE.length) : pathname;
}

export function useNavigate() {
    const nav = RR.useNavigate();
    return useCallback((to, opcoes) => (typeof to === 'number' ? nav(to) : nav(comBase(to), opcoes)), [nav]);
}

export function useLocation() {
    const loc = RR.useLocation();
    return useMemo(() => ({ ...loc, pathname: semBase(loc.pathname) }), [loc]);
}

export const Link = forwardRef(function Link({ to, ...resto }, ref) {
    return <RR.Link ref={ref} to={comBase(to)} {...resto} />;
});

export const NavLink = forwardRef(function NavLink({ to, end, ...resto }, ref) {
    // "/" do WMS é o endereço base: sem end, ficaria ativo em todas as telas
    return <RR.NavLink ref={ref} to={comBase(to)} end={end || to === '/'} {...resto} />;
});
