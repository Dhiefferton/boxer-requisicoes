// Laudo técnico da Garantia (fase "Em Manutenção"): prévia com os dados do card, gerar o PDF
// (modelo oficial), baixar e imprimir direto. Cada geração fica guardada como uma versão.
import { useEffect, useState } from 'react';
import { FileText, Download, Printer, Check, AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';
import { cifService } from '../../services/api';
import { Spinner } from '../ui';

const dataHora = (s) => { try { return new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return ''; } };

async function pdfDoLaudo(id) {
  const { data } = await cifService.laudoPdf(id);
  return URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
}
export async function baixarLaudo(id, nome) {
  const url = await pdfDoLaudo(id);
  const a = document.createElement('a');
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// Imprime sem abrir outra tela: o PDF vai para um quadro escondido e abre a janela de impressão
export async function imprimirLaudo(id) {
  const url = await pdfDoLaudo(id);
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  f.src = url;
  f.onload = () => setTimeout(() => {
    try { f.contentWindow.focus(); f.contentWindow.print(); }
    catch { window.open(url, '_blank'); }
  }, 300);
  document.body.appendChild(f);
  setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 10 * 60000);
}

export default function LaudoTecnico({ p, antesDeGerar, somenteVer = false, podeExcluir = true, onMudou, opcional = false }) {
  const [info, setInfo] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [ocupado, setOcupado] = useState(null);
  const [erro, setErro] = useState('');
  const [contato, setContato] = useState({});
  const chave = `${p.id}|${JSON.stringify(p.cif_valores || {})}`;

  async function carregar() {
    setCarregando(true); setErro('');
    try {
      const { data } = await cifService.laudo(p.id);
      setInfo(data);
      setContato({ documento: data.dados.documento || '', email: data.dados.email || '', telefone: data.dados.telefone || '' });
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao carregar o laudo.'); }
    finally { setCarregando(false); }
  }
  useEffect(() => { carregar(); }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps

  async function gerar() {
    if (antesDeGerar && !(await antesDeGerar())) return;
    setGerando(true); setErro('');
    try {
      const { data } = await cifService.gerarLaudo(p.id, contato);
      await carregar(); onMudou?.();
      return data.laudo;
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao gerar o laudo.'); return null; }
    finally { setGerando(false); }
  }
  const nomeArq = (v) => `Laudo tecnico ${String(info?.dados?.servico || p.id).replace(/[^\w.-]/g, '')} v${v.versao}.pdf`;
  async function excluir(v) {
    if (!confirm(`Excluir a versão ${v.versao} do laudo técnico? O PDF desta versão é apagado e não volta.`)) return;
    setOcupado(`excluir-${v.id}`); setErro('');
    try { await cifService.excluirLaudo(v.id); await carregar(); onMudou?.(); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao excluir o laudo.'); }
    finally { setOcupado(null); }
  }
  async function acao(tipo, v) {
    setOcupado(`${tipo}-${v.id}`); setErro('');
    try { tipo === 'baixar' ? await baixarLaudo(v.id, nomeArq(v)) : await imprimirLaudo(v.id); }
    catch { setErro('Não foi possível abrir o PDF do laudo.'); }
    finally { setOcupado(null); }
  }
  async function gerarE(tipo) {
    const l = await gerar();
    if (l) await acao(tipo, l);
  }

  const d = info?.dados || {};
  const ultimo = info?.versoes?.[0];
  const linha = (rot, val) => (
    <div className="flex gap-2 text-[11px]"><span className="w-[92px] shrink-0 text-[var(--c-suave)]">{rot}</span><span className="text-[var(--c-texto)] break-words min-w-0">{val || '—'}</span></div>
  );
  const inp = (k, rot) => (
    <label className="flex gap-2 items-center text-[11px]"><span className="w-[92px] shrink-0 text-[var(--c-suave)]">{rot}</span>
      <input value={contato[k] ?? ''} onChange={e => setContato(c => ({ ...c, [k]: e.target.value }))}
        className="flex-1 min-w-0 rounded-md border border-[var(--c-borda)] bg-[var(--c-fundo)] px-2 py-1 text-[11px] text-[var(--c-texto)]" /></label>
  );
  const btn = 'flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40';

  return (
    <div className="rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <FileText size={15} className="text-[var(--c-destaque)]" />
        <p className="text-sm font-bold text-[var(--c-texto)] flex-1">Laudo técnico</p>
        <button onClick={carregar} disabled={carregando} title="Atualizar" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]"><RefreshCw size={13} /></button>
      </div>
      {somenteVer && info && !info.versoes?.length && <p className="text-[11px] text-[var(--c-suave)]">Nenhum laudo gerado.</p>}
      {carregando && !info ? <p className="flex items-center gap-2 text-[11px] text-[var(--c-suave)]"><Spinner size={12} /> Montando o laudo…</p> : info && <>
        {!somenteVer && <>
        {ultimo && info.em_dia
          ? <p className="flex items-center gap-1.5 text-[11px] font-semibold text-green-600"><Check size={13} /> Laudo em dia (versão {ultimo.versao}){opcional ? '.' : ' — o card já pode sair de Em Manutenção.'}</p>
          : ultimo
          ? <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600"><AlertTriangle size={13} /> Os dados mudaram depois da versão {ultimo.versao}. {opcional ? 'Gere de novo se for usar o laudo.' : 'Gere o laudo de novo.'}</p>
          : opcional
          ? <p className="text-[11px] text-[var(--c-suave)]">Perda de garantia: o laudo é opcional para mover o card.</p>
          : <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600"><AlertTriangle size={13} /> Gere o laudo antes de mover o card.</p>}
        {info.faltando?.length > 0 && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-2 text-[11px] text-red-500">
            Falta no card: {info.faltando.join('; ')}.
          </div>
        )}
        <div className="space-y-1">
          {linha('Nº de serviço', d.servico)}
          {linha('Cliente', d.cliente)}
          {inp('documento', 'CPF/CNPJ')}
          {inp('email', 'E-mail')}
          {inp('telefone', 'Telefone')}
          {linha('Modelo', d.modelo)}
          {linha('Nº de série', d.serie)}
          {linha('Estado físico', d.estado)}
          {linha('Acessórios', d.acompanha ? `Sim — ${d.acessorios}` : 'Não')}
          {linha('Causa', d.causa)}
          {linha(`Defeito${d.defeito_manual ? ' (escrito)' : ''}`, d.defeito)}
          {linha(`Causas${d.causas_manual ? ' (escrito)' : ''}`, d.causas)}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button onClick={gerar} disabled={gerando || info.faltando?.length > 0}
            className={`${btn} border-[var(--c-destaque)]/50 bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25`}>
            {gerando ? <Spinner size={12} /> : <FileText size={12} />} Gerar
          </button>
          <button onClick={() => (info.em_dia && ultimo ? acao('baixar', ultimo) : gerarE('baixar'))} disabled={gerando || !!ocupado || (!info.em_dia && info.faltando?.length > 0)}
            className={`${btn} border-[var(--c-borda)] text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40`}><Download size={12} /> Baixar PDF</button>
          <button onClick={() => (info.em_dia && ultimo ? acao('imprimir', ultimo) : gerarE('imprimir'))} disabled={gerando || !!ocupado || (!info.em_dia && info.faltando?.length > 0)}
            className={`${btn} border-[var(--c-borda)] text-[var(--c-texto)] hover:bg-[var(--c-borda)]/40`}><Printer size={12} /> Imprimir</button>
        </div>
        <p className="text-[10px] text-[var(--c-suave)]">Baixar/Imprimir usam o laudo em dia; se os dados mudaram, geram uma versão nova antes.</p>
        </>}
        {info.versoes?.length > 0 && (
          <div className="pt-2 border-t border-[var(--c-borda)] space-y-1">
            <p className="text-[10px] uppercase tracking-wide text-[var(--c-suave)]">Versões</p>
            {info.versoes.map(v => (
              <div key={v.id} className="flex items-center gap-2 text-[11px]">
                <span className={`font-semibold ${v.em_dia ? 'text-green-600' : 'text-[var(--c-suave)]'}`}>v{v.versao}</span>
                <span className="flex-1 truncate text-[var(--c-suave)]">{dataHora(v.criado_em)}{v.criado_por_nome ? ` · ${v.criado_por_nome}` : ''}</span>
                <button onClick={() => acao('baixar', v)} disabled={!!ocupado} title="Baixar PDF" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]">
                  {ocupado === `baixar-${v.id}` ? <Spinner size={11} /> : <Download size={12} />}</button>
                <button onClick={() => acao('imprimir', v)} disabled={!!ocupado} title="Imprimir" className="p-1 text-[var(--c-suave)] hover:text-[var(--c-texto)]">
                  {ocupado === `imprimir-${v.id}` ? <Spinner size={11} /> : <Printer size={12} />}</button>
                {podeExcluir && <button onClick={() => excluir(v)} disabled={!!ocupado} title="Excluir esta versão" className="p-1 text-[var(--c-suave)] hover:text-red-500">
                  {ocupado === `excluir-${v.id}` ? <Spinner size={11} /> : <Trash2 size={12} />}</button>}
              </div>
            ))}
          </div>
        )}
      </>}
      {erro && <p className="text-[11px] text-red-500">{erro}</p>}
    </div>
  );
}
