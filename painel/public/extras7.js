// ---------- envio inteligente (docs/ENVIO-INTELIGENTE.md) ----------
// A pessoa solta o que tiver (pasta, arquivos, .zip, .jar); o navegador separa o que serve, manda em partes de 8 MB
// (3 arquivos ao mesmo tempo, cada parte tenta de novo até 3 vezes), o servidor analisa de verdade e publica.

const ENV_IGNORAR = ['node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', '__MACOSX', '.gradle', '.next', '.nuxt', '.cache', '.parcel-cache', '.turbo', '.angular'];
const ENV_PRONTAS = ['dist', 'build', 'out', '.output/public', '_site', 'www'];
const envFmt = b => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(2)} GB`;
const envIgnorado = c => c.split('/').some(p => ENV_IGNORAR.includes(p)) || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(c);

// ---- juntar os arquivos: input comum, input de pasta ou arrastar (inclusive pastas inteiras)
function envDeLista(files) { return [...files].map(f => ({ file: f, caminho: (f.webkitRelativePath || f.name).replace(/\\/g, '/') })); }
async function envDeArraste(dt) {
  const itens = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!itens.length) return envDeLista(dt.files || []);
  const r = [];
  const ler = (entrada, base) => new Promise(ok => {
    if (entrada.isFile) entrada.file(f => { r.push({ file: f, caminho: base + f.name }); ok(); }, () => ok());
    else if (entrada.isDirectory) {
      if (ENV_IGNORAR.includes(entrada.name)) return ok();   // nem lê node_modules (pode ter 100 mil arquivos)
      const leitor = entrada.createReader(), filhos = [];
      const lote = () => leitor.readEntries(async l => {
        if (l.length) { filhos.push(...l); lote(); }
        else { for (const f of filhos) await ler(f, base + entrada.name + '/'); ok(); }
      }, () => ok());
      lote();
    } else ok();
  });
  for (const e of itens) await ler(e, '');
  return r;
}

// ---- análise rápida pelos nomes: decide o que vale a pena enviar (o servidor confere depois)
function envPreAnalise(lista) {
  const uteis = lista.filter(x => !envIgnorado(x.caminho));
  const ignorados = lista.length - uteis.length;
  const total = l => l.reduce((s, x) => s + x.file.size, 0);
  // tira a pasta de fora (ex.: "meu-projeto/") para comparar caminhos
  const pre = (() => { const p = uteis.map(x => x.caminho.split('/')); if (!p.length || p.some(x => x.length < 2)) return ''; const a = p[0][0]; return p.every(x => x[0] === a) ? a + '/' : ''; })();
  const rel = x => x.caminho.slice(pre.length);
  const tem = n => uteis.some(x => rel(x) === n);
  // 1. projeto Java com o .jar pronto: manda só o(s) .jar
  const jars = uteis.filter(x => /\.(jar|war)$/i.test(x.caminho) && !/(-plain|-sources|-javadoc|-tests)\.(jar|war)$|(^|\/)original-/i.test(x.caminho)
    && (/^[^/]+$/.test(rel(x)) || /^(target|build\/libs)\/[^/]+$/.test(rel(x))));
  if (jars.length && (tem('pom.xml') || tem('build.gradle') || tem('build.gradle.kts') || uteis.every(x => /\.(jar|war)$/i.test(x.caminho))))
    return { enviar: jars, rotulo: `App Java: ${jars.map(j => rel(j)).join(', ')}`, deixados: lista.length - jars.length, bytes: total(jars) };
  // 2. projeto Node com a pasta pronta: manda só ela (e o package.json, para o servidor reconhecer)
  if (tem('package.json')) for (const p of ENV_PRONTAS) {
    const dentro = uteis.filter(x => rel(x).startsWith(p + '/'));
    if (dentro.some(x => /(^|\/)index\.html?$/i.test(rel(x)))) {
      const env = [...dentro, ...uteis.filter(x => rel(x) === 'package.json')];
      return { enviar: env, rotulo: `Pasta pronta ${p}/ (${dentro.length} arquivos)`, deixados: lista.length - env.length, bytes: total(env) };
    }
  }
  const unico = uteis.length === 1 ? uteis[0].caminho.toLowerCase() : '';
  const rot = unico.endsWith('.zip') ? 'Arquivo .zip (o servidor abre e analisa)' : /\.(jar|war)$/.test(unico) ? 'Arquivo .jar' : tem('package.json') ? 'Projeto Node (código-fonte)' : tem('pom.xml') ? 'Projeto Java (Maven) — código-fonte' : (tem('build.gradle') || tem('build.gradle.kts')) ? 'Projeto Java (Gradle) — código-fonte' : (tem('index.html') || tem('index.php') || tem('index.htm')) ? `Site com página inicial (${uteis.length} arquivos)` : `${uteis.length} arquivo(s)`;
  return { enviar: uteis, rotulo: rot, deixados: ignorados, bytes: total(uteis) };
}

// ---- envio em partes
function envParte(id, i, pos, blob, onProg) {
  return new Promise((ok, falha) => {
    const fd = new FormData(); fd.append('id', id); fd.append('i', i); fd.append('pos', pos); fd.append('parte', blob, 'parte');
    const x = new XMLHttpRequest(); x.open('POST', 'api?a=envio_parte'); x.setRequestHeader('X-CSRF', st.csrf);
    x.upload.onprogress = e => onProg && onProg(e.loaded);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* resposta quebrada */ }
      x.status === 200 && j.ok ? ok(j) : falha(Object.assign(new Error(j.erro || `erro ${x.status}`), { fatal: x.status === 400 && !!j.erro && !/conexão/.test(j.erro) })); };
    x.onerror = () => falha(new Error('conexão caiu'));
    x.send(fd);
  });
}
async function envEnviar(lista, onProg, controle = {}) {
  const ini = await api('envio_iniciar', { method: 'POST', body: { arquivos: lista.map(x => ({ caminho: x.caminho, tamanho: x.file.size })) } });
  const id = ini.id, PARTE = ini.parte, total = lista.reduce((s, x) => s + x.file.size, 0) || 1;
  controle.id = id;
  let enviado = 0, prox = 0; const emCurso = new Map();
  const informa = () => onProg && onProg((enviado + [...emCurso.values()].reduce((a, b) => a + b, 0)) / total, enviado);
  const umArquivo = async i => {
    const f = lista[i].file;
    for (let pos = 0; pos < f.size || (pos === 0 && f.size === 0); pos += PARTE) {
      if (controle.cancelado) throw new Error('cancelado');
      const blob = f.slice(pos, Math.min(f.size, pos + PARTE));
      for (let tent = 1; ; tent++) {
        try { await envParte(id, i, pos, blob, b => { emCurso.set(i, b); informa(); }); break; }
        catch (e) { if (e.fatal || tent >= 3 || controle.cancelado) throw e; await new Promise(r => setTimeout(r, 1500 * tent)); }
      }
      emCurso.delete(i); enviado += blob.size; informa();
      if (f.size === 0) break;
    }
  };
  const trabalhador = async () => { while (prox < lista.length) await umArquivo(prox++); };
  await Promise.all([trabalhador(), trabalhador(), trabalhador()]);
  return id;
}

// ---- gaveta "Publicar"
const envSlug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
function gavetaPublicar(nome) {
  let lista = [], pre = null, controle = {}, analise = null;
  const sites = st.sites || [];
  gaveta('publicar no site', `
    <div class="env">
      <label class="drop" id="env-drop">
        <b>solte aqui a pasta do projeto ou os arquivos</b>
        <span>pasta inteira, .zip, .jar/.war, .html ou .php · sem limite de tamanho além do espaço do celular</span>
        <input type="file" id="env-arqs" multiple hidden>
      </label>
      <div class="acts-row env-esc">
        <label class="btn btn-sm">escolher pasta<input type="file" id="env-pasta" webkitdirectory multiple hidden></label>
        <label class="btn btn-sm">escolher arquivos<input type="file" id="env-arqs2" multiple hidden></label>
      </div>
      <div id="env-pre" hidden></div>
      <div class="field" id="env-destino">destino
        <div class="seg" id="env-modo"><button type="button" class="${sites.length ? 'on' : ''}" data-m="existe" ${sites.length ? '' : 'disabled'}>site que já existe</button><button type="button" class="${sites.length ? '' : 'on'}" data-m="novo">site novo</button></div>
        <select id="env-site" class="sel-site" ${sites.length ? '' : 'hidden'}>${sites.map(s => `<option value="${esc(s.nome)}" ${s.nome === nome ? 'selected' : ''}>${esc(s.nome)} · ${esc(s.tipo || '')}</option>`).join('')}</select>
        <input id="env-novo" placeholder="nome do site novo, ex.: minha-loja" spellcheck="false" autocapitalize="off" ${sites.length ? 'hidden' : ''}>
      </div>
      <button class="btn btn-primary" id="env-ir" disabled>enviar e analisar</button>
      <div id="env-prog" hidden><div class="prog"><i id="env-barra"></i></div><p class="hint" id="env-prog-t"></p><button class="btn btn-sm" id="env-cancelar">cancelar</button></div>
      <div id="env-res" hidden></div>
    </div>`);
  let modo = sites.length ? 'existe' : 'novo';
  $('#env-modo').onclick = e => { const b = e.target.closest('[data-m]'); if (!b || b.disabled) return; modo = b.dataset.m;
    $$('#env-modo button').forEach(x => x.classList.toggle('on', x === b)); $('#env-site').hidden = modo !== 'existe'; $('#env-novo').hidden = modo !== 'novo'; };

  const escolheu = l => {
    lista = l; if (!lista.length) return;
    pre = envPreAnalise(lista);
    if (!pre.enviar.length) { toast('nada para enviar: só havia pastas ignoradas (node_modules, .git…)', 'err'); return; }
    const pasta = lista[0].caminho.includes('/') ? lista[0].caminho.split('/')[0] : lista[0].caminho.replace(/\.[^.]+$/, '');
    if (!$('#env-novo').value) $('#env-novo').value = envSlug(pasta);
    $('#env-pre').hidden = false;
    $('#env-pre').innerHTML = `<div class="env-card"><b>${esc(pre.rotulo)}</b>
      <small>vou enviar ${pre.enviar.length} arquivo(s), ${envFmt(pre.bytes)}${pre.deixados ? ` · ficam de fora ${pre.deixados} (node_modules, .git, código que não vai para o site…)` : ''}</small></div>`;
    $('#env-ir').disabled = false;
  };
  $('#env-arqs').onchange = e => escolheu(envDeLista(e.target.files));
  $('#env-arqs2').onchange = e => escolheu(envDeLista(e.target.files));
  $('#env-pasta').onchange = e => escolheu(envDeLista(e.target.files));
  const drop = $('#env-drop');
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', async e => { $('#env-pre').hidden = false; $('#env-pre').innerHTML = '<p class="hint">lendo a pasta…</p>'; escolheu(await envDeArraste(e.dataTransfer)); });

  $('#env-cancelar').onclick = async () => { controle.cancelado = true; if (controle.id) api('envio_cancelar', { method: 'POST', body: { id: controle.id } }).catch(() => {}); };

  $('#env-ir').onclick = async () => {
    const destino = modo === 'novo' ? envSlug($('#env-novo').value) : $('#env-site').value;
    if (!destino) return toast('escolha o site de destino', 'err');
    if (modo === 'novo' && sites.some(s => s.nome === destino)) return toast('já existe um site com esse nome', 'err');
    $('#env-ir').disabled = true; $('#env-prog').hidden = false; $('#env-res').hidden = true; controle = {};
    const t0 = Date.now();
    try {
      const id = await envEnviar(pre.enviar, (f, bytes) => {
        $('#env-barra').style.transform = `scaleX(${f})`;
        const s = (Date.now() - t0) / 1000, vel = bytes / Math.max(s, 0.5);
        $('#env-prog-t').textContent = `enviando ${Math.round(f * 100)}% de ${envFmt(pre.bytes)}` + (s > 2 && f < 1 ? ` · ${envFmt(vel)}/s · falta ~${Math.ceil((pre.bytes - bytes) / Math.max(vel, 1))} s` : '');
      }, controle);
      $('#env-prog-t').textContent = 'analisando…';
      analise = (await api('envio_analisar', { method: 'POST', body: { id } })).analise;
      $('#env-prog').hidden = true;
      // arquivos enviados: o próximo passo é só publicar (esconde a escolha; "descartar" recomeça)
      ['#env-drop', '.env-esc', '#env-ir'].forEach(sel => { const el = $(sel); if (el) el.hidden = true; });
      $$('#env-destino button, #env-destino select, #env-destino input').forEach(el => { el.disabled = true; });
      envMostrarAnalise(id, analise, modo, destino);
    } catch (x) {
      $('#env-prog').hidden = true; $('#env-ir').disabled = false;
      toast(controle.cancelado ? 'envio cancelado' : x.message, controle.cancelado ? 'ok' : 'err');
    }
  };
}

function envMostrarAnalise(id, a, modo, destino) {
  const site = (st.sites || []).find(s => s.nome === destino);
  const virar = site && ((a.tipo === 'java') !== (site.tipo === 'java'));
  const php = /PHP|Laravel|Symfony/.test(a.rotulo);
  const res = $('#env-res'); res.hidden = false;
  res.innerHTML = `<div class="env-card ok">
      <b>${esc(a.rotulo)}</b>
      <small>${a.tipo === 'java' ? (a.jar ? `vai publicar ${esc(a.jar)}` : '') : `pasta publicada: ${esc(a.raiz || '(raiz do envio)')}${a.docroot ? ` · raiz pública ${esc(a.docroot)}/` : ''} · ${a.arquivos} arquivo(s), ${envFmt(a.bytes)}`}</small>
      ${a.candidatos && a.candidatos.length > 1 ? `<label class="field">${a.tipo === 'java' ? 'qual .jar' : 'qual pasta'}<select id="env-cand" class="sel-site">${a.candidatos.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>` : ''}
    </div>
    ${a.tipo === 'java' && a.banco?.tipo === 'mysql' ? `<div class="env-card"><b>Banco de dados</b>
      <small>O app usa MySQL/MariaDB${a.banco.banco_projeto ? ` (no projeto: ${esc(a.banco.banco_projeto)})` : ''}. Se o site ainda não tiver banco, o painel cria um só dele e entrega ao app: não usa o usuário e a senha do seu PC.</small>
      <label class="field">dados do banco novo<select id="env-banco" class="sel-site"><option value="">começar vazio${['update', 'create', 'create-drop'].includes(a.banco.ddl) ? ' (o app cria as tabelas sozinho)' : ''}</option></select></label>
      ${a.banco.ddl && !['update', 'create', 'create-drop'].includes(a.banco.ddl) ? '<small class="hint">Este app não cria as tabelas sozinho (ddl-auto=' + esc(a.banco.ddl) + '): copie os dados de um banco que já tenha as tabelas.</small>' : ''}</div>` : ''}
    ${(a.avisos || []).map(t => `<div class="env-aviso">${esc(t)}</div>`).join('')}
    ${a.montar ? `<div class="env-aviso">Precisa montar no celular (${esc(a.montar)}). Pode levar vários minutos e pesa no aparelho; o recomendado é mandar a pasta pronta (dist/ ou o .jar). Se a montagem falhar, o site continua como está.</div>` : ''}
    ${virar ? `<div class="env-aviso">O site <b>${esc(destino)}</b> hoje é ${site.tipo === 'java' ? 'um app Java' : 'um site web'} e vai virar ${a.tipo === 'java' ? 'um app Java' : 'um site web'}. O conteúdo atual fica guardado (dá para voltar).</div>` : ''}
    ${a.tipo !== 'java' && !a.montar && modo === 'existe' && site?.tipo !== 'java' ? `<label class="chk env-chk"><input type="checkbox" id="env-apagar" ${php ? '' : 'checked'}><span>apagar do site os arquivos que não vieram neste envio<small class="hint">${php ? 'desmarcado: sites PHP costumam guardar os arquivos que os visitantes enviam' : 'o site fica igual ao que foi enviado'}</small></span></label>` : ''}
    ${a.tipo === 'java' && !site ? `<div class="field">memória máxima do app<div class="chips" id="env-xmx">${['128m', '200m', '256m', '384m'].map(m => `<button type="button" class="chip ${m === '200m' ? 'on' : ''}" data-v="${m}">${m}</button>`).join('')}</div></div>` : ''}
    <div class="acts-row"><button class="btn btn-primary" id="env-pub" ${a.sem_saida ? 'disabled' : ''}>${a.montar ? 'montar e publicar' : 'publicar'} em ${esc(destino)}${modo === 'novo' ? ' (novo)' : ''}</button>
    <button class="btn btn-sm" id="env-desc">descartar</button></div>
    <div id="env-fim"></div>`;
  let xmx = '200m';
  if ($('#env-banco')) api('bancos').then(r => {
    const sel = $('#env-banco'); if (!sel) return;
    (r.bancos || []).filter(b => !['mysql', 'information_schema', 'performance_schema', 'sys'].includes(b.nome)).forEach(b => {
      const o = document.createElement('option'); o.value = b.nome; o.textContent = `copiar os dados de ${b.nome} (${b.tabelas} tabelas)`; sel.append(o);
    });
    // app que não cria as tabelas: já sugere copiar do banco com o mesmo nome do projeto
    if (a.banco.ddl && !['update', 'create', 'create-drop'].includes(a.banco.ddl) && [...sel.options].some(o => o.value === a.banco.banco_projeto)) sel.value = a.banco.banco_projeto;
  }).catch(() => {});
  $('#env-xmx')?.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; xmx = b.dataset.v; $$('#env-xmx .chip').forEach(c => c.classList.toggle('on', c === b)); });
  $('#env-desc').onclick = () => { api('envio_cancelar', { method: 'POST', body: { id } }).catch(() => {}); gavetaPublicar(destino); };
  $('#env-pub').onclick = async () => {
    const b = $('#env-pub'); b.disabled = true; b.textContent = a.montar ? 'começando…' : 'publicando…';
    const corpo = { id, xmx };
    if (modo === 'novo') corpo.novo_site = destino; else corpo.site = destino;
    const cand = $('#env-cand')?.value; if (cand) corpo[a.tipo === 'java' ? 'jar' : 'raiz'] = cand;
    if ($('#env-apagar')) corpo.apagar_resto = $('#env-apagar').checked;
    if ($('#env-banco')?.value) corpo.copiar_banco = $('#env-banco').value;
    try {
      const r = await api('envio_publicar', { method: 'POST', body: corpo });
      if (r.montando) return envAcompanhar(id, r.site);
      envPronto(r.site, r.msg);
    } catch (x) { toast(x.message, 'err'); b.disabled = false; b.textContent = 'tentar de novo'; }
  };
}

function envAcompanhar(id, site) {
  const fim = $('#env-fim');
  fim.innerHTML = `<p class="hint" id="env-mt">montando no celular…</p><pre class="code log env-log" id="env-log"></pre>`;
  const t = setInterval(async () => {
    if (!document.body.contains(fim)) return clearInterval(t);
    try {
      const r = await api('envio_estado', { query: `&id=${id}` });
      $('#env-log').textContent = r.log || '…'; $('#env-log').scrollTop = 1e9;
      const f = r.estado?.fase;
      if (f === 'publicado') { clearInterval(t); envPronto(site, r.estado.msg); }
      else if (f === 'erro') {
        clearInterval(t);
        $('#env-mt').innerHTML = `<b class="c-red">${esc(r.estado.msg)}</b> O site continua como estava. <button class="btn btn-sm" id="env-remontar">tentar de novo</button>`;
        $('#env-remontar').onclick = async () => {
          try { await api('envio_remontar', { method: 'POST', body: { id } }); envAcompanhar(id, site); } catch (x) { toast(x.message, 'err'); }
        };
      }
      else { const s = Math.round((Date.now() - Date.parse(r.estado?.inicio || Date.now())) / 1000);
        $('#env-mt').textContent = `montando no celular… ${Math.floor(s / 60)} min ${s % 60} s` + (r.estado?.limite ? ` (limite ${Math.round(r.estado.limite / 60)} min)` : ''); }
    } catch { /* tenta de novo no próximo ciclo */ }
  }, 2500);
}

function envPronto(site, msg) {
  toast(msg || 'publicado');
  $('#env-fim').innerHTML = `<div class="env-card ok"><b>${esc(msg || 'Publicado.')}</b>
    <div class="acts-row" style="margin-top:8px"><a class="btn btn-sm btn-primary" href="${urlSite(site)}" target="_blank" rel="noopener">abrir o site</a>
    <button class="btn btn-sm" id="env-voltar">voltar à versão anterior</button></div></div>`;
  $('#env-pub')?.remove();
  $('#env-voltar').onclick = async () => {
    if (!confirm(`Voltar ${site} para a versão anterior?`)) return;
    try { toast((await api('envio_voltar', { method: 'POST', body: { site } })).msg); carregarSites(); } catch (x) { toast(x.message, 'err'); }
  };
  carregarSites(); setTimeout(carregarSites, 30000);
}

// ---- o resto do painel passa a usar o envio novo
// "enviar arquivos" (página do site, Acoplar, paleta de comandos) abre a gaveta nova
gavetaEnviar = nome => gavetaPublicar(nome);
// .jar escolhido no "novo app Java": vai pelo envio em partes (sem limite de 64 MB)
enviarArquivo = async (nome, arq, onProg) => {
  const id = await envEnviar([{ file: arq, caminho: arq.name }], f => onProg && onProg(f));
  await api('envio_analisar', { method: 'POST', body: { id } });
  const r = await api('envio_publicar', { method: 'POST', body: { id, site: nome } });
  toast(r.msg); return r;
};
// gerenciador de arquivos: pastas inteiras, sem o limite de arquivos por envio; junta na pasta aberta (não abre .zip)
enviarVarios = async arqs => {
  const lista = arqs.length && arqs[0].file ? arqs : envDeLista(arqs);
  if (!lista.length) return;
  toast(`enviando ${lista.length} arquivo(s)…`);
  try {
    const id = await envEnviar(lista);
    await api('envio_analisar', { method: 'POST', body: { id, bruto: true } });
    const r = await api('envio_publicar', { method: 'POST', body: { id, site: sAtual.nome, modo: 'juntar', dir: dirAtual } });
    toast(r.msg); listarArquivos();
  } catch (x) { toast(x.message, 'err'); }
};
// arrastar uma pasta para o gerenciador de arquivos também entra inteira
document.addEventListener('drop', async e => {
  const d = e.target.closest && e.target.closest('#fm-drop'); if (!d || !e.dataTransfer?.items?.length) return;
  if (![...e.dataTransfer.items].some(i => i.webkitGetAsEntry?.()?.isDirectory)) return;   // só arquivos: o handler normal cuida
  e.preventDefault(); e.stopImmediatePropagation(); d.classList.remove('over');
  enviarVarios(await envDeArraste(e.dataTransfer));
}, true);
// texto do bloco de Acoplar
(() => { const t = document.querySelector('[data-acoplar="zip"]'); if (!t) return;
  t.querySelector('.t-ico').textContent = '⇪'; t.querySelector('b').textContent = 'Publicar pasta ou arquivo';
  t.querySelector('small').textContent = 'Solte a pasta do projeto, um .zip ou o .jar: o painel descobre o tipo e publica.'; })();

// aba "publicar" do site: botão de voltar à versão anterior, quando o servidor guardou uma
new MutationObserver(async () => {
  const alvo = document.getElementById('pub-versao'); if (!alvo || alvo.dataset.ok || !sAtual) return;
  alvo.dataset.ok = '1';
  try {
    const r = await api('envio_versoes', { query: `&site=${encodeURIComponent(sAtual.nome)}` });
    if (!r.anterior) return;
    const quando = r.anterior.quando ? new Date(r.anterior.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    alvo.innerHTML = `<button class="btn" id="pub-voltar">voltar à versão anterior</button> <small class="hint">publicada antes de ${esc(quando)}</small>`;
    document.getElementById('pub-voltar').onclick = async () => {
      if (!confirm(`Voltar ${sAtual.nome} para a versão anterior? A que está no ar fica guardada (dá para voltar de novo).`)) return;
      try { toast((await api('envio_voltar', { method: 'POST', body: { site: sAtual.nome } })).msg); carregarSites(); } catch (x) { toast(x.message, 'err'); }
    };
  } catch { /* sem permissão ou sem versão: não mostra nada */ }
}).observe(document.body, { childList: true, subtree: true });
