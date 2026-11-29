// ================= ACESSO DE FORA: assistente (só rede local / VPS própria / Cloudflare Tunnel) =================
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
  const NOMEM = { local: 'só rede local', vps: 'VPS própria', cloudflare: 'Cloudflare Tunnel' };
  const est = a.estado;
  c.innerHTML = `
    <article class="card">
      <header class="card-h"><h2>acesso de fora</h2><span class="tag">${NOMEM[a.modo]}${a.modo !== 'local' ? (est.on ? ' · conectado' : ' · ' + esc(est.detalhe)) : ''}</span></header>
      <p class="c-muted" style="margin-top:0">Escolha como as pessoas chegam no servidor quando não estão na mesma rede Wi-Fi do celular.
        ${a.dominio ? `Endereço atual: <b class="mono">https://${esc(a.dominio)}</b>` : ''}</p>
      <div class="modos">
        ${[['local', '🏠', 'Só rede local', 'Grátis, zero configuração. Só funciona para quem está no mesmo Wi-Fi do celular.', 'Para testar e para uso em casa.'],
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
  const el = $('#acesso-passos'), a = acessoInfo, m = acessoEscolha, dom = a.dominio || '';
  if (m === 'local') {
    el.innerHTML = `<header class="card-h"><h2>só rede local</h2></header>
      <p>O painel e os sites ficam acessíveis só para quem está no mesmo Wi-Fi do celular:</p>
      <ul class="kv"><li><span>painel</span><b class="mono sel">http://${esc(a.local.ip || 'IP-DO-CELULAR')}:${a.local.porta}</b></li></ul>
      <p class="c-muted">Nenhum túnel fica ligado (economiza bateria e dados). Dá para trocar de caminho a qualquer momento.</p>
      <form id="f-acesso"><button class="btn btn-primary">usar só rede local</button></form>`;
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
          <p class="c-muted">Os sites aparecem em <code>painel.seudominio/palavra</code> (endereço público de cada site). Se quiser um site num subdomínio próprio,
            adicione outro hostname apontando para <code>localhost:PORTA-DO-SITE</code> (ex.: 8081).</p>`)}
        ${passo(5, 'Cole aqui e conecte', `<form id="f-acesso" class="grid" style="gap:10px;margin-top:6px">
            <label class="field">endereço do painel (o hostname do passo 4)<input name="dominio" value="${esc(dom)}" placeholder="painel.seudominio.com.br" required spellcheck="false"></label>
            <label class="field">token do túnel ${a.cf.tem_token ? '<span class="c-ok">(já salvo — deixe vazio para manter)</span>' : ''}<textarea name="cf_token" rows="3" placeholder="eyJhIjoi… (ou o comando inteiro do Cloudflare)" spellcheck="false"></textarea></label>
            <div class="acts-row"><button class="btn btn-primary">salvar e conectar</button><button type="button" class="btn" id="acesso-testar">testar</button></div>
            <div class="hint" id="acesso-res"></div></form>`)}
      </ol>
      <p class="c-muted">O celular conecta sozinho ao servidor do Cloudflare mais próximo — sem VPS, sem abrir porta no roteador. Versão do cloudflared no celular: ${esc(a.cf.versao || 'será instalada')}.</p>`;
  }
  if (m === 'vps') {
    const D = dom || 'painel.seudominio.com.br', cam = a.vps.caminho_ws, chave = a.vps.chave_publica || 'ssh-ed25519 …(a chave aparece aqui)…';
    const compose = `# /srv/celular/compose.yml — túnel do celular + HTTPS (Caddy)
services:
  caddy:
    image: caddy:2.10-alpine
    restart: unless-stopped
    ports: ["80:80", "443:443", "443:443/udp"]
    volumes: ["./caddy:/etc/caddy", "caddy_data:/data", "caddy_config:/config"]
  tunel-a5:
    image: lscr.io/linuxserver/openssh-server:latest
    restart: unless-stopped
    environment:
      - PUID=1000
      - PGID=1000
      - TZ=America/Sao_Paulo
      - USER_NAME=tunel
      - PASSWORD_ACCESS=false
      - DOCKER_MODS=linuxserver/mods:openssh-server-ssh-tunnel
      - PUBLIC_KEY=${chave}
    ports: ["2222:2222"]
    volumes: ["tunel_config:/config"]
  tunel-ws:
    image: alpine:3.20
    restart: unless-stopped
    command: sh -c "apk add --no-cache websocat && exec websocat --binary -E ws-l:0.0.0.0:8080 tcp:tunel-a5:2222"
volumes: { caddy_data: {}, caddy_config: {}, tunel_config: {} }`;
    const caddy = `# /srv/celular/caddy/Caddyfile
${D} {
\theader {
\t\tStrict-Transport-Security "max-age=31536000"
\t\tX-Content-Type-Options "nosniff"
\t\t-Server
\t}
\trequest_body {
\t\tmax_size 66MB
\t}
\thandle /${cam} {
\t\treverse_proxy tunel-ws:8080
\t}
\thandle {
\t\treverse_proxy tunel-a5:8090
\t}
}`;
    const cmds = `# na VPS (Ubuntu), como root:
curl -fsSL https://get.docker.com | sh
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw allow 2222/tcp && ufw --force enable
mkdir -p /srv/celular/caddy && cd /srv/celular
nano compose.yml            # cole o arquivo 1
nano caddy/Caddyfile        # cole o arquivo 2
docker compose up -d
sleep 20   # o container do túnel termina de instalar o módulo
# trava a chave do celular: só pode publicar portas (sem terminal, sem acessar a rede interna da VPS)
docker compose exec -T tunel-a5 sh -c 'echo "restrict,port-forwarding,permitopen=\\"127.0.0.1:9\\",command=\\"/bin/false\\" ${chave}" > /config/.ssh/authorized_keys && chmod 600 /config/.ssh/authorized_keys && chown 1000:1000 /config/.ssh/authorized_keys'`;
    el.innerHTML = `<header class="card-h"><h2>VPS própria — passo a passo</h2></header>
      ${TXT_DOMINIO}
      <ol class="passos">
        ${passo(1, 'Contrate uma VPS', `<p>Qualquer provedor serve (Hostinger, Contabo, Oracle Cloud…). Escolha <b>Ubuntu 24.04</b> e um datacenter <b>perto de quem vai
          acessar</b> (ex.: São Paulo) — cada clique vai até a VPS e volta. O plano mais simples (1 vCPU, 1–4 GB) sobra. Anote o <b>IP</b>.</p>`)}
        ${passo(2, 'Aponte o domínio para a VPS', `<p>No DNS do seu domínio (no registrador ou onde o DNS estiver), crie um <b>registro A</b>:</p>
          <ul class="kv"><li><span>nome</span><b class="mono">painel</b> <small class="c-muted">(vira painel.seudominio)</small></li><li><span>valor</span><b class="mono">IP da VPS</b></li></ul>`)}
        ${passo(3, 'Prepare a VPS (copie e cole)', `<p class="c-muted">Os arquivos já vêm com a chave deste celular e o seu domínio. Entre na VPS por SSH e:</p>
          ${blocoCodigo('comandos', cmds)}${blocoCodigo('arquivo 1 — compose.yml', compose)}${blocoCodigo('arquivo 2 — Caddyfile', caddy)}
          <p class="c-muted">Já tem um Caddy/Nginx na VPS? Use só os containers <code>tunel-a5</code> e <code>tunel-ws</code> e o bloco do Caddyfile (ver docs/VPS.md).</p>`)}
        ${passo(4, 'Conecte o celular', `<form id="f-acesso" class="grid" style="gap:10px;margin-top:6px">
            <label class="field">endereço do painel<input name="dominio" value="${esc(dom)}" placeholder="painel.seudominio.com.br" required spellcheck="false"></label>
            <div class="form-inline"><label class="field" style="flex:1">IP da VPS<input name="host" value="${esc(a.vps.host)}" placeholder="203.0.113.10" required spellcheck="false"></label>
              <label class="field" style="width:110px">porta<input name="porta" type="number" value="${esc(a.vps.porta)}"></label></div>
            <label class="toggle"><input type="checkbox" name="reserva" checked><i></i>rota reserva pela 443 (para redes que bloqueiam a 2222)</label>
            <input type="hidden" name="caminho_ws" value="${esc(cam)}">
            <div class="acts-row"><button class="btn btn-primary">salvar e conectar</button><button type="button" class="btn" id="acesso-testar">testar</button></div>
            <div class="hint" id="acesso-res"></div></form>`)}
      </ol>`;
  }
  const f = $('#f-acesso');
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const d = { modo: m }; new FormData(f).forEach((v, k) => d[k] = v); d.reserva = !!f.reserva?.checked;
    if (a.modo !== m && location.hostname !== '127.0.0.1' && !/^(192\.168|10\.)/.test(location.hostname) &&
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

// entra no menu como "Acesso"
(function () {
  NOMES.acesso = 'acesso';
  const _ir = irPara;
  irPara = function (v) { _ir(v); if (v === 'acesso') carregarAcesso(); };
  // se o painel já abriu antes deste arquivo carregar (link direto para #acesso), vai para a aba certa
  if (location.hash === '#acesso' && !$('#app').hidden) irPara('acesso');
})();
