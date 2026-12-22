import { linkErp, nomeErp } from '../../../lib/linksErp';
// Badge "NF 123" que abre a nota de entrada direto no ZenERP (nova aba).

export default function LinkNfZen({ nota }) {
    const texto = `NF ${nota?.numero ?? ''}`.trim();
    if (!nota?.id) return <span className="badge accent">{texto}</span>;
    return (
        <a
            className="badge accent"
            href={linkErp('notaEntrada', nota.id)}
            target="_blank"
            rel="noopener noreferrer"
            title={`Abrir a nota no ${nomeErp()}`}
            style={{ textDecoration: 'underline', cursor: 'pointer' }}
        >
            {texto} ↗
        </a>
    );
}
