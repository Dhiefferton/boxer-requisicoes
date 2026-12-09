// ============================================================
// wms/WmsApp.jsx — Armazém (WMS) dentro do Boxer Operações (rota /wms/*)
// ============================================================
// Igual ao Frotas: as telas abrem aqui dentro, com a barra lateral do Operações e login único.
// As telas são cópia do repositório boxer-wms (wms-dashboard → wms/painel, wms-coletor → wms/coletor)
// e continuam falando com a MESMA API do WMS (boxer-wms-api, VITE_WMS_API_URL) e o mesmo banco.
//  • /wms/...          → painel (Mapa de ruas, Produtos, Ordens de separação, Envios, Inventário...)
//  • /wms/coletor/...  → coletor (Separação, Conferência e embarque, Picking, Recebimento...)
// 09/12/2026: o login é sempre pelo Operações; os endereços separados do painel e do coletor só redirecionam para cá.
// ============================================================
import { useState } from 'react';
import { Routes, Route } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { conferirDonoSessaoWms } from './sso.js';
import PainelWms from './painel/App.jsx';
import ColetorWms from './coletor/App.jsx';
import './painel/styles/global.escopo.css';
import './coletor/styles/global.escopo.css';

// Etiquetas e impressões do WMS desenham num #print-root fora da tela (só aparece na impressão)
function garantirPrintRoot() {
    if (typeof document !== 'undefined' && !document.getElementById('print-root')) {
        const el = document.createElement('div');
        el.id = 'print-root';
        document.body.appendChild(el);
    }
}

export default function WmsApp() {
    const { usuario } = useAuth();
    // Antes de montar o WMS: sessão do WMS guardada é de outra pessoa? descarta (abre com o login de quem está aqui)
    useState(() => { conferirDonoSessaoWms(usuario?.id); garantirPrintRoot(); return true; });
    return (
        <Routes>
            <Route path="coletor/*" element={<div className="wms-coletor"><ColetorWms /></div>} />
            <Route path="*" element={<div className="wms-painel"><PainelWms /></div>} />
        </Routes>
    );
}
