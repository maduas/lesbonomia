/* Lesbonomia — login e sincronização com o Supabase (módulo ES; importa o supabase-js do esm.sh só se estiver configurado).
   Regras:
   - Nuvem vazia: sobe os dados do aparelho.
   - Aparelho que nunca sincronizou com esta conta e já tem dados: pergunta qual manter.
   - Alteração feita offline (pendente) tem prioridade e sobe quando a internet voltar.
   - Fora isso, vale o mais recente (atualizadoEm).
   - Envio com espera curta (debounce) depois de cada salvar. */
const SUPABASE_JS = 'https://esm.sh/@supabase/supabase-js@2.45.4';

const A = window.App;
const cfg = window.LESBO_CONFIG || {};
const META = 'lesbonomia:sync';
const ESPERA_ENVIO = 1500;

let sb = null;
let usuario = null;
let timer = null;
let sincronizando = false;
let falhou = false;

function meta() { try { return JSON.parse(localStorage.getItem(META) || '{}'); } catch (e) { return {}; } }
function setMeta(p) { const m = Object.assign(meta(), p); try { localStorage.setItem(META, JSON.stringify(m)); } catch (e) { /* ignora */ } return m; }

function status() {
  if (!sb) { A.atualizarStatusSync('Só neste aparelho'); return; }
  const m = meta();
  if (!usuario) { A.atualizarStatusSync(m.userId && m.pendente ? 'Esperando login' : 'Só neste aparelho', m.pendente ? 'pendente' : ''); return; }
  if (sincronizando) { A.atualizarStatusSync('Sincronizando…'); return; }
  if (m.pendente || falhou || !navigator.onLine) { A.atualizarStatusSync(navigator.onLine ? 'Alterações pendentes' : 'Offline · salvo no aparelho', 'pendente'); return; }
  A.atualizarStatusSync('Sincronizado ✓', 'ok');
}

function traduzirErro(e) {
  const msg = String((e && (e.message || e.error_description)) || e || '');
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail (veja a caixa de entrada) antes de entrar.';
  if (/signups? not allowed|signup is disabled/i.test(msg)) return 'Novos cadastros estão desligados.';
  if (/already registered|already exists/i.test(msg)) return 'Já existe uma conta com esse e-mail.';
  if (/password should be at least|weak password/i.test(msg)) return 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.';
  if (/rate limit|too many/i.test(msg)) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  if (/fetch|network|failed to fetch/i.test(msg)) return 'Sem conexão com o servidor.';
  return 'Não deu certo. Tente de novo.';
}

async function enviar() {
  // quem sobe por último é a versão mais recente (assim a alteração feita offline não perde para uma cópia antiga)
  A.estado.atualizadoEm = new Date().toISOString();
  A.gravarLocal();
  const conteudo = JSON.parse(JSON.stringify(A.estado));
  const { error } = await sb.from('dados').upsert({ user_id: usuario.id, conteudo, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
  // só tira o "pendente" se nada mudou enquanto enviava
  if (A.estado.atualizadoEm === conteudo.atualizadoEm) setMeta({ pendente: false });
}

/** Sincroniza os dados. Retorna true se deu certo. */
async function sincronizar() {
  if (!sb || !usuario) return false;
  if (sincronizando) { clearTimeout(timer); timer = setTimeout(sincronizar, ESPERA_ENVIO); return false; }
  if (!navigator.onLine) { status(); return false; }
  sincronizando = true; status();
  try {
    const m = meta();
    const { data, error } = await sb.from('dados').select('conteudo, atualizado_em').eq('user_id', usuario.id).maybeSingle();
    if (error) throw error;
    const nuvem = data && data.conteudo && typeof data.conteudo === 'object' && Object.keys(data.conteudo).length ? data.conteudo : null;
    if (!nuvem) {
      await enviar();
    } else if (m.userId !== usuario.id) {
      let escolha = 'nuvem';
      if (A.temDados()) {
        escolha = await A.escolher('Qual versão manter?',
          'Este aparelho já tem dados e sua conta na nuvem também. Qual você quer manter? A outra será substituída. (Se tiver dúvida, baixe um backup antes em Saldo e renda.)',
          [{ v: 'nuvem', t: 'Usar os da nuvem', classe: 'principal' }, { v: 'local', t: 'Manter os deste aparelho', classe: 'neutro' }]);
        if (!escolha) { sincronizando = false; status(); return false; }
      }
      if (escolha === 'local') await enviar();
      else { A.substituirEstado(nuvem); setMeta({ pendente: false }); }
    } else if (m.pendente) {
      await enviar(); // alteração offline tem prioridade
    } else {
      const tl = Date.parse(A.estado.atualizadoEm || 0) || 0;
      const tn = Date.parse(nuvem.atualizadoEm || data.atualizado_em || 0) || 0;
      if (tn > tl) A.substituirEstado(nuvem);
      else if (tl > tn) await enviar();
    }
    setMeta({ userId: usuario.id, ultimo: new Date().toISOString() });
    falhou = false;
    return true;
  } catch (e) {
    falhou = true;
    console.warn('Sincronização falhou; tento de novo depois.');
    return false;
  } finally {
    sincronizando = false; status();
    if (A.ui.aba === 'saldo') A.render();
  }
}

function aposSalvar() {
  if (meta().userId) setMeta({ pendente: true });
  status();
  if (!usuario) return;
  clearTimeout(timer);
  timer = setTimeout(sincronizar, ESPERA_ENVIO);
}

function formEntrar(criar) {
  if (criar && !cfg.permitirCriarConta) return;
  A.modal({
    titulo: criar ? 'Criar conta' : 'Entrar',
    texto: criar ? 'Use um e-mail seu e uma senha forte. Depois de criar as contas de quem vai usar, desligue novos cadastros (veja o README).' : 'Entre com seu e-mail e senha.',
    campos: [
      { nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true },
      { nome: 'senha', rotulo: 'Senha', tipo: 'senha', obrigatorio: true, auto: criar ? 'new-password' : 'current-password' }
    ],
    salvarTexto: criar ? 'Criar conta' : 'Entrar',
    async aoSalvar(v) {
      if (!navigator.onLine) return 'Precisa de internet para entrar.';
      if (criar && v.senha.length < 8) return 'Use uma senha com pelo menos 8 caracteres.';
      const r = criar ? await sb.auth.signUp({ email: v.email, password: v.senha }) : await sb.auth.signInWithPassword({ email: v.email, password: v.senha });
      if (r.error) return traduzirErro(r.error);
      if (criar && !r.data.session) { A.aviso('Conta criada! Confirme pelo link enviado ao seu e-mail e depois entre.'); return true; }
      usuario = r.data.user;
      await sincronizar();
      if (window.Casa) window.Casa.aoConectar();
      A.render(); A.aviso('Pronto, você entrou!');
    }
  });
}

async function sair() {
  clearTimeout(timer);
  if (meta().pendente && usuario && navigator.onLine) { try { await enviar(); } catch (e) { /* fica pendente */ } }
  await sb.auth.signOut();
  usuario = null;
  if (window.Casa) window.Casa.limparLocal();
  status();
}

/* ---------- Casa ---------- */
const casa = {
  async minhas() {
    const { data, error } = await sb.from('casa_membros').select('casa_id, papel, casas(nome)').eq('user_id', usuario.id);
    if (error) throw error;
    return (data || []).map((x) => ({ casa_id: x.casa_id, papel: x.papel, nome: x.casas ? x.casas.nome : 'Casa' }));
  },
  async membros(casaId) {
    const { data, error } = await sb.from('casa_membros').select('user_id, email, nome, papel').eq('casa_id', casaId);
    if (error) throw error;
    return data || [];
  },
  async criar(nome, meuNome) {
    const { data, error } = await sb.rpc('criar_casa', { nome, meu_nome: meuNome });
    if (error) throw error;
    return data;
  },
  async ler(casaId) {
    const { data, error } = await sb.from('casa_dados').select('conteudo, atualizado_em, atualizado_por').eq('casa_id', casaId).maybeSingle();
    if (error) throw error;
    return data;
  },
  /** Grava só se ninguém gravou depois da versão lida (versaoLida = atualizado_em lido). Retorna false se houve conflito. */
  async gravar(casaId, conteudo, versaoLida) {
    let q = sb.from('casa_dados').update({ conteudo, atualizado_em: new Date().toISOString(), atualizado_por: usuario.id }).eq('casa_id', casaId);
    if (versaoLida) q = q.eq('atualizado_em', versaoLida);
    const { data, error } = await q.select('casa_id');
    if (error) throw error;
    return !!(data && data.length);
  },
  async adicionar(casaId, email, nome) {
    const { data, error } = await sb.rpc('adicionar_membro', { c: casaId, email, nome });
    if (error) throw error;
    return data;
  },
  async remover(casaId, pessoa) {
    const { data, error } = await sb.rpc('remover_membro', { c: casaId, pessoa });
    if (error) throw error;
    return data;
  },
  async enviarArquivo(caminho, arquivo) {
    const { error } = await sb.storage.from('casa').upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
    if (error) throw error;
  },
  async apagarArquivo(caminho) {
    const { error } = await sb.storage.from('casa').remove([caminho]);
    if (error) throw error;
  },
  async urlArquivo(caminho) {
    const { data, error } = await sb.storage.from('casa').createSignedUrl(caminho, 300);
    if (error) throw error;
    return data.signedUrl;
  }
};

/* ---------- início ---------- */
async function iniciar() {
  if (!cfg.supabaseUrl || !cfg.supabaseKey) { status(); return; }
  let createClient;
  try { ({ createClient } = await import(SUPABASE_JS)); }
  catch (e) { A.atualizarStatusSync('Offline · salvo no aparelho', 'pendente'); window.addEventListener('online', iniciar, { once: true }); return; }
  sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'lesbonomia-auth' } });
  window.Sync = {
    usuario: () => (usuario ? { id: usuario.id, email: usuario.email } : null),
    estado: () => { const m = meta(); return { ultimo: m.ultimo, pendente: !!m.pendente }; },
    sincronizar, aposSalvar, formEntrar, sair, casa
  };
  try {
    const { data } = await sb.auth.getSession();
    usuario = data && data.session ? data.session.user : null;
  } catch (e) { usuario = null; }
  sb.auth.onAuthStateChange((evento, sessao) => {
    const antes = usuario && usuario.id;
    usuario = sessao ? sessao.user : null;
    if (usuario && usuario.id !== antes) { sincronizar(); if (window.Casa) window.Casa.aoConectar(); }
    status();
  });
  window.addEventListener('online', () => { status(); sincronizar(); });
  window.addEventListener('offline', status);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
  status();
  A.render();
  if (usuario) { await sincronizar(); if (window.Casa) window.Casa.aoConectar(); }
}
iniciar();
