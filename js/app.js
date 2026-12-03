/* Lesbonomia — estado, cálculos, telas e formulários.
   Tudo roda no aparelho. Os dados ficam no localStorage e, com login, também no Supabase (js/sync.js). */
(function () {
  'use strict';

  const CHAVE = 'lesbonomia:dados';
  const CHAVE_UI = 'lesbonomia:ui';

  /* =========================================================
     Utilidades
     ========================================================= */
  const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtNum = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const brl = (v) => fmtBRL.format(Math.round((Number(v) || 0) * 100) / 100);
  const num = (v) => fmtNum.format(Number(v) || 0);
  const pad = (n) => String(n).padStart(2, '0');
  const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID().slice(0, 13);
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /** Lê valores digitados: "1.234,56", "1234.56", "1.500", "R$ 12,3", "-12,34", "(12,00)". Retorna NaN se não der. */
  function parseValor(entrada) {
    if (typeof entrada === 'number') return entrada;
    let s = String(entrada == null ? '' : entrada).trim();
    if (!s) return NaN;
    let negativo = false;
    if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
    s = s.replace(/R\$|\s| /gi, '');
    if (s.startsWith('-')) { negativo = !negativo; s = s.slice(1); }
    if (s.endsWith('-')) { negativo = !negativo; s = s.slice(0, -1); }
    if (s.startsWith('+')) s = s.slice(1);
    if (!/^[\d.,]+$/.test(s)) return NaN;
    const ultPonto = s.lastIndexOf('.');
    const ultVirg = s.lastIndexOf(',');
    if (ultPonto >= 0 && ultVirg >= 0) {
      if (ultVirg > ultPonto) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (ultVirg >= 0) {
      // "12,34" = decimal; "1,234,567" = milhar
      if (s.split(',').length > 2) s = s.replace(/,/g, '');
      else s = s.replace(',', '.');
    } else if (ultPonto >= 0) {
      const partes = s.split('.');
      // "1.500" e "1.234.567" = milhar; "1234.56" e "12.5" = decimal
      if (partes.length > 2 || partes[partes.length - 1].length === 3) s = s.replace(/\./g, '');
    }
    const v = parseFloat(s);
    if (!isFinite(v)) return NaN;
    return negativo ? -v : v;
  }

  // ----- datas e meses ('AAAA-MM') -----
  function hoje() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  const mesDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const mesAtual = () => mesDe(hoje());
  function addMes(m, n) {
    const [y, mm] = m.split('-').map(Number);
    const t = y * 12 + (mm - 1) + n;
    return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
  }
  function difMes(a, b) { // meses de a até b
    const [ya, ma] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number);
    return (yb * 12 + mb) - (ya * 12 + ma);
  }
  function diasNoMes(m) { const [y, mm] = m.split('-').map(Number); return new Date(y, mm, 0).getDate(); }
  function dataDoMes(m, dia) { const [y, mm] = m.split('-').map(Number); return new Date(y, mm - 1, Math.min(Math.max(1, dia || 1), diasNoMes(m))); }
  const isoData = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function nomeMes(m, curto) { const [y, mm] = m.split('-').map(Number); return curto ? `${MESES_CURTOS[mm - 1]}/${String(y).slice(2)}` : `${MESES[mm - 1]} de ${y}`; }
  function dataCurta(d) { return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; }
  function diasEntre(a, b) { return Math.round((b - a) / 86400000); }

  /* =========================================================
     Categorias
     ========================================================= */
  const CATS = {
    moradia: { n: 'Moradia (aluguel/condomínio)', e: '🏠', c: '#8e5bd6', ess: true },
    luz: { n: 'Luz', e: '💡', c: '#e5a400', ess: true },
    agua: { n: 'Água', e: '💧', c: '#2f8fd6', ess: true },
    gas: { n: 'Gás', e: '🔥', c: '#e0612e', ess: true },
    mercado: { n: 'Mercado', e: '🛒', c: '#2fa36b', ess: true },
    saude: { n: 'Saúde', e: '💊', c: '#e64980', ess: true },
    internet: { n: 'Internet e celular', e: '📶', c: '#3aa6a0' },
    transporte: { n: 'Transporte', e: '🚌', c: '#5c7cfa' },
    educacao: { n: 'Educação', e: '📚', c: '#7950f2' },
    assinaturas: { n: 'Assinaturas', e: '📺', c: '#d6336c' },
    impostos: { n: 'Impostos e taxas', e: '🧾', c: '#868e96' },
    lazer: { n: 'Lazer', e: '🎉', c: '#f08c00' },
    pets: { n: 'Pets', e: '🐾', c: '#a0522d' },
    outros: { n: 'Outros', e: '📦', c: '#868e96' },
    // automáticas
    cartao: { n: 'Fatura de cartão', e: '💳', c: '#c2367f', auto: true },
    divida: { n: 'Dívida', e: '🏦', c: '#d33a3a', auto: true },
    casa: { n: 'Casa compartilhada', e: '🏡', c: '#b5651d', auto: true },
    salario: { n: 'Salário', e: '💰', c: '#1f9d63', auto: true },
    extra: { n: 'Entrada extra', e: '✨', c: '#2fa36b', auto: true }
  };
  const CATS_ESSENCIAIS_FIXAS = ['moradia', 'luz', 'agua'];
  const CATS_GASTO = {
    comer: { n: 'Comer fora', e: '🍔', c: '#f76707' },
    combustivel: { n: 'Combustível', e: '⛽', c: '#e03131' },
    mercado: { n: 'Mercado', e: '🛒', c: '#2fa36b' },
    transporte: { n: 'Transporte', e: '🚗', c: '#5c7cfa' },
    assinaturas: { n: 'Assinaturas', e: '📺', c: '#d6336c' },
    saude: { n: 'Saúde', e: '💊', c: '#e64980' },
    compras: { n: 'Compras', e: '🛍️', c: '#be4bdb' },
    casa: { n: 'Casa', e: '🏠', c: '#8e5bd6' },
    lazer: { n: 'Lazer', e: '🎉', c: '#f08c00' },
    educacao: { n: 'Educação', e: '📚', c: '#7950f2' },
    outros: { n: 'Outros', e: '📦', c: '#868e96' }
  };
  function icone(cat, mapa, peq) {
    const c = (mapa || CATS)[cat] || CATS.outros;
    return `<div class="icone${peq ? ' p' : ''}" style="--cor:${c.c}" aria-hidden="true">${c.e}</div>`;
  }

  /* =========================================================
     Estado
     ========================================================= */
  function estadoVazio() {
    return {
      versao: 1,
      atualizadoEm: null,
      criadoMes: mesAtual(),
      carteiras: [],   // {id, nome, saldo, reserva}
      rendas: [],      // {id, nome, valor, dia, mesInicio, mesFim}
      avulsas: [],     // {id, nome, valor, dia, mes}
      contas: [],      // {id, nome, categoria, valor, dia, essencial, recorrente, mesInicio, mesFim, cartaoId}
      cartoes: [],     // {id, nome, limite, fechamento, vencimento, juros, faturas:{'AAAA-MM': valor}}
      parcelas: [],    // {id, cartaoId, descricao, valorParcela, total, mesPrimeira}
      dividas: [],     // {id, nome, saldo, parcela, restantes, juros, dia, mesRef}
      metas: [],       // {id, nome, alvo, guardado, prazo, emergencia}
      pagamentos: {},  // 'chave@AAAA-MM': {movs:[{id, v, carteira, data}], fechado}
      tetos: {},       // categoria de gasto -> valor por mês
      pessoas: ['Eu'],
      gastos: { importacoes: [], aprendido: {} }
    };
  }
  function normalizar(e) {
    const base = estadoVazio();
    const s = Object.assign(base, e || {});
    for (const k of ['carteiras', 'rendas', 'avulsas', 'contas', 'cartoes', 'parcelas', 'dividas', 'metas']) if (!Array.isArray(s[k])) s[k] = [];
    if (!s.pagamentos || typeof s.pagamentos !== 'object') s.pagamentos = {};
    if (!s.tetos || typeof s.tetos !== 'object') s.tetos = {};
    if (!Array.isArray(s.pessoas) || !s.pessoas.length) s.pessoas = ['Eu'];
    if (s.pessoas[0] !== 'Eu') s.pessoas = ['Eu'].concat(s.pessoas.filter((p) => p !== 'Eu'));
    if (!s.gastos || typeof s.gastos !== 'object') s.gastos = { importacoes: [], aprendido: {} };
    if (!Array.isArray(s.gastos.importacoes)) s.gastos.importacoes = [];
    if (!s.gastos.aprendido || typeof s.gastos.aprendido !== 'object') s.gastos.aprendido = {};
    s.cartoes.forEach((c) => { if (!c.faturas || typeof c.faturas !== 'object') c.faturas = {}; });
    return s;
  }
  let estado = estadoVazio();
  function carregar() {
    try { const t = localStorage.getItem(CHAVE); if (t) estado = normalizar(JSON.parse(t)); } catch (e) { console.warn('Não consegui ler os dados salvos.'); }
  }
  /** Salva no aparelho e agenda o envio para a nuvem. */
  function salvar(opcoes) {
    estado.atualizadoEm = new Date().toISOString();
    gravarLocal();
    marcarPendente();
    if (!(opcoes && opcoes.semRender)) render();
    if (window.Sync && window.Sync.aposSalvar) window.Sync.aposSalvar();
  }
  /** Se este aparelho já sincroniza com uma conta, marca que há alteração para subir
      (mesmo offline ou antes do módulo de sincronização carregar). */
  function marcarPendente() {
    try {
      const m = JSON.parse(localStorage.getItem('lesbonomia:sync') || '{}');
      if (m.userId && !m.pendente) { m.pendente = true; localStorage.setItem('lesbonomia:sync', JSON.stringify(m)); }
    } catch (e) { /* ignora */ }
  }
  function gravarLocal() {
    try { localStorage.setItem(CHAVE, JSON.stringify(estado)); }
    catch (e) { aviso('Não deu para salvar no aparelho (memória cheia?).'); }
  }
  function temDados(e) {
    e = e || estado;
    return ['carteiras', 'rendas', 'avulsas', 'contas', 'cartoes', 'parcelas', 'dividas', 'metas'].some((k) => (e[k] || []).length > 0) ||
      ((e.gastos && e.gastos.importacoes) || []).length > 0;
  }

  let ui = { aba: 'painel', mes: null, ultimaCarteira: null };
  try { Object.assign(ui, JSON.parse(localStorage.getItem(CHAVE_UI) || '{}')); } catch (e) { /* ignora */ }
  ui.mes = null; // o mês sempre recomeça no atual ao abrir o app
  function salvarUI() { try { localStorage.setItem(CHAVE_UI, JSON.stringify({ aba: ui.aba, ultimaCarteira: ui.ultimaCarteira })); } catch (e) { /* ignora */ } }

  /* =========================================================
     Cálculos
     ========================================================= */
  const ativoNoMes = (m, inicio, fim) => (!inicio || m >= inicio) && (!fim || m <= fim);

  function contaAtiva(c, m) {
    if (c.recorrente === false) return c.mesInicio === m;
    return ativoNoMes(m, c.mesInicio, c.mesFim);
  }
  function previsaoFatura(cartao, m) {
    let t = 0;
    for (const p of estado.parcelas) {
      if (p.cartaoId !== cartao.id) continue;
      const n = difMes(p.mesPrimeira, m);
      if (n >= 0 && n < p.total) t += Number(p.valorParcela) || 0;
    }
    for (const c of estado.contas) if (c.cartaoId === cartao.id && contaAtiva(c, m)) t += Number(c.valor) || 0;
    return r2(t);
  }
  function parcelasNoMes(cartao, m) {
    let t = 0;
    for (const p of estado.parcelas) {
      if (p.cartaoId !== cartao.id) continue;
      const n = difMes(p.mesPrimeira, m);
      if (n >= 0 && n < p.total) t += Number(p.valorParcela) || 0;
    }
    return r2(t);
  }
  function valorFatura(cartao, m) {
    const l = cartao.faturas && cartao.faturas[m];
    if (l != null && l !== '') return { valor: Number(l) || 0, lancada: true };
    return { valor: previsaoFatura(cartao, m), lancada: false };
  }
  function registro(chave, m) { return estado.pagamentos[`${chave}@${m}`]; }
  function pagoDe(reg) { return reg ? r2(reg.movs.reduce((s, x) => s + (Number(x.v) || 0), 0)) : 0; }
  function restanteDe(chave, m, valor) {
    const reg = registro(chave, m);
    if (reg && reg.fechado) return 0;
    return Math.max(0, r2(valor - pagoDe(reg)));
  }

  /** Dívida: saldo estimado hoje pela tabela Price, a partir do mês de referência. */
  function saldoDivida(d, m) {
    m = m || mesAtual();
    const saldo = Number(d.saldo) || 0;
    const k = Math.max(0, Math.min(difMes(d.mesRef || m, m), Number(d.restantes) || 0));
    if (!k) return saldo;
    const i = (Number(d.juros) || 0) / 100; const P = Number(d.parcela) || 0;
    const f = Math.pow(1 + i, k);
    const est = i > 0 ? saldo * f - P * (f - 1) / i : saldo - P * k;
    return Math.max(0, r2(est));
  }
  function restantesDivida(d, m) {
    m = m || mesAtual();
    return Math.max(0, (Number(d.restantes) || 0) - Math.max(0, difMes(d.mesRef || m, m)));
  }

  /** Tudo o que entra e sai no mês m, com situação de pagamento. */
  function itensDoMes(m) {
    const itens = [];
    for (const r of estado.rendas) {
      if (!ativoNoMes(m, r.mesInicio, r.mesFim)) continue;
      itens.push({ chave: `renda:${r.id}`, origem: 'renda', ref: r.id, tipo: 'entrada', nome: r.nome, categoria: 'salario', valor: Number(r.valor) || 0, dia: r.dia || 1 });
    }
    for (const a of estado.avulsas) {
      if (a.mes !== m) continue;
      itens.push({ chave: `avulsa:${a.id}`, origem: 'avulsa', ref: a.id, tipo: 'entrada', nome: a.nome, categoria: 'extra', valor: Number(a.valor) || 0, dia: a.dia || 1 });
    }
    for (const c of estado.contas) {
      if (c.cartaoId || !contaAtiva(c, m)) continue;
      itens.push({ chave: `conta:${c.id}`, origem: 'conta', ref: c.id, tipo: 'saida', nome: c.nome, categoria: c.categoria || 'outros', valor: Number(c.valor) || 0, dia: c.dia || 1, essencial: !!c.essencial || CATS_ESSENCIAIS_FIXAS.includes(c.categoria) });
    }
    for (const k of estado.cartoes) {
      const f = valorFatura(k, m);
      if (f.valor <= 0 && !registro(`fatura:${k.id}`, m)) continue;
      itens.push({ chave: `fatura:${k.id}`, origem: 'fatura', ref: k.id, tipo: 'saida', nome: `Fatura ${k.nome}`, categoria: 'cartao', valor: f.valor, dia: k.vencimento || 1, lancada: f.lancada, juros: Number(k.juros) || 0 });
    }
    for (const d of estado.dividas) {
      const n = difMes(d.mesRef || m, m);
      if (!(Number(d.parcela) > 0) || n < 0 || n >= (Number(d.restantes) || 0)) continue;
      itens.push({ chave: `divida:${d.id}`, origem: 'divida', ref: d.id, tipo: 'saida', nome: d.nome, categoria: 'divida', valor: Number(d.parcela) || 0, dia: d.dia || 1, juros: Number(d.juros) || 0, parcelaN: (Number(d.restantes) - n) });
    }
    if (window.Casa && window.Casa.minhasPartes) {
      for (const p of window.Casa.minhasPartes(m)) {
        itens.push({ chave: `casa:${p.id}`, origem: 'casa', ref: p.id, tipo: 'saida', nome: `${p.nome} (minha parte)`, categoria: 'casa', valor: p.valor, dia: p.dia || 1, essencial: true });
      }
    }
    const h = hoje();
    for (const it of itens) {
      it.valor = r2(it.valor);
      it.data = dataDoMes(m, it.dia);
      const reg = registro(it.chave, m);
      it.pago = pagoDe(reg);
      it.fechado = !!(reg && reg.fechado);
      it.restante = restanteDe(it.chave, m, it.valor);
      if (it.restante <= 0.004) it.status = 'pago';
      else if (it.pago > 0) it.status = 'parcial';
      else it.status = 'pendente';
      it.vencida = it.restante > 0 && it.data < h;
      it.mes = m;
    }
    itens.sort((a, b) => (a.dia - b.dia) || (a.tipo === b.tipo ? a.nome.localeCompare(b.nome) : (a.tipo === 'entrada' ? -1 : 1)));
    return itens;
  }

  const saldoHoje = () => r2(estado.carteiras.filter((c) => !c.reserva).reduce((s, c) => s + (Number(c.saldo) || 0), 0));
  const reservaAtual = () => r2(estado.carteiras.filter((c) => c.reserva).reduce((s, c) => s + (Number(c.saldo) || 0), 0) +
    estado.metas.filter((x) => x.emergencia).reduce((s, x) => s + (Number(x.guardado) || 0), 0));

  /** Contas de meses anteriores (até 3) que ficaram sem pagar. */
  function vencidasAnteriores() {
    const atual = mesAtual(); const lista = [];
    for (let i = 3; i >= 1; i--) {
      const m = addMes(atual, -i);
      if (estado.criadoMes && m < estado.criadoMes) continue;
      for (const it of itensDoMes(m)) if (it.tipo === 'saida' && it.restante > 0) lista.push(it);
    }
    return lista;
  }
  /** Saldo previsto no começo do mês m (m >= mês atual). */
  function saldoInicialProjetado(m) {
    const atual = mesAtual();
    let s = saldoHoje() - vencidasAnteriores().reduce((t, i) => t + i.restante, 0);
    for (let k = atual; k < m; k = addMes(k, 1)) {
      for (const it of itensDoMes(k)) s += it.tipo === 'entrada' ? it.restante : -it.restante;
    }
    return r2(s);
  }
  function resumoMes(m) {
    const itens = itensDoMes(m);
    const r = { itens, entradas: 0, saidas: 0, aReceber: 0, aPagar: 0, recebido: 0, pagoTotal: 0 };
    for (const it of itens) {
      if (it.tipo === 'entrada') { r.entradas += it.valor; r.aReceber += it.restante; r.recebido += it.pago; }
      else { r.saidas += it.valor; r.aPagar += it.restante; r.pagoTotal += it.pago; }
    }
    for (const k of Object.keys(r)) if (typeof r[k] === 'number') r[k] = r2(r[k]);
    return r;
  }

  /** Limite comprometido = faturas lançadas não pagas + parcelas futuras (assinaturas futuras não contam). */
  function comprometidoCartao(c) {
    const atual = mesAtual(); let t = 0;
    for (const m of Object.keys(c.faturas || {})) {
      const v = Number(c.faturas[m]); if (!(v > 0)) continue;
      t += restanteDe(`fatura:${c.id}`, m, v);
    }
    const meses = new Set();
    for (const p of estado.parcelas) {
      if (p.cartaoId !== c.id) continue;
      for (let n = 0; n < p.total; n++) meses.add(addMes(p.mesPrimeira, n));
    }
    for (const m of meses) {
      if (m < atual) continue;
      if (c.faturas && c.faturas[m] != null && c.faturas[m] !== '') continue; // já está na fatura lançada
      t += restanteDe(`fatura:${c.id}`, m, parcelasNoMes(c, m));
    }
    return r2(t);
  }
  /** Data de vencimento da fatura em que cai uma compra feita no dia d. */
  function vencimentoDaCompra(c, d) {
    d = d || hoje();
    let mFech = mesDe(d);
    if (d.getDate() >= (Number(c.fechamento) || 1)) mFech = addMes(mFech, 1);
    const mVenc = (Number(c.vencimento) || 1) > (Number(c.fechamento) || 1) ? mFech : addMes(mFech, 1);
    return { mes: mVenc, data: dataDoMes(mVenc, Number(c.vencimento) || 1) };
  }
  function rankingCartoes() {
    const h = hoje();
    return estado.cartoes.map((c) => {
      const v = vencimentoDaCompra(c, h);
      const disponivel = r2((Number(c.limite) || 0) - comprometidoCartao(c));
      return { cartao: c, dias: diasEntre(h, v.data), vence: v.data, mes: v.mes, disponivel };
    }).sort((a, b) => ((b.disponivel > 0) - (a.disponivel > 0)) || (b.dias - a.dias) || (b.disponivel - a.disponivel));
  }
  function totalDevo() {
    return r2(estado.cartoes.reduce((s, c) => s + comprometidoCartao(c), 0) + estado.dividas.reduce((s, d) => s + saldoDivida(d), 0));
  }

  function prioridade(it) {
    if (it.essencial) return 1;
    if (it.origem === 'fatura') return 2;
    if (it.origem === 'divida') return 3;
    return 4;
  }
  /** Ordem sugerida de pagamento quando o dinheiro não dá. */
  function ordemSugerida(m) {
    const atual = mesAtual();
    if (m < atual) return null;
    const res = resumoMes(m);
    const pend = res.itens.filter((i) => i.tipo === 'saida' && i.restante > 0);
    let disponivel = saldoInicialProjetado(m) + res.aReceber;
    const total = pend.reduce((s, i) => s + i.restante, 0);
    if (!pend.length || disponivel >= total) return null;
    pend.sort((a, b) => (prioridade(a) - prioridade(b)) || (prioridade(a) === 3 ? b.juros - a.juros : 0) || (a.dia - b.dia));
    const disp0 = disponivel;
    const lista = pend.map((i) => { const cabe = disponivel >= i.restante; if (cabe) disponivel -= i.restante; return { it: i, cabe }; });
    return { lista, falta: r2(total - disp0), disponivel: r2(disp0) };
  }

  function alertas() {
    const out = []; const h = hoje(); const atual = mesAtual();
    const anteriores = vencidasAnteriores();
    const doMes = itensDoMes(atual);
    const vencidas = anteriores.concat(doMes.filter((i) => i.tipo === 'saida' && i.vencida));
    if (vencidas.length) out.push({ cor: 'vermelho', ico: '⏰', txt: `${vencidas.length === 1 ? '1 conta vencida' : vencidas.length + ' contas vencidas'} sem pagar: ${brl(vencidas.reduce((s, i) => s + i.restante, 0))} (${vencidas.slice(0, 3).map((i) => esc(i.nome)).join(', ')}${vencidas.length > 3 ? '…' : ''}).` });
    const limite7 = new Date(h); limite7.setDate(limite7.getDate() + 7);
    const proximas = doMes.concat(itensDoMes(addMes(atual, 1))).filter((i) => i.tipo === 'saida' && i.restante > 0 && i.data >= h && i.data <= limite7);
    if (proximas.length) out.push({ cor: 'amarelo', ico: '📅', txt: `Vencendo nos próximos 7 dias: ${proximas.map((i) => `${esc(i.nome)} (${dataCurta(i.data)}, ${brl(i.restante)})`).join(', ')}.` });
    const renda = doMes.filter((i) => i.tipo === 'entrada').reduce((s, i) => s + i.valor, 0);
    const faturas = doMes.filter((i) => i.origem === 'fatura').reduce((s, i) => s + i.valor, 0);
    if (renda > 0 && faturas > renda * 0.3) out.push({ cor: 'amarelo', ico: '💳', txt: `As faturas deste mês (${brl(faturas)}) passam de 30% da sua renda (${Math.round(faturas / renda * 100)}%). Segure as compras no cartão.` });
    for (const c of estado.cartoes) {
      const lim = Number(c.limite) || 0; if (!lim) continue;
      const p = comprometidoCartao(c) / lim;
      if (p > 0.8) out.push({ cor: 'vermelho', ico: '🚨', txt: `O cartão ${esc(c.nome)} está com ${Math.round(p * 100)}% do limite comprometido.` });
    }
    for (const d of estado.dividas) {
      if ((Number(d.juros) || 0) >= 3 && saldoDivida(d) > 0) out.push({ cor: 'vermelho', ico: '🔥', txt: `${esc(d.nome)} cobra ${num(d.juros)}% ao mês — juros altos. Priorize quitar ou renegociar.` });
    }
    if (reservaAtual() <= 0) out.push({ cor: 'azul', ico: '🛟', txt: 'Você ainda não tem reserva de emergência. Comece com pouco, todo mês (aba Planejar e guardar).' });
    return out;
  }

  /* =========================================================
     Modal genérico e avisos
     ========================================================= */
  let avisoTimer = null;
  function aviso(txt) {
    let el = document.getElementById('aviso');
    if (!el) { el = document.createElement('div'); el.id = 'aviso'; el.className = 'aviso'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = txt; el.classList.remove('oculto');
    clearTimeout(avisoTimer); avisoTimer = setTimeout(() => el.classList.add('oculto'), 2800);
  }

  function campoHTML(c) {
    const id = `cmp-${c.nome}`;
    const v = c.valor == null ? '' : c.valor;
    const ajuda = c.ajuda ? `<div class="ajuda">${c.ajuda}</div>` : '';
    const attrs = `id="${id}" name="${esc(c.nome)}"${c.obrigatorio ? ' required' : ''}${c.placeholder ? ` placeholder="${esc(c.placeholder)}"` : ''}`;
    const ocultar = c.oculto ? ' oculto' : '';
    switch (c.tipo) {
      case 'html': return `<div class="campo${ocultar}" data-campo="${esc(c.nome)}">${c.html}</div>`;
      case 'check':
        return `<div class="campo check${ocultar}" data-campo="${esc(c.nome)}"><input type="checkbox" ${attrs}${v ? ' checked' : ''}><label for="${id}">${esc(c.rotulo)}</label></div>${ajuda ? `<div class="campo${ocultar}" style="margin-top:-8px">${ajuda}</div>` : ''}`;
      case 'select':
        return `<div class="campo${ocultar}" data-campo="${esc(c.nome)}"><label for="${id}">${esc(c.rotulo)}</label><select ${attrs}>${c.opcoes.map((o) => `<option value="${esc(o.v)}"${String(o.v) === String(v) ? ' selected' : ''}>${esc(o.t)}</option>`).join('')}</select>${ajuda}</div>`;
      case 'textarea':
        return `<div class="campo${ocultar}" data-campo="${esc(c.nome)}"><label for="${id}">${esc(c.rotulo)}</label><textarea rows="3" ${attrs}>${esc(v)}</textarea>${ajuda}</div>`;
      default: {
        let tipo = 'text'; let extra = '';
        if (c.tipo === 'valor') { extra = ' inputmode="decimal" autocomplete="off"'; }
        else if (c.tipo === 'int') { tipo = 'number'; extra = ` inputmode="numeric" min="${c.min != null ? c.min : ''}" max="${c.max != null ? c.max : ''}" step="1"`; }
        else if (c.tipo === 'mes') { tipo = 'month'; extra = ' placeholder="AAAA-MM"'; }
        else if (c.tipo === 'data') tipo = 'date';
        else if (c.tipo === 'email') { tipo = 'email'; extra = ' autocomplete="email"'; }
        else if (c.tipo === 'senha') { tipo = 'password'; extra = ` autocomplete="${c.auto || 'current-password'}"`; }
        else if (c.tipo === 'arquivo') { tipo = 'file'; extra = c.aceitar ? ` accept="${esc(c.aceitar)}"` : ''; }
        const valor = c.tipo === 'valor' && typeof v === 'number' ? num(v) : v;
        return `<div class="campo${ocultar}" data-campo="${esc(c.nome)}"><label for="${id}">${esc(c.rotulo)}</label><input type="${tipo}" ${attrs}${extra}${c.tipo === 'arquivo' ? '' : ` value="${esc(valor)}"`}>${ajuda}</div>`;
      }
    }
  }

  /**
   * Abre um formulário. opcoes: {titulo, texto, campos, salvarTexto, aoSalvar(valores, form) -> true|undefined fecha, string = erro,
   * cancelarTexto, botoes:[{texto, classe, acao(valores, form)}], aoMudar(nome, valores, form), aoAbrir(form)}
   */
  function modal(op) {
    const cont = document.getElementById('modais');
    const fundo = document.createElement('div');
    fundo.className = 'fundo-modal';
    const lados = [];
    const camposHTML = [];
    (op.campos || []).forEach((c) => {
      if (c.lado) lados.push(c);
      else {
        if (lados.length) { camposHTML.push(`<div class="campos-lado">${lados.map(campoHTML).join('')}</div>`); lados.length = 0; }
        camposHTML.push(campoHTML(c));
      }
    });
    if (lados.length) camposHTML.push(`<div class="campos-lado">${lados.map(campoHTML).join('')}</div>`);
    const extras = (op.botoes || []).map((b, i) => `<button type="button" class="btn ${b.classe || 'neutro'}" data-extra="${i}">${esc(b.texto)}</button>`).join('');
    fundo.innerHTML = `<form class="modal" role="dialog" aria-modal="true" novalidate>
      <h2>${esc(op.titulo || '')}</h2>
      ${op.texto ? `<p class="texto-modal">${op.texto}</p>` : ''}
      ${camposHTML.join('')}
      <div class="erro-form" aria-live="assertive"></div>
      <div class="linha-botoes">${extras}
        ${op.cancelarTexto === null ? '' : `<button type="button" class="btn neutro" data-cancelar>${esc(op.cancelarTexto || 'Cancelar')}</button>`}
        ${op.salvarTexto === null ? '' : `<button type="submit" class="btn ${op.perigo ? 'vermelho' : 'principal'}">${esc(op.salvarTexto || 'Salvar')}</button>`}
      </div></form>`;
    cont.appendChild(fundo);
    const form = fundo.querySelector('form');
    const erro = form.querySelector('.erro-form');
    const valores = () => {
      const out = {};
      (op.campos || []).forEach((c) => {
        const el = form.elements[c.nome]; if (!el) return;
        if (c.tipo === 'check') out[c.nome] = el.checked;
        else if (c.tipo === 'arquivo') out[c.nome] = el.files && el.files[0];
        else if (c.tipo === 'valor') out[c.nome] = el.value.trim() === '' ? null : parseValor(el.value);
        else if (c.tipo === 'int') out[c.nome] = el.value === '' ? null : parseInt(el.value, 10);
        else out[c.nome] = el.value.trim();
      });
      return out;
    };
    let fechado = false;
    const fechar = (resultado) => {
      if (fechado) return; fechado = true;
      fundo.remove(); document.removeEventListener('keydown', tecla);
      if (op.aoFechar) op.aoFechar(resultado);
    };
    const tecla = (e) => { if (e.key === 'Escape') fechar(null); };
    document.addEventListener('keydown', tecla);
    fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(null); });
    form.querySelector('[data-cancelar]') && form.querySelector('[data-cancelar]').addEventListener('click', () => fechar(null));
    form.querySelectorAll('[data-extra]').forEach((b) => b.addEventListener('click', async () => {
      const r = await op.botoes[Number(b.dataset.extra)].acao(valores(), form);
      if (typeof r === 'string') erro.textContent = r; else if (r !== false) fechar(r === undefined ? true : r);
    }));
    if (op.aoMudar) form.addEventListener('change', (e) => { if (e.target.name) op.aoMudar(e.target.name, valores(), form); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); erro.textContent = '';
      for (const c of op.campos || []) {
        const el = form.elements[c.nome];
        if (!el || !c.obrigatorio || el.closest('.oculto')) continue;
        if ((c.tipo === 'check' ? !el.checked : c.tipo === 'arquivo' ? !(el.files && el.files.length) : !el.value.trim())) { erro.textContent = `Preencha: ${c.rotulo}.`; el.focus(); return; }
        if (c.tipo === 'valor' && isNaN(parseValor(el.value))) { erro.textContent = `Valor inválido em "${c.rotulo}". Use, por exemplo, 1.234,56.`; el.focus(); return; }
      }
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        const r = op.aoSalvar ? await op.aoSalvar(valores(), form) : true;
        if (typeof r === 'string') { erro.textContent = r; return; }
        if (r !== false) fechar(r === undefined ? true : r);
      } finally { if (btn) btn.disabled = false; }
    });
    if (op.aoAbrir) op.aoAbrir(form);
    const primeiro = form.querySelector('input:not([type=checkbox]):not([type=file]), select');
    if (primeiro && !op.semFoco && window.matchMedia('(pointer: fine)').matches) primeiro.focus();
    return { fechar, form };
  }
  function confirmar(texto, op) {
    op = op || {};
    return new Promise((res) => modal({ titulo: op.titulo || 'Confirmar', texto, salvarTexto: op.sim || 'Sim', cancelarTexto: op.nao || 'Cancelar', perigo: op.perigo, aoSalvar: () => true, aoFechar: (r) => res(!!r) }));
  }
  /** Pergunta com várias opções. Resolve com o valor escolhido ou null. */
  function escolher(titulo, texto, opcoes) {
    return new Promise((res) => modal({
      titulo, texto, salvarTexto: null, cancelarTexto: null,
      botoes: opcoes.map((o) => ({ texto: o.t, classe: o.classe || 'neutro', acao: () => ({ escolha: o.v }) })),
      aoFechar: (r) => res(r && r.escolha != null ? r.escolha : null)
    }));
  }

  /* =========================================================
     Telas
     ========================================================= */
  const ABAS = {};
  const ACOES = {};
  let mesAutomaticoFeito = false;

  function render() {
    const main = document.getElementById('conteudo');
    if (!main) return;
    document.querySelectorAll('.aba').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === ui.aba));
    const aba = ABAS[ui.aba] || ABAS.painel;
    const rolagem = window.scrollY;
    try { main.innerHTML = aba.render(); }
    catch (e) { console.error(e); main.innerHTML = `<div class="cartao">Algo deu errado ao montar esta tela. ${esc(e.message)}</div>`; }
    if (aba.depois) aba.depois(main);
    window.scrollTo(0, rolagem);
  }
  function irAba(aba) {
    if (!ABAS[aba]) aba = 'painel';
    const mudou = ui.aba !== aba;
    ui.aba = aba; salvarUI(); render();
    if (mudou) window.scrollTo(0, 0);
    const b = document.querySelector(`.aba[data-aba="${aba}"]`); if (b && b.scrollIntoView) b.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function vazio(txt) { return `<div class="vazio">${txt}</div>`; }
  function barra(pct, cor) { const p = Math.max(0, Math.min(100, pct)); return `<div class="barra ${cor || ''}"><span style="width:${p.toFixed(1)}%"></span></div>`; }
  function corUso(p) { return p > 0.8 ? 'vermelho' : p > 0.5 ? 'amarelo' : 'verde'; }
  function opcoesCarteira(incluirNenhuma) {
    const ops = estado.carteiras.map((c) => ({ v: c.id, t: `${c.nome} (${brl(c.saldo)})` }));
    if (incluirNenhuma || !ops.length) ops.push({ v: '', t: '— não mexer em nenhum saldo —' });
    return ops;
  }
  const opcoesCategorias = (mapa, manuais) => Object.entries(mapa).filter(([, c]) => !manuais || !c.auto).map(([k, c]) => ({ v: k, t: `${c.e} ${c.n}` }));

  // ---------------- Painel ----------------
  ABAS.painel = {
    render() {
      const atual = mesAtual();
      const res = resumoMes(atual);
      const anteriores = vencidasAnteriores().reduce((s, i) => s + i.restante, 0);
      const saldo = saldoHoje();
      const faltaPagar = r2(res.aPagar + anteriores);
      const sobra = r2(saldo + res.aReceber - faltaPagar);
      const devo = totalDevo();
      if (!temDados()) {
        return `<div class="cartao destaque"><div class="sub">Boas-vindas ao Lesbonomia!</div><div class="numero-grande" style="font-size:1.5rem;margin:6px 0">Vamos organizar o mês?</div>
          <div class="sub">Comece pelo básico. Leva uns 5 minutos.</div></div>
          <div class="cartao"><ol class="dica">
            <li><b>Saldo e renda</b>: cadastre suas contas/carteiras com o saldo de hoje e seu salário.</li>
            <li><b>Contas do mês</b>: aluguel, luz, água, internet, assinaturas…</li>
            <li><b>Cartões</b> e <b>Dívidas</b>: limites, faturas, parcelas e empréstimos.</li></ol>
            <div class="linha-botoes"><button class="btn principal" data-acao="ir-aba" data-aba="saldo">Começar pelo saldo</button>
            <button class="btn neutro" data-acao="ir-aba" data-aba="mes">Cadastrar contas</button></div></div>`;
      }
      const al = alertas();
      const proximas = res.itens.concat(itensDoMes(addMes(atual, 1))).filter((i) => i.tipo === 'saida' && i.restante > 0).slice(0, 8);
      const rank = rankingCartoes();
      const melhor = rank.find((r) => r.disponivel > 0);
      return `
        <div class="cartao destaque">
          <div class="sub">Sobra prevista em ${esc(nomeMes(atual))}</div>
          <div class="numero-grande">${brl(sobra)}</div>
          <div class="sub">${sobra >= 0 ? 'É o que deve sobrar depois de receber e pagar tudo do mês.' : 'O dinheiro do mês não cobre tudo. Veja a ordem sugerida em Contas do mês.'}</div>
        </div>
        <div class="indicadores" style="margin-top:14px">
          <div class="indicador"><div class="sub">Saldo hoje</div><div class="valor">${brl(saldo)}</div></div>
          <div class="indicador"><div class="sub">Ainda vai entrar</div><div class="valor positivo">${brl(res.aReceber)}</div></div>
          <div class="indicador"><div class="sub">Falta pagar</div><div class="valor negativo">${brl(faltaPagar)}</div></div>
          <div class="indicador"><div class="sub">Total que devo</div><div class="valor">${brl(devo)}</div><div class="sub pequeno">cartões + dívidas</div></div>
        </div>
        <div class="grade duas" style="margin-top:14px">
          <div class="cartao"><div class="cartao-topo"><h2>Alertas</h2></div>
            ${al.length ? al.map((a) => `<div class="alerta ${a.cor}"><span class="ico">${a.ico}</span><span>${a.txt}</span></div>`).join('') : `<div class="alerta verde"><span class="ico">✅</span><span>Tudo em dia por aqui.</span></div>`}
          </div>
          <div class="cartao"><div class="cartao-topo"><h2>Próximas contas</h2><div class="acoes"><button class="btn mini neutro" data-acao="ir-aba" data-aba="mes">Ver o mês</button></div></div>
            ${proximas.length ? `<ul class="lista">${proximas.map((i) => `<li class="item">${icone(i.categoria, null, true)}<div class="item-corpo"><div class="item-nome">${esc(i.nome)}</div><div class="sub">${dataCurta(i.data)}${i.vencida ? ' · <span class="etiqueta vermelho">vencida</span>' : ''}${i.status === 'parcial' ? ' · <span class="etiqueta amarelo">parcial</span>' : ''}</div></div><div class="item-valor">${brl(i.restante)}</div></li>`).join('')}</ul>` : vazio('Nada pendente neste mês e no próximo. 🎉')}
          </div>
        </div>
        <div class="cartao"><div class="cartao-topo"><h2>Qual cartão usar hoje</h2><div class="acoes"><button class="btn mini neutro" data-acao="ir-aba" data-aba="cartoes">Cartões</button></div></div>
          ${melhor ? `<div class="item" style="padding:0">${icone('cartao')}<div class="item-corpo"><div class="item-nome">${esc(melhor.cartao.nome)}</div><div class="sub">Compra de hoje vence em ${dataCurta(melhor.vence)} — <b>${melhor.dias} dias</b> para pagar · disponível ${brl(melhor.disponivel)}</div></div></div>` : vazio(estado.cartoes.length ? 'Nenhum cartão com limite disponível.' : 'Cadastre seus cartões para ver a sugestão.')}
        </div>`;
    }
  };

  // ---------------- Contas do mês ----------------
  function linhaItem(it, saldoDepois) {
    const ent = it.tipo === 'entrada';
    const verbo = ent ? 'Recebi' : 'Paguei';
    const cat = CATS[it.categoria] || CATS.outros;
    const etq = [];
    if (it.status === 'pago') etq.push(`<span class="etiqueta verde">${ent ? 'recebido' : 'pago'}${it.fechado && it.pago < it.valor ? ' (fechado)' : ''}</span>`);
    else if (it.status === 'parcial') etq.push(`<span class="etiqueta amarelo">parcial</span>`);
    if (it.vencida) etq.push(`<span class="etiqueta vermelho">${ent ? 'atrasado' : 'vencida'}</span>`);
    if (it.origem === 'fatura') etq.push(`<span class="etiqueta ${it.lancada ? 'rosa' : ''}">${it.lancada ? 'lançada' : 'prevista'}</span>`);
    if (it.essencial && !ent) etq.push(`<span class="etiqueta azul">essencial</span>`);
    let detalhe = `dia ${pad(it.data.getDate())} · ${esc(cat.n)}`;
    if (it.origem === 'divida') detalhe += ` · faltam ${it.parcelaN} parcela${it.parcelaN > 1 ? 's' : ''}`;
    if (it.status === 'parcial') detalhe += ` · ${ent ? 'recebeu' : 'pagou'} ${brl(it.pago)} de ${brl(it.valor)} · faltam <b>${brl(it.restante)}</b>`;
    else if (it.status === 'pago' && Math.abs(it.pago - it.valor) > 0.004) detalhe += ` · ${ent ? 'recebeu' : 'pagou'} ${brl(it.pago)}`;
    const d = `data-chave="${esc(it.chave)}" data-mes="${it.mes}"`;
    const botoes = [];
    if (it.status === 'pendente') botoes.push(`<button class="btn mini ${ent ? 'verde' : 'principal'}" data-acao="pagar" ${d}>${verbo}</button>`);
    if (it.status === 'parcial') {
      botoes.push(`<button class="btn mini ${ent ? 'verde' : 'principal'}" data-acao="pagar" ${d}>${ent ? 'Recebi mais' : 'Paguei mais'}</button>`);
      botoes.push(`<button class="btn mini neutro" data-acao="fechar-item" ${d}>Fechar mesmo sendo menos</button>`);
    }
    if (it.pago > 0 || it.fechado) botoes.push(`<button class="btn mini neutro" data-acao="desfazer" ${d}>Desfazer</button>`);
    if (it.origem === 'conta') botoes.push(`<button class="btn mini neutro" data-acao="editar-conta" data-id="${esc(it.ref)}">Editar</button>`);
    if (it.origem === 'avulsa') botoes.push(`<button class="btn mini neutro" data-acao="editar-avulsa" data-id="${esc(it.ref)}">Editar</button>`);
    if (it.origem === 'fatura') botoes.push(`<button class="btn mini neutro" data-acao="lancar-fatura" data-id="${esc(it.ref)}" data-mes="${it.mes}">Valor da fatura</button>`);
    const valorMostrado = it.status === 'pago' ? it.pago || it.valor : it.valor;
    return `<li class="item quebra ${it.status === 'pago' ? 'pago' : ''}">
      ${icone(it.categoria)}
      <div class="item-corpo"><div class="item-nome">${esc(it.nome)} ${etq.join(' ')}</div>
        <div class="sub">${detalhe}</div>
        <div class="item-acoes">${botoes.join('')}</div></div>
      <div class="item-direita"><div class="item-valor ${ent ? 'positivo' : ''}">${ent ? '+' : '−'} ${brl(valorMostrado)}</div>
        ${saldoDepois == null ? '' : `<div class="sub pequeno">saldo depois: <b class="${saldoDepois < 0 ? 'negativo' : ''}">${brl(saldoDepois)}</b></div>`}</div>
    </li>`;
  }

  ABAS.mes = {
    render() {
      const atual = mesAtual();
      if (!ui.mes) {
        ui.mes = atual;
        if (!mesAutomaticoFeito) {
          mesAutomaticoFeito = true;
          const said = itensDoMes(atual).filter((i) => i.tipo === 'saida');
          if (said.length && said.every((i) => i.status === 'pago')) ui.mes = addMes(atual, 1);
        }
      }
      const m = ui.mes;
      const res = resumoMes(m);
      const futuro = m >= atual;
      let saldo = futuro ? saldoInicialProjetado(m) : null;
      const linhas = res.itens.map((it) => {
        if (saldo != null) saldo = r2(saldo + (it.tipo === 'entrada' ? it.restante : -it.restante));
        return linhaItem(it, saldo);
      });
      const ordem = ordemSugerida(m);
      const anteriores = m === atual ? vencidasAnteriores() : [];
      const contasCartao = estado.contas.filter((c) => c.cartaoId && contaAtiva(c, m));
      return `
        <div class="seletor-mes">
          <button class="seta" data-acao="mes-anterior" aria-label="Mês anterior">‹</button>
          <div class="mes">${esc(nomeMes(m))}</div>
          <button class="seta" data-acao="mes-seguinte" aria-label="Próximo mês">›</button>
        </div>
        ${m !== atual ? `<div style="text-align:center;margin:-6px 0 12px"><button class="btn mini neutro" data-acao="mes-hoje">Voltar para o mês atual</button></div>` : ''}
        <div class="indicadores">
          <div class="indicador"><div class="sub">Entradas</div><div class="valor positivo">${brl(res.entradas)}</div><div class="sub pequeno">falta receber ${brl(res.aReceber)}</div></div>
          <div class="indicador"><div class="sub">Saídas</div><div class="valor negativo">${brl(res.saidas)}</div><div class="sub pequeno">falta pagar ${brl(res.aPagar)}</div></div>
          <div class="indicador"><div class="sub">${futuro ? 'Saldo no começo' : 'Pago no mês'}</div><div class="valor">${futuro ? brl(saldoInicialProjetado(m)) : brl(res.pagoTotal)}</div>${m === atual ? '<div class="sub pequeno">saldo de hoje menos atrasadas</div>' : ''}</div>
          <div class="indicador"><div class="sub">${futuro ? 'Sobra prevista' : 'Resultado'}</div><div class="valor ${(futuro ? saldo : res.entradas - res.saidas) < 0 ? 'negativo' : 'positivo'}">${brl(futuro ? saldo : res.entradas - res.saidas)}</div></div>
        </div>
        ${anteriores.length ? `<div class="cartao" style="margin-top:14px"><div class="alerta vermelho"><span class="ico">⏰</span><span>Ficaram sem pagar de meses anteriores: ${anteriores.map((i) => `${esc(i.nome)} (${nomeMes(i.mes, true)}, ${brl(i.restante)})`).join(', ')}. Use ‹ para ir até o mês e marcar como pago.</span></div></div>` : ''}
        ${ordem ? `<div class="cartao" style="margin-top:14px"><div class="cartao-topo"><h2>O dinheiro não dá: ordem sugerida</h2></div>
          <p class="sub" style="margin-top:-6px">Faltam <b class="negativo">${brl(ordem.falta)}</b>. Pague nesta ordem: 1º essenciais (moradia, luz, água), 2º faturas de cartão (para fugir do rotativo), 3º dívidas pelos maiores juros, 4º o resto.</p>
          <ol class="dica">${ordem.lista.map((o) => `<li>${esc(o.it.nome)} — ${brl(o.it.restante)} ${o.cabe ? '<span class="etiqueta verde">dá para pagar</span>' : '<span class="etiqueta vermelho">não cabe</span>'}</li>`).join('')}</ol>
          <p class="sub pequeno">Para o que não cabe: ligue antes do vencimento e negocie data ou parcelamento. Evite pagar só o mínimo do cartão.</p></div>` : ''}
        <div class="cartao" style="margin-top:14px">
          <div class="cartao-topo"><h2>Tudo do mês</h2><div class="acoes">
            <button class="btn mini principal" data-acao="nova-conta">+ Conta</button>
            <button class="btn mini verde" data-acao="nova-avulsa" data-mes="${m}">+ Entrada</button></div></div>
          ${linhas.length ? `<ul class="lista">${linhas.join('')}</ul>` : vazio('Nada neste mês ainda. Cadastre suas contas e sua renda.')}
          ${contasCartao.length ? `<p class="sub pequeno" style="margin-top:10px">Cobradas direto no cartão (já estão na previsão da fatura): ${contasCartao.map((c) => `${esc(c.nome)} ${brl(c.valor)}`).join(', ')}.</p>` : ''}
        </div>
        <div class="cartao">
          <details><summary>Contas cadastradas (${estado.contas.length})</summary>
          ${estado.contas.length ? `<ul class="lista" style="margin-top:8px">${estado.contas.slice().sort((a, b) => a.dia - b.dia).map((c) => {
            const k = c.cartaoId && estado.cartoes.find((x) => x.id === c.cartaoId);
            const periodo = c.recorrente === false ? `só em ${nomeMes(c.mesInicio, true)}` : `todo mês${c.mesInicio ? ' desde ' + nomeMes(c.mesInicio, true) : ''}${c.mesFim ? ' até ' + nomeMes(c.mesFim, true) : ''}`;
            return `<li class="item">${icone(c.categoria, null, true)}<div class="item-corpo"><div class="item-nome">${esc(c.nome)}</div><div class="sub">dia ${c.dia} · ${periodo}${k ? ` · no cartão ${esc(k.nome)}` : ''}</div></div><div class="item-direita"><div class="item-valor">${brl(c.valor)}</div><button class="btn mini neutro" data-acao="editar-conta" data-id="${esc(c.id)}">Editar</button></div></li>`;
          }).join('')}</ul>` : vazio('Nenhuma conta cadastrada.')}
          </details>
        </div>`;
    }
  };

  ACOES['mes-anterior'] = () => { ui.mes = addMes(ui.mes || mesAtual(), -1); render(); };
  ACOES['mes-seguinte'] = () => { ui.mes = addMes(ui.mes || mesAtual(), 1); render(); };
  ACOES['mes-hoje'] = () => { ui.mes = mesAtual(); render(); };

  function acharItem(chave, m) { return itensDoMes(m).find((i) => i.chave === chave); }
  function moverCarteira(id, delta) {
    const c = estado.carteiras.find((x) => x.id === id);
    if (c) c.saldo = r2((Number(c.saldo) || 0) + delta);
  }
  ACOES.pagar = (d) => {
    const it = acharItem(d.chave, d.mes); if (!it) return;
    const ent = it.tipo === 'entrada';
    const padraoCarteira = estado.carteiras.some((c) => c.id === ui.ultimaCarteira) ? ui.ultimaCarteira : (estado.carteiras.find((c) => !c.reserva) || {}).id || '';
    const dataPadrao = d.mes === mesAtual() ? isoData(hoje()) : isoData(it.data);
    modal({
      titulo: `${ent ? 'Recebi' : 'Paguei'}: ${it.nome}`,
      texto: `Previsto: <b>${brl(it.valor)}</b>${it.pago ? ` · já ${ent ? 'recebido' : 'pago'}: ${brl(it.pago)}` : ''} · falta: <b>${brl(it.restante)}</b>`,
      campos: [
        { nome: 'valor', rotulo: ent ? 'Quanto recebeu' : 'Quanto pagou', tipo: 'valor', valor: it.restante, obrigatorio: true },
        { nome: 'carteira', rotulo: ent ? 'Entrou em qual conta' : 'Saiu de qual conta', tipo: 'select', opcoes: opcoesCarteira(true), valor: padraoCarteira },
        { nome: 'data', rotulo: 'Data', tipo: 'data', valor: dataPadrao },
        { nome: 'fechar', rotulo: 'Fechar mesmo sendo menos (o que falta não será mais cobrado)', tipo: 'check', valor: false }
      ],
      salvarTexto: ent ? 'Recebi' : 'Paguei',
      aoSalvar(v) {
        if (!(v.valor > 0)) return 'Digite um valor maior que zero.';
        const k = `${it.chave}@${d.mes}`;
        const reg = estado.pagamentos[k] || (estado.pagamentos[k] = { movs: [], fechado: false });
        reg.movs.push({ id: uid(), v: r2(v.valor), carteira: v.carteira || '', data: v.data || isoData(hoje()) });
        if (v.fechar) reg.fechado = true;
        if (v.carteira) { moverCarteira(v.carteira, ent ? v.valor : -v.valor); ui.ultimaCarteira = v.carteira; salvarUI(); }
        salvar();
        const falta = restanteDe(it.chave, d.mes, it.valor);
        aviso(falta > 0 ? `Anotado. Ainda faltam ${brl(falta)}.` : (ent ? 'Recebimento anotado! 💰' : 'Pagamento anotado! ✅'));
      }
    });
  };
  ACOES['fechar-item'] = async (d) => {
    const it = acharItem(d.chave, d.mes); if (!it) return;
    if (!(await confirmar(`Fechar "${esc(it.nome)}" com ${brl(it.pago)} em vez de ${brl(it.valor)}? Os ${brl(it.restante)} que faltam deixam de aparecer como pendentes.`))) return;
    const reg = estado.pagamentos[`${it.chave}@${d.mes}`] || (estado.pagamentos[`${it.chave}@${d.mes}`] = { movs: [], fechado: false });
    reg.fechado = true; salvar();
  };
  ACOES.desfazer = async (d) => {
    const k = `${d.chave}@${d.mes}`; const reg = estado.pagamentos[k]; if (!reg) return;
    const ult = reg.movs[reg.movs.length - 1];
    const it = acharItem(d.chave, d.mes);
    const ent = it ? it.tipo === 'entrada' : d.chave.startsWith('renda:') || d.chave.startsWith('avulsa:');
    const txt = reg.fechado && ult ? `Desfazer o último lançamento (${brl(ult.v)}) e reabrir?` : reg.fechado ? 'Reabrir este item?' : `Desfazer o último lançamento de ${brl(ult.v)}? ${ult.carteira ? 'O saldo da conta volta ao que era.' : ''}`;
    if (!(await confirmar(txt))) return;
    reg.fechado = false;
    if (ult) {
      reg.movs.pop();
      if (ult.carteira) moverCarteira(ult.carteira, ent ? -ult.v : ult.v);
    }
    if (!reg.movs.length && !reg.fechado) delete estado.pagamentos[k];
    salvar(); aviso('Desfeito.');
  };

  // ----- cadastro de contas -----
  function formConta(c) {
    const novo = !c;
    c = c || { nome: '', categoria: 'outros', valor: '', dia: 10, essencial: false, recorrente: true, mesInicio: mesAtual(), mesFim: '', cartaoId: '' };
    let essencialMexido = !novo;
    modal({
      titulo: novo ? 'Nova conta' : 'Editar conta',
      campos: [
        { nome: 'nome', rotulo: 'Nome', valor: c.nome, obrigatorio: true, placeholder: 'Ex.: Aluguel, Luz, Netflix' },
        { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: opcoesCategorias(CATS, true), valor: c.categoria },
        { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'valor', valor: c.valor === '' ? '' : Number(c.valor), obrigatorio: true, lado: true, placeholder: '0,00' },
        { nome: 'dia', rotulo: 'Dia do vencimento', tipo: 'int', min: 1, max: 31, valor: c.dia, obrigatorio: true, lado: true },
        { nome: 'essencial', rotulo: 'É essencial (moradia, luz, água, comida, saúde)', tipo: 'check', valor: c.essencial },
        { nome: 'recorrente', rotulo: 'Repete', tipo: 'select', opcoes: [{ v: 'sim', t: 'Todo mês (recorrente)' }, { v: 'nao', t: 'Só um mês (avulsa)' }], valor: c.recorrente === false ? 'nao' : 'sim' },
        { nome: 'mesInicio', rotulo: 'Mês de início', tipo: 'mes', valor: c.mesInicio || mesAtual(), lado: true },
        { nome: 'mesFim', rotulo: 'Último mês (opcional)', tipo: 'mes', valor: c.mesFim || '', lado: true, oculto: c.recorrente === false },
        { nome: 'cartaoId', rotulo: 'Cobrada direto no cartão?', tipo: 'select', opcoes: [{ v: '', t: 'Não, pago por fora' }].concat(estado.cartoes.map((k) => ({ v: k.id, t: `Sim, no cartão ${k.nome}` }))), valor: c.cartaoId || '', ajuda: 'Para assinaturas: o valor entra na previsão da fatura do cartão em vez de virar uma conta separada.' }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await confirmar(`Apagar a conta "${esc(c.nome)}"?`, { perigo: true, sim: 'Apagar' }))) return false; estado.contas = estado.contas.filter((x) => x.id !== c.id); salvar(); return true; } }],
      aoMudar(nome, v, form) {
        if (nome === 'essencial') essencialMexido = true;
        if (nome === 'categoria' && !essencialMexido) form.elements.essencial.checked = !!(CATS[v.categoria] && CATS[v.categoria].ess);
        if (nome === 'recorrente') form.querySelector('[data-campo="mesFim"]').classList.toggle('oculto', v.recorrente === 'nao');
      },
      aoSalvar(v) {
        if (!(v.valor >= 0)) return 'Valor inválido.';
        if (!(v.dia >= 1 && v.dia <= 31)) return 'O dia deve ser de 1 a 31.';
        if (!/^\d{4}-\d{2}$/.test(v.mesInicio)) return 'Mês de início inválido (use AAAA-MM).';
        if (v.mesFim && (!/^\d{4}-\d{2}$/.test(v.mesFim) || v.mesFim < v.mesInicio)) return 'O último mês precisa ser depois do início.';
        const dados = { nome: v.nome, categoria: v.categoria, valor: r2(v.valor), dia: v.dia, essencial: v.essencial, recorrente: v.recorrente !== 'nao', mesInicio: v.mesInicio, mesFim: v.recorrente === 'nao' ? '' : v.mesFim, cartaoId: v.cartaoId };
        if (novo) estado.contas.push(Object.assign({ id: uid() }, dados)); else Object.assign(c, dados);
        salvar(); aviso(novo ? 'Conta cadastrada.' : 'Conta atualizada.');
      }
    });
  }
  ACOES['nova-conta'] = () => formConta();
  ACOES['editar-conta'] = (d) => formConta(estado.contas.find((c) => c.id === d.id));

  function formAvulsa(a, mes) {
    const novo = !a;
    a = a || { nome: '', valor: '', dia: hoje().getDate(), mes: mes || mesAtual() };
    modal({
      titulo: novo ? 'Entrada avulsa' : 'Editar entrada',
      texto: 'Dinheiro que entra só uma vez: 13º, presente, reembolso, venda…',
      campos: [
        { nome: 'nome', rotulo: 'Descrição', valor: a.nome, obrigatorio: true, placeholder: 'Ex.: 13º salário' },
        { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'valor', valor: a.valor === '' ? '' : Number(a.valor), obrigatorio: true },
        { nome: 'mes', rotulo: 'Mês', tipo: 'mes', valor: a.mes, lado: true, obrigatorio: true },
        { nome: 'dia', rotulo: 'Dia', tipo: 'int', min: 1, max: 31, valor: a.dia, lado: true, obrigatorio: true }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await confirmar('Apagar esta entrada?', { perigo: true, sim: 'Apagar' }))) return false; estado.avulsas = estado.avulsas.filter((x) => x.id !== a.id); salvar(); return true; } }],
      aoSalvar(v) {
        if (!(v.valor > 0)) return 'Digite um valor maior que zero.';
        if (!/^\d{4}-\d{2}$/.test(v.mes)) return 'Mês inválido (use AAAA-MM).';
        const dados = { nome: v.nome, valor: r2(v.valor), mes: v.mes, dia: Math.min(31, Math.max(1, v.dia || 1)) };
        if (novo) estado.avulsas.push(Object.assign({ id: uid() }, dados)); else Object.assign(a, dados);
        salvar();
      }
    });
  }
  ACOES['nova-avulsa'] = (d) => formAvulsa(null, d.mes);
  ACOES['editar-avulsa'] = (d) => formAvulsa(estado.avulsas.find((x) => x.id === d.id));

  // ---------------- Cartões ----------------
  ABAS.cartoes = {
    render() {
      const atual = mesAtual();
      const rank = rankingCartoes();
      if (!estado.cartoes.length) {
        return `<div class="cartao"><div class="cartao-topo"><h2>Cartões de crédito</h2></div>${vazio('Nenhum cartão cadastrado.')}<div class="linha-botoes"><button class="btn principal" data-acao="novo-cartao">+ Cartão</button></div></div>`;
      }
      const cards = estado.cartoes.map((c) => {
        const comp = comprometidoCartao(c); const lim = Number(c.limite) || 0; const p = lim ? comp / lim : 0;
        const faturas = Array.from({ length: 6 }, (_, i) => addMes(atual, i)).map((m) => {
          const f = valorFatura(c, m); const rest = restanteDe(`fatura:${c.id}`, m, f.valor);
          const st = f.valor > 0 && rest <= 0 ? '<span class="etiqueta verde">paga</span>' : f.lancada ? '<span class="etiqueta rosa">lançada</span>' : '<span class="etiqueta">prevista</span>';
          return `<tr><td>${nomeMes(m, true)}</td><td class="num">${brl(f.valor)}</td><td>${st}</td><td class="num"><button class="btn mini neutro" data-acao="lancar-fatura" data-id="${esc(c.id)}" data-mes="${m}">Lançar</button></td></tr>`;
        }).join('');
        const parc = estado.parcelas.filter((p2) => p2.cartaoId === c.id).map((p2) => {
          const n = difMes(p2.mesPrimeira, atual) + 1;
          const acabou = n > p2.total;
          const txt = n < 1 ? `começa em ${nomeMes(p2.mesPrimeira, true)}` : acabou ? 'terminou' : `parcela ${n} de ${p2.total}`;
          return `<li class="item"><div class="item-corpo"><div class="item-nome">${esc(p2.descricao)}</div><div class="sub">${txt} · total ${brl(p2.valorParcela * p2.total)} · última em ${nomeMes(addMes(p2.mesPrimeira, p2.total - 1), true)}</div></div><div class="item-direita"><div class="item-valor">${brl(p2.valorParcela)}</div><button class="btn mini neutro" data-acao="editar-parcela" data-id="${esc(p2.id)}">Editar</button></div></li>`;
        }).join('');
        const assin = estado.contas.filter((x) => x.cartaoId === c.id && contaAtiva(x, atual));
        return `<div class="cartao">
          <div class="cartao-topo">${icone('cartao')}<div><h2>${esc(c.nome)}</h2><div class="sub">fecha dia ${c.fechamento} · vence dia ${c.vencimento}${c.juros ? ` · rotativo ${num(c.juros)}% a.m.` : ''}</div></div>
            <div class="acoes"><button class="btn mini neutro" data-acao="editar-cartao" data-id="${esc(c.id)}">Editar</button></div></div>
          <div class="barra-linha"><div class="rotulos"><span>Limite comprometido: <b>${brl(comp)}</b></span><span>de ${brl(lim)}</span></div>${barra(p * 100, corUso(p))}
            <div class="sub pequeno" style="margin-top:4px">Disponível: <b>${brl(lim - comp)}</b> · Melhor dia de compra: <b>dia ${c.fechamento}</b> (compras a partir desse dia caem na fatura seguinte)</div></div>
          <h3 style="margin-top:14px">Próximas 6 faturas</h3>
          <div class="rolagem"><table class="tabela"><thead><tr><th>Vence em</th><th class="num">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${faturas}</tbody></table></div>
          <div class="cartao-topo" style="margin-top:14px;margin-bottom:4px"><h3>Compras parceladas</h3><div class="acoes"><button class="btn mini principal" data-acao="nova-parcela" data-id="${esc(c.id)}">+ Parcelada</button></div></div>
          ${parc ? `<ul class="lista">${parc}</ul>` : '<div class="sub">Nenhuma compra parcelada.</div>'}
          ${assin.length ? `<p class="sub pequeno" style="margin-top:10px">Assinaturas neste cartão: ${assin.map((x) => `${esc(x.nome)} ${brl(x.valor)}`).join(', ')}.</p>` : ''}
        </div>`;
      }).join('');
      return `
        <div class="cartao"><div class="cartao-topo"><h2>Qual cartão usar hoje</h2><div class="acoes"><button class="btn mini principal" data-acao="novo-cartao">+ Cartão</button></div></div>
          <p class="sub" style="margin-top:-6px">Quanto mais dias até pagar, melhor. Compra feita no dia do fechamento ou depois cai na fatura seguinte.</p>
          <ol class="dica">${rank.map((r) => `<li><b>${esc(r.cartao.nome)}</b> — vence em ${dataCurta(r.vence)} (<b>${r.dias} dias</b>) · disponível ${brl(r.disponivel)}${r.disponivel <= 0 ? ' <span class="etiqueta vermelho">sem limite</span>' : ''}</li>`).join('')}</ol>
        </div>
        ${cards}`;
    }
  };
  function formCartao(c) {
    const novo = !c;
    c = c || { nome: '', limite: '', fechamento: 1, vencimento: 10, juros: '' };
    modal({
      titulo: novo ? 'Novo cartão' : 'Editar cartão',
      campos: [
        { nome: 'nome', rotulo: 'Nome do cartão', valor: c.nome, obrigatorio: true, placeholder: 'Ex.: Nubank' },
        { nome: 'limite', rotulo: 'Limite total (R$)', tipo: 'valor', valor: c.limite === '' ? '' : Number(c.limite), obrigatorio: true },
        { nome: 'fechamento', rotulo: 'Dia de fechamento', tipo: 'int', min: 1, max: 31, valor: c.fechamento, lado: true, obrigatorio: true, ajuda: '= melhor dia de compra' },
        { nome: 'vencimento', rotulo: 'Dia de vencimento', tipo: 'int', min: 1, max: 31, valor: c.vencimento, lado: true, obrigatorio: true },
        { nome: 'juros', rotulo: 'Juros do rotativo (% ao mês)', tipo: 'valor', valor: c.juros === '' ? '' : Number(c.juros), placeholder: 'Ex.: 14,5', ajuda: 'Está na fatura, em "encargos" ou "CET".' }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => {
        if (!(await confirmar(`Apagar o cartão "${esc(c.nome)}" e suas compras parceladas?`, { perigo: true, sim: 'Apagar' }))) return false;
        estado.cartoes = estado.cartoes.filter((x) => x.id !== c.id); estado.parcelas = estado.parcelas.filter((x) => x.cartaoId !== c.id);
        estado.contas.forEach((x) => { if (x.cartaoId === c.id) x.cartaoId = ''; }); salvar(); return true;
      } }],
      aoSalvar(v) {
        if (!(v.limite >= 0)) return 'Limite inválido.';
        if (!(v.fechamento >= 1 && v.fechamento <= 31 && v.vencimento >= 1 && v.vencimento <= 31)) return 'Os dias devem ser de 1 a 31.';
        const dados = { nome: v.nome, limite: r2(v.limite), fechamento: v.fechamento, vencimento: v.vencimento, juros: v.juros == null || isNaN(v.juros) ? 0 : v.juros };
        if (novo) estado.cartoes.push(Object.assign({ id: uid(), faturas: {} }, dados)); else Object.assign(c, dados);
        salvar();
      }
    });
  }
  ACOES['novo-cartao'] = () => formCartao();
  ACOES['editar-cartao'] = (d) => formCartao(estado.cartoes.find((c) => c.id === d.id));
  function lancarFatura(cartaoId, m, valorSugerido) {
    const c = estado.cartoes.find((x) => x.id === cartaoId); if (!c) return;
    const atualV = c.faturas[m];
    modal({
      titulo: `Fatura ${c.nome} — ${nomeMes(m)}`,
      texto: `Previsão pelas parcelas e assinaturas: <b>${brl(previsaoFatura(c, m))}</b>. Quando a fatura fechar, digite o valor real.`,
      campos: [{ nome: 'valor', rotulo: 'Valor da fatura (R$)', tipo: 'valor', valor: valorSugerido != null ? valorSugerido : (atualV != null ? Number(atualV) : ''), obrigatorio: true }],
      botoes: atualV != null ? [{ texto: 'Voltar a usar a previsão', classe: 'neutro', acao: () => { delete c.faturas[m]; salvar(); return true; } }] : [],
      aoSalvar(v) {
        if (!(v.valor >= 0)) return 'Valor inválido.';
        c.faturas[m] = r2(v.valor); salvar(); aviso('Fatura lançada.');
      }
    });
  }
  ACOES['lancar-fatura'] = (d) => lancarFatura(d.id, d.mes);

  function formParcela(p, cartaoId) {
    const novo = !p;
    const card = estado.cartoes.find((x) => x.id === (p ? p.cartaoId : cartaoId));
    const sugestao = card ? vencimentoDaCompra(card, hoje()).mes : addMes(mesAtual(), 1);
    p = p || { descricao: '', valorParcela: '', total: 2, mesPrimeira: sugestao, cartaoId };
    modal({
      titulo: novo ? 'Compra parcelada' : 'Editar compra parcelada',
      campos: [
        { nome: 'descricao', rotulo: 'O que foi', valor: p.descricao, obrigatorio: true, placeholder: 'Ex.: Geladeira' },
        { nome: 'cartaoId', rotulo: 'Cartão', tipo: 'select', opcoes: estado.cartoes.map((k) => ({ v: k.id, t: k.nome })), valor: p.cartaoId },
        { nome: 'valorParcela', rotulo: 'Valor da parcela (R$)', tipo: 'valor', valor: p.valorParcela === '' ? '' : Number(p.valorParcela), obrigatorio: true, lado: true },
        { nome: 'total', rotulo: 'Nº de parcelas', tipo: 'int', min: 1, max: 72, valor: p.total, obrigatorio: true, lado: true },
        { nome: 'mesPrimeira', rotulo: 'Mês da 1ª fatura', tipo: 'mes', valor: p.mesPrimeira, obrigatorio: true, ajuda: 'O mês em que vence a fatura com a 1ª parcela. Se a compra já começou, coloque o mês da 1ª parcela mesmo: o app calcula quantas faltam.' }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await confirmar('Apagar esta compra parcelada?', { perigo: true, sim: 'Apagar' }))) return false; estado.parcelas = estado.parcelas.filter((x) => x.id !== p.id); salvar(); return true; } }],
      aoSalvar(v) {
        if (!(v.valorParcela > 0)) return 'Valor da parcela inválido.';
        if (!(v.total >= 1)) return 'Número de parcelas inválido.';
        if (!/^\d{4}-\d{2}$/.test(v.mesPrimeira)) return 'Mês inválido (use AAAA-MM).';
        const dados = { descricao: v.descricao, cartaoId: v.cartaoId, valorParcela: r2(v.valorParcela), total: v.total, mesPrimeira: v.mesPrimeira };
        if (novo) estado.parcelas.push(Object.assign({ id: uid() }, dados)); else Object.assign(p, dados);
        salvar();
      }
    });
  }
  ACOES['nova-parcela'] = (d) => formParcela(null, d.id);
  ACOES['editar-parcela'] = (d) => formParcela(estado.parcelas.find((x) => x.id === d.id));

  // ---------------- Dívidas ----------------
  ABAS.dividas = {
    render() {
      const lista = estado.dividas.slice().sort((a, b) => (Number(b.juros) || 0) - (Number(a.juros) || 0));
      const total = lista.reduce((s, d) => s + saldoDivida(d), 0);
      const parcelas = lista.filter((d) => restantesDivida(d) > 0).reduce((s, d) => s + (Number(d.parcela) || 0), 0);
      const cartoes = estado.cartoes.reduce((s, c) => s + comprometidoCartao(c), 0);
      return `
        <div class="indicadores">
          <div class="indicador"><div class="sub">Saldo das dívidas</div><div class="valor negativo">${brl(total)}</div></div>
          <div class="indicador"><div class="sub">Parcelas por mês</div><div class="valor">${brl(parcelas)}</div></div>
          <div class="indicador"><div class="sub">Cartões (comprometido)</div><div class="valor">${brl(cartoes)}</div></div>
          <div class="indicador"><div class="sub">Total que devo</div><div class="valor">${brl(total + cartoes)}</div></div>
        </div>
        <div class="cartao" style="margin-top:14px"><div class="cartao-topo"><h2>Empréstimos e dívidas</h2><div class="acoes"><button class="btn mini principal" data-acao="nova-divida">+ Dívida</button></div></div>
          <p class="sub" style="margin-top:-6px">Em ordem de juros (método avalanche): sobrou dinheiro? Adiante parcelas da primeira.</p>
          ${lista.length ? `<ul class="lista">${lista.map((d, i) => {
            const rest = restantesDivida(d);
            return `<li class="item quebra">${icone('divida')}<div class="item-corpo"><div class="item-nome">${i + 1}. ${esc(d.nome)} ${i === 0 && rest > 0 ? '<span class="etiqueta rosa">foco agora</span>' : ''} ${(Number(d.juros) || 0) >= 3 ? '<span class="etiqueta vermelho">juros altos</span>' : ''}</div>
              <div class="sub">${num(d.juros)}% ao mês · parcela ${brl(d.parcela)} · ${rest ? `faltam ${rest} parcela${rest > 1 ? 's' : ''} (até ${nomeMes(addMes(mesAtual(), rest - 1), true)})` : 'sem parcelas restantes'} · dia ${d.dia}</div>
              <div class="item-acoes"><button class="btn mini neutro" data-acao="editar-divida" data-id="${esc(d.id)}">Editar / atualizar saldo</button></div></div>
              <div class="item-direita"><div class="item-valor">${brl(saldoDivida(d))}</div><div class="sub pequeno">saldo estimado</div></div></li>`;
          }).join('')}</ul>` : vazio('Nenhuma dívida cadastrada. Ótimo! 🙌')}
        </div>
        <div class="cartao"><h2>Avalanche ou bola de neve?</h2>
          <p><b>Avalanche</b>: paga o mínimo de todas e coloca todo dinheiro extra na dívida com <b>maiores juros</b>. É o jeito que gasta menos dinheiro no total.</p>
          <p><b>Bola de neve</b>: coloca o dinheiro extra na dívida <b>menor</b>, para quitar logo e ganhar ânimo. Custa um pouco mais, mas ajuda quem precisa ver resultado rápido.</p>
          <p class="sub">Aqui a lista segue a avalanche. Cartão no rotativo e cheque especial quase sempre vêm primeiro — os juros são os mais altos. Antes de tudo, nunca deixe de pagar as contas essenciais. Vale tentar trocar dívida cara por uma mais barata (ex.: consignado) e renegociar no Desenrola/Serasa.</p>
          <p class="sub pequeno">O saldo é uma estimativa pela tabela Price a partir do mês em que você cadastrou. Atualize com o valor do banco de vez em quando.</p>
        </div>`;
    }
  };
  function formDivida(d) {
    const novo = !d;
    d = d || { nome: '', saldo: '', parcela: '', restantes: '', juros: '', dia: 10 };
    const saldoAtual = novo ? '' : saldoDivida(d);
    const restAtual = novo ? '' : restantesDivida(d);
    modal({
      titulo: novo ? 'Nova dívida' : 'Editar dívida',
      campos: [
        { nome: 'nome', rotulo: 'Nome', valor: d.nome, obrigatorio: true, placeholder: 'Ex.: Empréstimo banco X' },
        { nome: 'saldo', rotulo: 'Saldo devedor hoje (R$)', tipo: 'valor', valor: saldoAtual, obrigatorio: true, ajuda: 'Quanto o banco diz que falta para quitar.' },
        { nome: 'parcela', rotulo: 'Parcela (R$)', tipo: 'valor', valor: d.parcela === '' ? '' : Number(d.parcela), lado: true },
        { nome: 'restantes', rotulo: 'Parcelas restantes', tipo: 'int', min: 0, max: 600, valor: restAtual, lado: true, ajuda: 'Contando a deste mês, se ainda não pagou.' },
        { nome: 'juros', rotulo: 'Juros (% ao mês)', tipo: 'valor', valor: d.juros === '' ? '' : Number(d.juros), lado: true, placeholder: 'Ex.: 2,5' },
        { nome: 'dia', rotulo: 'Dia da parcela', tipo: 'int', min: 1, max: 31, valor: d.dia, lado: true }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await confirmar(`Apagar "${esc(d.nome)}"?`, { perigo: true, sim: 'Apagar' }))) return false; estado.dividas = estado.dividas.filter((x) => x.id !== d.id); salvar(); return true; } }],
      aoSalvar(v) {
        if (!(v.saldo >= 0)) return 'Saldo inválido.';
        const dados = { nome: v.nome, saldo: r2(v.saldo), parcela: r2(v.parcela || 0), restantes: v.restantes || 0, juros: v.juros == null || isNaN(v.juros) ? 0 : v.juros, dia: Math.min(31, Math.max(1, v.dia || 1)), mesRef: mesAtual() };
        if (novo) estado.dividas.push(Object.assign({ id: uid() }, dados)); else Object.assign(d, dados);
        salvar();
      }
    });
  }
  ACOES['nova-divida'] = () => formDivida();
  ACOES['editar-divida'] = (d) => formDivida(estado.dividas.find((x) => x.id === d.id));

  // ---------------- Planejar e guardar ----------------
  function raioX(m) {
    const itens = itensDoMes(m);
    const soma = (f) => r2(itens.filter(f).reduce((s, i) => s + i.valor, 0));
    const renda = soma((i) => i.tipo === 'entrada');
    const essenciais = soma((i) => i.tipo === 'saida' && i.essencial);
    const outras = soma((i) => i.tipo === 'saida' && (i.origem === 'conta') && !i.essencial);
    const faturas = soma((i) => i.origem === 'fatura');
    const dividas = soma((i) => i.origem === 'divida');
    const parcelasCartao = r2(estado.cartoes.reduce((s, c) => s + parcelasNoMes(c, m), 0));
    const sobra = r2(renda - essenciais - outras - faturas - dividas);
    return { renda, essenciais, outras, faturas, dividas, parcelasCartao, sobra, custo: r2(essenciais + outras + faturas + dividas) };
  }
  ABAS.planejar = {
    render() {
      const m = mesAtual(); const x = raioX(m);
      const pct = (v) => (x.renda > 0 ? v / x.renda * 100 : 0);
      const nec = x.essenciais + x.dividas; const des = x.outras + x.faturas; const pou = x.sobra;
      const regra = [
        { n: 'Necessidades', d: 'essenciais + parcelas de dívidas', v: nec, meta: 50, ok: pct(nec) <= 50, txt: 'até 50%' },
        { n: 'Desejos e cartão', d: 'outras contas fixas + faturas', v: des, meta: 30, ok: pct(des) <= 30, txt: 'até 30%' },
        { n: 'Guardar / quitar', d: 'o que sobra', v: pou, meta: 20, ok: pct(pou) >= 20, txt: 'pelo menos 20%' }
      ];
      const reserva = reservaAtual(); const minimo = x.custo * 3; const ideal = x.custo * 6;
      const pReserva = ideal > 0 ? reserva / ideal : 0;
      const metas = estado.metas.map((g) => {
        const falta = Math.max(0, (Number(g.alvo) || 0) - (Number(g.guardado) || 0));
        const meses = g.prazo ? Math.max(1, difMes(m, g.prazo)) : null;
        const p = g.alvo > 0 ? g.guardado / g.alvo : 0;
        return `<li class="item quebra"><div class="icone" style="--cor:#2fa36b">${g.emergencia ? '🛟' : '🎯'}</div><div class="item-corpo"><div class="item-nome">${esc(g.nome)} ${g.emergencia ? '<span class="etiqueta azul">reserva</span>' : ''}</div>
          <div class="sub">${brl(g.guardado)} de ${brl(g.alvo)}${g.prazo ? ` · até ${nomeMes(g.prazo, true)}` : ''}${falta > 0 && meses ? ` · guarde <b>${brl(falta / meses)}</b>/mês` : falta <= 0 ? ' · <b class="positivo">meta batida! 🎉</b>' : ''}</div>
          <div style="margin:6px 0">${barra(p * 100, 'verde')}</div>
          <div class="item-acoes"><button class="btn mini verde" data-acao="meta-guardar" data-id="${esc(g.id)}">Guardar</button><button class="btn mini neutro" data-acao="meta-retirar" data-id="${esc(g.id)}">Retirar</button><button class="btn mini neutro" data-acao="editar-meta" data-id="${esc(g.id)}">Editar</button></div></div></li>`;
      }).join('');
      const tetos = Object.entries(CATS_GASTO).filter(([k]) => estado.tetos[k] > 0);
      return `
        <div class="cartao"><div class="cartao-topo"><h2>Raio-x de ${esc(nomeMes(m))}</h2></div>
          <table class="tabela"><tbody>
            <tr><td>💰 Renda do mês</td><td class="num positivo"><b>${brl(x.renda)}</b></td><td class="num sub">100%</td></tr>
            <tr><td>🏠 Essenciais</td><td class="num">${brl(x.essenciais)}</td><td class="num sub">${pct(x.essenciais).toFixed(0)}%</td></tr>
            <tr><td>📦 Outras contas fixas</td><td class="num">${brl(x.outras)}</td><td class="num sub">${pct(x.outras).toFixed(0)}%</td></tr>
            <tr><td>💳 Faturas de cartão</td><td class="num">${brl(x.faturas)}</td><td class="num sub">${pct(x.faturas).toFixed(0)}%</td></tr>
            <tr><td class="sub" style="padding-left:24px">… das quais parcelas no cartão</td><td class="num sub">${brl(x.parcelasCartao)}</td><td></td></tr>
            <tr><td>🏦 Parcelas de dívidas</td><td class="num">${brl(x.dividas)}</td><td class="num sub">${pct(x.dividas).toFixed(0)}%</td></tr>
            <tr><td><b>Sobra</b></td><td class="num ${x.sobra < 0 ? 'negativo' : 'positivo'}"><b>${brl(x.sobra)}</b></td><td class="num sub">${pct(x.sobra).toFixed(0)}%</td></tr>
          </tbody></table>
        </div>
        <div class="grade duas">
          <div class="cartao"><h2>Regra 50/30/20</h2><p class="sub">Um guia simples para dividir a renda.</p>
            ${x.renda > 0 ? regra.map((r) => `<div class="barra-linha"><div class="rotulos"><span><b>${r.n}</b> <span class="sub">(${r.d})</span></span><span>${pct(r.v).toFixed(0)}% ${r.ok ? '<span class="etiqueta verde">ok</span>' : '<span class="etiqueta amarelo">atenção</span>'}</span></div>${barra(pct(r.v) / r.meta * 50, r.ok ? 'verde' : 'amarelo')}<div class="sub pequeno">${brl(r.v)} · ideal ${r.txt}</div></div>`).join('') : vazio('Cadastre sua renda em Saldo e renda.')}
            <p class="sub pequeno">As faturas contam como "desejos" porque misturam de tudo. Na aba Gastos você vê o que é mercado, transporte etc.</p>
          </div>
          <div class="cartao"><h2>Reserva de emergência</h2>
            <p class="sub">Dinheiro para imprevistos (perder o emprego, saúde, conserto). O ideal é ter de 3 a 6 meses do seu custo de vida, num lugar seguro e que dê para sacar rápido.</p>
            <div class="barra-linha"><div class="rotulos"><span>Você tem <b>${brl(reserva)}</b></span><span>meta ${brl(ideal)}</span></div>${barra(pReserva * 100, 'verde')}</div>
            <table class="tabela"><tbody>
              <tr><td>Custo de vida por mês</td><td class="num">${brl(x.custo)}</td></tr>
              <tr><td>Mínimo (3 meses)</td><td class="num">${brl(minimo)}</td></tr>
              <tr><td>Ideal (6 meses)</td><td class="num">${brl(ideal)}</td></tr>
            </tbody></table>
            <p class="sub pequeno">Conta como reserva: contas marcadas como "reserva" em Saldo e renda e metas marcadas como reserva. Se tiver dívida cara, guarde ao menos um pouco antes de acelerar a quitação.</p>
          </div>
        </div>
        <div class="cartao"><div class="cartao-topo"><h2>Metas</h2><div class="acoes"><button class="btn mini principal" data-acao="nova-meta">+ Meta</button></div></div>
          ${metas ? `<ul class="lista">${metas}</ul>` : vazio('Crie uma meta: reserva de emergência, viagem, trocar o celular…')}</div>
        <div class="cartao"><div class="cartao-topo"><h2>Tetos de gastos por categoria</h2><div class="acoes"><button class="btn mini neutro" data-acao="editar-tetos">Definir tetos</button></div></div>
          ${tetos.length ? `<div class="chips">${tetos.map(([k, c]) => `<span class="etiqueta">${c.e} ${esc(c.n)}: ${brl(estado.tetos[k])}</span>`).join('')}</div>` : '<p class="sub">Defina quanto quer gastar por mês em cada categoria. Na aba Gastos o app compara com a fatura.</p>'}</div>
        <div class="cartao"><h2>Dicas práticas</h2><ul class="dica">
          ${x.sobra < 0 ? '<li><b>Seu mês está no vermelho.</b> Corte primeiro o que não é essencial e veja a ordem sugerida em Contas do mês.</li>' : ''}
          ${estado.cartoes.some((c) => Number(c.juros) > 0) ? '<li>Pague sempre o total da fatura. O rotativo do cartão é um dos juros mais caros que existem.</li>' : ''}
          <li>Assim que o salário cair, separe o valor das metas ("pague-se primeiro") em vez de guardar o que sobrar.</li>
          <li>Compre no cartão logo depois do dia de fechamento: você ganha quase 40 dias para pagar.</li>
          <li>Revise assinaturas todo mês: cancele o que não usou nos últimos 30 dias.</li>
          <li>Parcelar só faz sentido sem juros e se a parcela couber nos próximos meses — veja as próximas faturas em Cartões.</li>
          <li>Para a reserva, prefira algo seguro e com saque no mesmo dia. Pesquise e compare antes de escolher onde deixar o dinheiro.</li>
        </ul><p class="sub pequeno">O Lesbonomia não recomenda investimentos específicos.</p></div>`;
    }
  };
  function formMeta(g) {
    const novo = !g;
    g = g || { nome: '', alvo: '', guardado: 0, prazo: addMes(mesAtual(), 12), emergencia: false };
    modal({
      titulo: novo ? 'Nova meta' : 'Editar meta',
      campos: [
        { nome: 'nome', rotulo: 'Nome', valor: g.nome, obrigatorio: true, placeholder: 'Ex.: Reserva de emergência' },
        { nome: 'alvo', rotulo: 'Quanto quer juntar (R$)', tipo: 'valor', valor: g.alvo === '' ? '' : Number(g.alvo), obrigatorio: true, lado: true },
        { nome: 'guardado', rotulo: 'Já tem guardado (R$)', tipo: 'valor', valor: Number(g.guardado) || 0, lado: true },
        { nome: 'prazo', rotulo: 'Prazo', tipo: 'mes', valor: g.prazo || '' },
        { nome: 'emergencia', rotulo: 'É a reserva de emergência', tipo: 'check', valor: g.emergencia }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await confirmar('Apagar esta meta?', { perigo: true, sim: 'Apagar' }))) return false; estado.metas = estado.metas.filter((x) => x.id !== g.id); salvar(); return true; } }],
      aoSalvar(v) {
        if (!(v.alvo > 0)) return 'Digite quanto quer juntar.';
        if (v.prazo && !/^\d{4}-\d{2}$/.test(v.prazo)) return 'Prazo inválido (use AAAA-MM).';
        const dados = { nome: v.nome, alvo: r2(v.alvo), guardado: r2(v.guardado || 0), prazo: v.prazo, emergencia: v.emergencia };
        if (novo) estado.metas.push(Object.assign({ id: uid() }, dados)); else Object.assign(g, dados);
        salvar();
      }
    });
  }
  function movimentarMeta(id, sinal) {
    const g = estado.metas.find((x) => x.id === id); if (!g) return;
    modal({
      titulo: `${sinal > 0 ? 'Guardar em' : 'Retirar de'}: ${g.nome}`,
      campos: [
        { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'valor', obrigatorio: true },
        { nome: 'carteira', rotulo: sinal > 0 ? 'Tirar de qual conta' : 'Colocar em qual conta', tipo: 'select', opcoes: opcoesCarteira(true), valor: '', ajuda: 'Se o dinheiro da meta já está numa conta marcada como reserva, deixe "não mexer".' }
      ],
      aoSalvar(v) {
        if (!(v.valor > 0)) return 'Digite um valor maior que zero.';
        if (sinal < 0 && v.valor > g.guardado + 0.004) return `Só tem ${brl(g.guardado)} guardado.`;
        g.guardado = r2((Number(g.guardado) || 0) + sinal * v.valor);
        if (v.carteira) moverCarteira(v.carteira, -sinal * v.valor);
        salvar(); aviso(sinal > 0 ? 'Guardado! 🌱' : 'Retirada anotada.');
      }
    });
  }
  ACOES['nova-meta'] = () => formMeta();
  ACOES['editar-meta'] = (d) => formMeta(estado.metas.find((x) => x.id === d.id));
  ACOES['meta-guardar'] = (d) => movimentarMeta(d.id, 1);
  ACOES['meta-retirar'] = (d) => movimentarMeta(d.id, -1);
  ACOES['editar-tetos'] = () => modal({
    titulo: 'Tetos de gastos por mês',
    texto: 'Deixe em branco a categoria sem teto.',
    campos: Object.entries(CATS_GASTO).map(([k, c]) => ({ nome: k, rotulo: `${c.e} ${c.n}`, tipo: 'valor', valor: estado.tetos[k] > 0 ? Number(estado.tetos[k]) : '', lado: true })),
    aoSalvar(v) {
      const novos = {};
      for (const [k, val] of Object.entries(v)) { if (val != null && isNaN(val)) return `Valor inválido em ${CATS_GASTO[k].n}.`; if (val > 0) novos[k] = r2(val); }
      estado.tetos = novos; salvar();
    }
  });

  // ---------------- Saldo e renda ----------------
  ABAS.saldo = {
    render() {
      const S = window.Sync;
      const cart = estado.carteiras.map((c) => `<li class="item"><div class="icone p" style="--cor:${c.reserva ? '#2f8fd6' : '#1f9d63'}">${c.reserva ? '🛟' : '👛'}</div><div class="item-corpo"><div class="item-nome">${esc(c.nome)} ${c.reserva ? '<span class="etiqueta azul">reserva</span>' : ''}</div></div>
        <div class="item-direita"><div class="item-valor ${c.saldo < 0 ? 'negativo' : ''}">${brl(c.saldo)}</div><div class="item-acoes" style="justify-content:flex-end"><button class="btn mini verde" data-acao="ajustar-saldo" data-id="${esc(c.id)}">Ajustar</button><button class="btn mini neutro" data-acao="editar-carteira" data-id="${esc(c.id)}">Editar</button></div></div></li>`).join('');
      const rendas = estado.rendas.map((r) => `<li class="item">${icone('salario', null, true)}<div class="item-corpo"><div class="item-nome">${esc(r.nome)}</div><div class="sub">todo dia ${r.dia}${r.mesInicio ? ' · desde ' + nomeMes(r.mesInicio, true) : ''}${r.mesFim ? ' · até ' + nomeMes(r.mesFim, true) : ''}</div></div><div class="item-direita"><div class="item-valor positivo">${brl(r.valor)}</div><button class="btn mini neutro" data-acao="editar-renda" data-id="${esc(r.id)}">Editar</button></div></li>`).join('');
      const avulsas = estado.avulsas.slice().sort((a, b) => (b.mes + pad(b.dia)).localeCompare(a.mes + pad(a.dia))).slice(0, 24).map((a) => `<li class="item">${icone('extra', null, true)}<div class="item-corpo"><div class="item-nome">${esc(a.nome)}</div><div class="sub">${pad(a.dia)}/${a.mes.slice(5)}/${a.mes.slice(0, 4)}</div></div><div class="item-direita"><div class="item-valor positivo">${brl(a.valor)}</div><button class="btn mini neutro" data-acao="editar-avulsa" data-id="${esc(a.id)}">Editar</button></div></li>`).join('');
      let contaHTML;
      const cfg = window.LESBO_CONFIG || {};
      if (!cfg.supabaseUrl || !cfg.supabaseKey) contaHTML = `<p class="sub">A sincronização ainda não foi configurada (preencha <code>js/config.js</code>, veja o README). Por enquanto seus dados ficam só neste aparelho.</p>`;
      else if (!S) contaHTML = `<p class="sub">${location.protocol === 'file:' ? 'Aberto direto do arquivo, o navegador não deixa carregar a parte de login. Use o endereço do GitHub Pages para entrar.' : 'Carregando a parte de login… (precisa de internet na primeira vez).'}</p>`;
      else if (S.usuario()) {
        const st = S.estado();
        contaHTML = `<p>Conectada como <b>${esc(S.usuario().email)}</b>.</p><p class="sub">${st.ultimo ? `Última sincronização: ${new Date(st.ultimo).toLocaleString('pt-BR')}` : 'Ainda não sincronizou.'}${st.pendente ? ' · há alterações esperando internet' : ''}</p>
          <div class="linha-botoes"><button class="btn principal" data-acao="sincronizar">Sincronizar agora</button><button class="btn neutro" data-acao="sair">Sair</button></div>`;
      } else {
        contaHTML = `<p class="sub">Entre para guardar seus dados na nuvem e usar em mais de um aparelho (e para a aba Casa).</p>
          <div class="linha-botoes"><button class="btn principal" data-acao="entrar">Entrar</button>${cfg.permitirCriarConta ? '<button class="btn neutro" data-acao="criar-conta">Criar conta</button>' : ''}</div>`;
      }
      return `
        <div class="indicadores">
          <div class="indicador"><div class="sub">Saldo para usar</div><div class="valor">${brl(saldoHoje())}</div></div>
          <div class="indicador"><div class="sub">Reserva</div><div class="valor">${brl(reservaAtual())}</div></div>
          <div class="indicador"><div class="sub">Renda fixa por mês</div><div class="valor positivo">${brl(estado.rendas.filter((r) => ativoNoMes(mesAtual(), r.mesInicio, r.mesFim)).reduce((s, r) => s + Number(r.valor), 0))}</div></div>
          <div class="indicador"><div class="sub">Entradas extras no mês</div><div class="valor positivo">${brl(estado.avulsas.filter((a) => a.mes === mesAtual()).reduce((s, a) => s + Number(a.valor), 0))}</div></div>
        </div>
        <div class="grade duas" style="margin-top:14px">
          <div class="cartao"><div class="cartao-topo"><h2>Contas e carteiras</h2><div class="acoes"><button class="btn mini principal" data-acao="nova-carteira">+ Conta</button></div></div>
            ${cart ? `<ul class="lista">${cart}</ul>` : vazio('Cadastre onde seu dinheiro está: conta do banco, carteira, poupança…')}</div>
          <div class="cartao"><div class="cartao-topo"><h2>Renda mensal</h2><div class="acoes"><button class="btn mini principal" data-acao="nova-renda">+ Renda</button></div></div>
            ${rendas ? `<ul class="lista">${rendas}</ul>` : vazio('Cadastre seu salário e o dia em que cai.')}</div>
        </div>
        <div class="cartao"><div class="cartao-topo"><h2>Entradas avulsas</h2><div class="acoes"><button class="btn mini verde" data-acao="nova-avulsa" data-mes="${mesAtual()}">+ Entrada</button></div></div>
          ${avulsas ? `<ul class="lista">${avulsas}</ul>` : '<p class="sub">13º, presente, reembolso, venda de algo… só no mês em que entra.</p>'}</div>
        <div class="grade duas">
          <div class="cartao"><h2>Login e sincronização</h2>${contaHTML}</div>
          <div class="cartao"><h2>Backup</h2><p class="sub">Baixe uma cópia dos seus dados (arquivo .json). Guarde em lugar seguro — tem suas informações financeiras.</p>
            <div class="linha-botoes"><button class="btn principal" data-acao="exportar">Baixar backup</button><button class="btn neutro" data-acao="importar-backup">Restaurar backup</button></div>
            <input type="file" id="arquivo-backup" accept="application/json,.json" class="oculto">
            <h3 style="margin-top:18px">Apagar tudo</h3><p class="sub">Apaga os dados deste aparelho${S && S.usuario() ? ' e da sua conta na nuvem' : ''}.</p>
            <div class="linha-botoes"><button class="btn vermelho" data-acao="apagar-tudo">Apagar tudo</button></div></div>
        </div>
        <p class="rodape">Lesbonomia · seus dados ficam no seu aparelho${S && S.usuario() ? ' e na sua conta' : ''}.</p>`;
    },
    depois(main) {
      const inp = main.querySelector('#arquivo-backup');
      if (inp) inp.addEventListener('change', () => { if (inp.files[0]) restaurarBackup(inp.files[0]); inp.value = ''; });
    }
  };
  function formCarteira(c) {
    const novo = !c;
    c = c || { nome: '', saldo: '', reserva: false };
    modal({
      titulo: novo ? 'Nova conta/carteira' : 'Editar conta/carteira',
      campos: [
        { nome: 'nome', rotulo: 'Nome', valor: c.nome, obrigatorio: true, placeholder: 'Ex.: Conta do banco, Dinheiro, Poupança' },
        { nome: 'saldo', rotulo: 'Saldo hoje (R$)', tipo: 'valor', valor: c.saldo === '' ? '' : Number(c.saldo), obrigatorio: true, ajuda: 'Pode ser negativo (ex.: -150,00 no cheque especial).' },
        { nome: 'reserva', rotulo: 'É dinheiro da reserva (não conta no saldo para gastar)', tipo: 'check', valor: c.reserva }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await confirmar(`Apagar "${esc(c.nome)}"?`, { perigo: true, sim: 'Apagar' }))) return false; estado.carteiras = estado.carteiras.filter((x) => x.id !== c.id); salvar(); return true; } }],
      aoSalvar(v) {
        if (isNaN(v.saldo)) return 'Saldo inválido.';
        const dados = { nome: v.nome, saldo: r2(v.saldo), reserva: v.reserva };
        if (novo) estado.carteiras.push(Object.assign({ id: uid() }, dados)); else Object.assign(c, dados);
        salvar();
      }
    });
  }
  ACOES['nova-carteira'] = () => formCarteira();
  ACOES['editar-carteira'] = (d) => formCarteira(estado.carteiras.find((x) => x.id === d.id));
  ACOES['ajustar-saldo'] = (d) => {
    const c = estado.carteiras.find((x) => x.id === d.id); if (!c) return;
    modal({
      titulo: `Ajustar saldo: ${c.nome}`, texto: 'Confira no app do banco e digite o saldo exato de agora.',
      campos: [{ nome: 'saldo', rotulo: 'Saldo agora (R$)', tipo: 'valor', valor: Number(c.saldo) || 0, obrigatorio: true }],
      aoSalvar(v) { if (isNaN(v.saldo)) return 'Saldo inválido.'; c.saldo = r2(v.saldo); salvar(); aviso('Saldo ajustado.'); }
    });
  };
  function formRenda(r) {
    const novo = !r;
    r = r || { nome: 'Salário', valor: '', dia: 5, mesInicio: mesAtual(), mesFim: '' };
    modal({
      titulo: novo ? 'Nova renda mensal' : 'Editar renda',
      campos: [
        { nome: 'nome', rotulo: 'Nome', valor: r.nome, obrigatorio: true },
        { nome: 'valor', rotulo: 'Valor líquido (R$)', tipo: 'valor', valor: r.valor === '' ? '' : Number(r.valor), obrigatorio: true, lado: true },
        { nome: 'dia', rotulo: 'Dia em que cai', tipo: 'int', min: 1, max: 31, valor: r.dia, obrigatorio: true, lado: true },
        { nome: 'mesInicio', rotulo: 'Desde', tipo: 'mes', valor: r.mesInicio || mesAtual(), lado: true },
        { nome: 'mesFim', rotulo: 'Até (opcional)', tipo: 'mes', valor: r.mesFim || '', lado: true }
      ],
      botoes: novo ? [] : [{ texto: 'Apagar', classe: 'vermelho', acao: async () => { if (!(await confirmar('Apagar esta renda?', { perigo: true, sim: 'Apagar' }))) return false; estado.rendas = estado.rendas.filter((x) => x.id !== r.id); salvar(); return true; } }],
      aoSalvar(v) {
        if (!(v.valor > 0)) return 'Digite um valor maior que zero.';
        if (v.mesInicio && !/^\d{4}-\d{2}$/.test(v.mesInicio)) return 'Mês inválido (use AAAA-MM).';
        if (v.mesFim && (!/^\d{4}-\d{2}$/.test(v.mesFim) || v.mesFim < v.mesInicio)) return 'O mês final precisa ser depois do início.';
        const dados = { nome: v.nome, valor: r2(v.valor), dia: Math.min(31, Math.max(1, v.dia || 1)), mesInicio: v.mesInicio, mesFim: v.mesFim };
        if (novo) estado.rendas.push(Object.assign({ id: uid() }, dados)); else Object.assign(r, dados);
        salvar();
      }
    });
  }
  ACOES['nova-renda'] = () => formRenda();
  ACOES['editar-renda'] = (d) => formRenda(estado.rendas.find((x) => x.id === d.id));

  ACOES.exportar = () => {
    const blob = new Blob([JSON.stringify({ app: 'lesbonomia', exportadoEm: new Date().toISOString(), dados: estado }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lesbonomia-backup-${isoData(hoje())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    aviso('Backup baixado.');
  };
  ACOES['importar-backup'] = () => { const i = document.getElementById('arquivo-backup'); if (i) i.click(); };
  async function restaurarBackup(arquivo) {
    let obj;
    try { obj = JSON.parse(await arquivo.text()); } catch (e) { aviso('Esse arquivo não é um backup válido.'); return; }
    const dados = obj && obj.app === 'lesbonomia' ? obj.dados : obj;
    if (!dados || typeof dados !== 'object' || !Array.isArray(dados.carteiras)) { aviso('Esse arquivo não parece um backup do Lesbonomia.'); return; }
    if (!(await confirmar('Restaurar este backup? Os dados atuais deste aparelho serão substituídos.', { sim: 'Restaurar' }))) return;
    estado = normalizar(dados); salvar(); aviso('Backup restaurado.');
  }
  ACOES['apagar-tudo'] = async () => {
    const S = window.Sync; const nuvem = S && S.usuario();
    const r = await new Promise((res) => modal({
      titulo: 'Apagar tudo?', perigo: true, salvarTexto: 'Apagar tudo',
      texto: `Isso apaga todos os dados deste aparelho${nuvem ? ' e da sua conta na nuvem' : ''}. Não dá para desfazer. Baixe um backup antes, se quiser. Para confirmar, digite <b>APAGAR</b>.`,
      campos: [{ nome: 'conf', rotulo: 'Digite APAGAR', obrigatorio: true }],
      aoSalvar: (v) => (v.conf.toUpperCase() === 'APAGAR' ? true : 'Digite APAGAR para confirmar.'),
      aoFechar: (x) => res(!!x)
    }));
    if (!r) return;
    estado = estadoVazio();
    salvar();
    if (window.Casa && window.Casa.limparLocal) window.Casa.limparLocal();
    aviso('Tudo apagado.');
  };
  ACOES.entrar = () => window.Sync && window.Sync.formEntrar(false);
  ACOES['criar-conta'] = () => window.Sync && window.Sync.formEntrar(true);
  ACOES.sair = async () => { if (await confirmar('Sair da conta? Seus dados continuam neste aparelho.', { sim: 'Sair' })) { await window.Sync.sair(); render(); } };
  ACOES.sincronizar = async () => { const ok = await window.Sync.sincronizar(true); aviso(ok ? 'Sincronizado.' : 'Não deu para sincronizar agora.'); render(); };
  ACOES['ir-aba'] = (d) => irAba(d.aba);

  /* =========================================================
     Eventos e início
     ========================================================= */
  function atualizarStatusSync(txt, classe) {
    const el = document.getElementById('status-sync'); if (!el) return;
    el.textContent = txt; el.className = `status-sync ${classe || ''}`;
  }
  function iniciar() {
    carregar();
    document.getElementById('abas').addEventListener('click', (e) => { const b = e.target.closest('.aba'); if (b) irAba(b.dataset.aba); });
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-acao]');
      if (!el || el.closest('.modal')) return;
      const f = ACOES[el.dataset.acao];
      if (f) { e.preventDefault(); f(Object.assign({}, el.dataset), el); }
    });
    // Outra aba do navegador salvou: recarrega
    window.addEventListener('storage', (e) => { if (e.key === CHAVE && e.newValue) { try { estado = normalizar(JSON.parse(e.newValue)); render(); } catch (x) { /* ignora */ } } });
    // Vira o dia/mês com o app aberto
    let diaVisto = isoData(hoje());
    document.addEventListener('visibilitychange', () => { if (!document.hidden && isoData(hoje()) !== diaVisto) { diaVisto = isoData(hoje()); render(); } });
    irAba(ui.aba);
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js?v=1').catch(() => { /* sem offline */ });
    }
  }

  window.App = {
    iniciar, render, salvar, irAba, modal, confirmar, escolher, aviso, atualizarStatusSync,
    get estado() { return estado; },
    substituirEstado(novo) { estado = normalizar(novo); gravarLocal(); render(); },
    temDados, gravarLocal, ABAS, ACOES, CATS, CATS_GASTO, icone, barra, vazio, corUso,
    get ui() { return ui; },
    util: { brl, num, esc, uid, parseValor, r2, pad, hoje, mesDe, mesAtual, addMes, difMes, nomeMes, dataDoMes, isoData, dataCurta, diasNoMes },
    calc: { itensDoMes, resumoMes, saldoHoje, saldoInicialProjetado, comprometidoCartao, valorFatura, previsaoFatura, vencimentoDaCompra, rankingCartoes, saldoDivida, totalDevo, ordemSugerida, alertas, raioX, reservaAtual, vencidasAnteriores },
    lancarFatura
  };
})();
