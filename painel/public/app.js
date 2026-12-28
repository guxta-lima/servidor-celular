'use strict';
// a5 · painel — JavaScript puro. Desenho só quando chegam dados novos; animações ficam no CSS.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const st = { csrf: '', view: 'visao', status: null, sites: [], hist: { cpu: [], mem: [], temp: [] }, logQ: 'nginx', timers: {} };

// ---------- API ----------
async function api(a, { method = 'GET', body, query = '' } = {}) {
  const opt = { method, headers: { 'X-CSRF': st.csrf }, credentials: 'same-origin' };
  if (body && !(body instanceof FormData)) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  else if (body) opt.body = body;
  let r;
  try { r = await fetch(`api?a=${a}${query}`, opt); } catch { throw new Error('sem conexão com o servidor'); }
  const j = await r.json().catch(() => ({ ok: false, erro: 'resposta inválida' }));
  if (r.status === 401 && a !== 'login') { mostrarLogin(); throw new Error('sessão expirada'); }
  if (!r.ok || j.ok === false) { const x = new Error(j.erro || `erro ${r.status}`); x.dados = j; throw x; }
  return j;
}

// ---------- toasts ----------
function toast(msg, tipo = 'ok') {
  const t = document.createElement('div'); t.className = `toast ${tipo}`; t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('sai'); setTimeout(() => t.remove(), 260); }, tipo === 'err' ? 5000 : 3000);
}

// ---------- login ----------
function mostrarLogin() {
  Object.values(st.timers).forEach(clearInterval);
  $('#app').hidden = true; $('#login').hidden = false;
  const alvo = 'painel --login', el = $('#typed'); el.textContent = ''; let i = 0;
  (function digita() { if (i <= alvo.length) { el.textContent = alvo.slice(0, i++); setTimeout(digita, 45 + Math.random() * 50); } })();
  setTimeout(() => $('[name=user]').focus(), 300);
}
$('#form-login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = $('button', f), err = $('#login-err');
  btn.disabled = true; err.textContent = '';
  try {
    const j = await api('login', { method: 'POST', body: { user: f.user.value.trim(), pass: f.pass.value, codigo: f.codigo?.value.trim() || '' } });
    st.csrf = j.csrf; st.user = j.user; st.papel = j.papel; st.senhaFraca = !!j.senha_fraca; f.reset(); $('#login-codigo').hidden = true;
    if (j.primeiro_acesso) return mostrarPrimeiro();
    iniciarApp();
    const voltar = new URLSearchParams(location.search).get('voltar');
    if (voltar && voltar.startsWith('/s/')) location.href = voltar;
  } catch (x) {
    // login em duas etapas: a senha estava certa, falta o código
    if (x.dados?.precisa_codigo) { $('#login-codigo').hidden = false; setTimeout(() => f.codigo.focus(), 50); }
    err.textContent = '✗ ' + x.message; const c = $('.login-card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
  } finally { btn.disabled = false; }
});
$('#btn-logout').onclick = async () => { await api('logout', { method: 'POST' }).catch(() => {}); st.csrf = ''; mostrarLogin(); };

// ---------- app / navegação ----------
const NOMES = { visao: 'visao-geral', sites: 'sites', acoplar: 'acoplar', bancos: 'bancos', logs: 'logs', sistema: 'aparelho', usuarios: 'usuarios', seguranca: 'seguranca', servidor: 'servidor' };
function iniciarApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  aplicarPapel();
  irPara(location.hash.slice(1) || 'visao');
  carregarStatus(); carregarSites();
  st.timers.status = setInterval(() => { if (!document.hidden) carregarStatus(); }, 3000);
  st.timers.sites = setInterval(() => { if (!document.hidden && st.view === 'sites') carregarSites(); }, 20000);
  st.timers.clock = setInterval(() => { $('#clock').textContent = new Date().toLocaleTimeString('pt-BR'); }, 1000);
}
function irPara(v) {
  if (!NOMES[v]) v = 'visao';
  st.view = v; $('#crumb').textContent = NOMES[v];
  $$('.view').forEach(s => s.hidden = s.id !== 'v-' + v);
  $$('.nav a, .tabbar a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
  const aba = $('.tabbar a.on'); if (aba) { const t = $('#tabbar'); t.scrollLeft = aba.offsetLeft - (t.clientWidth - aba.offsetWidth) / 2; } // aba atual visível no celular
  if (v === 'sites') carregarSites();
  if (v === 'bancos') carregarBancos();
  if (v === 'logs') carregarLog();
  if (v === 'sistema') carregarInfo();
  if (v === 'usuarios') carregarUsuarios();
  if (v === 'seguranca') carregarSeguranca();
  if (v === 'servidor') carregarServidor();
  clearInterval(st.timers.log);
  if (v === 'logs') st.timers.log = setInterval(() => { if ($('#log-auto').checked && !document.hidden) carregarLog(true); }, 3000);
}
addEventListener('hashchange', () => irPara(location.hash.slice(1)));

// ---------- status ----------
const fmtB = kb => kb > 1048576 ? (kb / 1048576).toFixed(1) + ' GB' : kb > 1024 ? (kb / 1024).toFixed(0) + ' MB' : kb + ' KB';
const fmtUp = s => { const d = s / 86400 | 0, h = s % 86400 / 3600 | 0, m = s % 3600 / 60 | 0; return (d ? d + 'd ' : '') + (h ? h + 'h ' : '') + m + 'min'; };
function empurra(a, v, max = 40) { a.push(v); if (a.length > max) a.shift(); }

async function carregarStatus() {
  let s;
  try { s = await api('status'); } catch (x) { $('#pill').classList.remove('on'); $('#pill-txt').textContent = 'offline'; return; }
  st.status = s;
  if (st.papel === 'admin' && st.vncSenha === undefined) {   // uma vez por sessão: a tela remota abre sem pedir senha
    st.vncSenha = null; api('tela_senha').then(j => { st.vncSenha = j.senha || ''; if ($('#btn-vnc')) $('#btn-vnc').href = urlVnc(); }).catch(() => { st.vncSenha = undefined; });
  }
  const memUso = 100 * (1 - s.mem.livre / s.mem.total), discoUso = 100 * (1 - s.disco.livre / s.disco.total);
  const bat = s.bateria || {}, temBat = bat.nivel != null;
  empurra(st.hist.cpu, s.cpu ?? 0); empurra(st.hist.mem, memUso); if (temBat) empurra(st.hist.temp, bat.temp ?? 0);
  $('#pill').classList.add('on'); $('#pill-txt').textContent = (s.pausado ? 'servidor desligado · ' : 'online · ') + fmtUp(s.uptime);
  if (typeof marcarEnergia === 'function') marcarEnergia(s);
  if (s.nome && $('#side-nome').textContent !== s.nome) { $('#side-nome').textContent = s.nome; document.title = `painel · ${s.nome}`; }
  $('#side-ip').textContent = s.rede ? `${s.rede.tipo}${s.rede.sinal ? ` (${s.rede.sinal}, ${s.rede.sinal_dbm} dBm)` : ''} · ${s.ip || 'sem IP'}` : s.ip;
  avisoTunel(s);
  if (st.view !== 'visao') return;
  requestAnimationFrame(() => {
    $('#m-cpu').textContent = (s.cpu ?? 0).toFixed(0) + '%';
    $('#m-load').textContent = s.cpu_escopo === 'servidor' ? `só os programas do servidor · ${s.nucleos} núcleos` : `load ${(s.load || []).join(' · ')} · ${s.nucleos} núcleos`;
    $('#m-mem').textContent = memUso.toFixed(0) + '%';
    $('#m-mem2').textContent = `${fmtB(s.mem.total - s.mem.livre)} de ${fmtB(s.mem.total)}`;
    $('#m-disco').textContent = discoUso.toFixed(0) + '%';
    $('#b-disco').style.transform = `scaleX(${discoUso / 100})`;
    $('#m-disco2').textContent = `${fmtB(s.disco.livre / 1024 | 0)} livres`;
    $('#m-bat').textContent = temBat ? bat.nivel + '%' : '–';
    $('#m-bat2').textContent = temBat ? `${(bat.temp ?? 0).toFixed(1)} °C · ${traduzBat(bat.estado)}` : 'o Android não deixa ler (instale o Termux:API)';
    $('#uptime').textContent = 'up ' + fmtUp(s.uptime);
    grafico($('#g-cpu'), st.hist.cpu, '#3fb950', 100);
    grafico($('#g-mem'), st.hist.mem, '#39c5cf', 100);
    grafico($('#g-temp'), st.hist.temp, (bat.temp ?? 0) > 40 ? '#f85149' : '#d29922', 50);
    desenharServicos(s.servicos); desenharLinks(s);
  });
}
const traduzBat = e => ({ Charging: 'carregando', Discharging: 'descarregando', Full: 'cheia', 'Not charging': 'sem carregar' }[e] || e || '–');

function grafico(cv, dados, cor, max) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  if (dados.length < 2) return;
  const passo = w / 39, y = v => h - 3 - (Math.min(v, max) / max) * (h - 6), x0 = w - (dados.length - 1) * passo;
  c.beginPath(); dados.forEach((v, i) => i ? c.lineTo(x0 + i * passo, y(v)) : c.moveTo(x0, y(v)));
  c.strokeStyle = cor; c.lineWidth = 1.8; c.lineJoin = 'round'; c.stroke();
  c.lineTo(w, h); c.lineTo(x0, h); c.closePath();
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, cor + '40'); g.addColorStop(1, cor + '00'); c.fillStyle = g; c.fill();
}

const ACOES_SVC = { nginx: ['restart'], php: ['restart'], mariadb: ['start', 'stop', 'restart'], tunel: ['start', 'stop', 'restart'], ssh: [], vnc: [] };
const ROTULO = { start: 'ligar', stop: 'parar', restart: 'reiniciar' };
function desenharServicos(lista) {
  const html = lista.map(s => `<li><i class="dot ${s.on ? 'on' : 'off'}"></i><div><b>${esc(s.nome)}</b><small>${esc(s.desc)}</small></div><div class="acts">${
    (st.papel === 'admin' ? ACOES_SVC[s.id] || [] : []).filter(op => !(op === 'start' && s.on) && !(op === 'stop' && !s.on))
      .map(op => `<button class="btn btn-sm ${op === 'stop' ? 'btn-danger' : ''}" data-svc="${s.id}" data-op="${op}">${ROTULO[op]}</button>`).join('')}</div></li>`).join('');
  if ($('#svc').dataset.h !== html) { $('#svc').innerHTML = html; $('#svc').dataset.h = html; }
}
// Tela remota passa pelo próprio painel (/tela/ + websocket /tela-ws): funciona em casa, fora e no app.
// A senha do droidVNC vai depois do "#": o noVNC lê dali, e essa parte do endereço não sai do navegador (não fica em log).
function urlVnc() {
  const https = location.protocol === 'https:', porta = location.port || (https ? 443 : 80);
  return `/tela/vnc.html?autoconnect=true&resize=scale&reconnect=true&host=${location.hostname}&port=${porta}&encrypt=${https ? 1 : 0}&path=tela-ws`
    + (st.vncSenha ? '#password=' + encodeURIComponent(st.vncSenha) : '');
}
// Aviso no topo quando o túnel até a VPS cai (o acesso de fora para de funcionar)
function avisoTunel(s) {
  const t = s.tunel, el = $('#aviso-tunel'); if (!t || !el) return;
  let msg = '';
  const ac = s.acesso || { modo: 'vps' };
  if (ac.modo === 'local') msg = '';
  else if (ac.modo === 'cloudflare' || ac.modo === 'rapido') { if (!ac.on) msg = ac.ligado ? '⚠ Conectando ao Cloudflare… (sem internet ou Wi-Fi com página de login?)' : '⚠ Túnel do Cloudflare desligado: o painel não abre de fora.'; }
  else if (!t.on) msg = t.modo === 'parado' ? '⚠ Túnel desligado: o painel não abre de fora.'
    : `⚠ Túnel caiu${t.caiu ? ' às ' + new Date(t.caiu * 1000).toLocaleTimeString('pt-BR') : ''}: tentando reconectar (rota principal e reserva). Se o Wi-Fi tiver página de login, faça o login no celular.`;
  else if (t.modo === 'reserva') msg = 'ℹ Esta rede bloqueia a porta 2222: o acesso de fora está usando a rota reserva (HTTPS 443). Funciona normal.';
  const en = s.energia;
  if (en && en.fonte === 'bateria' && s.bateria?.nivel != null) msg = `🔋 Na bateria (${s.bateria.nivel}%): a tela pode apagar e o reinício pelo painel não funciona. Abaixo de ${en.limite}% o servidor desliga sozinho e religa ao voltar para a tomada.` + (msg ? '  ' + msg : '');
  if (el.dataset.m !== msg) { el.textContent = msg; el.hidden = !msg; el.dataset.m = msg; }
}
// endereço público do painel (domínio configurado no config.env do celular)
function urlExterna() { return st.status && st.status.dominio && st.status.dominio !== 'localhost' ? 'https://' + st.status.dominio : location.origin; }
function desenharLinks(s) {
  const itens = [
    ['externo', urlExterna(), 'acesso de qualquer lugar'],
    ...(s.ip ? [['rede local', `http://${s.ip}:8090`, `mesma rede do celular (${s.rede?.tipo || 'Wi-Fi'})`]] : []),
    ...(st.papel === 'admin' ? [['tela remota', urlVnc(), 'controlar o celular']] : []),
  ];
  const html = itens.map(([t, u, d]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener"><span>${t}</span><small>${esc(d)} ↗</small></a></li>`).join('');
  if ($('#links').dataset.h !== html) { $('#links').innerHTML = html; $('#links').dataset.h = html; }
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-svc]'); if (!b) return;
  const { svc, op } = b.dataset;
  if ((svc === 'nginx' || svc === 'php') && !confirm(`Reiniciar ${svc}? O painel fica fora por alguns segundos.`)) return;
  b.disabled = true;
  try { await api('servico', { method: 'POST', body: { id: svc, op } }); toast(`${svc}: ${ROTULO[op]} enviado`); setTimeout(carregarStatus, 2500); }
  catch (x) { toast(x.message, 'err'); b.disabled = false; }
});

// ---------- sites ----------
const CORES = ['#3fb950', '#39c5cf', '#a371f7', '#f0883e', '#d29922', '#58a6ff', '#f778ba'];
const corDe = n => CORES[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % CORES.length];
const urlSite = n => `/s/${n}/`;

async function carregarSites() {
  try { st.sites = (await api('sites')).sites; } catch (x) { return; }
  desenharSites(); desenharMini();
}
function desenharMini() {
  $('#mini-sites').innerHTML = st.sites.slice(0, 4).map(s => `<li><a href="#" data-site="${s.nome}"><span><i class="dot ${s.online ? 'on' : 'off'}" style="display:inline-block;margin-right:8px"></i>${esc(s.nome)}</span><small>:${s.porta}</small></a></li>`).join('')
    || '<li class="c-muted">nenhum site ainda</li>';
}
function desenharSites() {
  const f = $('#busca').value.trim().toLowerCase();
  const lista = st.sites.filter(s => !f || s.nome.includes(f) || (s.desc || '').toLowerCase().includes(f));
  const g = $('#grade-sites');
  if (!lista.length) { g.innerHTML = `<div class="empty">${f ? 'nenhum site encontrado' : 'nenhum site ainda — <a class="c-green" href="#acoplar">acople o primeiro</a>'}</div>`; return; }
  g.innerHTML = lista.map(s => {
    const cor = /^#[0-9a-f]{6}$/i.test(s.cor || '') ? s.cor : corDe(s.nome);
    const j = s.java;
    const codigo = j ? `@SpringBootApplication\npublic class App {\n  public static void main(String[] a) {\n    SpringApplication.run(App.class, a);` :
      s.php ? `<?php\n  // ${s.nome}\n  require 'app.php';\n  echo render();` : `<!doctype html>\n<html>\n  <title>${s.nome}</title>\n  <main>…</main>`;
    const estadoJava = !j ? '' : !j.jar ? 'sem .jar' : j.pronto ? `no ar · ${j.mb} MB` : j.rodando ? 'iniciando…' : 'parado';
    const acoesJava = !j ? '' : `<div class="acts java-acts">
        ${j.rodando ? `<button class="btn btn-sm" data-java="${s.nome}" data-op="restart">⟳ reiniciar</button><button class="btn btn-sm btn-danger" data-java="${s.nome}" data-op="stop">■ parar</button>`
          : `<button class="btn btn-sm" data-java="${s.nome}" data-op="start" ${j.jar ? '' : 'disabled'}>▶ ligar</button>`}
        <button class="btn btn-sm" data-javalog="${s.nome}">logs</button></div>`;
    return `<article class="card site">
      <div class="thumb" data-site="${s.nome}" title="abrir painel do site"><div class="thumb-code">${esc(codigo)}</div><span class="big" style="color:${cor}">${esc(s.nome.slice(0, 2).toUpperCase())}</span></div>
      <div class="body">
        <h3><i class="dot ${s.online ? 'on' : j && j.rodando ? 'wait' : 'off'}"></i>${esc(s.nome)}</h3>
        ${s.desc ? `<small class="c-muted">${esc(s.desc)}</small>` : ''}
        <div class="meta"><span class="tag">:${s.porta}</span><span class="tag ${j ? 'tag-java' : ''}">${j ? 'java' : s.php ? 'php' : 'estático'}</span>${j ? `<span class="tag">${esc(estadoJava)}</span><span class="tag">heap ${esc(j.xmx)}</span>` : `<span class="tag">${fmtB(s.kb)}</span><span class="tag">${s.arquivos} itens</span>`}</div>
        <div class="git">${j ? (j.jar ? `☕ app.jar · ${fmtB(j.jar_kb)} · enviado ${new Date(j.jar_data).toLocaleString('pt-BR')}` : '☕ envie o .jar do projeto (botão ⇪)') : s.git ? `⎇ ${esc(s.git.hash)} · ${esc(s.git.msg)} · ${esc(s.git.quando)}` : '⎇ sem deploy via git'}</div>
      </div>
      ${acoesJava}
      <div class="acts">
        <button class="btn btn-sm btn-primary grow" data-site="${s.nome}">gerenciar</button>
        <button class="btn btn-sm" data-ver="${s.nome}" title="Visualizar aqui">👁</button>
        <a class="btn btn-sm" href="${urlSite(s.nome)}" target="_blank" rel="noopener" title="Abrir em nova aba">↗</a>
        ${st.papel === 'leitura' ? '' : `<button class="btn btn-sm" data-site-pub="${s.nome}" title="Publicar">⇪</button>`}
      </div></article>`;
  }).join('');
}
$('#busca').addEventListener('input', desenharSites);
document.addEventListener('click', async e => {
  const jb = e.target.closest('[data-java]');
  if (jb) {
    jb.disabled = true;
    try { const r = await api('java', { method: 'POST', body: { nome: jb.dataset.java, op: jb.dataset.op } }); toast(r.msg); }
    catch (x) { toast(x.message, 'err'); }
    setTimeout(carregarSites, 2500); setTimeout(carregarSites, 20000); return;
  }
  const jl = e.target.closest('[data-javalog]');
  if (jl) { gavetaLogJava(jl.dataset.javalog); return; }
});
function gavetaLogJava(nome) {
  const s = st.sites.find(x => x.nome === nome);
  gaveta(`logs · ${nome}`, `
    <div class="chips" id="jx">${['128m', '200m', '256m', '384m'].map(m => `<button class="chip ${s?.java?.xmx === m ? 'on' : ''}" data-xmx="${m}">heap ${m}</button>`).join('')}</div>
    <p class="hint">Memória máxima do app. Mais memória = menos risco de travar, mas sobra menos para o resto (o celular tem ~1,8 GB). Mudar reinicia o app.</p>
    <pre class="code log" id="jlog" style="height:55vh">carregando…</pre>`);
  $('#jx').onclick = async ev => {
    const b = ev.target.closest('[data-xmx]'); if (!b) return;
    try { await api('java', { method: 'POST', body: { nome, op: 'xmx', xmx: b.dataset.xmx } }); toast(`heap ${b.dataset.xmx}: reiniciando`); $$('#jx .chip').forEach(c => c.classList.toggle('on', c === b)); }
    catch (x) { toast(x.message, 'err'); }
  };
  const ler = async () => {
    if (!$('#jlog')) return clearInterval(st.timers.jlog);
    try { const j = await api('logs', { query: '&q=java:' + nome }); const el = $('#jlog'); const fim = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      el.textContent = j.texto; if (fim) el.scrollTop = el.scrollHeight; } catch {}
  };
  clearInterval(st.timers.jlog); ler(); st.timers.jlog = setInterval(ler, 3000);
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-ver],[data-enviar],[data-git],[data-excluir],[data-acoplar],[data-close]'); if (!t) return;
  e.preventDefault();
  if (t.dataset.ver) abrirViewer(t.dataset.ver);
  else if (t.dataset.enviar) gavetaEnviar(t.dataset.enviar);
  else if (t.dataset.git) gavetaGit(t.dataset.git);
  else if (t.dataset.excluir) gavetaExcluir(t.dataset.excluir);
  else if (t.dataset.acoplar) acoplar(t.dataset.acoplar);
  else if (t.hasAttribute('data-close')) fechar();
});

// ---------- visualizador ----------
function abrirViewer(n) {
  const u = urlSite(n);
  $('#v-url').textContent = location.origin + u; $('#v-open').href = u;
  $('#v-frame').src = u; $('#viewer').hidden = false;
}
$('#v-reload').onclick = () => { $('#v-frame').src = $('#v-frame').src; };
$('#v-size').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#v-size button').forEach(x => x.classList.toggle('on', x === b)); $('#v-frame').style.width = b.dataset.w;
});

// ---------- gaveta ----------
function gaveta(titulo, html, largo = false) {
  $('#drawer').classList.toggle('wide', largo);
  $('#drawer-t').textContent = titulo; $('#drawer-b').innerHTML = html;
  $('#scrim').hidden = false; requestAnimationFrame(() => $('#drawer').classList.add('open'));
  $('#drawer').setAttribute('aria-hidden', 'false');
  setTimeout(() => $('#drawer-b input:not([type=file])')?.focus(), 320);
}
function fechar() {
  $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#scrim').hidden = true;
  if (!$('#viewer').hidden) { $('#viewer').hidden = true; $('#v-frame').src = 'about:blank'; }
  $('#palette').hidden = true;
}
$('#scrim').onclick = fechar;
addEventListener('keydown', e => {
  if (e.key === 'Escape') fechar();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('#app').hidden) { e.preventDefault(); abrirPaleta(); }
});

const opcoesSites = sel => st.sites.map(s => `<option ${s.nome === sel ? 'selected' : ''}>${esc(s.nome)}</option>`).join('');
function formNovo(modelo) {
  const java = modelo === 'java';
  gaveta(java ? 'novo app Spring Boot / Java' : modelo === 'php' ? 'novo site PHP' : 'novo site estático', `
    <form id="f-novo" class="grid" style="gap:14px">
      <label class="field">nome do site<input name="nome" placeholder="${java ? 'minha-api' : 'minha-loja'}" pattern="[a-z0-9][a-z0-9\\-]{1,29}" required spellcheck="false" autocapitalize="off"></label>
      <label class="field">descrição (opcional)<input name="desc" placeholder="${java ? 'API de pedidos' : 'Landing page da loja'}"></label>
      ${java ? `<div class="field">memória máxima (heap)<div class="chips" id="xmx">${['128m', '200m', '256m', '384m'].map(m => `<button type="button" class="chip ${m === '200m' ? 'on' : ''}" data-v="${m}">${m}</button>`).join('')}</div></div>
      <label class="field">arquivo .jar (pode enviar depois)<input type="file" name="jar" accept=".jar,.war" style="padding-top:8px"></label>
      <p class="hint">Gere o jar no PC com <code>mvn package</code> ou <code>gradle bootJar</code> (Java 17 ou 21). O painel passa a porta sozinho (<code>server.port</code>), então não precisa mudar nada no projeto. Neste celular o Spring Boot leva de 1 a 2 minutos para subir.</p>`
      : '<p class="hint">Use letras minúsculas, números e hífen. O painel escolhe a porta sozinho.</p>'}
      <button class="btn btn-primary" type="submit">${java ? 'criar app' : 'criar site'}</button>
    </form>`);
  let xmx = '200m';
  $('#xmx')?.addEventListener('click', ev => { const b = ev.target.closest('[data-v]'); if (!b) return; xmx = b.dataset.v; $$('#xmx .chip').forEach(c => c.classList.toggle('on', c === b)); });
  $('#f-novo').onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = $('button[type=submit]', f); b.disabled = true; b.textContent = 'criando…';
    try {
      const j = await api('site_criar', { method: 'POST', body: { nome: f.nome.value.trim().toLowerCase(), desc: f.desc.value.trim(), modelo, xmx } });
      toast(`${java ? 'app' : 'site'} ${j.site} criado na porta ${j.porta}`);
      if (java && f.jar?.files[0]) { b.textContent = 'enviando jar…'; await enviarArquivo(j.site, f.jar.files[0]); }
      fechar(); await carregarSites(); location.hash = 'sites';
    } catch (x) { toast(x.message, 'err'); b.disabled = false; b.textContent = java ? 'criar app' : 'criar site'; }
  };
}
function enviarArquivo(nome, arq, onProg) {
  return new Promise((ok, falha) => {
    const fd = new FormData(); fd.append('nome', nome); fd.append('arquivo', arq);
    const x = new XMLHttpRequest(); x.open('POST', 'api?a=site_upload'); x.setRequestHeader('X-CSRF', st.csrf);
    x.upload.onprogress = e => { if (e.lengthComputable && onProg) onProg(e.loaded / e.total); };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {}
      if (x.status === 200 && j.ok) { toast(j.msg || 'publicado'); ok(j); } else { const m = j.erro || 'falha no envio'; toast(m, 'err'); falha(new Error(m)); } };
    x.onerror = () => { toast('falha de conexão', 'err'); falha(new Error('conexão')); };
    x.send(fd);
  });
}
function gavetaEnviar(nome) {
  if (!st.sites.length) return toast('crie um site primeiro', 'err');
  gaveta('enviar arquivos', `
    <label class="field">site de destino<select id="up-site" style="height:38px;border-radius:8px;background:var(--bg2);border:1px solid var(--line2);padding:0 10px">${opcoesSites(nome)}</select></label>
    <label class="drop" id="drop"><input type="file" id="up-file" accept=".zip,.html,.htm,.php,.jar,.war" hidden><b>solte o arquivo aqui</b><span>ou clique para escolher · .zip, .html, .php ou .jar · até 64 MB</span></label>
    <div class="prog"><i id="up-prog"></i></div>
    <p class="hint">Sites comuns: o .zip substitui todo o conteúdo (se vier uma pasta só, usa o conteúdo dela, ex.: <code>dist</code> do React). Apps Java: envie o .jar e o app reinicia sozinho.</p>`);
  const drop = $('#drop'), inp = $('#up-file');
  const enviar = arq => enviarArquivo($('#up-site').value, arq, p => { $('#up-prog').style.transform = `scaleX(${p})`; })
    .then(() => { fechar(); carregarSites(); setTimeout(carregarSites, 30000); }).catch(() => {});
  inp.onchange = () => inp.files[0] && enviar(inp.files[0]);
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => e.dataTransfer.files[0] && enviar(e.dataTransfer.files[0]));
}
function gavetaGit(nome) {
  const host = location.hostname;
  gaveta('publicar com git', `
    <label class="field">site<select id="git-site" style="height:38px;border-radius:8px;background:var(--bg2);border:1px solid var(--line2);padding:0 10px">${opcoesSites(nome)}</select></label>
    <p class="c-muted" style="margin:0">No PC, dentro da pasta do projeto:</p>
    <pre class="code" id="git-cmd"></pre>
    <button class="btn" id="git-copy">copiar comandos</button>
    <p class="hint">Usa o atalho <code>a5</code> já configurado no seu PC (chave SSH). Cada <code>git push celular main</code> publica na hora.</p>`);
  const atual = () => { const n = $('#git-site').value; $('#git-cmd').textContent = `git remote add celular a5:~/repos/${n}.git\ngit push celular main`; };
  $('#git-site').onchange = atual; atual();
  $('#git-copy').onclick = () => navigator.clipboard.writeText($('#git-cmd').textContent).then(() => toast('copiado'));
}
function gavetaExcluir(nome) {
  gaveta('excluir site', `
    <p>Isso apaga <b class="c-red mono" style="color:var(--red)">${esc(nome)}</b>: arquivos, configuração e repositório git. <b>Não dá para desfazer.</b></p>
    <label class="field">digite <code>${esc(nome)}</code> para confirmar<input id="ex-conf" spellcheck="false" autocapitalize="off"></label>
    <button class="btn btn-danger" id="ex-btn" disabled>excluir definitivamente</button>`);
  $('#ex-conf').oninput = e => { $('#ex-btn').disabled = e.target.value !== nome; };
  $('#ex-btn').onclick = async () => {
    try { await api('site_excluir', { method: 'POST', body: { nome, confirmar: $('#ex-conf').value } }); toast(`${nome} excluído`); fechar(); carregarSites(); }
    catch (x) { toast(x.message, 'err'); }
  };
}
function acoplar(tipo) {
  if (tipo === 'html' || tipo === 'php' || tipo === 'java') formNovo(tipo);
  else if (tipo === 'github' || tipo === 'url' || tipo === 'editor') acoplarNovo(tipo);
  else if (tipo === 'zip') gavetaEnviar(st.sites[0]?.nome);
  else if (tipo === 'git') st.sites.length ? gavetaGit(st.sites[0].nome) : toast('crie um site primeiro', 'err');
  else if (tipo === 'db') location.hash = 'bancos';
}

// ---------- logs ----------
async function carregarLog(silencioso) {
  try {
    const j = await api('logs', { query: '&q=' + st.logQ }), el = $('#log');
    const perto = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    const html = esc(j.texto).split('\n').map(l => /error|erro|fail|crit|emerg/i.test(l) ? `<span class="e">${l}</span>` : /warn/i.test(l) ? `<span class="w">${l}</span>` : l).join('\n');
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; if (perto || !silencioso) el.scrollTop = el.scrollHeight; }
  } catch (x) { if (!silencioso) $('#log').textContent = x.message; }
}
$('#tabs-log').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#tabs-log button').forEach(x => x.classList.toggle('on', x === b)); st.logQ = b.dataset.q; carregarLog();
});

// ---------- aparelho ----------
async function carregarInfo() {
  const ip = st.status?.ip || '–';
  $('#btn-vnc').href = urlVnc();
  $('#vnc-hint').textContent = 'Funciona de qualquer rede (só administradores). Senha da tela: a mesma do painel.';
  try {
    const j = await api('info'), s = st.status;
    $('#info').innerHTML = [['aparelho', j.aparelho], ['php', j.versoes.php], ['nginx', j.versoes.nginx], ['node', j.versoes.node || '–'],
      ['ip', ip], ['ligado há', s ? fmtUp(s.uptime) : '–'], ['bateria', s && s.bateria?.nivel != null ? `${s.bateria.nivel}% · ${s.bateria.temp} °C` : '–']]
      .map(([k, v]) => `<li><span>${k}</span><b>${esc(v)}</b></li>`).join('');
  } catch {}
}

// ---------- paleta de comandos ----------
const COMANDOS = () => [
  ['ir para visão geral', 'nav', () => location.hash = 'visao'],
  ['ir para sites', 'nav', () => location.hash = 'sites'],
  ['ir para logs', 'nav', () => location.hash = 'logs'],
  ['novo site estático', 'criar', () => formNovo('html')],
  ['novo site PHP', 'criar', () => formNovo('php')],
  ['novo app Spring Boot / Java', 'criar', () => formNovo('java')],
  ['enviar arquivos', 'sites', () => gavetaEnviar(st.sites[0]?.nome)],
  ['novo banco de dados', 'banco', () => location.hash = 'bancos'],
  ['recarregar nginx', 'serviço', () => api('servico', { method: 'POST', body: { id: 'nginx', op: 'restart' } }).then(() => toast('nginx recarregado'))],
  ['reiniciar túnel', 'serviço', () => api('servico', { method: 'POST', body: { id: 'tunel', op: 'restart' } }).then(() => toast('túnel reiniciando'))],
  ...st.sites.map(s => [`abrir ${s.nome}`, 'site', () => abrirViewer(s.nome)]),
  ['sair', 'conta', () => $('#btn-logout').click()],
];
let palSel = 0, palItens = [];
function abrirPaleta() {
  $('#palette').hidden = false; $('#pal-in').value = ''; filtrarPaleta(); setTimeout(() => $('#pal-in').focus(), 10);
}
function filtrarPaleta() {
  const q = $('#pal-in').value.toLowerCase(); palItens = COMANDOS().filter(c => c[0].includes(q)); palSel = 0; desenharPaleta();
}
function desenharPaleta() {
  $('#pal-list').innerHTML = palItens.map((c, i) => `<li class="${i === palSel ? 'sel' : ''}" data-i="${i}"><span>${esc(c[0])}</span><small>${c[1]}</small></li>`).join('') || '<li class="c-muted">nada encontrado</li>';
}
$('#pal-in').addEventListener('input', filtrarPaleta);
$('#pal-in').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { palSel = Math.min(palSel + 1, palItens.length - 1); desenharPaleta(); e.preventDefault(); }
  if (e.key === 'ArrowUp') { palSel = Math.max(palSel - 1, 0); desenharPaleta(); e.preventDefault(); }
  if (e.key === 'Enter' && palItens[palSel]) { const f = palItens[palSel][2]; fechar(); f(); }
});
$('#pal-list').addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) { const f = palItens[+li.dataset.i][2]; fechar(); f(); } });
// ---------- primeiro acesso: criar a própria conta de administrador ----------
function mostrarPrimeiro() {
  $('#login').hidden = true; $('#app').hidden = true; $('#primeiro').hidden = false;
  $('#primeiro-velho').textContent = st.user;
  setTimeout(() => $('#form-primeiro').user.focus(), 200);
}
$('#form-primeiro').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = $('button', f), err = $('#primeiro-err');
  err.textContent = '';
  if (f.senha.value !== f.senha2.value) { err.textContent = '✗ As duas senhas não são iguais.'; f.senha2.focus(); return; }
  btn.disabled = true;
  try {
    const j = await api('primeiro_admin', { method: 'POST', body: { user: f.user.value.trim().toLowerCase(), senha: f.senha.value } });
    st.csrf = j.csrf; st.user = j.user; st.papel = j.papel; st.senhaFraca = false; f.reset();
    $('#primeiro').hidden = true; iniciarApp(); toast(j.msg);
  } catch (x) {
    err.textContent = '✗ ' + x.message; const c = $('#primeiro .login-card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
  } finally { btn.disabled = false; }
});
$('#primeiro-sair').onclick = async e => { e.preventDefault(); await api('logout', { method: 'POST' }).catch(() => {}); st.csrf = ''; $('#primeiro').hidden = true; mostrarLogin(); };

$('#palette').addEventListener('click', e => { if (e.target.id === 'palette') fechar(); });
$('#btn-palette').onclick = abrirPaleta;

// ---------- início ----------
(async () => {
  try { const j = await api('me'); if (j.logado) { st.csrf = j.csrf; st.user = j.user; st.papel = j.papel; st.senhaFraca = j.senha_fraca; j.primeiro_acesso ? mostrarPrimeiro() : iniciarApp(); return; } } catch {}
  mostrarLogin();
})();
