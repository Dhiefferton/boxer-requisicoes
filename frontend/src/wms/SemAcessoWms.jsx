// Aviso quando a pessoa não consegue abrir o WMS dentro do Operações (no lugar da antiga tela de login do WMS).
// Igual ao Frotas: o acesso é liberado em Admin › Usuários › Editar › Armazém (WMS).
import { Warehouse, RefreshCw } from 'lucide-react';
import { useAuth as useAuthOperacoes } from '../context/AuthContext';

export default function SemAcessoWms({ erro, aoTentar }) {
    const { usuario } = useAuthOperacoes();
    const semPerfil = erro === 'sem_perfil';
    const admin = usuario?.perfil === 'admin';
    return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
            <div className="max-w-md w-full rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-6 text-center space-y-3">
                <span className="mx-auto w-12 h-12 rounded-xl flex items-center justify-center bg-[var(--c-destaque)]">
                    <Warehouse size={24} className="text-white" />
                </span>
                <p className="text-base font-semibold text-[var(--c-texto)]">
                    {semPerfil ? 'Você ainda não tem acesso ao Armazém (WMS)' : 'Não consegui abrir o Armazém (WMS)'}
                </p>
                <p className="text-sm text-[var(--c-suave)]">
                    {semPerfil
                        ? (admin
                            ? 'Escolha o seu perfil do WMS em Admin › Usuários › Editar › Armazém (WMS) e abra de novo.'
                            : 'Peça ao administrador para escolher o seu perfil do WMS em Admin › Usuários.')
                        : erro}
                </p>
                <div className="flex gap-2 justify-center pt-1">
                    <button type="button" onClick={aoTentar} style={{ background: 'var(--c-destaque)', color: '#fff', border: 'none' }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-[var(--c-destaque)] text-white hover:bg-[var(--c-destaque-h)]">
                        <RefreshCw size={14} /> Tentar de novo
                    </button>
                    {semPerfil && admin && (
                        <a href="/admin" className="px-4 py-2 rounded-xl text-sm font-medium border border-[var(--c-borda)] text-[var(--c-texto)]">Abrir Admin</a>
                    )}
                </div>
            </div>
        </div>
    );
}
