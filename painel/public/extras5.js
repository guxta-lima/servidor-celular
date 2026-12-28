// ================= ACESSO DE FORA: assistente (só rede local / rápido sem domínio / VPS própria / Cloudflare Tunnel) =================
// Explica cada caminho, gera os arquivos prontos da VPS (com a chave do celular e o domínio já preenchidos),
// guia o Cloudflare Tunnel e o domínio, e salva a escolha (o celular liga o túnel certo sozinho: "acesso aplicar").

let acessoInfo = null, acessoEscolha = null;

function blocoCodigo(titulo, texto) {
  return `<div class="cod"><div class="cod-h"><span>${esc(titulo)}</span><button type="button" class="btn btn-sm" data-ccopy="${esc(texto)}">copiar</button></div><pre class="code">${esc(texto)}</pre></div>`;
}
function passo(n, titulo, corpo) { return `<li class="passo"><span class="passo-n">${n}</span><div><b>${titulo}</b>${corpo}</div></li>`; }

const TXT_DOMINIO = `
  <details class="explica"><summary>📘 O que é domínio, subdomínio e DNS? (leia se for a primeira vez)</summary>
    <p><b>Domínio</b> é o nome do seu endereço na internet, como <code>meusite.com.br</code>. Você aluga por ano num <b>registrador</b>
      (ex.: Registro.br para <code>.com.br</code>, cerca de R$ 40/ano; ou Hostinger, GoDaddy, Namecheap…).</p>
    <p><b>Subdomínio</b> é um "pedaço" do domínio que você cria de graça: <code>painel.meusite.com.br</code>, <code>loja.meusite.com.br</code>.
      Use um subdomínio para o servidor do celular e deixe o domínio principal livre.</p>
    <p><b>DNS</b> é a "lista telefônica" que diz para onde cada nome aponta:</p>
    <ul><li><b>Registro A</b>: nome → um IP. É o que você usa no caminho <b>VPS</b> (<code>painel</code> → IP da VPS).</li>
        <li><b>Nameservers (servidores DNS)</b>: quem cuida da lista do domínio. No caminho <b>Cloudflare</b> você troca os nameservers no
          registrador pelos do Cloudflare, e daí em diante o próprio Cloudflare cria os registros sozinho.</li></ul>
    <p>Mudanças de DNS podem levar de alguns minutos a algumas horas para valer no mundo todo.</p>
  </details>`;

async function carregarAcesso() {
  const c = $('#acesso-corpo'); if (!c) return;
  c.innerHTML = '<p class="c-muted">carregando…</p>';
  try { acessoInfo = await api('acesso_info'); } catch (x) { c.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`; return; }
  const a = acessoInfo, admin = st.papel === 'admin';
  acessoEscolha = acessoEscolha || a.modo;
  const NOMEM = { local: 'só rede local', rapido: 'rápido, sem domínio', vps: 'VPS própria', cloudflare: 'Cloudflare Tunnel' };
  const est = a.estado;
  c.innerHTML = `
    <article class="card">
      <header class="card-h"><h2>acesso de fora</h2><span class="tag">${NOMEM[a.modo]}${a.modo !== 'local' ? (est.on ? ' · conectado' : ' · ' + esc(est.detalhe)) : ''}${est.cf ? ' + Cloudflare' + (est.cf.on ? ' · conectado' : ' · ' + esc(est.cf.detalhe)) : ''}</span></header>
      <p class="c-muted" style="margin-top:0">Escolha como as pessoas chegam no servidor quando não estão na mesma rede Wi-Fi do celular.
        ${a.dominio ? `Endereço atual: <b class="mono">https://${esc(a.dominio)}</b>` : ''}</p>
      <div class="modos">
        ${[['local', '🏠', 'Só rede local', 'Grátis, zero configuração. Só funciona para quem está no mesmo Wi-Fi do celular.', 'Para testar e para uso em casa.'],
           ['rapido', '⚡', 'Rápido, sem domínio', 'Grátis, sem conta e sem domínio. O Cloudflare sorteia um endereço, que muda quando o celular reinicia.', 'Para começar agora e mostrar para alguém.'],
           ['cloudflare', '☁️', 'Cloudflare Tunnel', 'Grátis (só o domínio é pago, ~R$ 40/ano). Rápido no Brasil, com proteção contra ataques. Precisa de um domínio seu com DNS no Cloudflare.', 'Recomendado para a maioria.'],
           ['vps', '🖥️', 'VPS própria', 'Você aluga um servidor (VPS, a partir de ~R$ 25/mês) que recebe o túnel do celular. Controle total; precisa de um domínio (só um registro A).', 'Para quem já tem VPS ou quer controle total.']]
          .map(([m, ic, t, d, q]) => `<button type="button" class="modo ${acessoEscolha === m ? 'on' : ''}" data-modo="${m}"><span class="modo-ic">${ic}</span><b>${t}</b><small>${d}</small><em>${q}</em>${a.modo === m ? '<span class="tag">atual</span>' : ''}</button>`).join('')}
      </div>
    </article>
    <article class="card" id="acesso-passos" style="margin-top:16px"></article>`;
  $$('#acesso-corpo .modo').forEach(b => b.onclick = () => { acessoEscolha = b.dataset.modo; carregarAcessoPassos(); $$('#acesso-corpo .modo').forEach(x => x.classList.toggle('on', x === b)); });
  carregarAcessoPassos();
  if (!admin) $$('#acesso-corpo form button').forEach(b => b.disabled = true);
}

function carregarAcessoPassos() {
  const el = $('#acesso-passos'), a = acessoInfo, m = acessoEscolha, dom = a.modo === 'rapido' && m !== 'rapido' ? '' : a.dominio || '';
  if (m === 'local') {
    el.innerHTML = `<header class="card-h"><h2>só rede local</h2></header>
      <p>O painel e os sites ficam acessíveis só para quem está no mesmo Wi-Fi do celular:</p>
      <ul class="kv"><li><span>painel</span><b class="mono sel">http://${esc(a.local.ip || 'IP-DO-CELULAR')}:${a.local.porta}</b></li></ul>
      <p class="c-muted">Nenhum túnel fica ligado (economiza bateria e dados). Dá para trocar de caminho a qualquer momento.</p>
      <form id="f-acesso"><button class="btn btn-primary">usar só rede local</button></form>`;
  }
  if (m === 'rapido') {
    el.innerHTML = `<header class="card-h"><h2>rápido, sem domínio</h2></header>
      ${a.modo === 'rapido' ? (dom && a.estado.on
        ? `<ul class="kv"><li><span>endereço de agora</span><a class="mono sel" href="https://${esc(dom)}/" target="_blank" rel="noopener">https://${esc(dom)}</a></li></ul>`
        : '<p class="c-muted">Esperando o Cloudflare dar o endereço (leva até 1 minuto). <button type="button" class="btn btn-sm" id="rapido-ver">ver de novo</button></p>') : ''}
      <p>Um clique e o servidor ganha um endereço <code>https://….trycloudflare.com</code>, que abre de qualquer lugar.</p>
      <ul><li>O endereço <b>muda</b> toda vez que o túnel ou o celular reinicia. O novo aparece aqui e chega pelos seus avisos (Telegram ou ntfy).</li>
        <li>O Cloudflare oferece isto para testes: <b>sem garantia de ficar no ar</b> e até 200 pedidos ao mesmo tempo.</li>
        <li>Quem tiver o endereço chega na tela de login do painel. Use uma senha forte e o login em duas etapas.</li></ul>
      <p class="c-muted">Para um endereço fixo, use o Cloudflare Tunnel com um domínio seu.</p>
      ${a.modo === 'rapido' && a.estado.ligado ? '' : '<form id="f-acesso"><button class="btn btn-primary">criar endereço</button></form>'}`;
    $('#rapido-ver')?.addEventListener('click', carregarAcesso);
  }
  if (m === 'cloudflare') {
    el.innerHTML = `<header class="card-h"><h2>Cloudflare Tunnel — passo a passo</h2></header>
      ${TXT_DOMINIO}
      <ol class="passos">
        ${passo(1, 'Tenha um domínio seu', `<p>Compre um domínio (ex.: no Registro.br) ou use um que já tem. Ele vai precisar ficar com o DNS no Cloudflare —
          se o domínio já é usado por outros sistemas (de uma empresa, por exemplo), prefira um domínio só seu para o servidor.</p>`)}
        ${passo(2, 'Crie a conta e coloque o domínio no Cloudflare', `<p>Em <b>dash.cloudflare.com</b>: crie a conta grátis → <b>Add a domain</b> (Adicionar domínio) → escolha o plano <b>Free</b>.
          O Cloudflare mostra <b>2 nameservers</b> (ex.: <code>ana.ns.cloudflare.com</code>). No site do registrador (Registro.br → seu domínio → <b>DNS</b> →
          "alterar servidores DNS"), troque pelos 2 do Cloudflare. Espere o Cloudflare mostrar o domínio como <b>Active</b> (minutos a algumas horas).</p>`)}
        ${passo(3, 'Crie o túnel e copie o token', `<p>No Cloudflare: <b>Zero Trust</b> → <b>Networks</b> → <b>Tunnels</b> → <b>Create a tunnel</b> → tipo <b>Cloudflared</b> → dê um nome
          (ex.: <code>celular</code>) → na tela <b>Install and run a connector</b> escolha qualquer sistema e copie o comando: o <b>token</b> é a parte longa que começa
          com <code>eyJ</code> (pode colar o comando inteiro abaixo, eu separo o token).</p>`)}
        ${passo(4, 'Diga ao Cloudflare para onde mandar o tráfego', `<p>Ainda no túnel, aba <b>Public Hostname</b> (Rotas) → <b>Add a public hostname</b>:</p>
          <ul class="kv"><li><span>Subdomain</span><b class="mono">painel</b></li><li><span>Domain</span><b class="mono">seu domínio</b></li>
            <li><span>Service</span><b class="mono">HTTP</b> · <b class="mono">localhost:${a.local.porta}</b></li></ul>
          <p class="c-muted">Os sites aparecem em <code>painel.seudominio/palavra</code>. Para que <b>cada site tenha o próprio endereço</b> (<code>nome.seudominio</code>,
            que serve qualquer tipo de projeto, até os que usam caminhos como <code>/login</code>), use a chave de API do passo 6: o painel cria tudo sozinho.</p>`)}
        ${passo(5, 'Cole aqui e conecte', `<form id="f-acesso" class="grid" style="gap:10px;margin-top:6px">
            <label class="field">endereço do painel (o hostname do passo 4)<input name="dominio" value="${esc(a.cf.dominio || (a.modo === 'cloudflare' ? dom : ''))}" placeholder="painel.seudominio.com.br" required spellcheck="false"></label>
            ${a.vps.host ? `<label class="toggle"><input type="checkbox" name="junto" ${a.cf.junto || a.modo === 'vps' ? 'checked' : ''}><i></i>manter a VPS ligada também (os dois juntos)</label>
              <small class="c-muted">O endereço principal${dom ? ` (<b class="mono">${esc(dom)}</b>)` : ''} e o SSH de fora continuam pela VPS; o Cloudflare vira um segundo caminho.</small>` : ''}
            <label class="field">token do túnel ${a.cf.tem_token ? '<span class="c-ok">(já salvo — deixe vazio para manter)</span>' : ''}<textarea name="cf_token" rows="3" placeholder="eyJhIjoi… (ou o comando inteiro do Cloudflare)" spellcheck="false"></textarea></label>
            <div class="acts-row"><button class="btn btn-primary">salvar e conectar</button><button type="button" class="btn" id="acesso-testar">testar</button></div>
            <div class="hint" id="acesso-res"></div></form>`)}
        ${passo(6, 'Endereço próprio para cada site (recomendado)', `<div id="cf-chave"><p class="c-muted">carregando…</p></div>`)}
      </ol>
      <p class="c-muted">O celular conecta sozinho ao servidor do Cloudflare mais próximo — sem VPS, sem abrir porta no roteador. Versão do cloudflared no celular: ${esc(a.cf.versao || 'será instalada')}.</p>`;
  }
  if (m === 'vps') {
    const D = dom || 'painel.seudominio.com.br', cam = a.vps.caminho_ws, chave = a.vps.chave_publica || 'ssh-ed25519 …(a chave aparece aqui)…';
    const nomeCel = String(st.status?.nome || 'celular').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'celular';
    const compose = `# /srv/proxy/compose.yml — HTTPS (Caddy) + túnel reserva pela 443
services:
  caddy:
    image: caddy:2.10-alpine
    container_name: caddy
    restart: unless-stopped
    ports: ["80:80", "443:443", "443:443/udp"]
    volumes: ["./Caddyfile:/etc/caddy/Caddyfile", "caddy_data:/data", "caddy_config:/config"]
    networks: [edge]
  tunel-ws:
    image: alpine:3.20
    container_name: tunel-ws
    restart: unless-stopped
    command: sh -c "apk add --no-cache websocat && exec websocat --binary -E ws-l:0.0.0.0:8080 tcp:tunel-hub:2222"
    networks: [edge]
volumes: { caddy_data: {}, caddy_config: {} }
networks: { edge: { external: true } }`;
    const cmds = `# na VPS (Ubuntu), como root:
curl -fsSL https://get.docker.com | sh
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw allow 2222/tcp && ufw --force enable
docker network create edge
# 1) hub de túneis: UM container para todos os seus celulares
mkdir -p /srv/tunel-hub && cd /srv/tunel-hub
B=https://raw.githubusercontent.com/${a.vps.repo || 'guxta-lima/servidor-celular'}/main/vps/tunel-hub
curl -fsSLO $B/compose.yml && curl -fsSLO $B/tunel-hub && chmod +x tunel-hub && ln -sf $PWD/tunel-hub /usr/local/bin/tunel-hub
printf 'WS_CAMINHO=${cam}\\nCADDYFILE=/srv/proxy/Caddyfile\\nCADDY_CONTAINER=caddy\\n' > hub.env
docker compose up -d && sleep 20     # o container termina de instalar o módulo de túnel
# 2) HTTPS (Caddy) + rota reserva
mkdir -p /srv/proxy && cd /srv/proxy && touch Caddyfile
nano compose.yml            # cole o arquivo 1
docker compose up -d
# 3) cadastra ESTE celular: chave travada na faixa dele + HTTPS do domínio (mostra a faixa no fim)
tunel-hub adicionar ${nomeCel} ${D} "${chave}"`;
    el.innerHTML = `<header class="card-h"><h2>VPS própria — passo a passo</h2></header>
      ${TXT_DOMINIO}
      <ol class="passos">
        ${passo(1, 'Contrate uma VPS', `<p>Qualquer provedor serve (Hostinger, Contabo, Oracle Cloud…). Escolha <b>Ubuntu 24.04</b> e um datacenter <b>perto de quem vai
          acessar</b> (ex.: São Paulo) — cada clique vai até a VPS e volta. O plano mais simples (1 vCPU, 1–4 GB) sobra. Anote o <b>IP</b>.</p>`)}
        ${passo(2, 'Aponte o domínio para a VPS', `<p>No DNS do seu domínio (no registrador ou onde o DNS estiver), crie um <b>registro A</b>:</p>
          <ul class="kv"><li><span>nome</span><b class="mono">painel</b> <small class="c-muted">(vira painel.seudominio)</small></li><li><span>valor</span><b class="mono">IP da VPS</b></li></ul>`)}
        ${passo(3, 'Prepare a VPS (copie e cole)', `<p class="c-muted">Os arquivos já vêm com a chave deste celular e o seu domínio. Entre na VPS por SSH e:</p>
          ${blocoCodigo('comandos', cmds)}${blocoCodigo('arquivo 1 — compose.yml', compose)}
          <p class="c-muted"><b>Já tem o hub nessa VPS</b> (outro celular seu)? Pule para o fim: só <code>tunel-hub adicionar …</code>.
            Ver quem está conectado: <code>tunel-hub listar</code>. Detalhes em docs/VPS.md.</p>`)}
        ${passo(4, 'Conecte o celular', `<form id="f-acesso" class="grid" style="gap:10px;margin-top:6px">
            <label class="field">endereço do painel<input name="dominio" value="${esc(dom)}" placeholder="painel.seudominio.com.br" required spellcheck="false"></label>
            <div class="form-inline"><label class="field" style="flex:1">IP da VPS<input name="host" value="${esc(a.vps.host)}" placeholder="203.0.113.10" required spellcheck="false"></label>
              <label class="field" style="width:110px">porta<input name="porta" type="number" value="${esc(a.vps.porta)}"></label></div>
            <label class="field">faixa no hub <small class="c-muted">(o número que o <code>tunel-hub adicionar</code> mostrou: 10000, 11000…)</small>
              <input name="base" type="number" min="0" step="1000" value="${esc(a.vps.base || '10000')}"></label>
            <label class="toggle"><input type="checkbox" name="reserva" checked><i></i>rota reserva pela 443 (para redes que bloqueiam a 2222)</label>
            <input type="hidden" name="caminho_ws" value="${esc(cam)}">
            <div class="acts-row"><button class="btn btn-primary">salvar e conectar</button><button type="button" class="btn" id="acesso-testar">testar</button></div>
            <div class="hint" id="acesso-res"></div></form>`)}
      </ol>`;
  }
  if (m === 'cloudflare') cfChaveTela();
  const f = $('#f-acesso');
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const d = { modo: m }; new FormData(f).forEach((v, k) => d[k] = v); d.reserva = !!f.reserva?.checked; d.junto = !!f.junto?.checked;
    if (a.modo !== m && !d.junto && location.hostname !== '127.0.0.1' && !/^(192\.168|10\.)/.test(location.hostname) &&
        !confirm('Você está acessando de fora. Trocar o caminho pode derrubar esta conexão por alguns instantes (se o novo caminho não funcionar, entre pela rede local para corrigir). Continuar?')) return;
    try { const r = await post('acesso_salvar', d); toast(r.msg); setTimeout(carregarAcesso, 6000); } catch (x) { toast(x.message, 'err'); }
  };
  $('#acesso-testar')?.addEventListener('click', async () => {
    const d = { modo: m }; new FormData(f).forEach((v, k) => d[k] = v);
    $('#acesso-res').textContent = 'testando…';
    try { const r = await post('acesso_testar', d);
      $('#acesso-res').innerHTML = [r.dns, r.vps, `túnel agora: ${r.estado.modo} · ${r.estado.on ? 'conectado ✔' : esc(r.estado.detalhe)}`].filter(Boolean).map(esc).join('<br>');
    } catch (x) { $('#acesso-res').textContent = x.message; }
  });
}

// Passo 6 do Cloudflare: a chave de API deixa o painel criar sozinho o endereço (NOME.dominio) de cada site que você publica.
async function cfChaveTela() {
  const el = $('#cf-chave'); if (!el) return;
  let c; try { c = await api('cf_estado'); } catch (x) { el.innerHTML = `<p class="hint">⚠ ${esc(x.message)}</p>`; return; }
  if (!c.tunel) { el.innerHTML = '<p class="c-muted">Conecte o túnel (passo 5) e volte aqui.</p>'; return; }
  const sites = Object.entries(c.hosts || {});
  if (c.tem_chave) {
    el.innerHTML = `<p class="c-ok">✔ Chave configurada${c.zona ? ` para <b>${esc(c.zona)}</b>` : ''}: cada site publicado ganha o endereço <b class="mono">nome.${esc(c.zona || 'seudominio')}</b> sozinho.</p>
      ${sites.length ? `<ul class="kv">${sites.map(([n, h]) => `<li><span>${esc(n)}</span><a class="mono" href="https://${esc(h)}/" target="_blank" rel="noopener">${esc(h)}</a></li>`).join('')}</ul>` : ''}
      ${pode('admin') ? '<div class="acts-row"><button class="btn btn-sm" id="cf-tirar">remover a chave</button></div>' : ''}`;
    $('#cf-tirar')?.addEventListener('click', async () => {
      if (!confirm('Remover a chave? Os endereços já criados continuam funcionando; os próximos sites voltam a abrir só dentro do painel.')) return;
      try { toast((await post('cf_chave', { chave: '' })).msg); cfChaveTela(); } catch (x) { toast(x.message, 'err'); }
    });
    return;
  }
  el.innerHTML = `
    <p>Sem a chave, os sites abrem dentro do endereço do painel (<code>${esc(c.dominio || 'painel.seudominio')}/nome/</code>) e <b>apps que usam caminhos como <code>/login</code>
      ou <code>/api</code> (Spring, Next, React com rotas) dão 404</b>. Com a chave, cada site ganha o próprio endereço, e funciona qualquer tipo de projeto.</p>
    <ol class="c-muted" style="margin:8px 0 12px 18px">
      <li>No Cloudflare: <b>perfil</b> (canto superior direito) → <b>API Tokens</b> → <b>Create Token</b> → <b>Create Custom Token</b>.</li>
      <li>Permissões (duas linhas): <b>Account · Cloudflare Tunnel · Edit</b> e <b>Zone · DNS · Edit</b>.</li>
      <li>Zone Resources: <b>Include · Specific zone · ${esc(c.dominio ? c.dominio.split('.').slice(1).join('.') : 'seu domínio')}</b>. Crie e copie a chave (ela só aparece uma vez).</li>
    </ol>
    <form id="f-cf" class="grid" style="gap:10px">
      <label class="field">chave da API do Cloudflare<input name="chave" type="password" autocomplete="off" spellcheck="false" placeholder="cole a chave aqui" required></label>
      <div class="acts-row"><button class="btn btn-primary">salvar chave</button></div><div class="hint" id="cf-res"></div>
    </form>`;
  $('#f-cf').onsubmit = async e => {
    e.preventDefault(); const b = $('button', e.target); b.disabled = true; $('#cf-res').textContent = 'conferindo a chave…';
    try { const r = await post('cf_chave', { chave: e.target.chave.value.trim() }); toast(r.msg); cfChaveTela(); }
    catch (x) { $('#cf-res').textContent = '⚠ ' + x.message; b.disabled = false; }
  };
}

// entra no menu como "Acesso"
(function () {
  NOMES.acesso = 'acesso';
  const _ir = irPara;
  irPara = function (v) { _ir(v); if (v === 'acesso') carregarAcesso(); };
  // se o painel já abriu antes deste arquivo carregar (link direto para #acesso), vai para a aba certa
  if (location.hash === '#acesso' && !$('#app').hidden) irPara('acesso');
})();
