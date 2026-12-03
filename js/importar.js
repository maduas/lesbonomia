/* Lesbonomia — aba Gastos: lê a fatura do cartão (CSV, OFX ou PDF) no próprio aparelho. Nada é enviado. */
(function () {
  'use strict';
  const A = window.App;
  const { brl, esc, uid, parseValor, r2, pad, mesAtual, addMes, nomeMes } = A.util;
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';

  /* ---------------- Texto e categorias ---------------- */
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const normal = (s) => semAcento(s).toLowerCase();

  const PALAVRAS = [
    ['assinaturas', ['netflix', 'spotify', 'amazon prime', 'prime video', 'primevideo', 'disney', 'hbo', 'hbomax', 'max.com', 'youtube', 'google one', 'google storage', 'apple.com', 'icloud', 'deezer', 'globoplay', 'paramount', 'crunchyroll', 'chatgpt', 'openai', 'adobe', 'microsoft', 'xbox game pass', 'tinder', 'claro tv', 'sky ', 'kindle unlimited', 'assinatura', 'mensalidade app']],
    ['comer', ['ifood', 'ifd*', 'rappi', 'restaurante', 'restaurant', 'lanchonete', 'lanches', 'lanche', 'padaria', 'panificadora', 'pizza', 'burger', 'hamburg', 'mcdonald', 'mc donald', 'bk ', 'burger king', 'subway', 'starbucks', 'cafe ', 'cafeteria', 'sushi', 'churrasc', 'acai', 'outback', 'giraffas', 'habib', 'spoleto', 'bar ', 'boteco', 'cervejaria', 'sorvete', 'doceria', 'confeitaria', 'food']],
    ['combustivel', ['posto', 'shell', 'ipiranga', 'petrobras', 'br mania', 'combust', 'gasolina', 'etanol', 'auto posto', 'raizen']],
    ['mercado', ['mercado', 'supermerc', 'carrefour', 'pao de acucar', 'assai', 'atacad', 'hortifruti', 'sacolao', 'zaffari', 'condor', 'savegnago', 'muffato', 'quitanda', 'mercearia', 'emporio', 'atacarejo', 'big bompreco', 'sams club', 'makro', 'oba ', 'st marche', 'dia brasil', 'extra hiper']],
    ['transporte', ['uber', '99app', '99 app', '99pop', '99 tecnologia', 'cabify', 'metro', 'sptrans', 'bilhete unico', 'estacionamento', 'estapar', 'sem parar', 'conectcar', 'veloe', 'pedagio', 'onibus', 'rodoviaria', 'passagem', 'latam', 'gol linhas', 'azul linhas', 'buser', 'blablacar', 'mecanica', 'auto pecas', 'detran', 'ipva']],
    ['saude', ['farmacia', 'drogaria', 'droga', 'raia', 'pacheco', 'panvel', 'drogasil', 'pague menos', 'hospital', 'clinica', 'laborat', 'medic', 'dentista', 'odonto', 'unimed', 'amil', 'hapvida', 'psicolog', 'terapia', 'otica', 'smart fit', 'smartfit', 'academia', 'bluefit']],
    ['educacao', ['escola', 'faculdade', 'universidade', 'curso', 'udemy', 'alura', 'coursera', 'duolingo', 'livraria', 'livro', 'papelaria', 'colegio', 'ingles']],
    ['lazer', ['cinema', 'cinemark', 'ingresso', 'sympla', 'eventim', 'teatro', 'show ', 'steam', 'playstation', 'psn', 'nintendo', 'parque', 'hotel', 'airbnb', 'booking', 'decolar', 'pousada', 'museu', 'balada', 'bilheteria']],
    ['casa', ['leroy', 'telhanorte', 'tok stok', 'tokstok', 'camicado', 'ferragem', 'material de constr', 'madeireira', 'cobasi', 'petz', 'pet shop', 'petshop', 'lavanderia', 'eletrica', 'utilidades', 'casa e video', 'mobly', 'etna']],
    ['compras', ['amazon', 'mercado livre', 'mercadolivre', 'mercadopago', 'shopee', 'magalu', 'magazine', 'americanas', 'aliexpress', 'shein', 'renner', 'riachuelo', 'c&a', 'cea ', 'zara', 'centauro', 'netshoes', 'casas bahia', 'kabum', 'pernambucanas', 'marisa', 'hering', 'boticario', 'natura', 'sephora', 'havaianas', 'nike', 'adidas', 'dafiti', 'temu', 'loja', 'store', 'shop']]
  ];
  function sugerirCategoria(desc) {
    const d = ` ${normal(desc).replace(/[^a-z0-9&*.\s]/g, ' ').replace(/\s+/g, ' ')} `;
    for (const [cat, lista] of PALAVRAS) if (lista.some((p) => d.includes(p))) return cat;
    return 'outros';
  }
  /** Chave usada para aprender com as correções: descrição sem números/parcelas, 3 primeiras palavras. */
  function chaveDesc(desc) {
    return normal(desc).replace(/parc(ela)?\.?\s*\d+\s*(\/|de)\s*\d+/g, ' ').replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter((w) => w.length > 1).slice(0, 3).join(' ');
  }
  function acharParcela(desc, tipoTexto) {
    const alvo = `${tipoTexto || ''} ${desc || ''}`;
    let m = alvo.match(/parc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
    if (!m) m = String(desc || '').match(/(?:^|\s)(\d{1,2})\s*\/\s*(\d{1,2})\s*$/);
    if (!m) return null;
    const n = parseInt(m[1], 10); const t = parseInt(m[2], 10);
    if (!(t >= 2 && t <= 72 && n >= 1 && n <= t)) return null;
    return `${n}/${t}`;
  }
  const RX_PAGAMENTO = /pagamento|pagto|pgto|pag\.? fatura|pagamento recebido|pag boleto|credito de pagamento/i;
  const RX_ESTORNO = /estorno|reembolso|devolu|cancelamento|chargeback|cr[eé]dito/i;

  /** Recebe linhas cruas [{data, descricao, valor, tipoTexto}] e devolve itens classificados. */
  function classificar(cruas) {
    const ok = cruas.filter((x) => x.descricao && isFinite(x.valor) && x.valor !== 0);
    // Em cada banco o sinal das compras muda. As compras são a maioria: deixamos as compras positivas.
    const contaveis = ok.filter((x) => !RX_PAGAMENTO.test(x.descricao));
    const neg = contaveis.filter((x) => x.valor < 0).length;
    const inverter = neg > contaveis.length / 2;
    const aprendido = A.estado.gastos.aprendido;
    return ok.map((x) => {
      const valor = r2(inverter ? -x.valor : x.valor);
      let tipo = 'compra';
      if (RX_PAGAMENTO.test(x.descricao) && (valor < 0 || /pagamento/i.test(x.tipoTexto || ''))) tipo = 'pagamento';
      else if (RX_PAGAMENTO.test(x.descricao) && valor > 0 && /recebido|efetuado/i.test(x.descricao)) tipo = 'pagamento';
      else if (valor < 0) tipo = 'estorno';
      else if (RX_ESTORNO.test(x.descricao) && /estorno|reembolso|devolu|chargeback/i.test(x.descricao)) tipo = 'estorno';
      const chave = chaveDesc(x.descricao);
      const apr = chave && aprendido[chave];
      return {
        id: uid(), data: x.data || '', descricao: String(x.descricao).replace(/\s+/g, ' ').trim().slice(0, 120),
        valor: Math.abs(valor), tipo, parcela: acharParcela(x.descricao, x.tipoTexto),
        categoria: (apr && apr.categoria) || sugerirCategoria(x.descricao),
        pessoa: (apr && apr.pessoa && A.estado.pessoas.includes(apr.pessoa)) ? apr.pessoa : 'Eu'
      };
    });
  }

  /* ---------------- Datas ---------------- */
  const MESES_TXT = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
  function lerData(txt) {
    const s = normal(txt).trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/);
    if (m) { const ano = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : ''; return `${pad(m[1])}/${pad(m[2])}${ano ? '/' + ano : ''}`; }
    m = s.match(/^(\d{1,2})\s*(?:de\s+)?([a-z]{3})[a-z]*\.?(?:\s*(?:de\s+)?(\d{4}))?/);
    if (m && MESES_TXT[m[2]]) return `${pad(m[1])}/${pad(MESES_TXT[m[2]])}${m[3] ? '/' + m[3] : ''}`;
    m = s.match(/^(\d{4})(\d{2})(\d{2})/); // OFX
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return '';
  }

  /* ---------------- CSV ---------------- */
  function dividirCSV(linha, sep) {
    const out = []; let atual = ''; let aspas = false;
    for (let i = 0; i < linha.length; i++) {
      const ch = linha[i];
      if (aspas) {
        if (ch === '"' && linha[i + 1] === '"') { atual += '"'; i++; }
        else if (ch === '"') aspas = false;
        else atual += ch;
      } else if (ch === '"') aspas = true;
      else if (ch === sep) { out.push(atual); atual = ''; }
      else atual += ch;
    }
    out.push(atual);
    return out.map((c) => c.trim());
  }
  function separador(linha) {
    const fora = linha.replace(/"[^"]*"/g, '');
    const pv = (fora.match(/;/g) || []).length; const vg = (fora.match(/,/g) || []).length; const tb = (fora.match(/\t/g) || []).length;
    if (tb > pv && tb > vg) return '\t';
    return pv >= vg && pv > 0 ? ';' : ',';
  }
  function lerCSV(texto) {
    const linhas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
    let cab = -1; let sep = ','; let col = {};
    for (let i = 0; i < Math.min(20, linhas.length); i++) {
      const s = separador(linhas[i]);
      const cels = dividirCSV(linhas[i], s).map(normal);
      const idx = (rx) => cels.findIndex((c) => rx.test(c));
      const data = idx(/^(data|date|dt)\b|data/);
      const valor = idx(/valor|amount|value|quantia|preco|^r\$/);
      if (data >= 0 && valor >= 0) {
        let desc = idx(/descri|hist|estabelec|lancamento|title|titulo|memo|nome|detalhe|local/);
        if (desc === data || desc === valor) desc = -1;
        const tipo = idx(/^tipo|parcela|installment|prestac/);
        cab = i; sep = s; col = { data, valor, desc, tipo };
        break;
      }
    }
    if (cab < 0) throw new Error('Não achei o cabeçalho do CSV (colunas de data e valor).');
    const cruas = [];
    for (const linha of linhas.slice(cab + 1)) {
      const c = dividirCSV(linha, sep);
      const data = lerData(c[col.data] || '');
      if (!data) continue;
      let desc = col.desc >= 0 ? c[col.desc] : c.filter((_, i) => i !== col.data && i !== col.valor && i !== col.tipo).join(' ');
      const valor = parseValor(c[col.valor]);
      if (!isFinite(valor)) continue;
      const tipoTexto = col.tipo >= 0 ? c[col.tipo] : '';
      if (tipoTexto && /parcela/i.test(tipoTexto) && !/parc/i.test(desc)) desc = `${desc} ${tipoTexto.match(/parc\w*\s*\d+\s*\/\s*\d+/i) ? tipoTexto.match(/parc\w*\s*\d+\s*\/\s*\d+/i)[0] : ''}`.trim();
      cruas.push({ data, descricao: desc, valor, tipoTexto });
    }
    return cruas;
  }

  /* ---------------- OFX ---------------- */
  function lerOFX(texto) {
    const cruas = [];
    const rx = /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi;
    let m;
    const campo = (bloco, nome) => { const r = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i')); return r ? r[1].trim() : ''; };
    while ((m = rx.exec(texto))) {
      const b = m[1];
      const valor = parseFloat(campo(b, 'TRNAMT').replace(',', '.'));
      const desc = campo(b, 'MEMO') || campo(b, 'NAME');
      if (!isFinite(valor) || !desc) continue;
      cruas.push({ data: lerData(campo(b, 'DTPOSTED')), descricao: desc, valor, tipoTexto: campo(b, 'TRNTYPE') });
    }
    if (!cruas.length) throw new Error('Não achei lançamentos (<STMTTRN>) neste OFX.');
    return cruas;
  }

  /* ---------------- PDF ---------------- */
  function carregarScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Sem internet para carregar o leitor de PDF.')); document.head.appendChild(s); });
  }
  async function pdfjs() {
    if (!window.pdfjsLib) await carregarScript(PDFJS + 'pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return window.pdfjsLib;
  }
  /** Extrai as linhas de texto do PDF, agrupando os pedaços pela altura (y) na página. */
  async function linhasPDF(buffer) {
    const lib = await pdfjs();
    const tarefa = lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false });
    let cancelou = false;
    tarefa.onPassword = (atualizar, motivo) => {
      A.modal({
        titulo: 'PDF com senha',
        texto: motivo === 2 ? 'Senha incorreta. Tente de novo.' : 'Esta fatura tem senha (muitas vezes são os primeiros dígitos do CPF). A senha não é guardada.',
        campos: [{ nome: 'senha', rotulo: 'Senha do PDF', tipo: 'senha', obrigatorio: true, auto: 'off' }],
        salvarTexto: 'Abrir',
        aoSalvar: (v) => { atualizar(v.senha); return true; },
        aoFechar: (r) => { if (!r) { cancelou = true; tarefa.destroy(); } }
      });
    };
    let pdf;
    try { pdf = await tarefa.promise; }
    catch (e) { if (cancelou) throw new Error('Leitura cancelada.'); throw e; }
    const linhas = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const pag = await pdf.getPage(p);
      const tc = await pag.getTextContent();
      const pedacos = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], s: i.str }));
      pedacos.sort((a, b) => (b.y - a.y) || (a.x - b.x));
      let grupo = []; let yAtual = null;
      const fecha = () => { if (grupo.length) linhas.push(grupo.sort((a, b) => a.x - b.x).map((g) => g.s).join(' ').replace(/\s+/g, ' ').trim()); grupo = []; };
      for (const it of pedacos) {
        if (yAtual === null || Math.abs(it.y - yAtual) <= 3) { grupo.push(it); if (yAtual === null) yAtual = it.y; }
        else { fecha(); grupo.push(it); yAtual = it.y; }
      }
      fecha();
    }
    await pdf.destroy();
    return linhas;
  }
  const RX_LINHA_PDF = new RegExp(
    '^\\s*(\\d{2}\\s?\\/\\s?\\d{2}(?:\\/\\d{2,4})?|\\d{1,2}\\s?(?:de\\s)?(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\\.?(?:\\s\\d{4})?)\\s+(.+?)\\s+' +
    '((?:-\\s?)?(?:R\\$\\s?)?(?:-\\s?)?\\d{1,3}(?:\\.\\d{3})*,\\d{2}\\s?-?)\\s*$', 'i');
  const RX_IGNORAR = /\btotal\b|saldo anterior|subtotal|pagamento m[ií]nimo|limite (?:total|dispon)|valor da fatura|fatura anterior|saldo em aberto|resumo da fatura/i;
  function lerLinhasPDF(linhas) {
    const cruas = [];
    for (const l of linhas) {
      const m = l.match(RX_LINHA_PDF);
      if (!m || RX_IGNORAR.test(l)) continue;
      const desc = m[2].replace(/\s(?:US\$|USD)\s?[\d.,]+$/i, '').trim();
      cruas.push({ data: lerData(m[1].replace(/\s/g, ' ')), descricao: desc, valor: parseValor(m[3]), tipoTexto: '' });
    }
    if (!cruas.length) throw new Error('Não encontrei lançamentos neste PDF. Se o banco oferecer, tente o arquivo CSV ou OFX.');
    return cruas;
  }

  async function textoDoArquivo(arquivo) {
    const buf = await arquivo.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  }
  async function lerArquivo(arquivo) {
    const nome = (arquivo.name || '').toLowerCase();
    if (nome.endsWith('.pdf') || arquivo.type === 'application/pdf') return classificar(lerLinhasPDF(await linhasPDF(await arquivo.arrayBuffer())));
    const texto = await textoDoArquivo(arquivo);
    if (nome.endsWith('.ofx') || nome.endsWith('.qfx') || /<OFX>|<STMTTRN>/i.test(texto)) return classificar(lerOFX(texto));
    return classificar(lerCSV(texto));
  }

  /* ---------------- Totais ---------------- */
  function totais(imp) {
    const t = { compras: 0, estornos: 0, pagamentos: 0, total: 0, porPessoa: {}, porCategoria: {} };
    for (const i of imp.itens) {
      if (i.tipo === 'pagamento') { t.pagamentos += i.valor; continue; }
      const v = i.tipo === 'estorno' ? -i.valor : i.valor;
      if (i.tipo === 'estorno') t.estornos += i.valor; else t.compras += i.valor;
      t.porPessoa[i.pessoa] = (t.porPessoa[i.pessoa] || 0) + v;
      t.porCategoria[i.categoria] = (t.porCategoria[i.categoria] || 0) + v;
    }
    t.total = r2(t.compras - t.estornos);
    for (const k of Object.keys(t.porPessoa)) t.porPessoa[k] = r2(t.porPessoa[k]);
    for (const k of Object.keys(t.porCategoria)) t.porCategoria[k] = r2(t.porCategoria[k]);
    t.minha = t.porPessoa.Eu || 0;
    return t;
  }

  /* ---------------- Tela ---------------- */
  let selecionada = null;
  A.ABAS.gastos = {
    render() {
      const imps = A.estado.gastos.importacoes;
      if (!imps.find((i) => i.id === selecionada)) selecionada = imps.length ? imps[imps.length - 1].id : null;
      const imp = imps.find((i) => i.id === selecionada);
      const pessoas = A.estado.pessoas;
      let corpo = '';
      if (imp) {
        const t = totais(imp);
        const cartao = A.estado.cartoes.find((c) => c.id === imp.cartaoId);
        const outros = Object.entries(t.porPessoa).filter(([p, v]) => p !== 'Eu' && v !== 0);
        const cats = Object.entries(t.porCategoria).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
        const maior = Math.max(1, ...cats.map(([k, v]) => Math.max(v, A.estado.tetos[k] || 0)));
        corpo = `
          <div class="cartao"><div class="cartao-topo"><h2>${esc(imp.arquivo)}</h2>
            <div class="acoes"><button class="btn mini principal" data-acao="gastos-usar-fatura">Usar total na fatura</button><button class="btn mini vermelho" data-acao="gastos-apagar">Apagar</button></div></div>
            <div class="sub" style="margin-top:-6px">${cartao ? `Cartão ${esc(cartao.nome)} · ` : ''}fatura de ${esc(nomeMes(imp.mes))} · ${imp.itens.length} lançamentos${t.pagamentos ? ` · pagamentos ignorados: ${brl(t.pagamentos)}` : ''}</div>
            <div class="indicadores" style="margin-top:12px">
              <div class="indicador"><div class="sub">Total da fatura</div><div class="valor">${brl(t.total)}</div>${t.estornos ? `<div class="sub pequeno">já descontados ${brl(t.estornos)} de estornos</div>` : ''}</div>
              <div class="indicador"><div class="sub">Minha parte</div><div class="valor">${brl(t.minha)}</div></div>
              <div class="indicador"><div class="sub">Tenho a receber</div><div class="valor positivo">${brl(outros.reduce((s, [, v]) => s + v, 0))}</div>${outros.map(([p, v]) => `<div class="sub pequeno">${esc(p)}: ${brl(v)}</div>`).join('')}</div>
              <div class="indicador"><div class="sub">Compras</div><div class="valor">${imp.itens.filter((i) => i.tipo === 'compra').length}</div><div class="sub pequeno">${imp.itens.filter((i) => i.parcela).length} parceladas</div></div>
            </div>
          </div>
          <div class="cartao"><div class="cartao-topo"><h2>Por categoria</h2><div class="acoes"><button class="btn mini neutro" data-acao="editar-tetos">Tetos</button></div></div>
            ${cats.length ? cats.map(([k, v]) => {
              const c = A.CATS_GASTO[k] || A.CATS_GASTO.outros; const teto = A.estado.tetos[k] || 0; const passou = teto && v > teto;
              return `<div class="barra-linha"><div class="rotulos"><span>${c.e} ${esc(c.n)}</span><span><b>${brl(v)}</b>${teto ? ` <span class="sub">/ teto ${brl(teto)}</span> ${passou ? '<span class="etiqueta vermelho">passou</span>' : '<span class="etiqueta verde">ok</span>'}` : ''}</span></div>${A.barra(v / maior * 100, teto ? (passou ? 'vermelho' : 'verde') : '')}</div>`;
            }).join('') : A.vazio('Sem compras.')}
          </div>
          <div class="cartao"><div class="cartao-topo"><h2>Lançamentos</h2></div>
            <p class="sub" style="margin-top:-6px">Corrija a categoria e de quem é a compra: o app aprende e acerta sozinho nas próximas faturas.</p>
            <ul class="lista" id="lista-gastos">${imp.itens.map((i) => `<li class="item quebra" data-item="${esc(i.id)}">
              ${A.icone(i.categoria, A.CATS_GASTO)}
              <div class="item-corpo"><div class="item-nome">${esc(i.descricao)} ${i.parcela ? `<span class="etiqueta rosa">parcela ${esc(i.parcela)}</span>` : ''} ${i.tipo !== 'compra' ? `<span class="etiqueta ${i.tipo === 'estorno' ? 'verde' : 'azul'}">${i.tipo}</span>` : ''}</div>
                <div class="sub">${esc(i.data)}</div>
                <div class="item-acoes">
                  <select class="select-mini" data-campo="categoria" aria-label="Categoria">${Object.entries(A.CATS_GASTO).map(([k, c]) => `<option value="${k}"${k === i.categoria ? ' selected' : ''}>${c.e} ${esc(c.n)}</option>`).join('')}</select>
                  <select class="select-mini" data-campo="pessoa" aria-label="De quem é">${pessoas.concat(pessoas.includes(i.pessoa) ? [] : [i.pessoa]).map((p) => `<option${p === i.pessoa ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select>
                  <select class="select-mini" data-campo="tipo" aria-label="Tipo">${['compra', 'estorno', 'pagamento'].map((x) => `<option value="${x}"${x === i.tipo ? ' selected' : ''}>${x}</option>`).join('')}</select>
                </div></div>
              <div class="item-direita"><div class="item-valor ${i.tipo !== 'compra' ? 'positivo' : ''}">${i.tipo !== 'compra' ? '−' : ''}${brl(i.valor)}</div></div></li>`).join('')}</ul>
          </div>`;
      }
      return `
        <div class="cartao"><div class="cartao-topo"><h2>Anexar fatura do cartão</h2></div>
          <label class="zona-arquivo" id="zona-arquivo"><input type="file" id="arquivo-fatura" accept=".pdf,.csv,.ofx,.qfx,.txt,application/pdf,text/csv" class="oculto">
            <div style="font-size:2rem">📄</div><div><b>Toque para escolher</b> ou arraste o arquivo aqui</div><div class="sub">PDF, CSV ou OFX · lido aqui no aparelho, nada é enviado</div></label>
          <div class="cartao-topo" style="margin:14px 0 0"><div><b>Pessoas da família:</b> <span class="chips" style="display:inline-flex">${pessoas.map((p) => `<span class="etiqueta">${esc(p)}</span>`).join('')}</span></div><div class="acoes"><button class="btn mini neutro" data-acao="gastos-pessoas">Editar nomes</button></div></div>
          ${imps.length > 1 ? `<div class="campo" style="margin:12px 0 0"><label for="sel-imp">Fatura importada</label><select id="sel-imp" class="entrada">${imps.slice().reverse().map((i) => `<option value="${esc(i.id)}"${i.id === selecionada ? ' selected' : ''}>${esc(nomeMes(i.mes, true))} · ${esc(i.arquivo)}</option>`).join('')}</select></div>` : ''}
        </div>
        ${corpo}`;
    },
    depois(main) {
      const inp = main.querySelector('#arquivo-fatura');
      const zona = main.querySelector('#zona-arquivo');
      if (inp) inp.addEventListener('change', () => { if (inp.files[0]) importar(inp.files[0]); inp.value = ''; });
      if (zona) {
        zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('arrastando'); });
        zona.addEventListener('dragleave', () => zona.classList.remove('arrastando'));
        zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('arrastando'); const f = e.dataTransfer.files[0]; if (f) importar(f); });
      }
      const sel = main.querySelector('#sel-imp');
      if (sel) sel.addEventListener('change', () => { selecionada = sel.value; A.render(); });
      const lista = main.querySelector('#lista-gastos');
      if (lista) lista.addEventListener('change', (e) => {
        const s = e.target.closest('select[data-campo]'); const li = e.target.closest('[data-item]'); if (!s || !li) return;
        corrigir(li.dataset.item, s.dataset.campo, s.value);
      });
    }
  };

  function corrigir(itemId, campo, valor) {
    const imp = A.estado.gastos.importacoes.find((i) => i.id === selecionada); if (!imp) return;
    const it = imp.itens.find((i) => i.id === itemId); if (!it) return;
    it[campo] = valor;
    if (campo === 'categoria' || campo === 'pessoa') {
      const chave = chaveDesc(it.descricao);
      if (chave) {
        const ap = A.estado.gastos.aprendido;
        ap[chave] = Object.assign({}, ap[chave], { [campo]: valor });
        // aplica nos outros lançamentos iguais desta fatura
        imp.itens.forEach((o) => { if (o !== it && chaveDesc(o.descricao) === chave) o[campo] = valor; });
      }
    }
    A.salvar();
  }

  async function importar(arquivo) {
    A.aviso('Lendo o arquivo…');
    let itens;
    try { itens = await lerArquivo(arquivo); }
    catch (e) { A.aviso(e.message || 'Não consegui ler esse arquivo.'); return; }
    if (!itens.length) { A.aviso('Nenhum lançamento encontrado.'); return; }
    const cartoes = A.estado.cartoes;
    const sugestaoMes = cartoes[0] ? A.calc.vencimentoDaCompra(cartoes[0], A.util.hoje()).mes : mesAtual();
    A.modal({
      titulo: 'Fatura lida!',
      texto: `Encontrei <b>${itens.length}</b> lançamentos (${itens.filter((i) => i.parcela).length} parcelados, ${itens.filter((i) => i.tipo === 'pagamento').length} pagamentos, ${itens.filter((i) => i.tipo === 'estorno').length} estornos).`,
      campos: [
        { nome: 'cartaoId', rotulo: 'De qual cartão?', tipo: 'select', opcoes: [{ v: '', t: '— não dizer —' }].concat(cartoes.map((c) => ({ v: c.id, t: c.nome }))), valor: cartoes[0] ? cartoes[0].id : '' },
        { nome: 'mes', rotulo: 'Mês de vencimento da fatura', tipo: 'mes', valor: sugestaoMes, obrigatorio: true }
      ],
      salvarTexto: 'Guardar',
      aoMudar(nome, v, form) {
        if (nome === 'cartaoId' && v.cartaoId) { const c = cartoes.find((x) => x.id === v.cartaoId); if (c) form.elements.mes.value = A.calc.vencimentoDaCompra(c, A.util.hoje()).mes; }
      },
      aoSalvar(v) {
        if (!/^\d{4}-\d{2}$/.test(v.mes)) return 'Mês inválido (use AAAA-MM).';
        const imp = { id: uid(), arquivo: arquivo.name.slice(0, 80), cartaoId: v.cartaoId, mes: v.mes, criadoEm: new Date().toISOString(), itens };
        // completa o ano das datas sem ano
        const [ano, mm] = v.mes.split('-').map(Number);
        imp.itens.forEach((i) => { if (/^\d{2}\/\d{2}$/.test(i.data)) { const mesI = Number(i.data.slice(3)); i.data += '/' + (mesI > mm ? ano - 1 : ano); } });
        A.estado.gastos.importacoes.push(imp);
        if (A.estado.gastos.importacoes.length > 24) A.estado.gastos.importacoes.shift();
        selecionada = imp.id;
        A.salvar(); A.aviso('Fatura guardada.');
      }
    });
  }

  A.ACOES['gastos-apagar'] = async () => {
    if (!(await A.confirmar('Apagar esta fatura importada? (O que o app aprendeu continua.)', { perigo: true, sim: 'Apagar' }))) return;
    A.estado.gastos.importacoes = A.estado.gastos.importacoes.filter((i) => i.id !== selecionada);
    selecionada = null; A.salvar();
  };
  A.ACOES['gastos-usar-fatura'] = () => {
    const imp = A.estado.gastos.importacoes.find((i) => i.id === selecionada); if (!imp) return;
    if (!A.estado.cartoes.length) { A.aviso('Cadastre o cartão na aba Cartões primeiro.'); return; }
    const total = totais(imp).total;
    A.modal({
      titulo: 'Usar o total como valor da fatura',
      texto: `Total lido: <b>${brl(total)}</b>.`,
      campos: [
        { nome: 'cartaoId', rotulo: 'Cartão', tipo: 'select', opcoes: A.estado.cartoes.map((c) => ({ v: c.id, t: c.nome })), valor: imp.cartaoId || A.estado.cartoes[0].id },
        { nome: 'mes', rotulo: 'Mês de vencimento', tipo: 'mes', valor: imp.mes, obrigatorio: true }
      ],
      salvarTexto: 'Usar',
      aoSalvar(v) {
        const c = A.estado.cartoes.find((x) => x.id === v.cartaoId); if (!c) return 'Escolha o cartão.';
        if (!/^\d{4}-\d{2}$/.test(v.mes)) return 'Mês inválido (use AAAA-MM).';
        c.faturas[v.mes] = total; imp.cartaoId = c.id; imp.mes = v.mes;
        A.salvar(); A.aviso(`Fatura de ${nomeMes(v.mes)} do ${c.nome}: ${brl(total)}.`);
      }
    });
  };
  A.ACOES['gastos-pessoas'] = () => A.modal({
    titulo: 'Pessoas da família',
    texto: 'Para marcar compras que outras pessoas fizeram no seu cartão. Uma por linha. "Eu" sempre existe.',
    campos: [{ nome: 'nomes', rotulo: 'Nomes', tipo: 'textarea', valor: A.estado.pessoas.filter((p) => p !== 'Eu').join('\n'), placeholder: 'Mãe\nIrmã' }],
    aoSalvar(v) {
      const nomes = v.nomes.split('\n').map((s) => s.trim().slice(0, 30)).filter((s) => s && s.toLowerCase() !== 'eu');
      A.estado.pessoas = ['Eu'].concat(Array.from(new Set(nomes)));
      A.salvar();
    }
  });

  window.Importar = { lerCSV, lerOFX, lerLinhasPDF, linhasPDF, classificar, sugerirCategoria, chaveDesc, acharParcela, totais, lerData };
})();
