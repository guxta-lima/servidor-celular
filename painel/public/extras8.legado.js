const nomeDoRepo = (full) => full.split("/")[1].toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/, "") || "site";
const ghAberta = () => $("#drawer").classList.contains("open") && $("#gh-tela");
async function gavetaGithub(alvo) {
  gaveta("publicar do GitHub", '<div id="gh-tela"><p class="c-muted">carregando\u2026</p></div>', true);
  let s;
  try {
    s = await api("github_status");
  } catch (x) {
    $("#gh-tela").innerHTML = `<p class="hint">\u26A0 ${esc(x.message)}</p>`;
    return;
  }
  s.conectado ? githubLista(alvo) : githubConectar(alvo, s);
}
function githubConectar(alvo, s) {
  var _a;
  $("#gh-tela").innerHTML = `${s.erro ? `<p class="hint">\u26A0 ${esc(s.erro)}</p>` : ""}
    <p>Conecte a conta do GitHub <b>uma vez</b> neste servidor. Depois \xE9 s\xF3 escolher o reposit\xF3rio: o painel baixa, publica e <b>cada push atualiza o site sozinho</b>.</p>
    ${pode("admin") ? '<button class="btn btn-primary" id="gh-con">conectar conta do GitHub</button>' : '<p class="hint">Pe\xE7a a um administrador do painel para conectar a conta do GitHub.</p>'}
    <div id="gh-cod" class="grid" style="gap:10px;margin-top:14px"></div>`;
  (_a = $("#gh-con")) == null ? void 0 : _a.addEventListener("click", async (e) => {
    const bt = e.target;
    bt.disabled = true;
    try {
      const r = await post("github_conectar", {});
      $("#gh-cod").innerHTML = `
        <p>1. Abra <a href="${esc(r.link)}" target="_blank" rel="noopener"><b>${esc(r.link.replace("https://", ""))}</b></a> (pode ser no celular)</p>
        <p>2. Digite este c\xF3digo:</p>
        <div class="code sel" style="font:600 30px var(--mono);letter-spacing:6px;text-align:center;padding:14px">${esc(r.codigo)}</div>
        <div><button class="btn btn-sm" id="gh-copiar">copiar c\xF3digo</button></div>
        <p>3. Clique em <b>Autorizar</b>. Esta tela continua sozinha.</p>
        <p class="hint" id="gh-esp">esperando a autoriza\xE7\xE3o\u2026</p>`;
      $("#gh-copiar").onclick = () => {
        var _a2;
        return (_a2 = navigator.clipboard) == null ? void 0 : _a2.writeText(r.codigo).then(() => toast("c\xF3digo copiado"));
      };
      let espera = (r.intervalo || 5) * 1e3;
      const fim = Date.now() + r.expira * 1e3;
      const conferir = async () => {
        if (!ghAberta() || !$("#gh-esp")) return;
        if (Date.now() > fim) {
          $("#gh-esp").textContent = "o c\xF3digo venceu: clique em conectar de novo";
          bt.disabled = false;
          return;
        }
        try {
          const c = await post("github_conferir", {});
          if (c.pronto) {
            toast("GitHub conectado" + (c.login ? ": " + c.login : ""));
            return githubLista(alvo);
          }
          if (c.intervalo) espera = c.intervalo * 1e3;
        } catch (x) {
          $("#gh-esp").textContent = x.message;
          bt.disabled = false;
          return;
        }
        setTimeout(conferir, espera);
      };
      setTimeout(conferir, espera);
    } catch (x) {
      toast(x.message, "err");
      bt.disabled = false;
    }
  });
}
async function githubLista(alvo) {
  var _a;
  const t = $("#gh-tela");
  if (!t) return;
  t.innerHTML = '<p class="c-muted">buscando seus reposit\xF3rios\u2026</p>';
  let r;
  try {
    r = await api("github_repos");
  } catch (x) {
    t.innerHTML = `<p class="hint">\u26A0 ${esc(x.message)}</p>`;
    return githubConectar(alvo, { erro: x.message });
  }
  t.innerHTML = `
    <div class="acts-row" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
      <span>conectado como <b>${esc(r.login || "?")}</b></span>
      <span class="acts-row"><a class="btn btn-sm" href="${esc(r.instalar)}" target="_blank" rel="noopener">liberar reposit\xF3rios</a>
        ${pode("admin") ? '<button class="btn btn-sm" id="gh-sair">desconectar</button>' : ""}</span>
    </div>
    ${alvo ? `<p class="hint">Escolha o reposit\xF3rio para publicar no site <b>${esc(alvo)}</b>.</p>` : '<p class="hint">Escolha o reposit\xF3rio: o painel cria o site, publica e liga a sincroniza\xE7\xE3o.</p>'}
    <input id="gh-busca" placeholder="buscar reposit\xF3rio\u2026" spellcheck="false" autocapitalize="off">
    <ul class="kv" id="gh-lista" style="max-height:52vh;overflow:auto"></ul>
    <p class="hint">N\xE3o achou? Em <b>liberar reposit\xF3rios</b> voc\xEA escolhe quais reposit\xF3rios este servidor pode ver; depois volte aqui.</p>`;
  const desenhar = () => {
    const q = $("#gh-busca").value.trim().toLowerCase();
    const lista = r.repos.filter((x) => !q || x.nome.toLowerCase().includes(q));
    $("#gh-lista").innerHTML = lista.length ? lista.map((x) => `
      <li style="cursor:pointer" data-gh-repo="${esc(x.nome)}"><span><b>${esc(x.nome)}</b>${x.privado ? ' <small class="c-muted">\u{1F512} privado</small>' : ""}
        ${x.descricao ? `<br><small class="c-muted">${esc(x.descricao)}</small>` : ""}</span><b class="mono">${esc(x.branch)} \u203A</b></li>`).join("") : `<li><span class="c-muted">${r.repos.length ? "nenhum reposit\xF3rio com esse nome" : "nenhum reposit\xF3rio liberado ainda: clique em <b>liberar reposit\xF3rios</b>"}</span></li>`;
  };
  $("#gh-busca").oninput = desenhar;
  desenhar();
  $("#gh-lista").onclick = (e) => {
    const li = e.target.closest("[data-gh-repo]");
    if (li) githubForm(alvo, r.repos.find((x) => x.nome === li.dataset.ghRepo));
  };
  (_a = $("#gh-sair")) == null ? void 0 : _a.addEventListener("click", async () => {
    if (!confirm("Desconectar a conta do GitHub deste servidor? Os sites j\xE1 publicados continuam no ar, mas param de atualizar sozinhos.")) return;
    try {
      toast((await post("github_desconectar", {})).msg);
      gavetaGithub(alvo);
    } catch (x) {
      toast(x.message, "err");
    }
  });
}
function githubForm(alvo, repo) {
  var _a;
  const sug = alvo || nomeDoRepo(repo.nome), existe = (n) => st.sites.some((s) => s.nome === n);
  const dom = ((_a = st.status) == null ? void 0 : _a.dominio) && st.status.dominio !== "localhost" ? st.status.dominio : "";
  $("#gh-tela").innerHTML = `
    <form id="gh-f" class="grid" style="gap:14px">
      <p style="margin:0"><b>${esc(repo.nome)}</b>${repo.privado ? ' <small class="c-muted">\u{1F512} privado</small>' : ""}
        ${repo.descricao ? `<br><small class="c-muted">${esc(repo.descricao)}</small>` : ""}</p>
      <label class="field">nome do site<input name="nome" value="${esc(sug)}" pattern="[a-z0-9][a-z0-9\\-]{1,29}" required spellcheck="false" autocapitalize="off" ${alvo ? "readonly" : ""}></label>
      ${dom ? `<label class="toggle"><input type="checkbox" name="publico" checked><i></i>deixar aberto na internet em <b class="mono" id="gh-url"></b></label>` : ""}
      <p class="hint" id="gh-aviso" style="margin:0"></p>
      <details><summary class="c-muted" style="cursor:pointer">op\xE7\xF5es (branch e subpasta)</summary>
        <div class="form-inline" style="margin-top:10px"><label class="field">branch<input name="branch" value="${esc(repo.branch)}" spellcheck="false"></label>
          <label class="field">subpasta<input name="pasta" placeholder="autom\xE1tico" spellcheck="false"></label></div></details>
      <div class="acts-row"><button class="btn btn-primary">publicar</button><button type="button" class="btn" id="gh-volta">voltar</button></div>
      <p class="hint" style="margin:0">O painel descobre sozinho o tipo do projeto (site pronto, React/Vite, PHP, Java/Spring), monta no celular se precisar
        e liga a sincroniza\xE7\xE3o: depois, cada push no GitHub atualiza o site.</p>
    </form>`;
  const f = $("#gh-f");
  const avisar = () => {
    const n = f.nome.value.trim().toLowerCase();
    $("#gh-aviso").textContent = existe(n) ? `O site ${n} j\xE1 existe: o conte\xFAdo dele ser\xE1 trocado pelo do reposit\xF3rio.` : "";
    if ($("#gh-url")) $("#gh-url").textContent = `https://${dom}/${n || "\u2026"}/`;
  };
  f.nome.oninput = avisar;
  avisar();
  $("#gh-volta").onclick = () => githubLista(alvo);
  f.onsubmit = async (e) => {
    var _a2;
    e.preventDefault();
    const pedido = { repo: repo.nome, nome: f.nome.value.trim().toLowerCase(), branch: f.branch.value.trim(), pasta: f.pasta.value.trim(), publico: !!((_a2 = f.publico) == null ? void 0 : _a2.checked) };
    githubTela("\u23F3 Baixando do GitHub", `<p>Baixando <b>${esc(repo.nome)}</b> e descobrindo o tipo do projeto\u2026</p>`);
    try {
      const r = await post("github_publicar", pedido);
      carregarSites();
      r.fase === "montando" ? githubAcompanhar(r, alvo, repo) : githubPronto(r, alvo);
    } catch (x) {
      githubFalhou({ site: pedido.nome }, x.message, "", alvo, repo);
    }
  };
}
function githubTela(titulo, corpo) {
  const t = $("#gh-tela");
  if (t) t.innerHTML = `<div class="grid" style="gap:12px"><p style="font-size:18px;margin:0"><b>${titulo}</b></p>${corpo}</div>`;
}
const ultimasLinhas = (log, n = 12) => String(log || "").trim().split("\n").slice(-n).join("\n");
function githubAcompanhar(r, alvo, repo) {
  const ini = Date.now(), java = /java|maven|gradle/i.test(r.msg || "");
  const passo = async () => {
    var _a;
    if (!ghAberta()) return;
    let e;
    try {
      e = await api("envio_estado", { query: `&id=${r.envio}` });
    } catch (e2) {
      return setTimeout(passo, 5e3);
    }
    const fase = (_a = e.estado) == null ? void 0 : _a.fase;
    if (fase === "publicado") return githubPronto(r, alvo, e.estado.msg);
    if (fase === "erro") return githubFalhou(r, e.estado.msg, e.log, alvo, repo);
    const min = Math.floor((Date.now() - ini) / 6e4);
    githubTela(`\u{1F527} Montando no celular${min ? ` \xB7 ${min} min` : ""}`, `
      <p>${esc((r.msg || "").split(" \u2014 ")[1] || "O projeto precisa ser montado antes de ir ao ar.")}</p>
      <p class="hint">${java ? "A primeira montagem de um projeto Java baixa o Maven e as depend\xEAncias: pode levar de 5 a 15 minutos. As pr\xF3ximas s\xE3o mais r\xE1pidas." : "Instalando as depend\xEAncias e montando: costuma levar de 1 a 5 minutos."}
        Pode fechar esta janela: o site \xE9 publicado sozinho quando terminar.</p>
      <pre class="code" style="max-height:34vh;overflow:auto;font-size:12px;white-space:pre-wrap;margin:0">${esc(ultimasLinhas(e.log) || "come\xE7ando\u2026")}</pre>`);
    setTimeout(passo, 4e3);
  };
  passo();
}
async function githubPronto(r, alvo, msgFinal) {
  const ini = Date.now();
  let v = null;
  const olhar = async () => {
    try {
      v = await api("site_verificar", { query: `&nome=${encodeURIComponent(r.site)}` });
    } catch (x) {
      v = { estado: "erro", msg: x.message };
    }
  };
  const passo = async () => {
    if (!ghAberta()) return;
    await olhar();
    if (v.estado === "iniciando" && Date.now() - ini < 4 * 6e4) {
      githubTela(`\u23F3 ${esc(r.site)}: o app est\xE1 iniciando`, `<p>${esc(v.msg)}</p><p class="hint">Conferindo a cada poucos segundos\u2026</p>`);
      return setTimeout(passo, 5e3);
    }
    githubResultado(r, v, alvo, msgFinal);
  };
  githubTela(`\u{1F50E} Conferindo ${esc(r.site)}`, "<p>Abrindo o site como um visitante abriria\u2026</p>");
  passo();
}
function githubResultado(r, v, alvo, msgFinal) {
  const url = v.host ? `https://${v.host}/` : r.url || `/s/${r.site}/`;
  const ok = v.estado === "no_ar";
  githubTela(ok ? `\u2705 ${esc(r.site)} est\xE1 no ar` : v.estado === "fora" ? `\u26A0 ${esc(r.site)} foi publicado, mas n\xE3o abre direito` : `\u274C ${esc(r.site)}: publicado, mas o site n\xE3o abre`, `
    ${ok ? `<p style="margin:0"><a class="btn btn-primary" href="${esc(url)}" target="_blank" rel="noopener">abrir o site</a></p>
           <p class="mono sel" style="margin:0">${esc(url.startsWith("http") ? url : location.origin + url)}</p>` : `<p style="margin:0">${esc(v.msg || "")}</p>${v.onde ? `<p class="hint" style="margin:0">Parou em: <span class="mono">${esc(v.onde)}</span> (HTTP ${v.codigo})</p>` : ""}`}
    ${v.estado === "fora" && !v.host ? '<div class="acts-row" id="gh-acoes-cf"></div>' : ""}
    ${r.aviso_publico ? `<p class="hint" style="margin:0">\u26A0 ${esc(r.aviso_publico)}</p>` : ""}
    <p class="hint" style="margin:0">${r.sincronizado ? "\u{1F504} Sincronizado: cada push na branch atualiza o site sozinho." : "\u26A0 " + esc((r.msg || "").split(" \xB7 ").pop())}</p>
    ${msgFinal ? `<p class="hint" style="margin:0">${esc(msgFinal)}</p>` : ""}
    <div class="acts-row"><button class="btn" id="gh-ver">abrir no painel</button><button class="btn" id="gh-outro">publicar outro</button></div>`);
  carregarSites();
  if ($("#gh-acoes-cf")) {
    api("cf_estado").then((c) => {
      const el = $("#gh-acoes-cf");
      if (!el) return;
      if (c.tem_chave) {
        el.innerHTML = '<button class="btn btn-primary" id="gh-host">criar endere\xE7o pr\xF3prio para este site</button>';
        $("#gh-host").onclick = async (e) => {
          e.target.disabled = true;
          e.target.textContent = "criando\u2026";
          try {
            const h = await post("cf_site_endereco", { nome: r.site });
            toast("endere\xE7o criado: " + h.host);
            r.url = h.url;
            githubPronto(r, alvo, msgFinal);
          } catch (x) {
            toast(x.message, "err");
            e.target.disabled = false;
            e.target.textContent = "criar endere\xE7o pr\xF3prio para este site";
          }
        };
      } else {
        el.innerHTML = '<button class="btn btn-primary" id="gh-chave">configurar a chave do Cloudflare (1 vez)</button>';
        $("#gh-chave").onclick = () => {
          fechar();
          acessoEscolha = "cloudflare";
          location.hash = "#acesso";
          irPara("acesso");
        };
      }
    }).catch(() => {
    });
  }
  $("#gh-ver").onclick = async () => {
    fechar();
    await carregarSites();
    abrirSite(r.site, "publicar");
  };
  $("#gh-outro").onclick = () => githubLista(alvo);
}
function githubFalhou(r, msg, log, alvo, repo) {
  var _a, _b;
  githubTela("\u274C N\xE3o deu para publicar", `
    <p style="margin:0">${esc(msg || "erro desconhecido")}</p>
    ${log ? `<details open><summary class="c-muted" style="cursor:pointer">registro da montagem</summary><pre class="code" style="max-height:30vh;overflow:auto;font-size:12px;white-space:pre-wrap">${esc(ultimasLinhas(log, 30))}</pre></details>` : ""}
    <div class="acts-row">${r.envio ? '<button class="btn btn-primary" id="gh-denovo">tentar de novo</button>' : ""}
      ${repo ? '<button class="btn" id="gh-volta2">voltar</button>' : ""}</div>`);
  (_a = $("#gh-denovo")) == null ? void 0 : _a.addEventListener("click", async () => {
    try {
      await post("envio_remontar", { id: r.envio });
      githubAcompanhar(r, alvo, repo);
    } catch (x) {
      toast(x.message, "err");
    }
  });
  (_b = $("#gh-volta2")) == null ? void 0 : _b.addEventListener("click", () => githubForm(alvo, repo));
}
const acoplarNovoAntes = window.acoplarNovo;
window.acoplarNovo = (tipo) => tipo === "github" ? gavetaGithub() : acoplarNovoAntes(tipo);
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-gh-conta]");
  if (b) gavetaGithub(b.dataset.ghConta || void 0);
});
