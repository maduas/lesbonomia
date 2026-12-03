/* Lesbonomia — aba Casa: contas da casa compartilhadas com quem mora junto (precisa de login).
   Edições simultâneas: cada alteração guarda o "caminho" alterado em `pendentes`; antes de salvar,
   o app busca a versão mais nova do servidor e reaplica só esses caminhos por cima. */
(function () {
  'use strict';
  const A = window.App;
  const { brl, esc, uid, r2, mesAtual, addMes, nomeMes, pad } = A.util;
  const CHAVE = 'lesbonomia:casa';
  const CATS_CASA = ['moradia', 'luz', 'agua', 'gas', 'internet', 'mercado', 'impostos', 'outros'];

  let cache = vazio();
  let mesCasa = null;
  let timerEnvio = null;
  let enviando = false;
  let carregando = false;
  let ultimoErro = '';

  function vazio() { return { userId: null, casaId: null, nome: '', papel: '', membros: [], conteudo: { contas: {}, meses: {} }, pendentes: {}, buscouEm: null }; }
  function ler() { try { const t = localStorage.getItem(CHAVE); if (t) cache = Object.assign(vazio(), JSON.parse(t)); } catch (e) { cache = vazio(); } normalizarConteudo(cache.conteudo); }
  function gravar() { try { localStorage.setItem(CHAVE, JSON.stringify(cache)); } catch (e) { /* ignora */ } }
  function normalizarConteudo(c) { if (!c.contas || typeof c.contas !== 'object') c.contas = {}; if (!c.meses || typeof c.meses !== 'object') c.meses = {}; return c; }
  ler();

  /* ---------- mescla ---------- */
  /** Aplica alterações {"a.b.c": valor|null} sobre um objeto (null apaga a chave). Retorna uma cópia. */
  function aplicarPendentes(base, pendentes) {
    const out = normalizarConteudo(JSON.parse(JSON.stringify(base || {})));
    for (const [caminho, valor] of Object.entries(pendentes || {})) {
      const partes = caminho.split('.');
      let o = out;
      for (let i = 0; i < partes.length - 1; i++) {
        if (!o[partes[i]] || typeof o[partes[i]] !== 'object') o[partes[i]] = {};
        o = o[partes[i]];
      }
      const ult = partes[partes.length - 1];
      if (valor === null) delete o[ult]; else o[ult] = JSON.parse(JSON.stringify(valor));
    }
    return out;
  }
  /** Registra alterações {caminho: valor|null}. Cada caminho é o menor pedaço que mudou (um campo),
      para que duas pessoas mexendo na mesma conta ao mesmo tempo não apaguem o que a outra fez. */
  function alterarVarios(mudancas) {
    for (const [caminho, valor] of Object.entries(mudancas)) {
      delete cache.pendentes[caminho]; // mantém a ordem: a alteração mais nova fica por último
      cache.pendentes[caminho] = valor;
    }
    cache.conteudo = aplicarPendentes(cache.conteudo, mudancas);
    gravar(); A.render();
    clearTimeout(timerEnvio); timerEnvio = setTimeout(enviar, 700);
  }
  const alterar = (caminho, valor) => alterarVarios({ [caminho]: valor });
  async function enviar() {
    const S = window.Sync;
    if (!S || !S.usuario() || !cache.casaId || enviando || !Object.keys(cache.pendentes).length) return;
    if (!navigator.onLine) return;
    enviando = true;
    const lote = JSON.parse(JSON.stringify(cache.pendentes));
    try {
      let nova = null;
      for (let tentativa = 0; tentativa < 4 && !nova; tentativa++) {
        const servidor = await S.casa.ler(cache.casaId);                       // versão mais nova
        const candidata = aplicarPendentes(servidor ? servidor.conteudo : {}, lote); // reaplica só as minhas chaves
        // grava só se ninguém salvou entre a leitura e agora; se salvou, lê de novo e reaplica
        if (await S.casa.gravar(cache.casaId, candidata, servidor && servidor.atualizado_em)) nova = candidata;
      }
      if (!nova) throw new Error('conflito');
      // tira dos pendentes o que foi enviado e não mudou de novo nesse meio-tempo
      for (const k of Object.keys(lote)) if (JSON.stringify(cache.pendentes[k]) === JSON.stringify(lote[k])) delete cache.pendentes[k];
      cache.conteudo = aplicarPendentes(nova, cache.pendentes);
      cache.buscouEm = new Date().toISOString(); ultimoErro = '';
      gravar(); A.render();
    } catch (e) {
      ultimoErro = 'Não deu para salvar a casa agora. Tento de novo quando a internet voltar.';
    } finally {
      enviando = false;
      if (Object.keys(cache.pendentes).length && !ultimoErro) { clearTimeout(timerEnvio); timerEnvio = setTimeout(enviar, 700); }
    }
  }
  /** Busca casa, membros e conteúdo no servidor. */
  async function atualizar(silencioso) {
    const S = window.Sync; const u = S && S.usuario();
    if (!u || carregando || !navigator.onLine) return;
    carregando = true;
    try {
      if (cache.userId && cache.userId !== u.id) cache = vazio();
      cache.userId = u.id;
      const casas = await S.casa.minhas();
      const atual = casas.find((c) => c.casa_id === cache.casaId) || casas[0];
      if (!atual) cache = Object.assign(vazio(), { userId: u.id });
      else {
        cache.casaId = atual.casa_id; cache.nome = atual.nome; cache.papel = atual.papel;
        cache.membros = await S.casa.membros(cache.casaId);
        const d = await S.casa.ler(cache.casaId);
        cache.conteudo = aplicarPendentes(d ? d.conteudo : {}, cache.pendentes);
      }
      cache.buscouEm = new Date().toISOString();
      gravar();
      if (Object.keys(cache.pendentes).length) enviar();
    } catch (e) {
      if (!silencioso) A.aviso('Não consegui carregar a casa agora.');
    } finally { carregando = false; A.render(); }
  }

  /* ---------- cálculos ---------- */
  const membros = () => (cache.membros && cache.membros.length ? cache.membros : (cache.userId ? [{ user_id: cache.userId, nome: 'Eu', papel: 'dono' }] : []));
  const nomeDe = (id) => { if (id === cache.userId) return 'você'; const m = membros().find((x) => x.user_id === id); return m ? (m.nome || m.email || 'Alguém') : 'Alguém que saiu'; };
  function contaAtiva(c, m) { return c && c.nome && c.mesInicio && (m >= c.mesInicio) && (!c.mesFim || m <= c.mesFim); }
  function contasDoMes(m) {
    const lista = [];
    for (const [id, c] of Object.entries(cache.conteudo.contas || {})) {
      if (!contaAtiva(c, m)) continue;
      const reg = ((cache.conteudo.meses || {})[m] || {})[id] || {};
      const valor = reg.valor != null ? Number(reg.valor) : Number(c.valor) || 0;
      lista.push({ id, conta: c, reg, valor: r2(valor) });
    }
    return lista.sort((a, b) => (a.conta.dia || 1) - (b.conta.dia || 1));
  }
  /** Quanto cada pessoa deve de uma conta. */
  function partes(item) {
    const ms = membros(); const out = {};
    if (!ms.length) return out;
    if (item.conta.divisao && item.conta.divisao !== 'igual') { out[item.conta.divisao] = item.valor; return out; }
    // divide igualmente em centavos, sem perder centavo
    const cent = Math.round(item.valor * 100); const base = Math.floor(cent / ms.length); let resto = cent - base * ms.length;
    ms.slice().sort((a, b) => String(a.user_id).localeCompare(String(b.user_id))).forEach((m) => { out[m.user_id] = (base + (resto > 0 ? 1 : 0)) / 100; if (resto > 0) resto--; });
    return out;
  }
  /** Para Contas do mês: a minha parte de cada conta da casa. */
  function minhasPartes(m) {
    if (!cache.casaId || !cache.userId) return [];
    return contasDoMes(m).map((it) => ({ id: it.id, nome: it.conta.nome, dia: it.conta.dia, valor: partes(it)[cache.userId] || 0 })).filter((p) => p.valor > 0);
  }
  /** Acerto do mês: saldo de cada pessoa (pagou - devia), só com contas já pagas, e quem deve para quem. */
  function acerto(m) {
    const saldo = {}; membros().forEach((x) => { saldo[x.user_id] = 0; });
    const pendentes = [];
    for (const it of contasDoMes(m)) {
      if (!it.reg.pago) { pendentes.push(it); continue; }
      const p = partes(it);
      for (const [u, v] of Object.entries(p)) saldo[u] = r2((saldo[u] || 0) - v);
      if (it.reg.pagoPor) saldo[it.reg.pagoPor] = r2((saldo[it.reg.pagoPor] || 0) + it.valor);
    }
    const credores = Object.entries(saldo).filter(([, v]) => v > 0.004).map(([u, v]) => ({ u, v })).sort((a, b) => b.v - a.v);
    const devedores = Object.entries(saldo).filter(([, v]) => v < -0.004).map(([u, v]) => ({ u, v: -v })).sort((a, b) => b.v - a.v);
    const transf = [];
    let i = 0; let j = 0;
    while (i < devedores.length && j < credores.length) {
      const x = Math.min(devedores[i].v, credores[j].v);
      transf.push({ de: devedores[i].u, para: credores[j].u, valor: r2(x) });
      devedores[i].v = r2(devedores[i].v - x); credores[j].v = r2(credores[j].v - x);
      if (devedores[i].v <= 0.004) i++;
      if (credores[j].v <= 0.004) j++;
    }
    return { saldo, transf, pendentes };
  }

  /* ---------- tela ---------- */
  A.ABAS.casa = {
    render() {
      const S = window.Sync; const cfg = window.LESBO_CONFIG || {};
      const u = S && S.usuario();
      if (!cfg.supabaseUrl || !cfg.supabaseKey || !u) {
        if (cache.casaId && !u && cache.userId) return telaCasa(true);
        return `<div class="cartao"><div class="cartao-topo">${A.icone('casa')}<h2>Casa compartilhada</h2></div>
          <p>Aqui você e quem mora com você veem e editam juntas as contas da casa (luz, água, internet, aluguel…), marcam quem pagou, guardam o arquivo da conta e veem o acerto do mês.</p>
          <p class="sub">Para usar, as duas pessoas precisam entrar com e-mail e senha (aba Saldo e renda).</p>
          <div class="linha-botoes"><button class="btn principal" data-acao="ir-aba" data-aba="saldo">Ir para o login</button></div></div>`;
      }
      if (!cache.casaId) {
        if (!cache.buscouEm && !carregando) setTimeout(() => atualizar(true), 0);
        return `<div class="cartao"><div class="cartao-topo">${A.icone('casa')}<h2>Casa compartilhada</h2></div>
          ${carregando ? '<p class="sub">Procurando sua casa…</p>' : `<p>Você ainda não participa de nenhuma casa.</p>
          <p class="sub">Crie a casa e convide quem mora com você pelo e-mail (a pessoa precisa já ter conta). Se alguém já te convidou, toque em "Procurar de novo".</p>
          <div class="linha-botoes"><button class="btn principal" data-acao="casa-criar">Criar casa</button><button class="btn neutro" data-acao="casa-recarregar">Procurar de novo</button></div>`}</div>`;
      }
      return telaCasa(false);
    }
  };
  function telaCasa(somenteLeitura) {
    const m = mesCasa || (mesCasa = mesAtual());
    const itens = contasDoMes(m);
    const ac = acerto(m);
    const ms = membros();
    const total = itens.reduce((s, i) => s + i.valor, 0);
    const minha = itens.reduce((s, i) => s + (partes(i)[cache.userId] || 0), 0);
    const pend = Object.keys(cache.pendentes).length;
    const linhas = itens.map((it) => {
      const c = it.conta; const p = partes(it);
      const div = c.divisao && c.divisao !== 'igual' ? `só de ${esc(nomeDe(c.divisao))}` : `dividida igualmente (${ms.length})`;
      const b = [];
      if (!somenteLeitura) {
        if (it.reg.pago) b.push(`<button class="btn mini neutro" data-acao="casa-despagar" data-id="${esc(it.id)}">Desfazer pago</button>`);
        else b.push(`<button class="btn mini principal" data-acao="casa-pagar" data-id="${esc(it.id)}">Marcar pago</button>`);
        b.push(`<button class="btn mini neutro" data-acao="casa-valor" data-id="${esc(it.id)}">Valor do mês</button>`);
        b.push(`<button class="btn mini neutro" data-acao="casa-anexar" data-id="${esc(it.id)}">${it.reg.arquivo ? 'Trocar arquivo' : 'Anexar conta'}</button>`);
        if (it.reg.arquivo) b.push(`<button class="btn mini neutro" data-acao="casa-ver" data-id="${esc(it.id)}">Ver arquivo</button>`);
        b.push(`<button class="btn mini neutro" data-acao="casa-editar" data-id="${esc(it.id)}">Editar</button>`);
      }
      return `<li class="item quebra ${it.reg.pago ? 'pago' : ''}">${A.icone(c.categoria || 'outros')}
        <div class="item-corpo"><div class="item-nome">${esc(c.nome)} ${it.reg.pago ? `<span class="etiqueta verde">pago por ${esc(nomeDe(it.reg.pagoPor))}</span>` : '<span class="etiqueta">a pagar</span>'} ${it.reg.valor != null ? '<span class="etiqueta azul">valor do mês</span>' : ''}</div>
          <div class="sub">dia ${pad(c.dia || 1)} · ${div} · minha parte <b>${brl(p[cache.userId] || 0)}</b>${it.reg.arquivo ? ' · 📎 arquivo anexado' : ''}</div>
          <div class="item-acoes">${b.join('')}</div></div>
        <div class="item-direita"><div class="item-valor">${brl(it.valor)}</div></div></li>`;
    }).join('');
    const minhasLinhas = ac.transf.map((t) => {
      if (t.para === cache.userId) return `<div class="alerta verde"><span class="ico">💚</span><span><b>${esc(nomeDe(t.de))}</b> deve <b>${brl(t.valor)}</b> para você.</span></div>`;
      if (t.de === cache.userId) return `<div class="alerta amarelo"><span class="ico">💸</span><span>Você deve <b>${brl(t.valor)}</b> para <b>${esc(nomeDe(t.para))}</b>.</span></div>`;
      return `<div class="alerta azul"><span class="ico">↔️</span><span>${esc(nomeDe(t.de))} deve ${brl(t.valor)} para ${esc(nomeDe(t.para))}.</span></div>`;
    }).join('');
    return `
      <div class="cartao"><div class="cartao-topo">${A.icone('casa')}<div><h2>${esc(cache.nome || 'Casa')}</h2><div class="sub">${ms.map((x) => esc(x.user_id === cache.userId ? `${x.nome || 'Você'} (você)` : (x.nome || x.email))).join(' · ')}</div></div>
        <div class="acoes">${somenteLeitura ? '' : `<button class="btn mini neutro" data-acao="casa-pessoas">Pessoas</button><button class="btn mini neutro" data-acao="casa-recarregar">Atualizar</button>`}</div></div>
        ${somenteLeitura ? '<div class="alerta amarelo"><span class="ico">🔒</span><span>Você saiu da conta. Mostrando a última cópia salva; entre de novo para editar.</span></div>' : ''}
        ${pend ? `<div class="alerta amarelo"><span class="ico">⏳</span><span>${pend} alteração(ões) esperando internet para subir.</span></div>` : ''}
        ${ultimoErro ? `<div class="alerta vermelho"><span class="ico">⚠️</span><span>${esc(ultimoErro)}</span></div>` : ''}
      </div>
      <div class="seletor-mes" style="margin-top:14px">
        <button class="seta" data-acao="casa-mes" data-d="-1" aria-label="Mês anterior">‹</button><div class="mes">${esc(nomeMes(m))}</div><button class="seta" data-acao="casa-mes" data-d="1" aria-label="Próximo mês">›</button>
      </div>
      <div class="indicadores">
        <div class="indicador"><div class="sub">Total da casa</div><div class="valor">${brl(total)}</div></div>
        <div class="indicador"><div class="sub">Minha parte</div><div class="valor">${brl(minha)}</div><div class="sub pequeno">aparece em Contas do mês</div></div>
        <div class="indicador"><div class="sub">Já pago</div><div class="valor positivo">${brl(itens.filter((i) => i.reg.pago).reduce((s, i) => s + i.valor, 0))}</div></div>
        <div class="indicador"><div class="sub">Falta pagar</div><div class="valor negativo">${brl(ac.pendentes.reduce((s, i) => s + i.valor, 0))}</div></div>
      </div>
      <div class="cartao" style="margin-top:14px"><div class="cartao-topo"><h2>Contas da casa</h2><div class="acoes">${somenteLeitura ? '' : '<button class="btn mini principal" data-acao="casa-nova">+ Conta da casa</button>'}</div></div>
        ${linhas ? `<ul class="lista">${linhas}</ul>` : A.vazio('Nenhuma conta da casa neste mês.')}</div>
      <div class="cartao"><h2>Acerto do mês</h2><p class="sub">Conta só o que já foi pago: quem pagou mais do que a própria parte tem a receber.</p>
        ${minhasLinhas || '<div class="alerta verde"><span class="ico">✅</span><span>Ninguém deve nada a ninguém neste mês.</span></div>'}
        ${ac.pendentes.length ? `<p class="sub pequeno" style="margin-top:10px">Ainda sem pagar: ${ac.pendentes.map((i) => esc(i.conta.nome)).join(', ')}.</p>` : ''}
      </div>`;
  }

  /* ---------- ações ---------- */
  const acharItem = (id) => contasDoMes(mesCasa || mesAtual()).find((i) => i.id === id);
  const caminhoMes = (id) => `meses.${mesCasa}.${id}`;
  A.ACOES['casa-mes'] = (d) => { mesCasa = addMes(mesCasa || mesAtual(), Number(d.d)); A.render(); };
  A.ACOES['casa-recarregar'] = () => atualizar(false);
  A.ACOES['casa-criar'] = () => A.modal({
    titulo: 'Criar casa',
    campos: [{ nome: 'nome', rotulo: 'Nome da casa', valor: 'Nossa casa', obrigatorio: true }, { nome: 'meuNome', rotulo: 'Seu nome (como as outras pessoas vão te ver)', obrigatorio: true }],
    async aoSalvar(v) {
      try { await window.Sync.casa.criar(v.nome.slice(0, 60), v.meuNome.slice(0, 40)); }
      catch (e) { return 'Não deu para criar a casa. Confira a internet.'; }
      cache.casaId = null; cache.buscouEm = null; await atualizar(false); A.aviso('Casa criada! Agora convide quem mora com você.');
    }
  });
  A.ACOES['casa-pessoas'] = () => {
    const ms = membros(); const souDono = cache.papel === 'dono';
    A.modal({
      titulo: 'Pessoas da casa',
      texto: ms.map((x) => `• ${esc(x.nome || x.email)} ${x.email ? `<span class="sub">(${esc(x.email)})</span>` : ''} ${x.papel === 'dono' ? '<span class="etiqueta rosa">dona da casa</span>' : ''}`).join('<br>') +
        '<br><br>Convide pelo e-mail. A pessoa precisa já ter conta no Lesbonomia.',
      campos: [
        { nome: 'email', rotulo: 'E-mail de quem vai entrar', tipo: 'email' },
        { nome: 'nome', rotulo: 'Nome dela', placeholder: 'Como vai aparecer aqui' },
        ...(souDono && ms.length > 1 ? [{ nome: 'remover', rotulo: 'Tirar alguém da casa', tipo: 'select', opcoes: [{ v: '', t: '— ninguém —' }].concat(ms.filter((x) => x.user_id !== cache.userId).map((x) => ({ v: x.user_id, t: x.nome || x.email }))) }] : [])
      ],
      salvarTexto: 'Salvar',
      async aoSalvar(v) {
        try {
          if (v.remover) {
            if (!(await A.confirmar('Tirar esta pessoa da casa? Ela deixa de ver e editar as contas.', { perigo: true, sim: 'Tirar' }))) return false;
            const r = await window.Sync.casa.remover(cache.casaId, v.remover);
            if (r !== 'ok') return 'Só a dona da casa pode tirar pessoas (e não pode tirar a si mesma).';
          }
          if (v.email) {
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) return 'E-mail inválido.';
            const r = await window.Sync.casa.adicionar(cache.casaId, v.email.toLowerCase(), (v.nome || v.email.split('@')[0]).slice(0, 40));
            if (r === 'nao_encontrado') return 'Não achei ninguém com esse e-mail. Ela precisa criar a conta primeiro.';
            if (r === 'ja_membro') return 'Essa pessoa já está na casa.';
            if (r !== 'ok') return 'Não deu para convidar.';
            A.aviso('Pessoa adicionada à casa!');
          }
        } catch (e) { return 'Sem conexão com o servidor. Tente de novo.'; }
        await atualizar(true);
      }
    });
  };
  function formConta(id) {
    const c = id ? cache.conteudo.contas[id] : null;
    const ms = membros();
    const d = c || { nome: '', categoria: 'luz', valor: '', dia: 10, divisao: 'igual', mesInicio: mesCasa || mesAtual(), mesFim: '' };
    A.modal({
      titulo: c ? 'Editar conta da casa' : 'Nova conta da casa',
      campos: [
        { nome: 'nome', rotulo: 'Nome', valor: d.nome, obrigatorio: true, placeholder: 'Ex.: Luz, Internet, Aluguel' },
        { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: CATS_CASA.map((k) => ({ v: k, t: `${A.CATS[k].e} ${A.CATS[k].n}` })), valor: d.categoria },
        { nome: 'valor', rotulo: 'Valor de costume (R$)', tipo: 'valor', valor: d.valor === '' ? '' : Number(d.valor), obrigatorio: true, lado: true, ajuda: 'Se variar (luz), ajuste em "Valor do mês".' },
        { nome: 'dia', rotulo: 'Dia do vencimento', tipo: 'int', min: 1, max: 31, valor: d.dia, obrigatorio: true, lado: true },
        { nome: 'divisao', rotulo: 'Como divide', tipo: 'select', opcoes: [{ v: 'igual', t: 'Igualmente entre todas' }].concat(ms.map((x) => ({ v: x.user_id, t: `Só de ${x.user_id === cache.userId ? 'você' : (x.nome || x.email)}` }))), valor: d.divisao || 'igual' },
        { nome: 'mesInicio', rotulo: 'Desde', tipo: 'mes', valor: d.mesInicio || mesAtual(), lado: true },
        { nome: 'mesFim', rotulo: 'Até (opcional)', tipo: 'mes', valor: d.mesFim || '', lado: true }
      ],
      botoes: c ? [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await A.confirmar(`Apagar "${esc(c.nome)}" para todas da casa?`, { perigo: true, sim: 'Apagar' }))) return false; alterar(`contas.${id}`, null); return true; } }] : [],
      aoSalvar(v) {
        if (!(v.valor >= 0)) return 'Valor inválido.';
        if (!/^\d{4}-\d{2}$/.test(v.mesInicio)) return 'Mês inválido (use AAAA-MM).';
        if (v.mesFim && (!/^\d{4}-\d{2}$/.test(v.mesFim) || v.mesFim < v.mesInicio)) return 'O mês final precisa ser depois do início.';
        const nova = { nome: v.nome.slice(0, 60), categoria: v.categoria, valor: r2(v.valor), dia: Math.min(31, Math.max(1, v.dia || 1)), divisao: v.divisao, mesInicio: v.mesInicio, mesFim: v.mesFim };
        if (!id) alterar(`contas.${uid()}`, nova);
        else alterarVarios(Object.fromEntries(Object.entries(nova).filter(([k, val]) => c[k] !== val).map(([k, val]) => [`contas.${id}.${k}`, val])));
      }
    });
  }
  A.ACOES['casa-nova'] = () => formConta(null);
  A.ACOES['casa-editar'] = (d) => formConta(d.id);
  A.ACOES['casa-valor'] = (d) => {
    const it = acharItem(d.id); if (!it) return;
    A.modal({
      titulo: `${it.conta.nome} — ${nomeMes(mesCasa)}`,
      texto: `Valor de costume: ${brl(it.conta.valor)}.`,
      campos: [{ nome: 'valor', rotulo: 'Valor deste mês (R$)', tipo: 'valor', valor: it.valor, obrigatorio: true }],
      botoes: it.reg.valor != null ? [{ texto: 'Usar o de costume', classe: 'neutro', acao: () => { alterar(`${caminhoMes(it.id)}.valor`, null); return true; } }] : [],
      aoSalvar(v) { if (!(v.valor >= 0)) return 'Valor inválido.'; alterar(`${caminhoMes(it.id)}.valor`, r2(v.valor)); }
    });
  };
  A.ACOES['casa-pagar'] = (d) => {
    const it = acharItem(d.id); if (!it) return;
    A.modal({
      titulo: `Pagar: ${it.conta.nome}`, texto: `Valor: <b>${brl(it.valor)}</b>`,
      campos: [{ nome: 'quem', rotulo: 'Quem pagou?', tipo: 'select', opcoes: membros().map((x) => ({ v: x.user_id, t: x.user_id === cache.userId ? 'Eu' : (x.nome || x.email) })), valor: cache.userId }],
      salvarTexto: 'Marcar pago',
      aoSalvar(v) { const c = caminhoMes(it.id); alterarVarios({ [`${c}.pago`]: true, [`${c}.pagoPor`]: v.quem, [`${c}.pagoEm`]: new Date().toISOString().slice(0, 10) }); A.aviso('Marcado como pago.'); }
    });
  };
  A.ACOES['casa-despagar'] = async (d) => {
    const it = acharItem(d.id); if (!it) return;
    if (!(await A.confirmar(`Desmarcar "${esc(it.conta.nome)}" como paga?`))) return;
    const c = caminhoMes(it.id);
    alterarVarios({ [`${c}.pago`]: null, [`${c}.pagoPor`]: null, [`${c}.pagoEm`]: null });
  };
  A.ACOES['casa-anexar'] = (d) => {
    const it = acharItem(d.id); if (!it) return;
    A.modal({
      titulo: `Anexar: ${it.conta.nome}`, texto: 'PDF ou foto da conta, até 10 MB. Fica guardado de forma privada: só quem é da casa vê.',
      campos: [{ nome: 'arquivo', rotulo: 'Arquivo', tipo: 'arquivo', aceitar: 'application/pdf,image/*', obrigatorio: true }],
      salvarTexto: 'Enviar',
      async aoSalvar(v) {
        const f = v.arquivo;
        if (!f) return 'Escolha um arquivo.';
        if (f.size > 10 * 1024 * 1024) return 'O arquivo passa de 10 MB.';
        if (!/^(application\/pdf|image\/)/.test(f.type || '')) return 'Use PDF ou imagem.';
        if (!navigator.onLine) return 'Precisa de internet para enviar o arquivo.';
        const ext = (f.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'pdf';
        const caminho = `${cache.casaId}/${mesCasa}/${it.id}-${Date.now()}.${ext}`;
        try { await window.Sync.casa.enviarArquivo(caminho, f); }
        catch (e) { return 'Não deu para enviar o arquivo.'; }
        const antigo = it.reg.arquivo && it.reg.arquivo.caminho;
        alterar(`${caminhoMes(it.id)}.arquivo`, { caminho, nome: f.name.slice(0, 80) });
        if (antigo) window.Sync.casa.apagarArquivo(antigo).catch(() => {});
        A.aviso('Arquivo anexado.');
      }
    });
  };
  A.ACOES['casa-ver'] = async (d) => {
    const it = acharItem(d.id); if (!it || !it.reg.arquivo) return;
    const janela = window.open('', '_blank');
    try {
      const url = await window.Sync.casa.urlArquivo(it.reg.arquivo.caminho);
      if (janela) janela.location = url; else location.href = url;
    } catch (e) { if (janela) janela.close(); A.aviso('Não consegui abrir o arquivo (precisa de internet).'); }
  };

  // Atualiza sozinho quando a aba Casa está aberta
  setInterval(() => { if (A.ui.aba === 'casa' && !document.hidden) atualizar(true); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cache.casaId) atualizar(true); });
  window.addEventListener('online', () => { if (Object.keys(cache.pendentes).length) { ultimoErro = ''; enviar(); } });

  window.Casa = {
    minhasPartes, acerto, partes, aplicarPendentes,
    aoConectar() { atualizar(true); },
    limparLocal() { cache = vazio(); gravar(); A.render(); },
    get cache() { return cache; }
  };
})();
