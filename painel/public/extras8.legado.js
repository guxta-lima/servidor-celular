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
  const sug = alvo || nomeDoRepo(repo.nome), existe = (n) => st.sites.some((s) => s.nome === n);
  $("#gh-tela").innerHTML = `
    <form id="gh-f" class="grid" style="gap:12px">
      <p><b>${esc(repo.nome)}</b>${repo.privado ? ' <small class="c-muted">\u{1F512} privado</small>' : ""}</p>
      <label class="field">nome do site<input name="nome" value="${esc(sug)}" pattern="[a-z0-9][a-z0-9\\-]{1,29}" required spellcheck="false" autocapitalize="off" ${alvo ? "readonly" : ""}></label>
      <p class="hint" id="gh-aviso"></p>
      <div class="form-inline"><label class="field">branch<input name="branch" value="${esc(repo.branch)}" spellcheck="false"></label>
        <label class="field">subpasta (opcional)<input name="pasta" placeholder="o painel acha dist/, public/\u2026" spellcheck="false"></label></div>
      <div class="acts-row"><button class="btn btn-primary">publicar e sincronizar</button><button type="button" class="btn" id="gh-volta">voltar</button></div>
      <p class="hint">O painel baixa o reposit\xF3rio, publica e cadastra o aviso no GitHub: cada push na branch publica sozinho, em segundos.</p>
    </form>`;
  const f = $("#gh-f");
  const avisar = () => {
    $("#gh-aviso").textContent = existe(f.nome.value.trim()) ? `O site ${f.nome.value.trim()} j\xE1 existe: o conte\xFAdo dele ser\xE1 trocado pelo do reposit\xF3rio.` : "Um site novo ser\xE1 criado com esse nome.";
  };
  f.nome.oninput = avisar;
  avisar();
  $("#gh-volta").onclick = () => githubLista(alvo);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const b = $("button", f);
    b.disabled = true;
    b.textContent = "baixando e publicando\u2026 (at\xE9 1 min)";
    try {
      const r = await post("github_publicar", { repo: repo.nome, nome: f.nome.value.trim().toLowerCase(), branch: f.branch.value.trim(), pasta: f.pasta.value.trim() });
      toast(r.msg);
      fechar();
      await carregarSites();
      abrirSite(r.site, "publicar");
    } catch (x) {
      toast(x.message, "err");
      b.disabled = false;
      b.textContent = "publicar e sincronizar";
    }
  };
}
const acoplarNovoAntes = window.acoplarNovo;
window.acoplarNovo = (tipo) => tipo === "github" ? gavetaGithub() : acoplarNovoAntes(tipo);
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-gh-conta]");
  if (b) gavetaGithub(b.dataset.ghConta || void 0);
});
