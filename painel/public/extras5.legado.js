let acessoInfo = null, acessoEscolha = null;
function blocoCodigo(titulo, texto) {
  return `<div class="cod"><div class="cod-h"><span>${esc(titulo)}</span><button type="button" class="btn btn-sm" data-ccopy="${esc(texto)}">copiar</button></div><pre class="code">${esc(texto)}</pre></div>`;
}
function passo(n, titulo, corpo) {
  return `<li class="passo"><span class="passo-n">${n}</span><div><b>${titulo}</b>${corpo}</div></li>`;
}
const TXT_DOMINIO = `
  <details class="explica"><summary>\u{1F4D8} O que \xE9 dom\xEDnio, subdom\xEDnio e DNS? (leia se for a primeira vez)</summary>
    <p><b>Dom\xEDnio</b> \xE9 o nome do seu endere\xE7o na internet, como <code>meusite.com.br</code>. Voc\xEA aluga por ano num <b>registrador</b>
      (ex.: Registro.br para <code>.com.br</code>, cerca de R$ 40/ano; ou Hostinger, GoDaddy, Namecheap\u2026).</p>
    <p><b>Subdom\xEDnio</b> \xE9 um "peda\xE7o" do dom\xEDnio que voc\xEA cria de gra\xE7a: <code>painel.meusite.com.br</code>, <code>loja.meusite.com.br</code>.
      Use um subdom\xEDnio para o servidor do celular e deixe o dom\xEDnio principal livre.</p>
    <p><b>DNS</b> \xE9 a "lista telef\xF4nica" que diz para onde cada nome aponta:</p>
    <ul><li><b>Registro A</b>: nome \u2192 um IP. \xC9 o que voc\xEA usa no caminho <b>VPS</b> (<code>painel</code> \u2192 IP da VPS).</li>
        <li><b>Nameservers (servidores DNS)</b>: quem cuida da lista do dom\xEDnio. No caminho <b>Cloudflare</b> voc\xEA troca os nameservers no
          registrador pelos do Cloudflare, e da\xED em diante o pr\xF3prio Cloudflare cria os registros sozinho.</li></ul>
    <p>Mudan\xE7as de DNS podem levar de alguns minutos a algumas horas para valer no mundo todo.</p>
  </details>`;
async function carregarAcesso() {
  const c = $("#acesso-corpo");
  if (!c) return;
  c.innerHTML = '<p class="c-muted">carregando\u2026</p>';
  try {
    acessoInfo = await api("acesso_info");
  } catch (x) {
    c.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`;
    return;
  }
  const a = acessoInfo, admin = st.papel === "admin";
  acessoEscolha = acessoEscolha || a.modo;
  const NOMEM = { local: "s\xF3 rede local", rapido: "r\xE1pido, sem dom\xEDnio", vps: "VPS pr\xF3pria", cloudflare: "Cloudflare Tunnel" };
  const est = a.estado;
  c.innerHTML = `
    <article class="card">
      <header class="card-h"><h2>acesso de fora</h2><span class="tag">${NOMEM[a.modo]}${a.modo !== "local" ? est.on ? " \xB7 conectado" : " \xB7 " + esc(est.detalhe) : ""}${est.cf ? " + Cloudflare" + (est.cf.on ? " \xB7 conectado" : " \xB7 " + esc(est.cf.detalhe)) : ""}</span></header>
      <p class="c-muted" style="margin-top:0">Escolha como as pessoas chegam no servidor quando n\xE3o est\xE3o na mesma rede Wi-Fi do celular.
        ${a.dominio ? `Endere\xE7o atual: <b class="mono">https://${esc(a.dominio)}</b>` : ""}</p>
      <div class="modos">
        ${[
    ["local", "\u{1F3E0}", "S\xF3 rede local", "Gr\xE1tis, zero configura\xE7\xE3o. S\xF3 funciona para quem est\xE1 no mesmo Wi-Fi do celular.", "Para testar e para uso em casa."],
    ["rapido", "\u26A1", "R\xE1pido, sem dom\xEDnio", "Gr\xE1tis, sem conta e sem dom\xEDnio. O Cloudflare sorteia um endere\xE7o, que muda quando o celular reinicia.", "Para come\xE7ar agora e mostrar para algu\xE9m."],
    ["cloudflare", "\u2601\uFE0F", "Cloudflare Tunnel", "Gr\xE1tis (s\xF3 o dom\xEDnio \xE9 pago, ~R$ 40/ano). R\xE1pido no Brasil, com prote\xE7\xE3o contra ataques. Precisa de um dom\xEDnio seu com DNS no Cloudflare.", "Recomendado para a maioria."],
    ["vps", "\u{1F5A5}\uFE0F", "VPS pr\xF3pria", "Voc\xEA aluga um servidor (VPS, a partir de ~R$ 25/m\xEAs) que recebe o t\xFAnel do celular. Controle total; precisa de um dom\xEDnio (s\xF3 um registro A).", "Para quem j\xE1 tem VPS ou quer controle total."]
  ].map(([m, ic, t, d, q]) => `<button type="button" class="modo ${acessoEscolha === m ? "on" : ""}" data-modo="${m}"><span class="modo-ic">${ic}</span><b>${t}</b><small>${d}</small><em>${q}</em>${a.modo === m ? '<span class="tag">atual</span>' : ""}</button>`).join("")}
      </div>
    </article>
    <article class="card" id="acesso-passos" style="margin-top:16px"></article>`;
  $$("#acesso-corpo .modo").forEach((b) => b.onclick = () => {
    acessoEscolha = b.dataset.modo;
    carregarAcessoPassos();
    $$("#acesso-corpo .modo").forEach((x) => x.classList.toggle("on", x === b));
  });
  carregarAcessoPassos();
  if (!admin) $$("#acesso-corpo form button").forEach((b) => b.disabled = true);
}
function carregarAcessoPassos() {
  var _a, _b, _c;
  const el = $("#acesso-passos"), a = acessoInfo, m = acessoEscolha, dom = a.modo === "rapido" && m !== "rapido" ? "" : a.dominio || "";
  if (m === "local") {
    el.innerHTML = `<header class="card-h"><h2>s\xF3 rede local</h2></header>
      <p>O painel e os sites ficam acess\xEDveis s\xF3 para quem est\xE1 no mesmo Wi-Fi do celular:</p>
      <ul class="kv"><li><span>painel</span><b class="mono sel">http://${esc(a.local.ip || "IP-DO-CELULAR")}:${a.local.porta}</b></li></ul>
      <p class="c-muted">Nenhum t\xFAnel fica ligado (economiza bateria e dados). D\xE1 para trocar de caminho a qualquer momento.</p>
      <form id="f-acesso"><button class="btn btn-primary">usar s\xF3 rede local</button></form>`;
  }
  if (m === "rapido") {
    el.innerHTML = `<header class="card-h"><h2>r\xE1pido, sem dom\xEDnio</h2></header>
      ${a.modo === "rapido" ? dom && a.estado.on ? `<ul class="kv"><li><span>endere\xE7o de agora</span><a class="mono sel" href="https://${esc(dom)}/" target="_blank" rel="noopener">https://${esc(dom)}</a></li></ul>` : '<p class="c-muted">Esperando o Cloudflare dar o endere\xE7o (leva at\xE9 1 minuto). <button type="button" class="btn btn-sm" id="rapido-ver">ver de novo</button></p>' : ""}
      <p>Um clique e o servidor ganha um endere\xE7o <code>https://\u2026.trycloudflare.com</code>, que abre de qualquer lugar.</p>
      <ul><li>O endere\xE7o <b>muda</b> toda vez que o t\xFAnel ou o celular reinicia. O novo aparece aqui e chega pelos seus avisos (Telegram ou ntfy).</li>
        <li>O Cloudflare oferece isto para testes: <b>sem garantia de ficar no ar</b> e at\xE9 200 pedidos ao mesmo tempo.</li>
        <li>Quem tiver o endere\xE7o chega na tela de login do painel. Use uma senha forte e o login em duas etapas.</li></ul>
      <p class="c-muted">Para um endere\xE7o fixo, use o Cloudflare Tunnel com um dom\xEDnio seu.</p>
      ${a.modo === "rapido" && a.estado.ligado ? "" : '<form id="f-acesso"><button class="btn btn-primary">criar endere\xE7o</button></form>'}`;
    (_a = $("#rapido-ver")) == null ? void 0 : _a.addEventListener("click", carregarAcesso);
  }
  if (m === "cloudflare") {
    el.innerHTML = `<header class="card-h"><h2>Cloudflare Tunnel \u2014 passo a passo</h2></header>
      ${TXT_DOMINIO}
      <ol class="passos">
        ${passo(1, "Tenha um dom\xEDnio seu", `<p>Compre um dom\xEDnio (ex.: no Registro.br) ou use um que j\xE1 tem. Ele vai precisar ficar com o DNS no Cloudflare \u2014
          se o dom\xEDnio j\xE1 \xE9 usado por outros sistemas (de uma empresa, por exemplo), prefira um dom\xEDnio s\xF3 seu para o servidor.</p>`)}
        ${passo(2, "Crie a conta e coloque o dom\xEDnio no Cloudflare", `<p>Em <b>dash.cloudflare.com</b>: crie a conta gr\xE1tis \u2192 <b>Add a domain</b> (Adicionar dom\xEDnio) \u2192 escolha o plano <b>Free</b>.
          O Cloudflare mostra <b>2 nameservers</b> (ex.: <code>ana.ns.cloudflare.com</code>). No site do registrador (Registro.br \u2192 seu dom\xEDnio \u2192 <b>DNS</b> \u2192
          "alterar servidores DNS"), troque pelos 2 do Cloudflare. Espere o Cloudflare mostrar o dom\xEDnio como <b>Active</b> (minutos a algumas horas).</p>`)}
        ${passo(3, "Crie o t\xFAnel e copie o token", `<p>No Cloudflare: <b>Zero Trust</b> \u2192 <b>Networks</b> \u2192 <b>Tunnels</b> \u2192 <b>Create a tunnel</b> \u2192 tipo <b>Cloudflared</b> \u2192 d\xEA um nome
          (ex.: <code>celular</code>) \u2192 na tela <b>Install and run a connector</b> escolha qualquer sistema e copie o comando: o <b>token</b> \xE9 a parte longa que come\xE7a
          com <code>eyJ</code> (pode colar o comando inteiro abaixo, eu separo o token).</p>`)}
        ${passo(4, "Diga ao Cloudflare para onde mandar o tr\xE1fego", `<p>Ainda no t\xFAnel, aba <b>Public Hostname</b> (Rotas) \u2192 <b>Add a public hostname</b>:</p>
          <ul class="kv"><li><span>Subdomain</span><b class="mono">painel</b></li><li><span>Domain</span><b class="mono">seu dom\xEDnio</b></li>
            <li><span>Service</span><b class="mono">HTTP</b> \xB7 <b class="mono">localhost:${a.local.porta}</b></li></ul>
          <p class="c-muted">Os sites aparecem em <code>painel.seudominio/palavra</code>. Para que <b>cada site tenha o pr\xF3prio endere\xE7o</b> (<code>nome.seudominio</code>,
            que serve qualquer tipo de projeto, at\xE9 os que usam caminhos como <code>/login</code>), use a chave de API do passo 6: o painel cria tudo sozinho.</p>`)}
        ${passo(5, "Cole aqui e conecte", `<form id="f-acesso" class="grid" style="gap:10px;margin-top:6px">
            <label class="field">endere\xE7o do painel (o hostname do passo 4)<input name="dominio" value="${esc(a.cf.dominio || (a.modo === "cloudflare" ? dom : ""))}" placeholder="painel.seudominio.com.br" required spellcheck="false"></label>
            ${a.vps.host ? `<label class="toggle"><input type="checkbox" name="junto" ${a.cf.junto || a.modo === "vps" ? "checked" : ""}><i></i>manter a VPS ligada tamb\xE9m (os dois juntos)</label>
              <small class="c-muted">O endere\xE7o principal${dom ? ` (<b class="mono">${esc(dom)}</b>)` : ""} e o SSH de fora continuam pela VPS; o Cloudflare vira um segundo caminho.</small>` : ""}
            <label class="field">token do t\xFAnel ${a.cf.tem_token ? '<span class="c-ok">(j\xE1 salvo \u2014 deixe vazio para manter)</span>' : ""}<textarea name="cf_token" rows="3" placeholder="eyJhIjoi\u2026 (ou o comando inteiro do Cloudflare)" spellcheck="false"></textarea></label>
            <div class="acts-row"><button class="btn btn-primary">salvar e conectar</button><button type="button" class="btn" id="acesso-testar">testar</button></div>
            <div class="hint" id="acesso-res"></div></form>`)}
        ${passo(6, "Endere\xE7o pr\xF3prio para cada site (recomendado)", `<div id="cf-chave"><p class="c-muted">carregando\u2026</p></div>`)}
      </ol>
      <p class="c-muted">O celular conecta sozinho ao servidor do Cloudflare mais pr\xF3ximo \u2014 sem VPS, sem abrir porta no roteador. Vers\xE3o do cloudflared no celular: ${esc(a.cf.versao || "ser\xE1 instalada")}.</p>`;
  }
  if (m === "vps") {
    const D = dom || "painel.seudominio.com.br", cam = a.vps.caminho_ws, chave = a.vps.chave_publica || "ssh-ed25519 \u2026(a chave aparece aqui)\u2026";
    const nomeCel = String(((_b = st.status) == null ? void 0 : _b.nome) || "celular").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "celular";
    const compose = `# /srv/proxy/compose.yml \u2014 HTTPS (Caddy) + t\xFAnel reserva pela 443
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
# 1) hub de t\xFAneis: UM container para todos os seus celulares
mkdir -p /srv/tunel-hub && cd /srv/tunel-hub
B=https://raw.githubusercontent.com/${a.vps.repo || "guxta-lima/servidor-celular"}/main/vps/tunel-hub
curl -fsSLO $B/compose.yml && curl -fsSLO $B/tunel-hub && chmod +x tunel-hub && ln -sf $PWD/tunel-hub /usr/local/bin/tunel-hub
printf 'WS_CAMINHO=${cam}\\nCADDYFILE=/srv/proxy/Caddyfile\\nCADDY_CONTAINER=caddy\\n' > hub.env
docker compose up -d && sleep 20     # o container termina de instalar o m\xF3dulo de t\xFAnel
# 2) HTTPS (Caddy) + rota reserva
mkdir -p /srv/proxy && cd /srv/proxy && touch Caddyfile
nano compose.yml            # cole o arquivo 1
docker compose up -d
# 3) cadastra ESTE celular: chave travada na faixa dele + HTTPS do dom\xEDnio (mostra a faixa no fim)
tunel-hub adicionar ${nomeCel} ${D} "${chave}"`;
    el.innerHTML = `<header class="card-h"><h2>VPS pr\xF3pria \u2014 passo a passo</h2></header>
      ${TXT_DOMINIO}
      <ol class="passos">
        ${passo(1, "Contrate uma VPS", `<p>Qualquer provedor serve (Hostinger, Contabo, Oracle Cloud\u2026). Escolha <b>Ubuntu 24.04</b> e um datacenter <b>perto de quem vai
          acessar</b> (ex.: S\xE3o Paulo) \u2014 cada clique vai at\xE9 a VPS e volta. O plano mais simples (1 vCPU, 1\u20134 GB) sobra. Anote o <b>IP</b>.</p>`)}
        ${passo(2, "Aponte o dom\xEDnio para a VPS", `<p>No DNS do seu dom\xEDnio (no registrador ou onde o DNS estiver), crie um <b>registro A</b>:</p>
          <ul class="kv"><li><span>nome</span><b class="mono">painel</b> <small class="c-muted">(vira painel.seudominio)</small></li><li><span>valor</span><b class="mono">IP da VPS</b></li></ul>`)}
        ${passo(3, "Prepare a VPS (copie e cole)", `<p class="c-muted">Os arquivos j\xE1 v\xEAm com a chave deste celular e o seu dom\xEDnio. Entre na VPS por SSH e:</p>
          ${blocoCodigo("comandos", cmds)}${blocoCodigo("arquivo 1 \u2014 compose.yml", compose)}
          <p class="c-muted"><b>J\xE1 tem o hub nessa VPS</b> (outro celular seu)? Pule para o fim: s\xF3 <code>tunel-hub adicionar \u2026</code>.
            Ver quem est\xE1 conectado: <code>tunel-hub listar</code>. Detalhes em docs/VPS.md.</p>`)}
        ${passo(4, "Conecte o celular", `<form id="f-acesso" class="grid" style="gap:10px;margin-top:6px">
            <label class="field">endere\xE7o do painel<input name="dominio" value="${esc(dom)}" placeholder="painel.seudominio.com.br" required spellcheck="false"></label>
            <div class="form-inline"><label class="field" style="flex:1">IP da VPS<input name="host" value="${esc(a.vps.host)}" placeholder="203.0.113.10" required spellcheck="false"></label>
              <label class="field" style="width:110px">porta<input name="porta" type="number" value="${esc(a.vps.porta)}"></label></div>
            <label class="field">faixa no hub <small class="c-muted">(o n\xFAmero que o <code>tunel-hub adicionar</code> mostrou: 10000, 11000\u2026)</small>
              <input name="base" type="number" min="0" step="1000" value="${esc(a.vps.base || "10000")}"></label>
            <label class="toggle"><input type="checkbox" name="reserva" checked><i></i>rota reserva pela 443 (para redes que bloqueiam a 2222)</label>
            <input type="hidden" name="caminho_ws" value="${esc(cam)}">
            <div class="acts-row"><button class="btn btn-primary">salvar e conectar</button><button type="button" class="btn" id="acesso-testar">testar</button></div>
            <div class="hint" id="acesso-res"></div></form>`)}
      </ol>`;
  }
  if (m === "cloudflare") cfChaveTela();
  const f = $("#f-acesso");
  if (f) f.onsubmit = async (e) => {
    var _a2, _b2;
    e.preventDefault();
    const d = { modo: m };
    new FormData(f).forEach((v, k) => d[k] = v);
    d.reserva = !!((_a2 = f.reserva) == null ? void 0 : _a2.checked);
    d.junto = !!((_b2 = f.junto) == null ? void 0 : _b2.checked);
    if (a.modo !== m && !d.junto && location.hostname !== "127.0.0.1" && !/^(192\.168|10\.)/.test(location.hostname) && !confirm("Voc\xEA est\xE1 acessando de fora. Trocar o caminho pode derrubar esta conex\xE3o por alguns instantes (se o novo caminho n\xE3o funcionar, entre pela rede local para corrigir). Continuar?")) return;
    try {
      const r = await post("acesso_salvar", d);
      toast(r.msg);
      setTimeout(carregarAcesso, 6e3);
    } catch (x) {
      toast(x.message, "err");
    }
  };
  (_c = $("#acesso-testar")) == null ? void 0 : _c.addEventListener("click", async () => {
    const d = { modo: m };
    new FormData(f).forEach((v, k) => d[k] = v);
    $("#acesso-res").textContent = "testando\u2026";
    try {
      const r = await post("acesso_testar", d);
      $("#acesso-res").innerHTML = [r.dns, r.vps, `t\xFAnel agora: ${r.estado.modo} \xB7 ${r.estado.on ? "conectado \u2714" : esc(r.estado.detalhe)}`].filter(Boolean).map(esc).join("<br>");
    } catch (x) {
      $("#acesso-res").textContent = x.message;
    }
  });
}
async function cfChaveTela() {
  var _a;
  const el = $("#cf-chave");
  if (!el) return;
  let c;
  try {
    c = await api("cf_estado");
  } catch (x) {
    el.innerHTML = `<p class="hint">\u26A0 ${esc(x.message)}</p>`;
    return;
  }
  if (!c.tunel) {
    el.innerHTML = '<p class="c-muted">Conecte o t\xFAnel (passo 5) e volte aqui.</p>';
    return;
  }
  const sites = Object.entries(c.hosts || {});
  if (c.tem_chave) {
    el.innerHTML = `<p class="c-ok">\u2714 Chave configurada${c.zona ? ` para <b>${esc(c.zona)}</b>` : ""}: cada site publicado ganha o endere\xE7o <b class="mono">nome.${esc(c.zona || "seudominio")}</b> sozinho.</p>
      ${sites.length ? `<ul class="kv">${sites.map(([n, h]) => `<li><span>${esc(n)}</span><a class="mono" href="https://${esc(h)}/" target="_blank" rel="noopener">${esc(h)}</a></li>`).join("")}</ul>` : ""}
      ${pode("admin") ? '<div class="acts-row"><button class="btn btn-sm" id="cf-tirar">remover a chave</button></div>' : ""}`;
    (_a = $("#cf-tirar")) == null ? void 0 : _a.addEventListener("click", async () => {
      if (!confirm("Remover a chave? Os endere\xE7os j\xE1 criados continuam funcionando; os pr\xF3ximos sites voltam a abrir s\xF3 dentro do painel.")) return;
      try {
        toast((await post("cf_chave", { chave: "" })).msg);
        cfChaveTela();
      } catch (x) {
        toast(x.message, "err");
      }
    });
    return;
  }
  el.innerHTML = `
    <p>Sem a chave, os sites abrem dentro do endere\xE7o do painel (<code>${esc(c.dominio || "painel.seudominio")}/nome/</code>) e <b>apps que usam caminhos como <code>/login</code>
      ou <code>/api</code> (Spring, Next, React com rotas) d\xE3o 404</b>. Com a chave, cada site ganha o pr\xF3prio endere\xE7o, e funciona qualquer tipo de projeto.</p>
    <ol class="c-muted" style="margin:8px 0 12px 18px">
      <li>No Cloudflare: <b>perfil</b> (canto superior direito) \u2192 <b>API Tokens</b> \u2192 <b>Create Token</b> \u2192 <b>Create Custom Token</b>.</li>
      <li>Permiss\xF5es (duas linhas): <b>Account \xB7 Cloudflare Tunnel \xB7 Edit</b> e <b>Zone \xB7 DNS \xB7 Edit</b>.</li>
      <li>Zone Resources: <b>Include \xB7 Specific zone \xB7 ${esc(c.dominio ? c.dominio.split(".").slice(1).join(".") : "seu dom\xEDnio")}</b>. Crie e copie a chave (ela s\xF3 aparece uma vez).</li>
    </ol>
    <form id="f-cf" class="grid" style="gap:10px">
      <label class="field">chave da API do Cloudflare<input name="chave" type="password" autocomplete="off" spellcheck="false" placeholder="cole a chave aqui" required></label>
      <div class="acts-row"><button class="btn btn-primary">salvar chave</button></div><div class="hint" id="cf-res"></div>
    </form>`;
  $("#f-cf").onsubmit = async (e) => {
    e.preventDefault();
    const b = $("button", e.target);
    b.disabled = true;
    $("#cf-res").textContent = "conferindo a chave\u2026";
    try {
      const r = await post("cf_chave", { chave: e.target.chave.value.trim() });
      toast(r.msg);
      cfChaveTela();
    } catch (x) {
      $("#cf-res").textContent = "\u26A0 " + x.message;
      b.disabled = false;
    }
  };
}
(function() {
  NOMES.acesso = "acesso";
  const _ir = irPara;
  irPara = function(v) {
    _ir(v);
    if (v === "acesso") carregarAcesso();
  };
  if (location.hash === "#acesso" && !$("#app").hidden) irPara("acesso");
})();
