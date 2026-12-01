'use strict';
// a5 · painel — extras: papéis, página do site (arquivos/editor, publicar, logs, config), usuários, segurança e senha.
const PAPEL_NOME = { admin: 'Administrador', dev: 'Desenvolvedor', leitura: 'Somente leitura' };
const tempo = iso => { if (!iso) return '–'; const s = (Date.now() - new Date(iso)) / 1000;
  return s < 60 ? 'agora' : s < 3600 ? `há ${s / 60 | 0} min` : s < 86400 ? `há ${s / 3600 | 0} h` : new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); };
const post = (a, body) => api(a, { method: 'POST', body });
const pode = (...p) => p.includes(st.papel);

// ---------- papel do usuário: esconde o que ele não pode usar ----------
function aplicarPapel() {
  $('#user-nome').textContent = st.user || '–';
  $('#user-papel').textContent = PAPEL_NOME[st.papel] || '';
  $$('[data-papel]').forEach(el => { el.hidden = !el.dataset.papel.split(' ').includes(st.papel); });
  if (!$('#tabbar').dataset.papel) { $('#tabbar').innerHTML = $('#nav').innerHTML; $('#tabbar').dataset.papel = 1; }
  $$('#tabbar [data-papel]').forEach(el => { el.hidden = !el.dataset.papel.split(' ').includes(st.papel); });
  $('#aviso-senha').hidden = !st.senhaFraca;
}
$('#btn-user').onclick = e => { e.stopPropagation(); $('#menu-user').hidden = !$('#menu-user').hidden; };
document.addEventListener('click', e => { if (!e.target.closest('#menu-user')) $('#menu-user').hidden = true; });
$('#m-senha').onclick = gavetaSenha; $('#aviso-senha-btn').onclick = gavetaSenha;
$('#m-sessoes').onclick = () => { location.hash = 'seguranca'; };
$('#m-sair').onclick = () => $('#btn-logout').click();

function gavetaSenha() {
  $('#menu-user').hidden = true;
  gaveta('trocar minha senha', `
    <form id="f-senha" class="grid" style="gap:14px">
      <label class="field">senha atual<input name="atual" type="password" autocomplete="current-password" required></label>
      <label class="field">nova senha<input name="nova" type="password" autocomplete="new-password" minlength="4" required></label>
      <div class="forca"><i id="forca-b"></i></div><small class="hint" id="forca-t">mínimo 4 caracteres</small>
      <label class="field">repita a nova senha<input name="nova2" type="password" autocomplete="new-password" required></label>
      <p class="hint">Ao trocar, as suas outras sessões abertas (outros navegadores/celulares) são encerradas.</p>
      <button class="btn btn-primary">salvar nova senha</button>
    </form>`);
  const f = $('#f-senha');
  f.nova.oninput = () => { const v = f.nova.value; let p = 0;
    if (v.length >= 8) p++; if (v.length >= 12) p++; if (/[A-Z]/.test(v) && /[a-z]/.test(v)) p++; if (/\d/.test(v)) p++; if (/[^A-Za-z0-9]/.test(v)) p++;
    const r = [['muito fraca', '#f85149'], ['fraca', '#f0883e'], ['razoável', '#d29922'], ['boa', '#3fb950'], ['forte', '#3fb950'], ['muito forte', '#39c5cf']][p];
    $('#forca-b').style.cssText = `transform:scaleX(${(p + 1) / 6});background:${r[1]}`; $('#forca-t').textContent = `força: ${r[0]}`; };
  f.onsubmit = async e => {
    e.preventDefault();
    if (f.nova.value !== f.nova2.value) return toast('as senhas novas não conferem', 'err');
    try { const r = await post('senha', { atual: f.atual.value, nova: f.nova.value }); toast(r.msg); st.senhaFraca = false; aplicarPapel(); fechar(); }
    catch (x) { toast(x.message, 'err'); }
  };
}

// ---------- página do site ----------
let sAtual = null, dirAtual = '', abaAtual = 'visao';
function abrirSite(nome, aba = 'visao') {
  sAtual = st.sites.find(s => s.nome === nome); if (!sAtual) return;
  const j = sAtual.java;
  const abas = [['visao', 'visão geral'], ['arquivos', 'arquivos'], ['publicar', 'publicar'], ...(j ? [['logs', 'logs']] : []), ['config', 'configurações']];
  gaveta(nome, `
    <div class="site-head"><span class="tag ${j ? 'tag-java' : ''}">${j ? 'java' : sAtual.php ? 'php' : 'estático'}</span><span class="tag">:${sAtual.porta}</span>
      <i class="dot ${sAtual.online ? 'on' : 'off'}"></i><span class="c-muted mono" style="font-size:12px">${sAtual.online ? 'no ar' : 'fora do ar'}</span></div>
    <div class="tabs abas" id="abas-site">${abas.map(([k, t]) => `<button data-aba="${k}" class="${k === aba ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div id="aba-corpo"></div>`, true);
  $('#abas-site').onclick = e => { const b = e.target.closest('[data-aba]'); if (b) mostrarAba(b.dataset.aba); };
  mostrarAba(aba);
}
function mostrarAba(aba) {
  abaAtual = aba; clearInterval(st.timers.jlog);
  $$('#abas-site button').forEach(b => b.classList.toggle('on', b.dataset.aba === aba));
  const c = $('#aba-corpo'), s = sAtual;
  if (aba === 'visao') {
    const privado = `${urlExterna()}/s/${s.nome}/`, local = `http://${st.status?.ip || location.hostname}:${s.porta}/`;
    c.innerHTML = `
      <div class="grid two-sm">
        <a class="link-card" href="${esc(s.publico || urlSite(s.nome))}" target="_blank" rel="noopener"><b>abrir site ↗</b><small>${s.publico ? 'endereço público' : 'pelo painel (com login)'}</small></a>
        <button class="link-card" data-ver="${s.nome}"><b>visualizar aqui</b><small>desktop · tablet · celular</small></button>
      </div>
      <ul class="kv">
        <li><span>para enviar às pessoas</span><b class="mono">${s.publico ? `<span class="sel">${esc(s.publico)}</span> <button class="btn btn-sm" data-ccopy="${esc(s.publico)}">copiar</button>`
          : `<button class="btn btn-sm btn-primary" data-abrir-aba="compartilhar">criar endereço público</button>`}</b></li>
        <li><span>pelo painel (só com login)</span><b class="mono sel">${esc(privado)}</b></li>
        <li><span>rede de casa</span><b class="mono sel">${esc(local)}</b></li>
        <li><span>tamanho</span><b>${fmtB(s.kb)} · ${s.arquivos} itens</b></li>
        ${s.criado ? `<li><span>criado</span><b>${tempo(s.criado)}</b></li>` : ''}
        ${s.repo ? `<li><span>repositório</span><b class="mono">${esc(s.repo.url.replace('https://', ''))} (${esc(s.repo.branch)})</b></li>
          <li><span>último deploy</span><b>${s.repo.ultimo ? `${s.repo.ultimo.ok ? '✔' : '✘'} ${tempo(s.repo.ultimo.t)} · ${esc(s.repo.ultimo.commit || s.repo.ultimo.msg)}` : '–'}</b></li>` : ''}
        ${s.java ? `<li><span>app java</span><b>${s.java.pronto ? `no ar · ${s.java.mb} MB` : s.java.rodando ? 'iniciando…' : 'parado'} · heap ${esc(s.java.xmx)}</b></li>` : ''}
      </ul>
      ${s.java && pode('admin', 'dev') ? `<div class="acts-row">${s.java.rodando
        ? `<button class="btn" data-java="${s.nome}" data-op="restart">⟳ reiniciar app</button><button class="btn btn-danger" data-java="${s.nome}" data-op="stop">■ parar</button>`
        : `<button class="btn btn-primary" data-java="${s.nome}" data-op="start" ${s.java.jar ? '' : 'disabled'}>▶ ligar app</button>`}</div>` : ''}`;
  }
  if (aba === 'arquivos') { dirAtual = ''; listarArquivos(); }
  if (aba === 'publicar') abaPublicar();
  if (aba === 'logs') { gavetaLogJavaEm(c, s.nome); }
  if (aba === 'config') {
    c.innerHTML = `
      ${s.java ? `<div class="field">memória do app (heap)<div class="chips" id="cfg-xmx">${['128m', '200m', '256m', '384m'].map(m => `<button class="chip ${s.java.xmx === m ? 'on' : ''}" data-xmx="${m}">${m}</button>`).join('')}</div><small class="hint">mudar reinicia o app</small></div>` : ''}
      <div class="zona-perigo"><b>zona de perigo</b><p class="c-muted">Excluir apaga arquivos, configuração, repositório e o deploy automático deste site.</p>
        <button class="btn btn-danger" data-excluir="${s.nome}" ${pode('admin', 'dev') ? '' : 'disabled'}>excluir site</button></div>`;
    $('#cfg-xmx')?.addEventListener('click', async e => { const b = e.target.closest('[data-xmx]'); if (!b) return;
      try { await post('java', { nome: s.nome, op: 'xmx', xmx: b.dataset.xmx }); toast(`heap ${b.dataset.xmx}: reiniciando`); $$('#cfg-xmx .chip').forEach(x => x.classList.toggle('on', x === b)); } catch (x) { toast(x.message, 'err'); } });
  }
}
function gavetaLogJavaEm(c, nome) {
  c.innerHTML = '<pre class="code log" id="jlog" style="height:60vh">carregando…</pre>';
  const ler = async () => { if (!$('#jlog')) return clearInterval(st.timers.jlog);
    try { const j = await api('logs', { query: '&q=java:' + nome }), el = $('#jlog'), fim = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      el.textContent = j.texto; if (fim) el.scrollTop = el.scrollHeight; } catch {} };
  ler(); st.timers.jlog = setInterval(ler, 3000);
}

// ---------- gerenciador de arquivos + editor ----------
const ICONE = n => /\.(html?|php)$/i.test(n) ? '‹›' : /\.(css|scss)$/i.test(n) ? '#' : /\.(m?js|ts|jsx|tsx|json)$/i.test(n) ? '{}' : /\.(png|jpe?g|gif|webp|svg|ico)$/i.test(n) ? '▣' : /\.(jar|war|zip)$/i.test(n) ? '⧉' : '·';
async function listarArquivos() {
  const c = $('#aba-corpo'), s = sAtual, w = pode('admin', 'dev');
  let j; try { j = await api('arq_listar', { query: `&nome=${s.nome}&dir=${encodeURIComponent(dirAtual)}` }); } catch (x) { c.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`; return; }
  const partes = dirAtual ? dirAtual.split('/') : [];
  c.innerHTML = `
    <div class="fm-bar">
      <div class="crumbs"><button data-ir="">${esc(s.nome)}</button>${partes.map((p, i) => ` / <button data-ir="${esc(partes.slice(0, i + 1).join('/'))}">${esc(p)}</button>`).join('')}</div>
      ${w ? `<div class="fm-acts"><button class="btn btn-sm" id="fm-novo">+ arquivo</button><button class="btn btn-sm" id="fm-pasta">+ pasta</button>
        <label class="btn btn-sm">⇪ enviar<input type="file" id="fm-up" multiple hidden></label>
        <label class="btn btn-sm" title="enviar uma pasta inteira">⇪ pasta<input type="file" id="fm-upd" webkitdirectory multiple hidden></label></div>` : ''}
    </div>
    <div class="fm-drop" id="fm-drop">
      <ul class="fm">${dirAtual ? `<li class="fm-i" data-ir="${esc(partes.slice(0, -1).join('/'))}"><span class="fm-ico">↰</span><span>..</span></li>` : ''}
      ${j.itens.map(i => { const rel = (dirAtual ? dirAtual + '/' : '') + i.nome; return `
        <li class="fm-i" ${i.dir ? `data-ir="${esc(rel)}"` : i.texto ? `data-editar="${esc(rel)}"` : ''}>
          <span class="fm-ico ${i.dir ? 'c-yellow' : 'c-cyan'}">${i.dir ? '▸' : ICONE(i.nome)}</span>
          <span class="fm-nome">${esc(i.nome)}</span><small class="c-muted">${i.dir ? 'pasta' : fmtB(i.kb)}</small><small class="c-muted fm-data">${tempo(i.mod)}</small>
          <span class="fm-a">${!i.dir ? `<a class="icon-btn" title="baixar" href="api?a=arq_baixar&nome=${s.nome}&caminho=${encodeURIComponent(rel)}">⤓</a>` : ''}
          ${w ? `<button class="icon-btn" title="renomear" data-ren="${esc(rel)}">✎</button><button class="icon-btn" title="excluir" data-del="${esc(rel)}">✕</button>` : ''}</span>
        </li>`; }).join('') || '<li class="c-muted fm-vazio">pasta vazia — envie arquivos ou crie um novo</li>'}
      </ul></div>`;
  c.querySelectorAll('[data-ir]').forEach(el => el.onclick = e => { if (e.target.closest('.fm-a')) return; dirAtual = el.dataset.ir; listarArquivos(); });
  c.querySelectorAll('[data-editar]').forEach(el => el.onclick = e => { if (e.target.closest('.fm-a')) return; abrirEditor(el.dataset.editar); });
  c.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (!confirm(`Excluir "${b.dataset.del}"?`)) return;
    try { await post('arq_excluir', { nome: s.nome, caminho: b.dataset.del }); toast('excluído'); listarArquivos(); } catch (x) { toast(x.message, 'err'); } });
  c.querySelectorAll('[data-ren]').forEach(b => b.onclick = async () => { const de = b.dataset.ren, novo = prompt('Novo nome:', de.split('/').pop()); if (!novo) return;
    try { await post('arq_renomear', { nome: s.nome, de, para: de.split('/').slice(0, -1).concat(novo).join('/') }); listarArquivos(); } catch (x) { toast(x.message, 'err'); } });
  if (!w) return;
  $('#fm-novo').onclick = () => { const n = prompt('Nome do arquivo (ex.: index.html, css/estilo.css):'); if (n) abrirEditor((dirAtual ? dirAtual + '/' : '') + n, true); };
  $('#fm-pasta').onclick = async () => { const n = prompt('Nome da pasta:'); if (!n) return;
    try { await post('arq_pasta', { nome: s.nome, caminho: (dirAtual ? dirAtual + '/' : '') + n }); listarArquivos(); } catch (x) { toast(x.message, 'err'); } };
  const subir = arqs => enviarVarios([...arqs]);
  $('#fm-up').onchange = e => subir(e.target.files); $('#fm-upd').onchange = e => subir(e.target.files);
  const d = $('#fm-drop');
  d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over');
  d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); subir(e.dataTransfer.files); };
}
async function enviarVarios(arqs) {
  if (!arqs.length) return;
  const fd = new FormData(); fd.append('nome', sAtual.nome); fd.append('dir', dirAtual);
  arqs.forEach(f => fd.append('arquivos[]', f, f.webkitRelativePath || f.name));
  toast(`enviando ${arqs.length} arquivo(s)…`);
  try { const r = await fetch('api?a=arq_enviar', { method: 'POST', body: fd, headers: { 'X-CSRF': st.csrf } }).then(r => r.json());
    if (!r.ok) throw new Error(r.erro); toast(r.msg); listarArquivos(); } catch (x) { toast(x.message, 'err'); }
}
async function abrirEditor(caminho, novo = false) {
  let conteudo = '';
  if (!novo) { try { conteudo = (await api('arq_ler', { query: `&nome=${sAtual.nome}&caminho=${encodeURIComponent(caminho)}` })).conteudo; } catch (x) { return toast(x.message, 'err'); } }
  const w = pode('admin', 'dev'), c = $('#aba-corpo');
  c.innerHTML = `
    <div class="fm-bar"><div class="crumbs mono">${esc(caminho)}<span id="ed-mod" class="c-yellow" hidden> ●</span></div>
      <div class="fm-acts"><button class="btn btn-sm" id="ed-voltar">← voltar</button>${w ? '<button class="btn btn-sm btn-primary" id="ed-salvar">salvar <kbd>Ctrl S</kbd></button>' : ''}</div></div>
    <div class="editor"><pre class="ed-linhas" id="ed-l" aria-hidden="true"></pre><textarea id="ed" spellcheck="false" ${w ? '' : 'readonly'}></textarea></div>`;
  const ed = $('#ed'), lin = $('#ed-l');
  ed.value = conteudo;
  const numeros = () => { const n = ed.value.split('\n').length; if (+lin.dataset.n !== n) { lin.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); lin.dataset.n = n; } };
  numeros(); ed.focus();
  ed.oninput = () => { numeros(); $('#ed-mod').hidden = false; };
  ed.onscroll = () => { lin.scrollTop = ed.scrollTop; };
  ed.onkeydown = e => {
    if (e.key === 'Tab') { e.preventDefault(); const s = ed.selectionStart; ed.setRangeText('  ', s, ed.selectionEnd, 'end'); ed.oninput(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); salvar(); }
  };
  const salvar = async () => { if (!w) return;
    try { const r = await post('arq_salvar', { nome: sAtual.nome, caminho, conteudo: ed.value }); toast(r.msg); $('#ed-mod').hidden = true; } catch (x) { toast(x.message, 'err'); } };
  $('#ed-salvar')?.addEventListener('click', salvar);
  $('#ed-voltar').onclick = () => { if (!$('#ed-mod').hidden && !confirm('Sair sem salvar?')) return; listarArquivos(); };
}

// ---------- publicar: todas as formas num lugar só ----------
async function abaPublicar() {
  const c = $('#aba-corpo'), s = sAtual, w = pode('admin', 'dev'), java = !!s.java;
  let info = {}; try { info = await api('deploy_info', { query: '&nome=' + s.nome }); } catch {}
  const d = info.deploy || {};
  c.innerHTML = `
    <section class="pub"><h4>⇪ publicar pasta ou arquivo</h4><p class="c-muted">Solte a <b>pasta do projeto</b>, um <b>.zip</b>, o <b>.jar</b> ou páginas soltas: o painel descobre o que é (a <code>dist/</code> do React/Vite, o <code>.jar</code> em <code>target/</code>, a <code>public/</code> do Laravel…) e publica. Sem limite de quantidade de arquivos.</p>
      <div class="acts-row"><button class="btn btn-primary" data-enviar="${s.nome}" ${w ? '' : 'disabled'}>publicar…</button><span id="pub-versao"></span></div></section>

    <section class="pub"><h4>⎇ do GitHub / GitLab</h4>
      ${java ? '' : `<div class="acts-row"><button class="btn btn-primary" data-gh-conta="${s.nome}" ${w ? '' : 'disabled'}>escolher da minha conta do GitHub</button></div>
      <p class="hint">Conecte a conta uma vez e escolha o repositório: cada push publica sozinho. Ou cole o link abaixo (GitHub/GitLab com token).</p>`}
      <p class="c-muted">Cola o link do repositório e o painel baixa e publica. ${java ? 'Para Java, informe o caminho do <b>.jar</b> dentro do repositório.' : 'Se o site final fica numa subpasta (ex.: <code>dist</code>, <code>public</code>), informe.'}</p>
      <form id="f-git" class="grid" style="gap:10px">
        <input name="url" placeholder="https://github.com/usuario/projeto" value="${esc(d.url || '')}" required spellcheck="false">
        <div class="form-inline"><input name="branch" placeholder="branch (main)" value="${esc(d.branch || '')}" spellcheck="false">
          <input name="pasta" placeholder="${java ? 'caminho/do/app.jar' : 'subpasta (opcional)'}" value="${esc(d.pasta || '')}" spellcheck="false"></div>
        <input name="token" type="password" placeholder="token (só para repositório privado)" autocomplete="off">
        <div class="acts-row"><button class="btn btn-primary" ${w ? '' : 'disabled'}>${d.url ? 'reimportar' : 'importar e publicar'}</button>
          ${d.url ? `<button type="button" class="btn" id="git-pull" ${w ? '' : 'disabled'}>⟳ atualizar agora</button>` : ''}</div>
      </form>
      ${d.url ? `<div class="auto ${d.webhook_url ? 'on' : ''}"><div><b>deploy automático</b><small class="c-muted">${d.webhook_url ? `ativo: cada push na branch <b>${esc(d.branch || 'main')}</b> publica sozinho` : 'publica sozinho a cada push no GitHub'}</small></div>
        <button class="btn btn-sm" id="hook-tg" ${w ? '' : 'disabled'}>${d.webhook_url ? 'desativar' : 'ativar'}</button></div>
        ${d.webhook_url ? (d.hook_id
          ? `<p class="hint">✔ <b>Webhook cadastrado no GitHub pelo painel</b>: cada push chega ao servidor na hora e publica sozinho.</p>
             <details><summary class="c-muted">link e segredo do webhook</summary><ul class="kv"><li><span>Payload URL</span><b class="mono sel">${esc(d.webhook_url)}</b></li><li><span>Secret</span><b class="mono sel">${esc(d.webhook_segredo || '')}</b></li></ul></details>`
          : `${d.hook_msg ? `<p class="hint">⚠ ${esc(d.hook_msg)}</p>` : ''}<ul class="kv"><li><span>Payload URL</span><b class="mono sel">${esc(d.webhook_url)}</b></li><li><span>Secret</span><b class="mono sel">${esc(d.webhook_segredo || '')}</b></li></ul>
          <p class="hint">No GitHub: repositório → <b>Settings → Webhooks → Add webhook</b>. Cole o link em <b>Payload URL</b> e o segredo em <b>Secret</b>, tipo <code>application/json</code>, evento <b>Just the push event</b>. (GitLab: o segredo vai em <b>Secret token</b>.)
          ${d.tem_token ? '' : '<br>Para o painel cadastrar sozinho: reimporte informando um token com a permissão <b>Webhooks: leitura e escrita</b> (e <b>Contents: leitura</b>).'}</p>`)
          + `<p class="hint">Se o celular estava sem internet na hora do push, o servidor confere o repositório a cada ~10 min e publica o que faltou.${d.conferido ? ` Última conferida: ${tempo(d.conferido.t)} (${esc(d.conferido.r)}).` : ''}</p>` : ''}
        ${(d.historico || []).length ? `<details><summary class="c-muted">histórico de deploys</summary><ul class="kv">${d.historico.map(h => `<li><span>${h.ok ? '✔' : '✘'} ${tempo(h.t)}</span><b>${esc(h.commit || h.msg)}</b></li>`).join('')}</ul></details>` : ''}` : ''}
    </section>

    <section class="pub"><h4>🔗 de um link</h4><p class="c-muted">Link direto de um ${java ? '.jar' : '.zip, .html ou .php'} (ex.: release do GitHub, Google Drive público, Dropbox).</p>
      <form id="f-url" class="form-inline"><input name="url" placeholder="https://…/site.zip" required spellcheck="false"><button class="btn" ${w ? '' : 'disabled'}>baixar e publicar</button></form></section>

    ${java ? '' : `<section class="pub"><h4>⎇ git push do seu PC</h4><pre class="code sel">git remote add celular a5:~/repos/${s.nome}.git\ngit push celular main</pre></section>`}

    <section class="pub"><h4>🗂 SFTP (FileZilla / WinSCP)</h4><p class="c-muted">Arraste arquivos direto para a pasta do site, só no Wi-Fi de casa.</p>
      <ul class="kv"><li><span>servidor</span><b class="mono sel">sftp://${info.sftp?.host}:${info.sftp?.porta}</b></li><li><span>usuário</span><b class="mono sel">${info.sftp?.usuario}</b></li>
        <li><span>chave</span><b class="mono">a chave SSH do seu PC (a mesma do ssh)</b></li><li><span>pasta</span><b class="mono sel">${esc(info.sftp?.pasta || '')}</b></li><li><span>fora de casa</span><b class="mono sel">${esc(info.sftp?.fora_de_casa || '')}</b></li></ul></section>`;
  const fg = $('#f-git');
  fg.onsubmit = async e => { e.preventDefault(); const b = $('button', fg); b.disabled = true; b.textContent = 'baixando… (pode levar 1 min)';
    try { const r = await post('git_importar', { nome: s.nome, url: fg.url.value.trim(), branch: fg.branch.value.trim(), pasta: fg.pasta.value.trim(), token: fg.token.value.trim() });
      toast(r.msg); await carregarSites(); sAtual = st.sites.find(x => x.nome === s.nome); abaPublicar(); }
    catch (x) { toast(x.message, 'err'); b.disabled = false; b.textContent = 'importar e publicar'; } };
  $('#git-pull')?.addEventListener('click', async e => { e.target.disabled = true; e.target.textContent = 'atualizando…';
    try { toast((await post('git_atualizar', { nome: s.nome })).msg); await carregarSites(); abaPublicar(); } catch (x) { toast(x.message, 'err'); e.target.disabled = false; } });
  $('#hook-tg')?.addEventListener('click', async () => {
    try { const r = await post('webhook_gerar', d.webhook_url ? { nome: s.nome, desativar: true } : { nome: s.nome });
      toast(d.webhook_url ? 'deploy automático desativado' : (r.github ? 'deploy automático ativado e cadastrado no GitHub' : 'deploy automático ativado: falta cadastrar o webhook no GitHub (veja abaixo)')); abaPublicar(); }
    catch (x) { toast(x.message, 'err'); } });
  $('#f-url').onsubmit = async e => { e.preventDefault(); const b = $('button', e.target); b.disabled = true; b.textContent = 'baixando…';
    try { toast((await post('url_importar', { nome: s.nome, url: e.target.url.value.trim() })).msg); e.target.reset(); carregarSites(); }
    catch (x) { toast(x.message, 'err'); } b.disabled = false; b.textContent = 'baixar e publicar'; };
}

// ---------- usuários (admin) ----------
async function carregarUsuarios() {
  try {
    const j = await api('usuarios');
    $('#lista-usuarios').innerHTML = j.usuarios.map(u => `<li>
      <div class="u-av">${esc(u.user.slice(0, 2).toUpperCase())}</div>
      <div class="u-info"><b>${esc(u.user)}${u.eu ? ' <span class="tag">você</span>' : ''}${u.ativo ? '' : ' <span class="tag tag-off">desativado</span>'}</b>
        <small class="c-muted">${PAPEL_NOME[u.papel]} · último acesso ${tempo(u.ultimo_login)}</small></div>
      <div class="acts-row"><button class="btn btn-sm" data-uedit="${esc(u.user)}">editar</button>${u.eu ? '' : `<button class="btn btn-sm btn-danger" data-udel="${esc(u.user)}">excluir</button>`}</div></li>`).join('');
    st.usuarios = j.usuarios;
  } catch (x) { $('#lista-usuarios').innerHTML = `<li class="c-muted">${esc(x.message)}</li>`; }
}
function gavetaUsuario(nome) {
  const u = st.usuarios?.find(x => x.user === nome);
  gaveta(u ? `editar ${u.user}` : 'novo usuário', `
    <form id="f-user" class="grid" style="gap:14px">
      <label class="field">usuário<input name="user" value="${esc(u?.user || '')}" ${u ? 'readonly' : ''} pattern="[a-z][a-z0-9._\\-]{1,23}" required spellcheck="false" autocapitalize="off"></label>
      <div class="field">papel<div class="papeis">${Object.entries(PAPEL_NOME).map(([k, v]) => `<label class="papel"><input type="radio" name="papel" value="${k}" ${(u?.papel || 'dev') === k ? 'checked' : ''}>
        <b>${v}</b><small>${{ admin: 'tudo: serviços, usuários, segurança', dev: 'sites, publicar, arquivos, bancos, logs', leitura: 'só vê painel, sites e logs' }[k]}</small></label>`).join('')}</div></div>
      <label class="field">${u ? 'nova senha (deixe em branco para manter)' : 'senha'}<input name="senha" type="password" autocomplete="new-password" ${u ? '' : 'required'} minlength="4"></label>
      ${u ? `<label class="toggle"><input type="checkbox" name="ativo" ${u.ativo ? 'checked' : ''}><i></i>usuário ativo (desativar encerra as sessões dele)</label>` : ''}
      <button class="btn btn-primary">${u ? 'salvar' : 'criar usuário'}</button>
    </form>`);
  $('#f-user').onsubmit = async e => { e.preventDefault(); const f = e.target;
    try { const r = await post('usuario_salvar', { user: f.user.value.trim(), papel: f.papel.value, senha: f.senha.value, ativo: f.ativo ? f.ativo.checked : true });
      toast(r.msg); fechar(); carregarUsuarios(); } catch (x) { toast(x.message, 'err'); } };
}
document.addEventListener('click', async e => {
  const pub = e.target.closest('[data-site-pub]');
  if (pub) { e.preventDefault(); return abrirSite(pub.dataset.sitePub, 'publicar'); }
  const ed = e.target.closest('[data-uedit]'), del = e.target.closest('[data-udel]'), site = e.target.closest('[data-site]');
  if (ed) gavetaUsuario(ed.dataset.uedit);
  if (del && confirm(`Excluir o usuário ${del.dataset.udel}?`)) { try { toast((await post('usuario_excluir', { user: del.dataset.udel })).msg); carregarUsuarios(); } catch (x) { toast(x.message, 'err'); } }
  if (site) { e.preventDefault(); abrirSite(site.dataset.site); }
  if (e.target.closest('#btn-novo-user')) gavetaUsuario(null);
});

// ---------- segurança: sessões, histórico e bloqueios ----------
async function carregarSeguranca() {
  try {
    const s = await api('sessoes');
    $('#lista-sessoes').innerHTML = s.sessoes.map(x => `<li><div><b>${esc(x.user)} · ${esc(x.navegador)}${x.atual ? ' <span class="tag">esta sessão</span>' : ''}</b>
      <small class="c-muted">${esc(x.ip)} · entrou ${tempo(x.inicio)} · ativo ${tempo(x.visto)}</small></div>
      ${x.atual ? '' : `<button class="btn btn-sm btn-danger" data-sess="${x.id}">encerrar</button>`}</li>`).join('') || '<li class="c-muted">nenhuma</li>';
  } catch {}
  if (st.papel !== 'admin') return;
  try {
    const a = await api('acessos');
    $('#lista-acessos').innerHTML = a.acessos.slice(0, 80).map(x => `<li class="${x.ok ? '' : 'falha'}"><span>${x.ok ? '✔' : '✘'}</span>
      <div><b>${esc(x.user || '?')}</b> <small class="c-muted">${esc(x.motivo || (x.ok ? 'login' : 'falha'))}</small><small class="c-muted d">${esc(x.ip)} · ${esc(x.navegador)} · ${tempo(x.t)}</small></div></li>`).join('') || '<li class="c-muted">sem registros</li>';
    const b = await api('bloqueios');
    $('#lista-bloqueios').innerHTML = b.ips.map(x => `<li><div><b class="mono">${esc(x.ip)}</b><small class="c-muted">${x.falhas} falha(s)${x.ate ? ' · bloqueado até ' + new Date(x.ate).toLocaleTimeString('pt-BR') : ''}</small></div>
      <button class="btn btn-sm" data-desb="${esc(x.ip)}">desbloquear</button></li>`).join('') || '<li class="c-muted">nenhum IP bloqueado ou com falhas</li>';
  } catch {}
}
document.addEventListener('click', async e => {
  const s = e.target.closest('[data-sess]'), d = e.target.closest('[data-desb]');
  if (s) { try { toast((await post('sessao_encerrar', { id: s.dataset.sess })).msg); carregarSeguranca(); } catch (x) { toast(x.message, 'err'); } }
  if (d) { try { toast((await post('bloqueio_limpar', { ip: d.dataset.desb })).msg); carregarSeguranca(); } catch (x) { toast(x.message, 'err'); } }
});

// ---------- acoplar: novos caminhos ----------
function acoplarNovo(tipo) {
  if (!st.sites.length && tipo !== 'editor') { toast('crie um site primeiro (estático ou PHP)', 'err'); return formNovo('html'); }
  if (tipo === 'editor') return formNovo('html');
  const nome = st.sites.find(x => !x.java)?.nome || st.sites[0].nome;
  gaveta(tipo === 'github' ? 'publicar do GitHub' : 'publicar de um link', `
    <label class="field">em qual site?<select id="ac-site" class="sel-site">${st.sites.map(s => `<option>${esc(s.nome)}</option>`).join('')}</select></label>
    <p class="hint">Ou crie um site novo primeiro em <b>Acoplar → Site estático / PHP / Java</b>.</p>
    <button class="btn btn-primary" id="ac-ir">continuar</button>`);
  $('#ac-site').value = nome;
  $('#ac-ir').onclick = () => abrirSite($('#ac-site').value, 'publicar');
}
