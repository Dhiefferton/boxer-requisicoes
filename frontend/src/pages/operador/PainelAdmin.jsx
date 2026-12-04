// ============================================================
// pages/operador/PainelAdmin.jsx
// ============================================================
import { useState, useEffect, useRef, Fragment } from 'react';
import { UserPlus, RefreshCw, Check, X, Users, Package, Upload, FileDown, Plus, Pencil, Trash2, Search, Building2, Activity } from 'lucide-react';
import * as XLSX from 'xlsx';
import api, { adminService, materiaisService, fornecedoresService, materialFornecedoresService } from '../../services/api';

// CNPJ (14 dígitos) ou CPF (11) com máscara enquanto digita
function mascaraDocumento(v) {
  const d = String(v || '').replace(/\D/g, '').slice(0, 14);
  if (d.length <= 11) return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
}
import { Button, Spinner } from '../../components/ui';
import { NIVEIS, nomeNivel, BOTOES, botaoPadrao, telasComQuadros } from '../../utils/telas';
import { useTelas, NomeTela } from '../../utils/nomesTelas';

// ── Telas do colaborador (no Editar usuário) ──────────────────
// Por tela: padrão do perfil / sem acesso / só ver / ver e mexer. Admin vê e mexe em tudo.
function TelasDoColaborador({ formEdit, setFormEdit, editando, departamentos }) {
  const { quadros, nomes } = useTelas();
  const listaTelas = telasComQuadros(quadros, nomes); // inclui as telas criadas e os nomes renomeados
  const telas = formEdit.telas || {};
  const simulado = { perfil: formEdit.perfil, email: editando?.email,
    departamento_nome: departamentos.find(d => String(d.id) === String(formEdit.departamento_id))?.nome || '' };
  const mudar = (chave, valor) => setFormEdit(f => {
    const t = { ...(f.telas || {}) };
    if (valor) t[chave] = valor; else delete t[chave];
    return { ...f, telas: t };
  });
  const botoes = telas._botoes || {};
  const ligado = (chave) => (typeof botoes[chave] === 'boolean' ? botoes[chave] : botaoPadrao(simulado, chave));
  // Marcar/desmarcar: igual ao padrão volta a "sem escolha"
  const alternarBotao = (chave) => setFormEdit(f => {
    const t = { ...(f.telas || {}) };
    const b = { ...(t._botoes || {}) };
    const novo = !ligado(chave);
    if (novo === botaoPadrao(simulado, chave)) delete b[chave]; else b[chave] = novo;
    if (Object.keys(b).length) t._botoes = b; else delete t._botoes;
    return { ...f, telas: t };
  });
  const cor = (v) => v === 'editar' ? 'text-green-400' : v === 'ver' ? 'text-amber-400' : 'text-[var(--c-suave)]';
  return (
    <div className="rounded-xl border border-[var(--c-borda)] p-3 space-y-2">
      <div className="flex items-center gap-2">
        <p className="text-xs font-semibold text-[var(--c-texto)] flex-1">Telas e botões que pode ver e mexer</p>
        {Object.keys(telas).length > 0 && formEdit.perfil !== 'admin' && (
          <button type="button" onClick={() => setFormEdit(f => ({ ...f, telas: {} }))} className="text-[11px] text-[var(--c-suave)] hover:text-[var(--c-texto)]">Voltar tudo ao padrão</button>
        )}
      </div>
      {formEdit.perfil === 'admin' ? (
        <p className="text-[11px] text-[var(--c-suave)]">Admin vê e mexe em todas as telas e tem todos os botões.</p>
      ) : (
        <>
          <p className="text-[11px] text-[var(--c-suave)]">"Padrão" segue o perfil e o setor (como era antes). A mudança vale em até 30 segundos.</p>
          <div className="divide-y divide-[var(--c-borda)]">
            {listaTelas.map(t => {
              const padrao = t.legado(simulado);
              const atual = telas[t.chave] || '';
              const dela = BOTOES.filter(b => b.tela === t.chave);
              return (
                <div key={t.chave} className="py-1.5">
                <div className="flex items-center gap-2">
                  <span className="flex-1 min-w-0 text-xs text-[var(--c-texto)] truncate">{t.nome}</span>
                  <select value={atual} onChange={e => mudar(t.chave, e.target.value)}
                    className={`w-40 shrink-0 bg-[var(--c-fundo)] border border-[var(--c-borda)] rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-[var(--c-destaque)] ${cor(atual || padrao)}`}>
                    <option value="">Padrão ({nomeNivel(padrao)})</option>
                    {NIVEIS.map(n => <option key={n.valor} value={n.valor}>{n.nome}</option>)}
                  </select>
                </div>
                {dela.length > 0 && (atual || padrao) !== 'nenhum' && (
                  <div className="mt-1.5 ml-2 pl-2 border-l border-[var(--c-borda)] space-y-1">
                    <p className="text-[10px] uppercase tracking-wide text-[var(--c-suave)]">Botões</p>
                    {dela.map(b => (
                      <label key={b.chave} className="flex items-center gap-2 text-[11px] text-[var(--c-texto)] cursor-pointer">
                        <input type="checkbox" checked={ligado(b.chave)} onChange={() => alternarBotao(b.chave)} className="accent-[var(--c-destaque)]" />
                        <span className="flex-1">{b.nome}</span>
                        {typeof botoes[b.chave] !== 'boolean' && <span className="text-[10px] text-[var(--c-suave)]">padrão</span>}
                      </label>
                    ))}
                  </div>
                )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ── Aba Usuários ─────────────────────────────────────────────
function AbaUsuarios() {
  const [usuarios,      setUsuarios]      = useState([]);
  const [departamentos, setDepartamentos] = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [criando,       setCriando]       = useState(false);
  const [editando,      setEditando]      = useState(null);
  const [frotasEdit,    setFrotasEdit]    = useState({ carregado: false }); // acesso ao Frotas do usuário em edição
  const [wmsEdit,       setWmsEdit]       = useState({ carregado: false }); // acesso ao Armazém (WMS) do usuário em edição
  const [busca,         setBusca]         = useState('');
  const [form,          setForm]          = useState({ nome: '', email: '', senha: '', perfil: 'colaborador', departamento_id: '' });
  const [formEdit,      setFormEdit]      = useState({ email: '', email_recuperacao: '', senha: '', perfil: 'colaborador', departamento_id: '', telas: {} });
  // Pedidos de nova senha ("Esqueci minha senha" de quem não tem e-mail real)
  const [pedidosSenha,  setPedidosSenha]  = useState([]);
  const [senhaGerada,   setSenhaGerada]   = useState(null); // { nome, senha }
  const carregarPedidosSenha = () => adminService.pedidosSenha().then(r => setPedidosSenha(r.data.pedidos || [])).catch(() => {});
  useEffect(() => { carregarPedidosSenha(); }, []);
  async function resolverPedido(p, descartar = false) {
    try {
      const { data } = await adminService.resolverPedidoSenha(p.id, descartar);
      if (data.senha) setSenhaGerada({ nome: p.nome, senha: data.senha });
      carregarPedidosSenha();
    } catch (err) { alert(err.response?.data?.erro || 'Erro ao atender o pedido.'); }
  }
  const [erro,          setErro]          = useState('');
  const [erroEdit,      setErroEdit]      = useState('');
  const [salvando,      setSalvando]      = useState(false);
  const [salvandoEdit,  setSalvandoEdit]  = useState(false);
  const [excluindo,     setExcluindo]     = useState(null);

  async function carregar() {
    setLoading(true);
    try {
      const [u, d] = await Promise.all([adminService.listarUsuarios(), adminService.departamentos()]);
      setUsuarios(u.data.usuarios);
      setDepartamentos(d.data.departamentos);
    } finally { setLoading(false); }
  }

  useEffect(() => { carregar(); }, []);

  async function handleCriar(e) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      await adminService.criarUsuario({
        ...form,
        departamento_id: form.departamento_id ? parseInt(form.departamento_id) : null,
      });
      setCriando(false);
      setForm({ nome: '', email: '', senha: '', perfil: 'colaborador', departamento_id: '' });
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro || 'Erro ao criar usuário.');
    } finally { setSalvando(false); }
  }

  async function handleEditar(e) {
    e.preventDefault();
    setErroEdit('');
    setSalvandoEdit(true);
    try {
      const payload = {};
      if (formEdit.nome !== undefined) payload.nome = formEdit.nome;
      if (formEdit.email)  payload.email  = formEdit.email;
      payload.email_recuperacao = formEdit.email_recuperacao || '';
      if (formEdit.senha)  payload.senha  = formEdit.senha;
      if (formEdit.perfil) payload.perfil = formEdit.perfil;
      if (formEdit.departamento_id !== undefined) payload.departamento_id = formEdit.departamento_id ? parseInt(formEdit.departamento_id) : null;
      payload.telas = formEdit.telas || {}; // telas escolhidas (vazio = padrão do perfil)
      await adminService.atualizarUsuario(editando.id, payload);
      // Acesso ao Frotas (perfil e cargo): grava na ficha do Frotas só se mudou
      const fr = frotasEdit;
      if (fr?.carregado && fr.configurado && (fr.perfil !== fr.perfilOriginal || (fr.perfil !== 'nenhum' && (fr.cargo !== fr.cargoOriginal || (formEdit.nome || '').trim() !== (editando.nome || '').trim())))) {
        try { await adminService.salvarAcessoFrotas(editando.id, { perfil: fr.perfil, cargo: fr.cargo }); }
        catch (err) { setErroEdit(`Usuário salvo, mas o Frotas não: ${err.response?.data?.erro || err.message}`); carregar(); return; }
      }
      // Acesso ao Armazém (WMS): grava no WMS só se o perfil mudou
      const wm = wmsEdit;
      if (wm?.carregado && wm.configurado && wm.perfil !== wm.perfilOriginal) {
        try { await adminService.salvarAcessoWms(editando.id, { perfil: wm.perfil }); }
        catch (err) { setErroEdit(`Usuário salvo, mas o WMS não: ${err.response?.data?.erro || err.message}`); carregar(); return; }
      }
      setEditando(null);
      carregar();
    } catch (err) {
      setErroEdit(err.response?.data?.erro || 'Erro ao atualizar usuário.');
    } finally { setSalvandoEdit(false); }
  }

  async function handleExcluir(u) {
    if (!confirm(`Excluir o usuário "${u.nome}"? As requisições serão mantidas.`)) return;
    setExcluindo(u.id);
    try {
      await api.delete(`/admin/usuarios/${u.id}`);
      setUsuarios(prev => prev.filter(x => x.id !== u.id));
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao excluir usuário.');
    } finally { setExcluindo(null); }
  }

  function abrirEdicao(u) {
    setEditando(u);
    setFormEdit({ nome: u.nome || '', email: u.email, email_recuperacao: u.email_recuperacao || '', senha: '', perfil: u.perfil, departamento_id: u.departamento_id || '', telas: { ...(u.telas || {}) } });
    setErroEdit('');
    setFrotasEdit({ carregado: false });
    adminService.acessoFrotas(u.id).then(({ data }) => {
      const f = data?.ficha;
      const perfil = f && f.ativo !== false ? f.perfil : 'nenhum';
      setFrotasEdit({ carregado: true, configurado: !!data?.configurado, email: data?.email || null,
        perfil, perfilOriginal: perfil, cargo: f?.cargo || '', cargoOriginal: f?.cargo || '' });
    }).catch(err => setFrotasEdit({ carregado: true, configurado: false, erro: err.response?.data?.erro || 'Não consegui ler o Frotas.' }));
    setWmsEdit({ carregado: false });
    adminService.acessoWms(u.id).then(({ data }) => {
      const c = data?.colaborador;
      const perfil = c && c.ativo !== false ? c.perfil : 'nenhum';
      setWmsEdit({ carregado: true, configurado: !!data?.configurado, erro: data?.erro, email: data?.email || null,
        perfis: data?.perfis || [], perfil, perfilOriginal: perfil });
    }).catch(err => setWmsEdit({ carregado: true, configurado: false, erro: err.response?.data?.erro || 'Não consegui ler o WMS.' }));
  }

  async function toggleAtivo(usuario) {
    await adminService.atualizarUsuario(usuario.id, { ativo: !usuario.ativo });
    setUsuarios(prev => prev.map(u => u.id === usuario.id ? { ...u, ativo: !u.ativo } : u));
  }

  // Filtra por nome ou departamento
  const usuariosFiltrados = usuarios.filter(u => {
    if (!busca) return true;
    const b = busca.toLowerCase();
    return (
      u.nome.toLowerCase().includes(b) ||
      (u.departamento_nome || '').toLowerCase().includes(b) ||
      u.email.toLowerCase().includes(b)
    );
  });

  const inputClass = `w-full bg-[var(--c-borda)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl px-3 py-2 text-sm placeholder:text-[var(--c-suave)] focus:outline-none focus:border-[var(--c-destaque)] focus:ring-1 focus:ring-[var(--c-destaque)]/30`;

  return (
    <div className="space-y-4">
      {(pedidosSenha.length > 0 || senhaGerada) && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
          <p className="text-sm font-semibold text-[var(--c-texto)]">Pedidos de nova senha {pedidosSenha.length > 0 && `(${pedidosSenha.length})`}</p>
          {senhaGerada && (
            <div className="rounded-lg bg-green-500/10 border border-green-500/30 p-2.5 text-sm text-[var(--c-texto)] flex items-center gap-2 flex-wrap">
              <span>Senha provisória de <b>{senhaGerada.nome}</b>:</span>
              <span className="font-mono font-bold text-base select-all">{senhaGerada.senha}</span>
              <span className="text-xs text-[var(--c-suave)]">Passe para o colaborador. No primeiro acesso ele cria a senha dele.</span>
              <button onClick={() => setSenhaGerada(null)} className="ml-auto text-xs text-[var(--c-suave)] hover:text-[var(--c-texto)]">fechar</button>
            </div>
          )}
          {pedidosSenha.map(p => (
            <div key={p.id} className="flex items-center gap-2 flex-wrap text-sm">
              <span className="font-medium text-[var(--c-texto)]">{p.nome}</span>
              <span className="text-xs text-[var(--c-suave)]">{p.email} · {new Date(p.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{p.motivo ? ` · ${p.motivo}` : ''}</span>
              <span className="ml-auto flex gap-2">
                <button onClick={() => resolverPedido(p)} className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--c-destaque)] text-white">Gerar senha provisória</button>
                <button onClick={() => resolverPedido(p, true)} className="px-2.5 py-1 rounded-lg text-xs text-[var(--c-suave)] hover:text-[var(--c-texto)]">Descartar</button>
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <p className="text-sm text-[var(--c-suave)]">{usuariosFiltrados.length} de {usuarios.length} usuário(s)</p>
        <div className="flex gap-2">
          <button onClick={carregar} className="p-2 rounded-xl text-[var(--c-suave)] hover:bg-[var(--c-borda)] transition-colors"><RefreshCw size={15} /></button>
          <Button size="sm" onClick={() => setCriando(!criando)}>
            <UserPlus size={14} />{criando ? 'Cancelar' : 'Novo usuário'}
          </Button>
        </div>
      </div>

      {/* Campo de busca */}
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)]" />
        <input
          type="search"
          placeholder="Buscar por nome, e-mail ou departamento..."
          value={busca}
          onChange={e => setBusca(e.target.value)}
          className="w-full bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl pl-9 pr-4 py-2.5 text-sm placeholder:text-[var(--c-suave)] focus:outline-none focus:border-[var(--c-destaque)] transition-colors"
        />
        {busca && <button onClick={() => setBusca('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)]"><X size={14} /></button>}
      </div>

      {/* Formulário de criação */}
      {criando && (
        <div className="bg-[var(--c-cartao)] border border-[var(--c-borda)] rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--c-texto)]">Novo usuário</h3>
          <form onSubmit={handleCriar} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={form.nome}  onChange={e => setForm(f => ({...f, nome: e.target.value}))}  placeholder="Nome completo"  className={inputClass} required />
            <input value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))} placeholder="E-mail"        className={inputClass} type="email" required />
            <input value={form.senha} onChange={e => setForm(f => ({...f, senha: e.target.value}))} placeholder="Senha inicial" className={inputClass} type="password" required minLength={6} />
            <select value={form.perfil} onChange={e => setForm(f => ({...f, perfil: e.target.value}))} className={inputClass}>
              <option value="colaborador">Colaborador</option>
              <option value="operador">Operador</option>
              <option value="admin">Admin</option>
            </select>
            <select value={form.departamento_id} onChange={e => setForm(f => ({...f, departamento_id: e.target.value}))} className={inputClass}>
              <option value="">— Departamento —</option>
              {departamentos.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
            </select>
            <div className="flex gap-2 items-end">
              {erro && <p className="text-xs text-red-400 flex-1">{erro}</p>}
              <Button type="submit" loading={salvando} className="ml-auto">Criar</Button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de edição */}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-lg min-w-0 max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="font-semibold text-[var(--c-texto)]">Editar usuário</h3>
              <p className="text-xs text-[var(--c-suave)] mt-0.5">{editando.nome}</p>
            </div>
            <form onSubmit={handleEditar} className="space-y-3">
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">Nome</label>
                <input value={formEdit.nome ?? ''} onChange={e => setFormEdit(f => ({...f, nome: e.target.value}))} placeholder="Nome do usuário" className={inputClass} required minLength={2} maxLength={150} />
              </div>
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">E-mail</label>
                <input value={formEdit.email} onChange={e => setFormEdit(f => ({...f, email: e.target.value}))} placeholder="novo@email.com" className={inputClass} type="email" />
              </div>
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">E-mail para recuperação de senha</label>
                <input value={formEdit.email_recuperacao} onChange={e => setFormEdit(f => ({...f, email_recuperacao: e.target.value}))} placeholder="e-mail real do colaborador" className={inputClass} type="email" />
                <p className="text-[10px] text-[var(--c-suave)] mt-1">É para onde vai o link do "Esqueci minha senha". Sem ele, o pedido chega aqui para o admin.</p>
              </div>
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">Nova senha (deixe em branco para manter)</label>
                <input value={formEdit.senha} onChange={e => setFormEdit(f => ({...f, senha: e.target.value}))} placeholder="mínimo 6 caracteres" className={inputClass} type="password" />
              </div>
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">Perfil</label>
                <select value={formEdit.perfil} onChange={e => setFormEdit(f => ({...f, perfil: e.target.value}))} className={inputClass}>
                  <option value="colaborador">Colaborador</option>
                  <option value="operador">Operador</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">Departamento</label>
                <select value={formEdit.departamento_id} onChange={e => setFormEdit(f => ({...f, departamento_id: e.target.value}))} className={inputClass}>
                  <option value="">— Sem departamento —</option>
                  {departamentos.map(d => <option key={d.id} value={d.id}>{d.nome}</option>)}
                </select>
              </div>
              <TelasDoColaborador formEdit={formEdit} setFormEdit={setFormEdit} editando={editando} departamentos={departamentos} />
              {/* Acesso ao Frotas (antes era a tela Usuários do Frotas) */}
              <div className="rounded-xl border border-[var(--c-borda)] p-3 space-y-2">
                <p className="text-xs font-semibold text-[var(--c-texto)]">Frotas</p>
                {!frotasEdit.carregado ? <p className="text-[11px] text-[var(--c-suave)]">Lendo o acesso ao Frotas…</p>
                  : !frotasEdit.configurado ? <p className="text-[11px] text-[var(--c-suave)]">{frotasEdit.erro || 'O Frotas ainda não está ligado neste servidor.'}</p>
                  : <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="text-[11px] text-[var(--c-suave)] space-y-1">Perfil no Frotas
                        <select value={frotasEdit.perfil} onChange={e => setFrotasEdit(f => ({ ...f, perfil: e.target.value }))} className={inputClass}>
                          <option value="nenhum">Sem acesso</option>
                          <option value="gestor">Gestor</option>
                          <option value="operador">Operador Logística</option>
                          <option value="operador_comex">Operador Comex</option>
                          <option value="motorista">Motorista</option>
                        </select>
                      </label>
                      <label className="text-[11px] text-[var(--c-suave)] space-y-1">Cargo
                        <input value={frotasEdit.cargo} disabled={frotasEdit.perfil === 'nenhum'} onChange={e => setFrotasEdit(f => ({ ...f, cargo: e.target.value }))}
                          placeholder="Ex.: Motorista" className={`${inputClass} disabled:opacity-50`} />
                      </label>
                    </div>
                    <p className="text-[10px] text-[var(--c-suave)]">Conta no Frotas: {frotasEdit.email || '—'}. Entra pelo login do Boxer Operações (sem senha própria).</p>
                  </>}
              </div>
              {/* Acesso ao Armazém (WMS): igual ao Frotas, entra pelo login do Operações */}
              <div className="rounded-xl border border-[var(--c-borda)] p-3 space-y-2">
                <p className="text-xs font-semibold text-[var(--c-texto)]">Armazém (WMS)</p>
                {!wmsEdit.carregado ? <p className="text-[11px] text-[var(--c-suave)]">Lendo o acesso ao WMS…</p>
                  : !wmsEdit.configurado ? <p className="text-[11px] text-[var(--c-suave)]">{wmsEdit.erro || 'O WMS ainda não está ligado neste servidor.'}</p>
                  : <>
                    <label className="text-[11px] text-[var(--c-suave)] space-y-1 block">Perfil no WMS
                      <select value={wmsEdit.perfil} onChange={e => setWmsEdit(f => ({ ...f, perfil: e.target.value }))} className={inputClass}>
                        <option value="nenhum">Sem acesso</option>
                        {(wmsEdit.perfis || []).map(p => <option key={p.chave} value={p.chave}>{p.nome}</option>)}
                        {wmsEdit.perfil !== 'nenhum' && !(wmsEdit.perfis || []).some(p => p.chave === wmsEdit.perfil) && <option value={wmsEdit.perfil}>{wmsEdit.perfil}</option>}
                      </select>
                    </label>
                    <p className="text-[10px] text-[var(--c-suave)]">Conta no WMS: {wmsEdit.email || '—'}. Entra pelo login do Boxer Operações (sem senha própria). Lembre de liberar a tela "Armazém (WMS)" acima.</p>
                  </>}
              </div>
              {erroEdit && <p className="text-xs text-red-400">{erroEdit}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setEditando(null)} className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-[var(--c-borda)] text-[var(--c-suave)] hover:text-[var(--c-texto)]">Cancelar</button>
                <button type="submit" disabled={salvandoEdit} className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-[var(--c-destaque)] text-white hover:bg-[var(--c-destaque-h)] disabled:opacity-40">
                  {salvandoEdit ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lista de usuários */}
      {loading ? <div className="flex justify-center py-8"><Spinner className="text-[var(--c-destaque)]" /></div> : (
        <div className="space-y-2">
          {usuariosFiltrados.map(u => (
            <div key={u.id} className={`flex flex-wrap sm:flex-nowrap items-center gap-3 bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl px-3 sm:px-4 py-3 ${!u.ativo ? 'opacity-50' : ''}`}>
              <div className="w-8 h-8 rounded-full bg-[var(--c-destaque)]/20 flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-[var(--c-destaque)]">{u.nome.charAt(0).toUpperCase()}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--c-texto)] truncate">{u.nome}</p>
                <p className="text-xs text-[var(--c-suave)] break-all">{u.email} · <span className="capitalize">{u.perfil}</span>{u.departamento_nome ? ` · ${u.departamento_nome}` : ''}
                  {u.perfil !== 'admin' && Object.keys(u.telas || {}).filter(k => k !== '_botoes').length > 0 && <span className="ml-1.5 text-[10px] font-semibold rounded px-1.5 py-0.5 bg-[var(--c-destaque)]/10 text-[var(--c-destaque)]">{Object.keys(u.telas).filter(k => k !== '_botoes').length} tela(s) personalizada(s)</span>}
                  {u.perfil !== 'admin' && Object.keys(u.telas?._botoes || {}).length > 0 && <span className="ml-1.5 text-[10px] font-semibold rounded px-1.5 py-0.5 bg-emerald-500/10 text-emerald-400">{Object.keys(u.telas._botoes).length} botão(ões) personalizado(s)</span>}</p>
              </div>
              <div className="flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
                <button onClick={() => abrirEdicao(u)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--c-destaque)]/10 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/20 transition-colors">
                  <Pencil size={12} /> Editar
                </button>
                <button onClick={() => toggleAtivo(u)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${u.ativo ? 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20' : 'bg-green-500/10 text-green-400 hover:bg-green-500/20'}`}>
                  {u.ativo ? 'Desativar' : 'Ativar'}
                </button>
                <button onClick={() => handleExcluir(u)} disabled={excluindo === u.id}
                  className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40" title="Excluir usuário">
                  {excluindo === u.id ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Aba Departamentos ────────────────────────────────────────
function AbaDepartamentos() {
  const [departamentos, setDepartamentos] = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [criando,       setCriando]       = useState(false);
  const [editando,      setEditando]      = useState(null);
  const [form,          setForm]          = useState({ nome: '', codigo: '' });
  const [formEdit,      setFormEdit]      = useState({ nome: '', codigo: '' });
  const [erro,          setErro]          = useState('');
  const [erroEdit,      setErroEdit]      = useState('');
  const [salvando,      setSalvando]      = useState(false);
  const [salvandoEdit,  setSalvandoEdit]  = useState(false);
  const [busca,         setBusca]         = useState('');

  async function carregar() {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/departamentos');
      setDepartamentos(data.departamentos);
    } finally { setLoading(false); }
  }

  useEffect(() => { carregar(); }, []);

  async function handleCriar(e) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      await api.post('/admin/departamentos', form);
      setCriando(false);
      setForm({ nome: '', codigo: '' });
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro || 'Erro ao criar departamento.');
    } finally { setSalvando(false); }
  }

  async function handleEditar(e) {
    e.preventDefault();
    setErroEdit('');
    setSalvandoEdit(true);
    try {
      await api.patch(`/admin/departamentos/${editando.id}`, formEdit);
      setEditando(null);
      carregar();
    } catch (err) {
      setErroEdit(err.response?.data?.erro || 'Erro ao atualizar.');
    } finally { setSalvandoEdit(false); }
  }

  async function toggleAtivo(d) {
    await api.patch(`/admin/departamentos/${d.id}`, { ativo: !d.ativo });
    setDepartamentos(prev => prev.map(x => x.id === d.id ? { ...x, ativo: !x.ativo } : x));
  }

  const filtrados = departamentos.filter(d =>
    !busca ||
    d.nome.toLowerCase().includes(busca.toLowerCase()) ||
    d.codigo.toLowerCase().includes(busca.toLowerCase())
  );

  const inputClass = `w-full bg-[var(--c-borda)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl px-3 py-2 text-sm placeholder:text-[var(--c-suave)] focus:outline-none focus:border-[var(--c-destaque)] focus:ring-1 focus:ring-[var(--c-destaque)]/30`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-[var(--c-suave)]">{filtrados.length} de {departamentos.length} departamento(s)</p>
        <div className="flex gap-2">
          <button onClick={carregar} className="p-2 rounded-xl text-[var(--c-suave)] hover:bg-[var(--c-borda)] transition-colors"><RefreshCw size={15} /></button>
          <button onClick={() => setCriando(!criando)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25 transition-colors">
            <Plus size={13} /> {criando ? 'Cancelar' : 'Novo departamento'}
          </button>
        </div>
      </div>

      {/* Busca */}
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)]" />
        <input type="search" placeholder="Buscar por nome ou código..." value={busca} onChange={e => setBusca(e.target.value)}
          className="w-full bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl pl-9 pr-4 py-2.5 text-sm placeholder:text-[var(--c-suave)] focus:outline-none focus:border-[var(--c-destaque)] transition-colors" />
        {busca && <button onClick={() => setBusca('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)]"><X size={14} /></button>}
      </div>

      {/* Formulário criar */}
      {criando && (
        <div className="bg-[var(--c-cartao)] border border-[var(--c-borda)] rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--c-texto)]">Novo departamento</h3>
          <form onSubmit={handleCriar} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={form.nome} onChange={e => setForm(f => ({...f, nome: e.target.value}))} placeholder="Nome do departamento" className={inputClass} required />
            <input value={form.codigo} onChange={e => setForm(f => ({...f, codigo: e.target.value}))} placeholder="Código (ex: TI, RH)" className={inputClass} required />
            <div className="sm:col-span-2 flex gap-2 items-center">
              {erro && <p className="text-xs text-red-400 flex-1">{erro}</p>}
              <button type="submit" disabled={salvando} className="ml-auto flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-[var(--c-destaque)] text-white hover:bg-[var(--c-destaque-h)] disabled:opacity-40">
                {salvando ? 'Criando...' : 'Criar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal editar */}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-sm min-w-0 max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl p-4 sm:p-5 space-y-4">
            <h3 className="font-semibold text-[var(--c-texto)]">Editar departamento</h3>
            <form onSubmit={handleEditar} className="space-y-3">
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">Nome</label>
                <input value={formEdit.nome} onChange={e => setFormEdit(f => ({...f, nome: e.target.value}))} className={inputClass} required />
              </div>
              <div>
                <label className="text-xs text-[var(--c-suave)] mb-1 block">Código</label>
                <input value={formEdit.codigo} onChange={e => setFormEdit(f => ({...f, codigo: e.target.value}))} className={inputClass} required />
              </div>
              {erroEdit && <p className="text-xs text-red-400">{erroEdit}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setEditando(null)} className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-[var(--c-borda)] text-[var(--c-suave)]">Cancelar</button>
                <button type="submit" disabled={salvandoEdit} className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-[var(--c-destaque)] text-white disabled:opacity-40">
                  {salvandoEdit ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lista */}
      {loading ? <div className="flex justify-center py-8"><Spinner className="text-[var(--c-destaque)]" /></div> : (
        <div className="space-y-2">
          {filtrados.map(d => (
            <div key={d.id} className={`flex items-center gap-3 bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl px-4 py-3 ${!d.ativo ? 'opacity-50' : ''}`}>
              <div className="w-8 h-8 rounded-full bg-[var(--c-destaque)]/20 flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-[var(--c-destaque)]">{d.codigo}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--c-texto)]">{d.nome}</p>
                <p className="text-xs text-[var(--c-suave)]">{d.codigo} · {d.ativo ? 'Ativo' : 'Inativo'}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={() => { setEditando(d); setFormEdit({ nome: d.nome, codigo: d.codigo }); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--c-destaque)]/10 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/20 transition-colors">
                  <Pencil size={12} /> Editar
                </button>
                <button onClick={() => toggleAtivo(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${d.ativo ? 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20' : 'bg-green-500/10 text-green-400 hover:bg-green-500/20'}`}>
                  {d.ativo ? 'Desativar' : 'Ativar'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


// Também usada sozinha na tela Estoque (pages/operador/Estoque.jsx)
export function AbaEstoque() {
  const [materiais,    setMateriais]    = useState([]);
  const [categorias,   setCategorias]   = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [busca,        setBusca]        = useState('');
  const [editandoQtd,  setEditandoQtd]  = useState(null);
  const [editandoProd, setEditandoProd] = useState(null);
  const [salvando,     setSalvando]     = useState(false);
  const [salvandoProd, setSalvandoProd] = useState(false);
  const [erroProd,     setErroProd]     = useState('');
  const [importando,   setImportando]   = useState(false);
  const [resultado,    setResultado]    = useState(null);
  const [criando,      setCriando]      = useState(false);
  const [salvandoNovo, setSalvandoNovo] = useState(false);
  const [erroNovo,     setErroNovo]     = useState('');
  const [formNovo,     setFormNovo]     = useState({ codigo: '', descricao: '', categoria_id: '', unidade: 'UN', quantidade: 0, ca: '' });
  // CA (Certificado de Aprovação) só para a categoria EPI
  const ehEPI = (catId) => /^epi/i.test(String(categorias.find(c => String(c.id) === String(catId))?.nome || '').trim());
  const inputFileRef = useRef(null);
  const [fornsProd,     setFornsProd]    = useState([]);
  const [todosForns,    setTodosForns]   = useState([]);
  const [fornSelecionado, setFornSelecionado] = useState('');
  const [precoForn,     setPrecoForn]    = useState('');

  async function carregarFornsProd(materialId) {
    const [f, t] = await Promise.all([
      materialFornecedoresService.listar(materialId),
      fornecedoresService.listar(),
    ]);
    setFornsProd(f.data.fornecedores);
    setTodosForns(t.data.fornecedores);
    setFornSelecionado('');
    setPrecoForn('');
  }

  async function handleVincularForn() {
    if (!fornSelecionado) return;
    await materialFornecedoresService.vincular(editandoProd.id, { fornecedor_id: parseInt(fornSelecionado), preco_unitario: precoForn || null });
    carregarFornsProd(editandoProd.id);
  }

  async function handleDesvincularForn(fornId) {
    await materialFornecedoresService.desvincular(editandoProd.id, fornId);
    carregarFornsProd(editandoProd.id);
  }

  async function carregar() {
    setLoading(true);
    try {
      const [m, c] = await Promise.all([
        materiaisService.listar({ limite: 5000 }),
        materiaisService.categorias(),
      ]);
      setMateriais(m.data.materiais);
      setCategorias(c.data.categorias);
    } finally { setLoading(false); }
  }

  useEffect(() => { carregar(); }, []);

  async function salvarEstoque() {
    if (!editandoQtd) return;
    setSalvando(true);
    try {
      await api.patch(`/materiais/${editandoQtd.id}/estoque`, {
        quantidade:   parseInt(editandoQtd.quantidade),
        nivel_minimo: parseInt(editandoQtd.nivel_minimo),
      });
      setMateriais(prev => prev.map(m =>
        m.id === editandoQtd.id
          ? { ...m, quantidade: parseInt(editandoQtd.quantidade), nivel_minimo: parseInt(editandoQtd.nivel_minimo) }
          : m
      ));
      setEditandoQtd(null);
    } catch (err) {
      alert(err.response?.data?.erro || 'Erro ao salvar.');
    } finally { setSalvando(false); }
  }

  async function salvarProduto(e) {
    e.preventDefault();
    setErroProd('');
    setSalvandoProd(true);
    try {
      await api.patch(`/materiais/${editandoProd.id}`, {
        descricao:    editandoProd.descricao,
        codigo:       editandoProd.codigo,
        categoria_id: parseInt(editandoProd.categoria_id),
        unidade:      editandoProd.unidade,
        ...(ehEPI(editandoProd.categoria_id) ? { ca: editandoProd.ca || '' } : {}),
      });
      setEditandoProd(null);
      carregar();
    } catch (err) {
      setErroProd(err.response?.data?.erro || 'Erro ao salvar produto.');
    } finally { setSalvandoProd(false); }
  }

  async function handleCriarProduto(e) {
    e.preventDefault();
    setErroNovo('');
    setSalvandoNovo(true);
    try {
      const { data } = await api.post('/materiais', {
        codigo:       formNovo.codigo.toUpperCase(),
        descricao:    formNovo.descricao,
        categoria_id: parseInt(formNovo.categoria_id),
        unidade:      formNovo.unidade,
        ...(ehEPI(formNovo.categoria_id) ? { ca: formNovo.ca } : {}),
      });
      if (parseInt(formNovo.quantidade) > 0) {
        await api.patch(`/materiais/${data.material.id}/estoque`, { quantidade: parseInt(formNovo.quantidade) });
      }
      setCriando(false);
      setFormNovo({ codigo: '', descricao: '', categoria_id: '', unidade: 'UN', quantidade: 0, ca: '' });
      carregar();
    } catch (err) {
      setErroNovo(err.response?.data?.erro || 'Erro ao criar produto.');
    } finally { setSalvandoNovo(false); }
  }

  function baixarModelo() {
    const modelo = materiais.slice(0, 5).map(m => ({
      'Codigo':     m.codigo,
      'Descricao':  m.descricao,
      'Categoria':  categorias.find(c => c.id === m.categoria_id)?.nome || '',
      'Unidade':    m.unidade || 'UN',
      'Quantidade': m.quantidade ?? 0,
    }));
    const ws = XLSX.utils.json_to_sheet(modelo);
    ws['!cols'] = [{ wch: 15 }, { wch: 45 }, { wch: 20 }, { wch: 12 }, { wch: 15 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Estoque');

    // Aba de instrucoes explicando o novo formato
    const instrucoes = [
      { 'Instrucoes': 'Codigo: obrigatorio. Se ja existir, o estoque do produto e atualizado.' },
      { 'Instrucoes': 'Se o Codigo nao existir na base, um produto novo e criado automaticamente.' },
      { 'Instrucoes': 'Para produtos NOVOS, Descricao e Categoria sao obrigatorias.' },
      { 'Instrucoes': `Categorias validas: ${categorias.map(c => c.nome).join(', ')}` },
      { 'Instrucoes': 'Unidade e opcional para produtos novos (padrao: UN).' },
      { 'Instrucoes': 'Quantidade e opcional (padrao: 0).' },
    ];
    const wsInfo = XLSX.utils.json_to_sheet(instrucoes);
    wsInfo['!cols'] = [{ wch: 80 }];
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Instrucoes');

    XLSX.writeFile(wb, 'modelo-estoque.xlsx');
  }

  async function handleImportar(e) {
    const file = e.target.files[0];
    if (!file) return;
    setImportando(true);
    setResultado(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const linhas = XLSX.utils.sheet_to_json(ws);
      let atualizados = 0;
      let criados = 0;
      const erros = [];

      for (const linha of linhas) {
        const codigo    = String(linha['Codigo'] || linha['codigo'] || linha['CODIGO'] || '').trim();
        const descricao = String(linha['Descricao'] || linha['descricao'] || linha['DESCRICAO'] || '').trim();
        const categoriaNome = String(linha['Categoria'] || linha['categoria'] || linha['CATEGORIA'] || '').trim();
        const unidade   = String(linha['Unidade'] || linha['unidade'] || linha['UNIDADE'] || 'UN').trim() || 'UN';
        const qtd       = parseInt(linha['Quantidade'] || linha['quantidade'] || linha['QUANTIDADE'] || 0) || 0;

        if (!codigo) continue;

        const material = materiais.find(m => m.codigo === codigo);

        if (material) {
          // Produto ja existe: apenas atualiza o estoque, como antes.
          try {
            await api.patch(`/materiais/${material.id}/estoque`, { quantidade: qtd });
            atualizados++;
          } catch { erros.push(`Erro ao atualizar: ${codigo}`); }
          continue;
        }

        // Produto novo: Categoria e Descricao sao obrigatorias.
        if (!descricao) { erros.push(`Produto novo ${codigo}: Descricao obrigatoria (nao criado).`); continue; }
        if (!categoriaNome) { erros.push(`Produto novo ${codigo}: Categoria obrigatoria (nao criado).`); continue; }

        const categoria = categorias.find(c => c.nome.toLowerCase() === categoriaNome.toLowerCase());
        if (!categoria) {
          erros.push(`Produto novo ${codigo}: categoria "${categoriaNome}" nao encontrada (nao criado).`);
          continue;
        }

        try {
          const { data } = await api.post('/materiais', {
            codigo: codigo.toUpperCase(),
            descricao,
            categoria_id: categoria.id,
            unidade,
          });
          criados++;
          if (qtd > 0) {
            await api.patch(`/materiais/${data.material.id}/estoque`, { quantidade: qtd });
          }
        } catch (err) {
          erros.push(`Erro ao criar ${codigo}: ${err.response?.data?.erro || 'falha desconhecida'}`);
        }
      }

      await carregar();
      setResultado({ atualizados, criados, erros });
    } catch {
      alert('Erro ao ler a planilha.');
    } finally {
      setImportando(false);
      e.target.value = '';
    }
  }

  const inputClass = `w-full bg-[var(--c-borda)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl px-3 py-2 text-sm placeholder:text-[var(--c-suave)] focus:outline-none focus:border-[var(--c-destaque)] focus:ring-1 focus:ring-[var(--c-destaque)]/30`;
  const statusColor = {
    disponivel:    'bg-green-500/15 text-green-400',
    baixo_estoque: 'bg-amber-500/15 text-amber-400',
    sem_estoque:   'bg-red-500/15 text-red-400',
  };

  const materiaisFiltrados = materiais.filter(m =>
    !busca ||
    m.codigo.toLowerCase().includes(busca.toLowerCase()) ||
    m.descricao.toLowerCase().includes(busca.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <p className="text-sm text-[var(--c-suave)]">{materiaisFiltrados.length} de {materiais.length} produto(s)</p>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={baixarModelo} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--c-borda)] text-[var(--c-suave)] hover:text-[var(--c-texto)] transition-colors">
            <FileDown size={13} /> Baixar modelo
          </button>
          <button onClick={() => inputFileRef.current?.click()} disabled={importando}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25 transition-colors disabled:opacity-40">
            {importando ? <><RefreshCw size={13} className="animate-spin" /> Importando...</> : <><Upload size={13} /> Importar planilha</>}
          </button>
          <input ref={inputFileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportar} className="hidden" />
          <button onClick={() => setCriando(!criando)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-green-500/15 text-green-400 hover:bg-green-500/25 transition-colors">
            <Plus size={13} /> {criando ? 'Cancelar' : 'Novo produto'}
          </button>
        </div>
      </div>

      {/* Campo de busca */}
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)]" />
        <input type="search" placeholder="Buscar por código ou descrição..." value={busca} onChange={e => setBusca(e.target.value)}
          className="w-full bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl pl-9 pr-4 py-2.5 text-sm placeholder:text-[var(--c-suave)] focus:outline-none focus:border-[var(--c-destaque)] transition-colors" />
        {busca && <button onClick={() => setBusca('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--c-suave)]"><X size={14} /></button>}
      </div>

      {criando && (
        <div className="bg-[var(--c-cartao)] border border-[var(--c-borda)] rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--c-texto)]">Novo produto</h3>
          <form onSubmit={handleCriarProduto} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={formNovo.codigo} onChange={e => setFormNovo(f => ({...f, codigo: e.target.value}))} placeholder="Código" className={inputClass} required />
            <input value={formNovo.descricao} onChange={e => setFormNovo(f => ({...f, descricao: e.target.value}))} placeholder="Descrição" className={inputClass} required />
            <select value={formNovo.categoria_id} onChange={e => setFormNovo(f => ({...f, categoria_id: e.target.value}))} className={inputClass} required>
              <option value="">— Categoria —</option>
              {categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <select value={formNovo.unidade} onChange={e => setFormNovo(f => ({...f, unidade: e.target.value}))} className={inputClass}>
              <option value="UN">UN — Unidade</option>
              <option value="CX">CX — Caixa</option>
              <option value="PCT">PCT — Pacote</option>
              <option value="RL">RL — Rolo</option>
              <option value="KG">KG — Quilograma</option>
              <option value="L">L — Litro</option>
              <option value="PR">PR — Par</option>
              <option value="KT">KT — Kit</option>
              <option value="RS">RS — Resma</option>
            </select>
            {ehEPI(formNovo.categoria_id) && (
              <input value={formNovo.ca} onChange={e => setFormNovo(f => ({...f, ca: e.target.value}))} placeholder="CA do EPI (ex.: 12345)" className={inputClass} />
            )}
            <input type="number" min="0" value={formNovo.quantidade} onChange={e => setFormNovo(f => ({...f, quantidade: e.target.value}))} placeholder="Quantidade inicial" className={inputClass} />
            <div className="flex gap-2 items-end">
              {erroNovo && <p className="text-xs text-red-400 flex-1">{erroNovo}</p>}
              <button type="submit" disabled={salvandoNovo} className="ml-auto flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-[var(--c-destaque)] text-white hover:bg-[var(--c-destaque-h)] disabled:opacity-40">
                {salvandoNovo ? 'Salvando...' : 'Criar produto'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editandoProd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-md min-w-0 max-h-[calc(100dvh-1.5rem)] overflow-y-auto bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl p-4 sm:p-5 space-y-4">
            <h3 className="font-semibold text-[var(--c-texto)]">Editar produto</h3>
            <form onSubmit={salvarProduto} className="space-y-3">
              <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Código</label>
                <input value={editandoProd.codigo} onChange={e => setEditandoProd(p => ({...p, codigo: e.target.value}))} className={inputClass} required /></div>
              <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Descrição</label>
                <input value={editandoProd.descricao} onChange={e => setEditandoProd(p => ({...p, descricao: e.target.value}))} className={inputClass} required /></div>
              <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Categoria</label>
                <select value={editandoProd.categoria_id} onChange={e => setEditandoProd(p => ({...p, categoria_id: e.target.value}))} className={inputClass} required>
                  {categorias.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select></div>
              <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Unidade</label>
                <select value={editandoProd.unidade} onChange={e => setEditandoProd(p => ({...p, unidade: e.target.value}))} className={inputClass}>
                  <option value="UN">UN</option><option value="CX">CX</option><option value="PCT">PCT</option>
                  <option value="RL">RL</option><option value="KG">KG</option><option value="L">L</option>
                  <option value="PR">PR</option><option value="KT">KT</option><option value="RS">RS</option>
                </select></div>
              {ehEPI(editandoProd.categoria_id) && (
                <div><label className="text-xs text-[var(--c-suave)] mb-1 block">CA (Certificado de Aprovação)</label>
                  <input value={editandoProd.ca || ''} onChange={e => setEditandoProd(p => ({...p, ca: e.target.value}))} placeholder="ex.: 12345" className={inputClass} /></div>
              )}
              {erroProd && <p className="text-xs text-red-400">{erroProd}</p>}
              <div className="border-t border-[var(--c-borda)] pt-3 mt-1">
                <p className="text-xs font-semibold text-[var(--c-suave)] mb-2">Fornecedores</p>
                <div className="space-y-1.5 mb-2">
                  {fornsProd.map(f => (
                    <div key={f.id} className="flex items-center justify-between gap-2 bg-[var(--c-fundo-2)] rounded-lg px-3 py-2">
                      <div className="min-w-0 break-words">
                        <span className="text-xs text-[var(--c-texto)]">{f.empresa}</span>
                        {f.preco_unitario && <span className="text-xs text-[var(--c-destaque)] ml-2">R$ {f.preco_unitario}</span>}
                      </div>
                      <button type="button" onClick={() => handleDesvincularForn(f.id)} className="text-red-400 hover:text-red-300 text-xs">Remover</button>
                    </div>
                  ))}
                  {fornsProd.length === 0 && <p className="text-xs text-[var(--c-suave)]">Nenhum fornecedor vinculado</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <select value={fornSelecionado} onChange={e => setFornSelecionado(e.target.value)} className="basis-full sm:basis-0 flex-1 min-w-0 w-full bg-[var(--c-fundo-2)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl px-3 py-2 text-xs">
                    <option value="">Selecionar fornecedor...</option>
                    {todosForns.filter(f => !fornsProd.find(fp => fp.id === f.id)).map(f => <option key={f.id} value={f.id}>{f.empresa}</option>)}
                  </select>
                  <input type="number" placeholder="Preco" value={precoForn} onChange={e => setPrecoForn(e.target.value)} className="flex-1 sm:flex-none min-w-0 sm:w-24 bg-[var(--c-fundo-2)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl px-3 py-2 text-xs" />
                  <button type="button" onClick={handleVincularForn} disabled={!fornSelecionado} className="shrink-0 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] disabled:opacity-40">+ Add</button>
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setEditandoProd(null)} className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-[var(--c-borda)] text-[var(--c-suave)]">Cancelar</button>
                <button type="submit" disabled={salvandoProd} className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-[var(--c-destaque)] text-white disabled:opacity-40">
                  {salvandoProd ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resultado && (
        <div className={`rounded-xl px-4 py-3 text-sm border ${resultado.erros.length > 0 ? 'bg-amber-500/10 border-amber-500/20 text-amber-400' : 'bg-green-500/10 border-green-500/20 text-green-400'}`}>
          <p className="font-medium">✓ {resultado.atualizados} produto(s) atualizado(s), {resultado.criados} produto(s) novo(s) criado(s)!</p>
          {resultado.erros.length > 0 && <div className="mt-1">{resultado.erros.map((e, i) => <p key={i} className="text-xs text-red-400">{e}</p>)}</div>}
          <button onClick={() => setResultado(null)} className="mt-1 text-xs underline opacity-60">Fechar</button>
        </div>
      )}

      {loading ? <div className="flex justify-center py-8"><Spinner className="text-[var(--c-destaque)]" /></div> : (
        <div className="space-y-1.5">
          {materiaisFiltrados.map(m => (
            <div key={m.id} className="flex items-center gap-3 bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl px-4 py-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-[var(--c-destaque)]">{m.codigo}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${statusColor[m.status_estoque]}`}>
                    {m.status_estoque === 'disponivel' ? 'OK' : m.status_estoque === 'baixo_estoque' ? 'Baixo' : 'Zero'}
                  </span>
                </div>
                <p className="text-sm text-[var(--c-texto)] truncate">{m.descricao}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={() => { setEditandoProd({ id: m.id, codigo: m.codigo, descricao: m.descricao, categoria_id: m.categoria_id, unidade: m.unidade, ca: m.ca || '' }); carregarFornsProd(m.id); }}
                  className="p-1.5 rounded-lg bg-[var(--c-destaque)]/10 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/20 transition-colors" title="Editar produto">
                  <Pencil size={13} />
                </button>
                {editandoQtd?.id === m.id ? (
                  <div className="flex items-center gap-2">
                    <div className="flex flex-col gap-1">
                      <input type="number" min="0" value={editandoQtd.quantidade} onChange={e => setEditandoQtd(v => ({...v, quantidade: e.target.value}))} className="w-20 bg-[var(--c-borda)] border border-[var(--c-destaque)] text-[var(--c-texto)] rounded-lg px-2 py-1 text-xs text-center" />
                      <input type="number" min="0" value={editandoQtd.nivel_minimo} onChange={e => setEditandoQtd(v => ({...v, nivel_minimo: e.target.value}))} className="w-20 bg-[var(--c-borda)] border border-[var(--c-borda)] text-[var(--c-suave)] rounded-lg px-2 py-1 text-xs text-center" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <button onClick={salvarEstoque} disabled={salvando} className="p-1.5 rounded-lg bg-green-500/15 text-green-400"><Check size={13} /></button>
                      <button onClick={() => setEditandoQtd(null)} className="p-1.5 rounded-lg bg-red-500/10 text-red-400"><X size={13} /></button>
                    </div>
                  </div>
                ) : (
                  <button onClick={() => setEditandoQtd({ id: m.id, quantidade: m.quantidade ?? 0, nivel_minimo: m.nivel_minimo ?? 5 })} className="text-right hover:opacity-70">
                    <p className="text-sm font-bold text-[var(--c-texto)]">{m.quantidade ?? '—'}</p>
                    <p className="text-[10px] text-[var(--c-suave)]">{m.unidade}</p>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


function AbaFornecedores() {
  const [fornecedores, setFornecedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState({ documento: '', empresa: '', representante: '', telefone: '', email: '', observacoes: '' });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [buscandoZen, setBuscandoZen] = useState(false);
  const [zen, setZen] = useState(null); // { ok, texto } resultado da busca no Zen
  const inputClass = "w-full bg-[var(--c-fundo-2)] border border-[var(--c-borda)] text-[var(--c-texto)] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--c-destaque)]";
  const dados = criando ? form : (editando || {});
  const setCampo = (k, v) => (criando ? setForm(f => ({ ...f, [k]: v })) : setEditando(f => ({ ...f, [k]: v })));

  // Digita o CNPJ/CPF e o resto (empresa, telefone, e-mail) vem do cadastro no Zen
  async function buscarNoZen(doc = dados.documento) {
    const d = String(doc || '').replace(/\D/g, '');
    if (d.length !== 11 && d.length !== 14) { setZen({ ok: false, texto: 'Digite um CPF (11 dígitos) ou CNPJ (14 dígitos).' }); return; }
    setBuscandoZen(true); setZen(null);
    try {
      const { data } = await fornecedoresService.zen(d);
      const z = data.fornecedor;
      const preencher = { documento: mascaraDocumento(z.documento || d), empresa: z.fantasia || z.nome,
        ...(z.telefone ? { telefone: z.telefone } : {}), ...(z.email ? { email: z.email } : {}) };
      if (criando) setForm(f => ({ ...f, ...preencher })); else setEditando(f => ({ ...f, ...preencher }));
      setZen({ ok: true, texto: `${z.nome}${z.fantasia && z.fantasia !== z.nome ? ` (${z.fantasia})` : ''}${z.cidade ? ` · ${z.cidade}` : ''}` });
    } catch (err) {
      setZen({ ok: false, texto: err.response?.data?.erro || 'Erro ao buscar no Zen.' });
    } finally { setBuscandoZen(false); }
  }

  async function carregar() {
    setLoading(true);
    try {
      const { data } = await fornecedoresService.listar();
      setFornecedores(data.fornecedores);
    } finally { setLoading(false); }
  }
  useEffect(() => { carregar(); }, []);

  async function handleCriar(e) {
    e.preventDefault();
    setErro(''); setSalvando(true);
    try {
      await fornecedoresService.criar(form);
      setCriando(false);
      setForm({ documento: '', empresa: '', representante: '', telefone: '', email: '', observacoes: '' });
      setZen(null);
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro || 'Erro ao criar fornecedor.');
    } finally { setSalvando(false); }
  }

  async function handleEditar(e) {
    e.preventDefault();
    setErro(''); setSalvando(true);
    try {
      await fornecedoresService.editar(editando.id, editando);
      setEditando(null);
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro || 'Erro ao editar fornecedor.');
    } finally { setSalvando(false); }
  }

  async function handleExcluir(id) {
    if (!confirm('Excluir este fornecedor?')) return;
    await fornecedoresService.excluir(id);
    carregar();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--c-texto)]">Fornecedores ({fornecedores.length})</h2>
        <button onClick={() => { setCriando(true); setEditando(null); setZen(null); }} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--c-destaque)]/15 text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/25">
          <Plus size={13} /> Novo Fornecedor
        </button>
      </div>

      {(criando || editando) && (
        <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl p-4 space-y-3">
          <h3 className="font-semibold text-[var(--c-texto)] text-sm">{criando ? 'Novo Fornecedor' : 'Editar Fornecedor'}</h3>
          <form onSubmit={criando ? handleCriar : handleEditar} className="space-y-3">
            <div><label className="text-xs text-[var(--c-suave)] mb-1 block">CNPJ / CPF</label>
              <div className="flex gap-2">
                <input value={dados.documento || ''} inputMode="numeric" placeholder="Digite o documento — os dados vêm do Zen"
                  onChange={e => {
                    const v = mascaraDocumento(e.target.value); setCampo('documento', v); setZen(null);
                    const n = v.replace(/\D/g, '').length;
                    if (n === 14) buscarNoZen(v); // CNPJ completo busca sozinho; CPF: Enter ou botão
                  }}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); buscarNoZen(); } }}
                  className={inputClass} autoFocus={criando} />
                <button type="button" onClick={() => buscarNoZen()} disabled={buscandoZen}
                  className="flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold bg-[var(--c-destaque)] text-white disabled:opacity-40 whitespace-nowrap">
                  {buscandoZen ? <Spinner size={12} /> : <Search size={12} />} Buscar no Zen
                </button>
              </div>
              {zen && <p className={`text-xs mt-1 ${zen.ok ? 'text-green-400' : 'text-red-400'}`}>{zen.ok ? `Zen: ${zen.texto}` : zen.texto}</p>}
            </div>
            <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Empresa *</label>
              <input value={criando ? form.empresa : editando.empresa} onChange={e => criando ? setForm(f => ({...f, empresa: e.target.value})) : setEditando(f => ({...f, empresa: e.target.value}))} className={inputClass} required /></div>
            <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Representante</label>
              <input value={criando ? form.representante : editando.representante || ''} onChange={e => criando ? setForm(f => ({...f, representante: e.target.value})) : setEditando(f => ({...f, representante: e.target.value}))} className={inputClass} /></div>
            <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Telefone</label>
              <input value={criando ? form.telefone : editando.telefone || ''} onChange={e => criando ? setForm(f => ({...f, telefone: e.target.value})) : setEditando(f => ({...f, telefone: e.target.value}))} className={inputClass} /></div>
            <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Email</label>
              <input type="email" value={criando ? form.email : editando.email || ''} onChange={e => criando ? setForm(f => ({...f, email: e.target.value})) : setEditando(f => ({...f, email: e.target.value}))} className={inputClass} /></div>
            <div><label className="text-xs text-[var(--c-suave)] mb-1 block">Observacoes</label>
              <textarea value={criando ? form.observacoes : editando.observacoes || ''} onChange={e => criando ? setForm(f => ({...f, observacoes: e.target.value})) : setEditando(f => ({...f, observacoes: e.target.value}))} className={inputClass} rows={2} /></div>
            {erro && <p className="text-xs text-red-400">{erro}</p>}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => { setCriando(false); setEditando(null); }} className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-[var(--c-borda)] text-[var(--c-suave)]">Cancelar</button>
              <button type="submit" disabled={salvando} className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-[var(--c-destaque)] text-white disabled:opacity-40">{salvando ? 'Salvando...' : 'Salvar'}</button>
            </div>
          </form>
        </div>
      )}

      {loading ? <div className="flex justify-center py-8"><Spinner className="text-[var(--c-destaque)]" /></div> : (
        <div className="space-y-2">
          {fornecedores.length === 0 ? <p className="text-sm text-[var(--c-suave)] text-center py-8">Nenhum fornecedor cadastrado</p> : (
            fornecedores.map(f => (
              <div key={f.id} className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl px-4 py-3 flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[var(--c-texto)] break-words">{f.empresa}</p>
                  {f.documento && <p className="text-xs text-[var(--c-suave)] mt-0.5 font-mono">{f.documento}</p>}
                  {f.representante && <p className="text-xs text-[var(--c-suave)] mt-0.5 break-words">Rep: {f.representante}</p>}
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 min-w-0">
                    {f.telefone && <span className="text-xs text-[var(--c-suave)]">{f.telefone}</span>}
                    {f.email && <span className="text-xs text-[var(--c-destaque)] break-all">{f.email}</span>}
                  </div>
                  {f.observacoes && <p className="text-xs text-[var(--c-suave)] mt-1 italic break-words">{f.observacoes}</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={() => { setEditando({...f}); setCriando(false); setZen(null); }} className="p-1.5 rounded-lg text-[var(--c-suave)] hover:text-[var(--c-destaque)] hover:bg-[var(--c-destaque)]/10"><Pencil size={13} /></button>
                  <button onClick={() => handleExcluir(f.id)} className="p-1.5 rounded-lg text-[var(--c-suave)] hover:text-red-400 hover:bg-red-400/10"><Trash2 size={13} /></button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ── Chamadas do Pipefy de um dia, uma a uma ───────────────────
function ChamadasPipefyDia({ dia, onFechar }) {
  const [filtros, setFiltros] = useState({ origem: '', tipo: '', nome: '', erros: false });
  const [dados, setDados] = useState(null);
  const [lista, setLista] = useState([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberta, setAberta] = useState(null);
  const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
  const params = (antes) => ({ dia, origem: filtros.origem || undefined, tipo: filtros.tipo || undefined,
    nome: filtros.nome || undefined, erros: filtros.erros ? '1' : undefined, antes });
  async function carregar(maisAntigas = false) {
    setCarregando(true); setErro('');
    try {
      const antes = maisAntigas && lista.length ? lista[lista.length - 1].id : undefined;
      const { data } = await adminService.pipefyChamadas(params(antes));
      setDados(data);
      setLista(l => (maisAntigas ? [...l, ...data.chamadas] : data.chamadas));
    } catch (e) { setErro(e.response?.data?.erro || 'Erro ao carregar as chamadas.'); }
    finally { setCarregando(false); }
  }
  useEffect(() => { setAberta(null); carregar(false); }, [dia, filtros.origem, filtros.tipo, filtros.nome, filtros.erros]);
  const filtrar = (campo, valor) => setFiltros(f => ({ ...f, [campo]: f[campo] === valor ? '' : valor }));
  const origens = [...new Set((dados?.resumo || []).map(r => r.origem))];
  return (
    <div className="bg-[var(--c-superficie)] border border-[var(--c-destaque)]/40 rounded-xl p-3 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-sm font-semibold text-[var(--c-texto)]">Chamadas de {dia.split('-').reverse().join('/')} {dados && <span className="text-xs font-normal text-[var(--c-suave)]">— {fmt(dados.total)} com detalhe{filtros.origem || filtros.tipo || filtros.nome || filtros.erros ? ' (filtradas)' : ''}</span>}</p>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={filtros.origem} onChange={e => setFiltros(f => ({ ...f, origem: e.target.value }))}
            className="bg-[var(--c-fundo)] border border-[var(--c-borda)] rounded-lg px-2 py-1 text-xs text-[var(--c-texto)]">
            <option value="">Todas as origens</option>
            {origens.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
          <select value={filtros.tipo} onChange={e => setFiltros(f => ({ ...f, tipo: e.target.value }))}
            className="bg-[var(--c-fundo)] border border-[var(--c-borda)] rounded-lg px-2 py-1 text-xs text-[var(--c-texto)]">
            <option value="">Consultas e alterações</option>
            <option value="consulta">Só consultas</option>
            <option value="alteração">Só alterações</option>
          </select>
          <label className="flex items-center gap-1 text-xs text-[var(--c-suave)]">
            <input type="checkbox" checked={filtros.erros} onChange={e => setFiltros(f => ({ ...f, erros: e.target.checked }))} /> Só erros
          </label>
          <button onClick={onFechar} className="p-1.5 rounded-lg text-[var(--c-suave)] hover:text-[var(--c-texto)]" title="Fechar"><X size={14} /></button>
        </div>
      </div>
      {erro && <p className="text-xs text-red-400">{erro}</p>}
      {dados && dados.total === 0 && !carregando && (
        <p className="text-xs text-[var(--c-suave)]">Sem chamadas com detalhe neste dia. O detalhe uma a uma começou a ser gravado em 30/10/2026; dias anteriores têm só os totais.</p>
      )}
      {dados?.resumo?.length > 0 && (
        <div>
          <p className="text-[11px] text-[var(--c-suave)] mb-1">Consultas do dia, da que mais chamou para a que menos chamou (clique para filtrar)</p>
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[11px] text-[var(--c-suave)]">
              <th className="py-1 px-2">Consulta</th><th className="px-2">Tela</th><th className="px-2">Tipo</th>
              <th className="px-2 text-right">Chamadas</th><th className="px-2 text-right">Erros</th><th className="px-2 text-right">Tempo médio</th>
            </tr></thead>
            <tbody>
              {dados.resumo.map(r => (
                <tr key={`${r.origem}|${r.nome}|${r.tipo}`} onClick={() => filtrar('nome', r.nome)}
                  className={`border-t border-[var(--c-borda)] cursor-pointer hover:bg-[var(--c-borda)]/40 ${filtros.nome === r.nome ? 'bg-[var(--c-destaque)]/10' : ''}`}>
                  <td className="py-1 px-2 text-[var(--c-texto)]">{r.nome}</td>
                  <td className="px-2 text-[var(--c-suave)] whitespace-nowrap">{r.origem}</td>
                  <td className={`px-2 whitespace-nowrap ${r.tipo === 'alteração' ? 'text-amber-400' : 'text-[var(--c-suave)]'}`}>{r.tipo}</td>
                  <td className="px-2 text-right font-semibold text-[var(--c-texto)]">{fmt(r.chamadas)}</td>
                  <td className={`px-2 text-right ${r.erros ? 'text-red-400' : 'text-[var(--c-suave)]'}`}>{fmt(r.erros)}</td>
                  <td className="px-2 text-right text-[var(--c-suave)] whitespace-nowrap">{r.media_ms != null ? `${fmt(r.media_ms)} ms` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {lista.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[11px] text-[var(--c-suave)]">
              <th className="py-1.5 px-2">Hora</th><th className="px-2">Origem</th><th className="px-2">Consulta</th><th className="px-2">Alvo</th>
              <th className="px-2">Usuário</th><th className="px-2 text-right">Tempo</th><th className="px-2">Resultado</th>
            </tr></thead>
            <tbody>
              {lista.map(c => (
                <Fragment key={c.id}>
                  <tr onClick={() => setAberta(a => (a === c.id ? null : c.id))} className="border-t border-[var(--c-borda)] text-[var(--c-texto)] cursor-pointer hover:bg-[var(--c-borda)]/40">
                    <td className="py-1.5 px-2 font-mono whitespace-nowrap">{c.hora}</td>
                    <td className="px-2 whitespace-nowrap">{c.origem}</td>
                    <td className="px-2">{c.nome || c.operacao || '—'}{c.nome && c.operacao && <span className="ml-1 font-mono text-[10px] text-[var(--c-suave)]">{c.operacao}</span>}{c.tipo === 'alteração' && <span className="ml-1 text-[10px] text-amber-400">alteração</span>}</td>
                    <td className="px-2 text-[var(--c-suave)]">{c.alvo || '—'}</td>
                    <td className="px-2 text-[var(--c-suave)] whitespace-nowrap">{c.usuario || 'automático'}</td>
                    <td className="px-2 text-right text-[var(--c-suave)] whitespace-nowrap">{c.duracao_ms != null ? `${fmt(c.duracao_ms)} ms` : '—'}</td>
                    <td className={`px-2 whitespace-nowrap ${c.ok ? 'text-green-400' : 'text-red-400'}`}>{c.ok ? 'ok' : 'erro'}</td>
                  </tr>
                  {aberta === c.id && (
                    <tr className="bg-[var(--c-fundo)]">
                      <td colSpan={7} className="px-2 py-2 space-y-1.5">
                        {c.rota && <p className="text-[11px] text-[var(--c-suave)]">Rota: <span className="font-mono">{c.rota}</span></p>}
                        {c.erro && <p className="text-[11px] text-red-400 break-words">Erro: {c.erro}</p>}
                        <pre className="text-[11px] font-mono text-[var(--c-texto)] whitespace-pre-wrap break-all">{c.consulta}</pre>
                        {c.variaveis && <pre className="text-[11px] font-mono text-[var(--c-suave)] whitespace-pre-wrap break-all">Variáveis: {c.variaveis}</pre>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {carregando && <div className="flex justify-center py-4"><Spinner /></div>}
      {!carregando && dados && lista.length < dados.total && (
        <button onClick={() => carregar(true)} className="w-full py-2 rounded-lg text-xs text-[var(--c-destaque)] hover:bg-[var(--c-borda)]/40">
          Carregar mais antigas ({fmt(dados.total - lista.length)} restantes)
        </button>
      )}
    </div>
  );
}

// ── Aba Uso do Pipefy ────────────────────────────────────────
// Quantas chamadas o Boxer Operações faz à API do Pipefy (por dia, mês e ano).
function AbaPipefy() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [visao, setVisao] = useState('dias');
  const [diaAberto, setDiaAberto] = useState(null);
  async function carregar() {
    setErro('');
    try { const { data } = await adminService.pipefyUso(); setDados(data); }
    catch (e) { setErro(e.response?.data?.erro || 'Erro ao carregar o uso do Pipefy.'); }
  }
  useEffect(() => { carregar(); }, []);
  const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
  const fmtPeriodo = (p) => (visao === 'dias' ? p.split('-').reverse().join('/') : visao === 'meses' ? p.split('-').reverse().join('/') : p);
  if (erro) return <p className="text-sm text-red-400">{erro}</p>;
  if (!dados) return <div className="flex justify-center py-12"><Spinner /></div>;
  const hoje = dados.dias[0]?.periodo === new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) ? dados.dias[0] : null;
  const linhas = dados[visao] || [];
  const card = (rotulo, valor) => (
    <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl px-4 py-3">
      <p className="text-[11px] text-[var(--c-suave)]">{rotulo}</p>
      <p className="text-xl font-bold text-[var(--c-texto)]">{fmt(valor)}</p>
    </div>
  );
  const botao = (id, label) => (
    <button key={id} onClick={() => setVisao(id)} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${visao === id ? 'bg-[var(--c-destaque)] text-white' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>{label}</button>
  );
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs text-[var(--c-suave)]">
          Chamadas do Boxer Operações à API do Pipefy{dados.desde ? ` — contando desde ${dados.desde.split('-').reverse().join('/')}` : ''}. Consulta = leitura; alteração = criar/mover/editar card. Clique em um dia para ver as chamadas uma a uma.
        </p>
        <button onClick={carregar} className="p-2 rounded-xl text-[var(--c-suave)] hover:text-[var(--c-texto)] hover:bg-[var(--c-borda)]" title="Atualizar"><RefreshCw size={15} /></button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {card('Hoje', hoje?.chamadas)}
        {card('Este mês', dados.meses[0]?.chamadas)}
        {card('Este ano', dados.anos[0]?.chamadas)}
        {card('Erros no mês', dados.meses[0]?.erros)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl p-3">
          <div className="flex gap-1 mb-2">{botao('dias', 'Por dia')}{botao('meses', 'Por mês')}{botao('anos', 'Por ano')}</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] text-[var(--c-suave)]">
              <th className="py-1.5 px-2">Período</th><th className="px-2 text-right">Total</th><th className="px-2 text-right">Consultas</th><th className="px-2 text-right">Alterações</th><th className="px-2 text-right">Erros</th>
            </tr></thead>
            <tbody>
              {linhas.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-xs text-[var(--c-suave)]">Ainda sem registros.</td></tr>}
              {linhas.map(l => (
                <tr key={l.periodo} onClick={visao === 'dias' ? () => setDiaAberto(d => d === l.periodo ? null : l.periodo) : undefined}
                  title={visao === 'dias' ? 'Ver as chamadas deste dia, uma a uma' : undefined}
                  className={`border-t border-[var(--c-borda)] text-[var(--c-texto)] ${visao === 'dias' ? 'cursor-pointer hover:bg-[var(--c-borda)]/40' : ''} ${diaAberto === l.periodo && visao === 'dias' ? 'bg-[var(--c-destaque)]/10' : ''}`}>
                  <td className="py-1.5 px-2">{fmtPeriodo(l.periodo)}</td>
                  <td className="px-2 text-right font-semibold">{fmt(l.chamadas)}</td>
                  <td className="px-2 text-right">{fmt(l.consultas)}</td>
                  <td className="px-2 text-right">{fmt(l.alteracoes)}</td>
                  <td className={`px-2 text-right ${l.erros ? 'text-red-400' : 'text-[var(--c-suave)]'}`}>{fmt(l.erros)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl p-3">
          <p className="text-xs font-semibold text-[var(--c-texto)] mb-2">De onde vêm as chamadas (este mês)</p>
          <table className="w-full text-sm">
            <tbody>
              {dados.origens_mes.length === 0 && <tr><td className="py-6 text-center text-xs text-[var(--c-suave)]">Ainda sem registros.</td></tr>}
              {dados.origens_mes.map(o => (
                <tr key={o.origem} className="border-t border-[var(--c-borda)] text-[var(--c-texto)]">
                  <td className="py-1.5 px-2">{o.origem}</td>
                  <td className="px-2 text-right font-semibold">{fmt(o.chamadas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {diaAberto && visao === 'dias' && <ChamadasPipefyDia dia={diaAberto} onFechar={() => setDiaAberto(null)} />}
    </div>
  );
}

export default function PainelAdmin() {
  const [aba, setAba] = useState('usuarios');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-bold text-[var(--c-texto)]"><NomeTela chave="admin" padrao="Painel Administrativo" /></h1>
        <p className="text-sm text-[var(--c-suave)] mt-0.5">Gestão de usuários, departamentos e fornecedores</p>
      </div>
      <div className="flex bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-xl p-1 w-fit gap-1 flex-wrap">
        <button onClick={() => setAba('usuarios')} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${aba === 'usuarios' ? 'bg-[var(--c-destaque)] text-white' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>
          <Users size={15} /> Usuários
        </button>
        <button onClick={() => setAba('departamentos')} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${aba === 'departamentos' ? 'bg-[var(--c-destaque)] text-white' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>
          <Building2 size={15} /> Departamentos
        </button>
        <button onClick={() => setAba('fornecedores')} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${aba === 'fornecedores' ? 'bg-[var(--c-destaque)] text-white' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>
          <Users size={15} /> Fornecedores
        </button>
        <button onClick={() => setAba('pipefy')} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${aba === 'pipefy' ? 'bg-[var(--c-destaque)] text-white' : 'text-[var(--c-suave)] hover:text-[var(--c-texto)]'}`}>
          <Activity size={15} /> Uso do Pipefy
        </button>
      </div>
      {aba === 'usuarios'      && <AbaUsuarios />}
      {aba === 'departamentos' && <AbaDepartamentos />}
      {aba === 'fornecedores' && <AbaFornecedores />}
      {aba === 'pipefy' && <AbaPipefy />}
    </div>
  );
}


