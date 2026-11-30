'use strict';
// a5 · painel — aba Servidor (status detalhado + reiniciar celular), gerenciador de bancos e segurança avançada.
const kb = n => fmtB(Math.round(n));
const taxa = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB/s' : b > 1024 ? (b / 1024).toFixed(0) + ' KB/s' : Math.round(b) + ' B/s';
const barra = (pct, cor = 'var(--green)') => `<div class="mbar"><i style="transform:scaleX(${Math.max(0, Math.min(1, pct / 100))});background:${cor}"></i></div>`;
const corPct = p => p > 85 ? 'var(--red)' : p > 65 ? 'var(--yellow)' : 'var(--green)';

// ================= SERVIDOR =================
async function carregarServidor(silencioso) {
  let d; try { d = await api('servidor'); } catch (x) { if (!silencioso) $('#srv-corpo').innerHTML = `<p class="c-muted">${esc(x.message)}</p>`; return; }
  const m = d.memoria, usada = m.total - m.disponivel, pUsada = 100 * usada / m.total, pCache = 100 * m.cache / m.total;
  const dd = d.disco.dados, ds = d.disco.sistema, maxPasta = Math.max(1, ...d.disco.pastas.map(p => p.kb));
  const b = d.bateria, tempMax = Math.max(...d.cpu.temps.map(t => t.c), 0);
  const html = `
  <div class="grid srv">
    <article class="card"><header class="card-h"><h2>aparelho</h2><span class="tag">ligado há ${fmtUp(d.aparelho.uptime)}</span></header>
      <ul class="kv"><li><span>modelo</span><b>${esc(d.aparelho.modelo)}</b></li><li><span>android</span><b>${esc(d.aparelho.android)}</b></li>
      <li><span>kernel</span><b class="mono">${esc(d.aparelho.kernel)}</b></li><li><span>ligado desde</span><b>${new Date(d.aparelho.ligado_desde).toLocaleString('pt-BR')}</b></li>
      <li><span>carga (1 · 5 · 15 min)</span><b class="mono">${d.aparelho.load ? d.aparelho.load.join(' · ') : 'o Android não mostra'}</b></li></ul></article>

    <article class="card"><header class="card-h"><h2>processador</h2><span class="tag" style="color:${tempMax > 60 ? 'var(--red)' : tempMax > 48 ? 'var(--yellow)' : 'var(--green)'}">${tempMax ? tempMax + ' °C' : '–'}</span></header>
      <div class="nucleos">${d.cpu.nucleos.map(n => `<div class="nucleo ${n.online ? '' : 'off'}"><small>núcleo ${n.id}</small>
        ${n.online ? `<b>${n.uso != null ? n.uso + '%' : (d.cpu.por_nucleo === false ? '–' : '…%')}</b>${barra(n.uso ?? 0, corPct(n.uso ?? 0))}<small class="c-muted">${n.mhz} / ${n.max_mhz} MHz</small>` : '<b class="c-muted">dormindo</b><small class="c-muted">economia de energia</small>'}</div>`).join('')}</div>
      <p class="hint">${d.cpu.por_nucleo === false ? 'Este Android não mostra o uso de cada núcleo (só a frequência). ' : ''}O Android liga e desliga núcleos sozinho conforme a carga. ${d.cpu.temps.map(t => `${esc(t.nome)}: ${t.c} °C`).join(' · ')}</p></article>

    <article class="card"><header class="card-h"><h2>memória</h2><b class="mono">${pUsada.toFixed(0)}%</b></header>
      <div class="pilha"><i style="width:${pUsada}%;background:var(--cyan)" title="em uso"></i><i style="width:${Math.min(pCache, 100 - pUsada)}%;background:#39c5cf44" title="cache"></i></div>
      <ul class="kv"><li><span>em uso pelos apps</span><b>${kb(usada)}</b></li><li><span>cache (liberável)</span><b>${kb(m.cache)}</b></li>
      <li><span>livre agora</span><b>${kb(m.livre)}</b></li><li><span>total</span><b>${kb(m.total)}</b></li>
      <li><span>swap (zram)</span><b>${kb(m.swap_total - m.swap_livre)} de ${kb(m.swap_total)}</b></li></ul></article>

    <article class="card"><header class="card-h"><h2>bateria</h2><b class="mono">${b.nivel != null ? b.nivel + '%' : '–'}</b></header>
      ${b.nivel != null ? barra(b.nivel, b.nivel < 20 ? 'var(--red)' : 'var(--green)') : '<p class="hint">Este Android não deixa o servidor ler a bateria. Instale o app Termux:API (da mesma fonte do Termux) para ver nível e temperatura.</p>'}
      <ul class="kv"><li><span>estado</span><b>${traduzBat(b.estado)}${b.carga ? ' · ' + esc(b.carga) : ''}</b></li>
      <li><span>temperatura</span><b style="color:${b.temp > 42 ? 'var(--red)' : 'inherit'}">${b.temp} °C</b></li>
      <li><span>saúde</span><b>${b.saude === 'Good' ? 'boa' : esc(b.saude || '–')}</b></li><li><span>tensão</span><b>${b.tensao != null ? b.tensao + ' V' : '–'}</b></li>
      <li><span>corrente</span><b>${b.corrente_ma != null ? b.corrente_ma + ' mA' : '–'}</b></li>${b.ciclos != null ? `<li><span>ciclos de carga</span><b>${b.ciclos}</b></li>` : ''}</ul>
      ${b.temp > 42 ? '<p class="hint c-red">Bateria quente: deixe o celular num lugar ventilado.</p>' : ''}</article>

    <article class="card span2"><header class="card-h"><h2>armazenamento</h2><span class="c-muted mono" style="font-size:11px">pastas calculadas ${tempo(d.disco.calculado)}</span></header>
      <div class="disco2">
        <div><small class="c-muted">espaço de dados</small><b class="mono">${kb(dd.usado)} usados · ${kb(dd.livre)} livres</b>${barra(100 * dd.usado / Math.max(1, dd.total), corPct(100 * dd.usado / Math.max(1, dd.total)))}</div>
        <div><small class="c-muted">sistema Android (fixo)</small><b class="mono">${kb(ds.usado)} de ${kb(ds.total)}</b>${barra(100 * ds.usado / Math.max(1, ds.total), 'var(--dim)')}</div>
      </div>
      <ul class="pastas">${d.disco.pastas.map(p => `<li><span>${esc(p.nome)}</span>${barra(100 * p.kb / maxPasta, 'var(--purple)')}<b class="mono">${kb(p.kb)}</b></li>`).join('')}</ul></article>

    <article class="card"><header class="card-h"><h2>rede (wi-fi)</h2><span class="mono c-muted">${esc(d.rede.ip)}</span></header>
      <div class="rede"><div><small class="c-muted">↓ recebendo</small><b class="mono">${taxa(d.rede.rx_s)}</b></div><div><small class="c-muted">↑ enviando</small><b class="mono">${taxa(d.rede.tx_s)}</b></div></div>
      <ul class="kv"><li><span>recebido desde que ligou</span><b>${kb(d.rede.rx_total / 1024)}</b></li><li><span>enviado desde que ligou</span><b>${kb(d.rede.tx_total / 1024)}</b></li></ul>
      <header class="card-h mt"><h2>portas abertas</h2></header>
      <ul class="kv">${d.portas.map(p => `<li><span class="mono">:${p.porta}</span><b>${esc(p.desc || '–')}</b></li>`).join('')}</ul></article>

    <article class="card"><header class="card-h"><h2>processos do servidor</h2><span class="c-muted mono" style="font-size:11px">por memória</span></header>
      <ul class="procs">${d.processos.map(p => `<li title="${esc(p.cmd)}"><span class="mono">${esc(p.nome)}</span><small class="c-muted mono">pid ${p.pid}</small><b class="mono">${p.mb} MB</b></li>`).join('')}</ul></article>
  </div>`;
  const c = $('#srv-corpo'); if (c.dataset.h !== html) { c.innerHTML = html; c.dataset.h = html; }
}
setInterval(() => { if (st.view === 'servidor' && !document.hidden && $('#reboot').hidden) carregarServidor(true); }, 4000);

// ---------- ações do servidor ----------
async function reiniciarServicos() {
  if (!confirm('Reiniciar o servidor (Nginx, PHP, MariaDB, túnel e apps Java)? O painel e os sites ficam fora por uns 20 segundos.')) return;
  try { await post('energia', { op: 'reiniciar' }); esperarVolta('reiniciando o servidor…', 20); } catch (x) { toast(x.message, 'err'); }
}
// Ligar / desligar o servidor sem desligar o celular: desligado, o painel, o SSH e o túnel continuam no ar.
async function ligarDesligarServidor() {
  const pausado = !!st.status?.pausado;
  if (!pausado && !confirm('Desligar o servidor?\n\nOs sites, os apps Java e o banco de dados param. O painel continua no ar (de casa e de fora) para você ligar de novo, e o celular continua ligado. Também dá para ligar pela notificação no próprio aparelho.')) return;
  try { const r = await post('energia', { op: pausado ? 'ligar' : 'desligar' }); toast(r.msg); setTimeout(carregarStatus, 4000); setTimeout(carregarStatus, 12000); }
  catch (x) { toast(x.message, 'err'); }
}
function marcarEnergia(s) {
  document.querySelectorAll('[data-srv="energia"]').forEach(b => { b.textContent = s.pausado ? '⏻ ligar servidor' : '⏻ desligar servidor'; });
}
function reiniciarCelular() {
  gaveta('reiniciar o celular', `
    <p>O celular vai <b>desligar e ligar de novo</b>. Os sites, o painel e o acesso de fora ficam <b>fora do ar por cerca de 1 minuto</b> e voltam sozinhos.</p>
    <ul class="kv"><li><span>como funciona</span><b>o painel aperta o botão liga/desliga pela tela remota</b></li><li><span>depois</span><b>tudo sobe sozinho (Termux:Boot)</b></li></ul>
    <label class="field">digite <code>REINICIAR</code> para confirmar<input id="rb-conf" autocapitalize="characters" spellcheck="false"></label>
    <button class="btn btn-danger" id="rb-ok" disabled>⏻ reiniciar o celular agora</button>`);
  $('#rb-conf').oninput = e => { $('#rb-ok').disabled = e.target.value.trim().toUpperCase() !== 'REINICIAR'; };
  $('#rb-ok').onclick = async () => {
    try { await post('reiniciar_celular', { confirmar: 'REINICIAR' }); fechar(); esperarVolta('reiniciando o celular…', 45); }
    catch (x) { toast(x.message, 'err'); }
  };
}
// Tela de espera: acompanha o servidor caindo e voltando, e recarrega o painel quando estiver de pé.
async function esperarVolta(titulo, minimo) {
  const o = $('#reboot'); o.hidden = false; $('#rb-titulo').textContent = titulo;
  const ini = Date.now(); let caiu = false, voltou = false;
  const fase = t => { $('#rb-fase').textContent = t; };
  const relogio = setInterval(() => { $('#rb-tempo').textContent = Math.round((Date.now() - ini) / 1000) + ' s'; }, 250);
  fase('enviando o comando…');
  while (Date.now() - ini < 300000) {
    await new Promise(r => setTimeout(r, 3000));
    let ok = false;
    try { const r = await fetch('api?a=me', { cache: 'no-store' }); ok = r.ok && (await r.json()).ok !== undefined; } catch {}
    const seg = (Date.now() - ini) / 1000;
    if (!ok) { caiu = true; fase('desligado · aguardando ligar de novo'); }
    else if (!caiu && seg < minimo) fase(minimo > 20 ? 'desligando…' : 'reiniciando…');
    else { voltou = true; break; }
  }
  clearInterval(relogio);
  fase(voltou ? `de volta em ${Math.round((Date.now() - ini) / 1000)} s ✔` : 'demorou demais: confira o celular');
  await new Promise(r => setTimeout(r, 1500));
  if (voltou) location.reload(); else o.hidden = true;
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-srv="restart"]')) reiniciarServicos();
  if (e.target.closest('[data-srv="energia"]')) ligarDesligarServidor();
  if (e.target.closest('[data-srv="reboot"]')) reiniciarCelular();
  if (e.target.closest('[data-srv="limpar"]')) (async () => { if (!confirm('Limpar caches, temporários e logs?')) return; try { toast((await post('limpar', {})).msg); carregarServidor(); } catch (x) { toast(x.message, 'err'); } })();
  if (e.target.closest('[data-srv="recalc"]')) api('servidor', { query: '&recalcular=1' }).then(() => carregarServidor()).catch(() => {});
});

// ================= BANCOS =================
let dbAtual = null, tbAtual = null, tbPagina = 0, tbDados = null;
async function carregarBancos() {
  const w = pode('admin', 'dev');
  let j; try { j = await api('bancos'); } catch (x) { $('#db-lista').innerHTML = `<li class="c-muted">${esc(x.message)}</li>`; return; }
  $('#db-ver').textContent = 'MariaDB ' + (j.versao || '').split('-')[0];
  $('#db-lista').innerHTML = j.bancos.map(b => `<li class="${b.nome === dbAtual ? 'on' : ''}" data-db="${esc(b.nome)}"><b class="mono">${esc(b.nome)}</b><small class="c-muted">${b.tabelas} tabelas · ${fmtB(b.kb)}</small></li>`).join('') || '<li class="c-muted">nenhum banco ainda</li>';
  $('#db-conn').textContent = `host 127.0.0.1 · porta ${j.acesso.porta} · usuário ${j.acesso.usuario} · senha em ~/db.env`;
  $$('[data-dbw]').forEach(el => el.hidden = !w);
  if (dbAtual && !j.bancos.some(b => b.nome === dbAtual)) { dbAtual = null; }
  if (dbAtual) abrirBanco(dbAtual); else $('#db-painel').innerHTML = '<div class="empty">escolha um banco à esquerda ou crie um novo</div>';
}
async function abrirBanco(nome) {
  dbAtual = nome; tbAtual = null; $$('#db-lista li').forEach(li => li.classList.toggle('on', li.dataset.db === nome));
  const w = pode('admin', 'dev'), p = $('#db-painel');
  let j; try { j = await api('db_tabelas', { query: '&db=' + encodeURIComponent(nome) }); } catch (x) { p.innerHTML = esc(x.message); return; }
  p.innerHTML = `
    <div class="fm-bar"><h3 class="mono" style="margin:0">${esc(nome)}</h3>
      <div class="fm-acts"><a class="btn btn-sm" href="api?a=db_exportar&db=${encodeURIComponent(nome)}">⤓ exportar .sql</a>
      ${w ? `<label class="btn btn-sm">⇪ importar .sql<input type="file" id="db-imp" accept=".sql" hidden></label><button class="btn btn-sm btn-danger" id="db-del">excluir banco</button>` : ''}</div></div>
    <div class="tabs abas" id="db-abas"><button data-dba="tabelas" class="on">tabelas (${j.tabelas.length})</button><button data-dba="sql">console SQL</button></div>
    <div id="db-aba"></div>`;
  $('#db-abas').onclick = e => { const b = e.target.closest('[data-dba]'); if (!b) return; $$('#db-abas button').forEach(x => x.classList.toggle('on', x === b)); b.dataset.dba === 'sql' ? consoleSQL() : listarTabelas(j.tabelas); };
  listarTabelas(j.tabelas);
  $('#db-del')?.addEventListener('click', async () => { const c = prompt(`Excluir o banco "${nome}" e TODAS as tabelas? Digite o nome para confirmar:`); if (c !== nome) return;
    try { toast((await post('db_excluir', { db: nome, confirmar: c })).msg); dbAtual = null; carregarBancos(); } catch (x) { toast(x.message, 'err'); } });
  $('#db-imp')?.addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('db', nome); fd.append('arquivo', f); toast('importando…');
    try { const r = await fetch('api?a=db_importar', { method: 'POST', body: fd, headers: { 'X-CSRF': st.csrf } }).then(r => r.json()); if (!r.ok) throw new Error(r.erro); toast(r.msg); abrirBanco(nome); } catch (x) { toast(x.message, 'err'); } });
}
function listarTabelas(tabs) {
  const w = pode('admin', 'dev');
  $('#db-aba').innerHTML = tabs.length ? `<ul class="lista">${tabs.map(t => `<li><div class="tb-link" data-tb="${esc(t.nome)}"><b class="mono">${esc(t.nome)}</b><small class="c-muted">~${t.linhas} registros · ${fmtB(t.kb)} · ${esc(t.motor || '')}</small></div>
      <div class="acts-row"><button class="btn btn-sm" data-tb="${esc(t.nome)}">abrir</button>${w ? `<button class="btn btn-sm btn-danger" data-tbdel="${esc(t.nome)}">excluir</button>` : ''}</div></li>`).join('')}</ul>`
    : '<div class="empty">banco vazio — crie tabelas pelo <b>console SQL</b> ou importe um .sql</div>';
}
async function abrirTabela(t, pag = 0) {
  tbAtual = t; tbPagina = pag; const w = pode('admin', 'dev');
  let j; try { j = await api('db_dados', { query: `&db=${encodeURIComponent(dbAtual)}&tabela=${encodeURIComponent(t)}&pagina=${pag}` }); } catch (x) { return toast(x.message, 'err'); }
  tbDados = j; const pk = j.pk, paginas = Math.ceil(j.total / j.por_pagina);
  $('#db-aba').innerHTML = `
    <div class="fm-bar"><div class="crumbs"><button data-voltar-tb>tabelas</button> / <b class="mono">${esc(t)}</b> <span class="c-muted">· ${j.total} registros</span></div>
      <div class="fm-acts">${w ? '<button class="btn btn-sm btn-primary" id="tb-novo">+ registro</button>' : ''}</div></div>
    ${!pk.length && w ? '<p class="hint">Sem chave primária: edição por linha desativada (use o console SQL).</p>' : ''}
    <div class="grade-wrap"><table class="grade"><thead><tr>${j.colunas.map(c => `<th title="${esc(c.tipo)}">${esc(c.nome)}${c.chave === 'PRI' ? ' 🔑' : ''}<small>${esc(c.tipo)}</small></th>`).join('')}${w && pk.length ? '<th></th>' : ''}</tr></thead>
    <tbody>${j.linhas.map((l, i) => `<tr>${j.colunas.map(c => `<td>${l[c.nome] === null ? '<i class="c-muted">NULL</i>' : esc(l[c.nome])}</td>`).join('')}
      ${w && pk.length ? `<td class="acoes"><button class="icon-btn" data-ln="${i}" title="editar">✎</button><button class="icon-btn" data-lndel="${i}" title="excluir">✕</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="99" class="c-muted">tabela vazia</td></tr>`}</tbody></table></div>
    ${paginas > 1 ? `<div class="pag"><button class="btn btn-sm" data-pg="${pag - 1}" ${pag ? '' : 'disabled'}>‹ anterior</button><span class="mono c-muted">página ${pag + 1} de ${paginas}</span><button class="btn btn-sm" data-pg="${pag + 1}" ${pag + 1 < paginas ? '' : 'disabled'}>próxima ›</button></div>` : ''}`;
  $('#tb-novo')?.addEventListener('click', () => editarLinha(null));
}
function editarLinha(i) {
  const j = tbDados, l = i === null ? null : j.linhas[i];
  gaveta(l ? 'editar registro' : 'novo registro', `<form id="f-ln" class="grid" style="gap:12px">${j.colunas.map(c => {
      const auto = c.extra.includes('auto_increment'), v = l ? l[c.nome] : '';
      return `<label class="field">${esc(c.nome)} <small class="c-muted">${esc(c.tipo)}${c.chave === 'PRI' ? ' · chave' : ''}${auto ? ' · automático' : ''}</small>
        ${/text|blob|json/i.test(c.tipo) ? `<textarea name="${esc(c.nome)}" rows="4" class="ta">${v === null ? '' : esc(v)}</textarea>` : `<input name="${esc(c.nome)}" value="${v === null ? '' : esc(v)}" ${auto && !l ? 'placeholder="(gerado automaticamente)"' : ''}>`}
        ${c.nulo ? `<label class="mini"><input type="checkbox" data-nulo="${esc(c.nome)}" ${l && v === null ? 'checked' : ''}> NULL</label>` : ''}</label>`; }).join('')}
      <button class="btn btn-primary">${l ? 'salvar alterações' : 'inserir registro'}</button></form>`);
  $('#f-ln').onsubmit = async e => {
    e.preventDefault(); const f = e.target, valores = {};
    j.colunas.forEach(c => { const nulo = f.querySelector(`[data-nulo="${CSS.escape(c.nome)}"]`)?.checked; const v = f.elements[c.nome].value;
      if (!l && c.extra.includes('auto_increment') && v === '') return; if (l && v === String(l[c.nome] ?? '') && !nulo === (l[c.nome] !== null)) return;
      valores[c.nome] = nulo ? null : v; });
    if (!Object.keys(valores).length) return toast('nada mudou');
    const pk = l ? Object.fromEntries(j.pk.map(k => [k, l[k]])) : null;
    try { toast((await post('db_linha_salvar', { db: dbAtual, tabela: tbAtual, pk, valores })).msg); fechar(); abrirTabela(tbAtual, tbPagina); } catch (x) { toast(x.message, 'err'); }
  };
}
function consoleSQL() {
  const w = pode('admin', 'dev');
  $('#db-aba').innerHTML = `
    <div class="editor sqled"><textarea id="sql-in" spellcheck="false" placeholder="SELECT * FROM tabela LIMIT 20;" ${w ? '' : 'readonly'}></textarea></div>
    <div class="acts-row" style="margin:10px 0"><button class="btn btn-primary" id="sql-run" ${w ? '' : 'disabled'}>▶ executar <kbd>Ctrl ↵</kbd></button>
      <span class="hint">vários comandos separados por <code>;</code> · até 500 linhas por resultado</span></div>
    <div id="sql-out"></div>`;
  const run = async () => {
    const out = $('#sql-out'); out.innerHTML = '<p class="c-muted">executando…</p>';
    try { const r = await post('db_sql', { db: dbAtual, sql: $('#sql-in').value });
      out.innerHTML = `<p class="hint">ok em ${r.ms} ms</p>` + r.resultados.map(x => x.colunas ? `<div class="grade-wrap"><table class="grade"><thead><tr>${x.colunas.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${x.linhas.map(l => `<tr>${l.map(v => `<td>${v === null ? '<i class="c-muted">NULL</i>' : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="hint">${x.total} linha(s)${x.total > 500 ? ' — mostrando 500' : ''}</p>`
        : `<p class="hint">✔ ${x.afetadas} linha(s) afetada(s)</p>`).join('');
    } catch (x) { out.innerHTML = `<pre class="code c-red">${esc(x.message)}</pre>`; }
  };
  $('#sql-run').onclick = run;
  $('#sql-in').onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } };
}
document.addEventListener('click', async e => {
  const db = e.target.closest('[data-db]'), tb = e.target.closest('[data-tb]'), tbd = e.target.closest('[data-tbdel]'), pg = e.target.closest('[data-pg]');
  const ln = e.target.closest('[data-ln]'), lnd = e.target.closest('[data-lndel]');
  if (db) abrirBanco(db.dataset.db);
  if (tb) abrirTabela(tb.dataset.tb);
  if (pg) abrirTabela(tbAtual, +pg.dataset.pg);
  if (e.target.closest('[data-voltar-tb]')) abrirBanco(dbAtual);
  if (ln) editarLinha(+ln.dataset.ln);
  if (lnd) { const l = tbDados.linhas[+lnd.dataset.lndel]; if (!confirm('Excluir este registro?')) return;
    try { toast((await post('db_linha_excluir', { db: dbAtual, tabela: tbAtual, pk: Object.fromEntries(tbDados.pk.map(k => [k, l[k]])) })).msg); abrirTabela(tbAtual, tbPagina); } catch (x) { toast(x.message, 'err'); } }
  if (tbd) { const t = tbd.dataset.tbdel; const c = prompt(`Excluir a tabela "${t}" e todos os registros? Digite o nome para confirmar:`); if (c !== t) return;
    try { toast((await post('db_tabela_excluir', { db: dbAtual, tabela: t, confirmar: c })).msg); abrirBanco(dbAtual); } catch (x) { toast(x.message, 'err'); } }
  if (e.target.closest('#db-novo')) { const n = prompt('Nome do novo banco (letras minúsculas, números e _):'); if (!n) return;
    try { await post('bancos', { nome: n.trim() }); toast('banco criado'); dbAtual = n.trim(); carregarBancos(); } catch (x) { toast(x.message, 'err'); } }
});

// ================= SEGURANÇA (extras) =================
async function carregarSegurancaExtra() {
  if (st.papel !== 'admin') return;
  try {
    const j = await api('ips');
    $('#meu-ip').textContent = j.meu_ip;
    $('#lista-ipsb').innerHTML = j.ips.map(x => `<li><div><b class="mono">${esc(x.ip)}</b><small class="c-muted">${esc(x.motivo || 'sem motivo')} · por ${esc(x.por)} · ${tempo(x.criado)}</small></div>
      <button class="btn btn-sm" data-ipdesb="${esc(x.ip)}">liberar</button></li>`).join('') || '<li class="c-muted">nenhum IP bloqueado manualmente</li>';
    const p = await api('politica');
    $('#pol-min').value = p.min; $('#pol-lista').value = p.proibidas.join('\n');
    $('#pol-aviso').innerHTML = p.usuarios_com_senha_proibida.length ? `⚠ usam senha proibida: <b>${p.usuarios_com_senha_proibida.map(esc).join(', ')}</b> — peça para trocarem.` : '';
  } catch {}
}
const _carregarSegurancaOrig = carregarSeguranca;
carregarSeguranca = async function () { await _carregarSegurancaOrig(); carregarSegurancaExtra(); marcarBloqueaveis(); };
function marcarBloqueaveis() { // botão "bloquear" ao lado das falhas de login do histórico
  $$('#lista-acessos li.falha').forEach(li => { if (li.querySelector('[data-ipblq]')) return; const ip = (li.querySelector('.d')?.textContent || '').split(' · ')[0];
    if (ip) li.insertAdjacentHTML('beforeend', `<button class="btn btn-sm btn-danger" data-ipblq="${esc(ip)}" style="margin-left:auto">bloquear IP</button>`); });
}
async function bloquearIp(ip, motivo) {
  try { toast((await post('ip_bloquear', { ip, motivo })).msg); carregarSeguranca(); } catch (x) { toast(x.message, 'err'); }
}
document.addEventListener('click', async e => {
  const d = e.target.closest('[data-ipdesb]'), b = e.target.closest('[data-ipblq]');
  if (d) { try { toast((await post('ip_desbloquear', { ip: d.dataset.ipdesb })).msg); carregarSeguranca(); } catch (x) { toast(x.message, 'err'); } }
  if (b && confirm(`Bloquear o IP ${b.dataset.ipblq}? Ele não vai conseguir nem abrir o painel.`)) bloquearIp(b.dataset.ipblq, 'falhas de login');
  if (e.target.closest('#btn-sair-todas') && confirm('Encerrar todas as outras sessões (de todos os usuários)? Só a sua continua.')) {
    try { toast((await post('sessoes_encerrar_todas', {})).msg); carregarSeguranca(); } catch (x) { toast(x.message, 'err'); } }
});
$('#f-ipb')?.addEventListener('submit', e => { e.preventDefault(); bloquearIp(e.target.ip.value.trim(), e.target.motivo.value.trim()); e.target.reset(); });
$('#f-pol')?.addEventListener('submit', async e => {
  e.preventDefault();
  try { await post('politica', { min: +$('#pol-min').value, proibidas: $('#pol-lista').value.split(/\n|,/).map(s => s.trim()).filter(Boolean) }); toast('política de senhas salva'); carregarSegurancaExtra(); }
  catch (x) { toast(x.message, 'err'); }
});
