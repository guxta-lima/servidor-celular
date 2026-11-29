const VALIDADES = [[1, "1 dia"], [7, "7 dias"], [30, "30 dias"], [0, "sem prazo"]];
const _abrirSiteOrig = abrirSite;
abrirSite = function(nome, aba = "visao") {
  _abrirSiteOrig(nome, aba === "compartilhar" ? "visao" : aba);
  const cfg = $('#abas-site [data-aba="config"]');
  if (cfg && !$('#abas-site [data-aba="compartilhar"]')) cfg.insertAdjacentHTML("beforebegin", '<button data-aba="compartilhar">compartilhar</button>');
  if (aba === "compartilhar") mostrarAba("compartilhar");
};
const _mostrarAbaOrig = mostrarAba;
mostrarAba = function(aba) {
  if (aba !== "compartilhar") {
    _mostrarAbaOrig(aba);
    if (aba === "visao") caixaLoginMestre();
    return;
  }
  abaAtual = aba;
  clearInterval(st.timers.jlog);
  $$("#abas-site button").forEach((b) => b.classList.toggle("on", b.dataset.aba === aba));
  abaCompartilhar();
};
function copiar(txt) {
  const ok = () => toast("copiado");
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(txt).then(ok);
  const t = document.createElement("textarea");
  t.value = txt;
  document.body.appendChild(t);
  t.select();
  try {
    document.execCommand("copy");
    ok();
  } catch (e) {
    prompt("Copie o link:", txt);
  }
  t.remove();
}
function enviarLink(url, nome) {
  const texto = `Acesse ${nome}: ${url}`;
  if (navigator.share) return navigator.share({ title: nome, text: texto, url }).catch(() => {
  });
  window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
}
async function abaCompartilhar() {
  var _a, _b;
  const c = $("#aba-corpo"), s = sAtual, w = pode("admin", "dev");
  c.innerHTML = '<p class="c-muted">carregando\u2026</p>';
  let links = [], pubs = [];
  try {
    const r = await api("comp_listar", { query: "&nome=" + encodeURIComponent(s.nome) });
    links = r.links;
    pubs = r.publicos || [];
  } catch (x) {
    c.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`;
    return;
  }
  const base = urlExterna();
  c.innerHTML = `
    <section class="pub"><h4>\u{1F310} endere\xE7o p\xFAblico do site</h4>
      <p class="c-muted">Um endere\xE7o fixo e f\xE1cil de lembrar que abre <b>direto no site</b>, sem o login do painel \u2014 \xE9 o que voc\xEA manda para as pessoas. (O site ainda pode ter o login pr\xF3prio dele.)</p>
      ${pubs.length ? `<ul class="links-comp">${pubs.map((p) => `<li><div class="lc-top"><b class="mono sel">${esc(p.url)}</b></div>
        <small class="c-muted">aberto ${tempo(p.criado)} por ${esc(p.por)}</small>
        <div class="acts-row"><button class="btn btn-sm" data-ccopy="${esc(p.url)}">copiar</button><button class="btn btn-sm" data-cenviar="${esc(p.url)}">enviar\u2026</button>
        ${w ? `<button class="btn btn-sm btn-danger" data-pubrem="${esc(p.slug)}">fechar</button>` : ""}</div></li>`).join("")}</ul>` : ""}
      ${w ? `<form id="f-pub" class="form-inline" style="margin-top:4px"><span class="mono c-muted">${esc(base.replace(/^https?:\/\//, ""))}/</span>
        <input name="slug" value="${pubs.length ? "" : esc(s.nome)}" placeholder="palavra (ex.: ${esc(s.nome)})" pattern="[a-z0-9][a-z0-9\\-]{1,29}" required spellcheck="false" style="max-width:220px">
        <button class="btn btn-primary">${pubs.length ? "adicionar outro" : "abrir endere\xE7o"}</button></form>` : ""}
    </section>
    <div style="height:14px"></div>`;
  c.insertAdjacentHTML("beforeend", `
    ${w ? `<section class="pub"><h4>\u{1F517} novo link de compartilhamento</h4>
      <p class="c-muted">Quem receber o link abre o site <b>sem precisar do login do painel</b>. D\xE1 para p\xF4r prazo, senha e deixar baixar os arquivos.</p>
      <form id="f-comp" class="grid" style="gap:12px">
        <div class="field">validade<div class="chips" id="comp-dias">${VALIDADES.map(([d, t]) => `<button type="button" class="chip ${d === 7 ? "on" : ""}" data-dias="${d}">${t}</button>`).join("")}</div></div>
        <label class="field">senha do link (opcional)<input name="senha" type="text" placeholder="deixe vazio para abrir direto" autocomplete="off" spellcheck="false"></label>
        <label class="field">anota\xE7\xE3o (opcional)<input name="nota" placeholder="ex.: professor, cliente, banca" maxlength="60"></label>
        <label class="toggle"><input type="checkbox" name="baixar"><i></i>permitir baixar os arquivos do site (.zip)</label>
        <label class="toggle"><input type="checkbox" name="banco"><i></i>incluir o banco de dados no .zip</label>
        <button class="btn btn-primary">criar link</button>
      </form></section>` : ""}
    <h4 style="margin:18px 0 8px">links ativos</h4>
    <ul class="links-comp">${links.length ? links.map((l) => `
      <li class="${l.ativo ? "" : "expirado"}">
        <div class="lc-top"><b class="mono sel">${esc(l.url)}</b>${l.nota ? `<span class="tag">${esc(l.nota)}</span>` : ""}</div>
        <small class="c-muted">${l.ativo ? l.expira ? "vale at\xE9 " + new Date(l.expira * 1e3).toLocaleString("pt-BR") : "sem prazo" : "expirado"}
          ${l.senha ? " \xB7 \u{1F512} com senha" : ""}${l.baixar ? " \xB7 \u2913 pode baixar" + (l.baixar_banco ? " (com banco)" : "") : ""}
          \xB7 ${l.acessos} acesso(s)${l.downloads ? ` \xB7 ${l.downloads} download(s)` : ""} \xB7 criado ${tempo(l.criado)} por ${esc(l.por)}</small>
        <div class="acts-row">
          <button class="btn btn-sm" data-ccopy="${esc(l.url)}">copiar link do site</button>
          <button class="btn btn-sm" data-ccopy="${esc(l.pagina)}" title="p\xE1gina com senha / bot\xE3o de baixar">copiar p\xE1gina do link</button>
          <button class="btn btn-sm" data-cenviar="${esc(l.senha || l.baixar ? l.pagina : l.url)}">enviar\u2026</button>
          ${w ? `<button class="btn btn-sm btn-danger" data-crevogar="${esc(l.token)}">remover</button>` : ""}
        </div>
      </li>`).join("") : '<li class="c-muted">nenhum link ainda \u2014 o site s\xF3 abre com o login do painel.</li>'}</ul>

    <section class="pub" style="margin-top:18px"><h4>\u2913 exportar os arquivos do site</h4>
      <p class="c-muted">Baixa tudo o que est\xE1 no servidor${s.java ? " (inclusive o .jar)" : ""} num .zip \u2014 para guardar c\xF3pia ou recuperar se perder no seu computador.</p>
      <div class="acts-row">
        <a class="btn btn-primary" href="api?a=site_exportar&nome=${encodeURIComponent(s.nome)}&banco=1">baixar .zip com banco</a>
        <a class="btn" href="api?a=site_exportar&nome=${encodeURIComponent(s.nome)}&banco=0">s\xF3 os arquivos</a>
      </div></section>`);
  (_a = $("#f-pub")) == null ? void 0 : _a.addEventListener("submit", async (e) => {
    e.preventDefault();
    const slug = e.target.slug.value.trim().toLowerCase();
    try {
      const r = await post("pub_salvar", { nome: s.nome, slug });
      copiar(r.url);
      toast("endere\xE7o aberto e copiado");
      abaCompartilhar();
    } catch (x) {
      toast(x.message, "err");
    }
  });
  let dias = 7;
  (_b = $("#comp-dias")) == null ? void 0 : _b.addEventListener("click", (e) => {
    const b = e.target.closest("[data-dias]");
    if (!b) return;
    dias = +b.dataset.dias;
    $$("#comp-dias .chip").forEach((x) => x.classList.toggle("on", x === b));
  });
  const f = $("#f-comp");
  if (f) {
    f.baixar.onchange = () => {
      f.banco.disabled = !f.baixar.checked;
      if (!f.baixar.checked) f.banco.checked = false;
    };
    f.banco.disabled = true;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const b = f.querySelector("button.btn-primary");
      b.disabled = true;
      try {
        const r = await post("comp_criar", { nome: s.nome, dias, senha: f.senha.value.trim(), nota: f.nota.value.trim(), baixar: f.baixar.checked, baixar_banco: f.banco.checked });
        copiar(f.senha.value.trim() || f.baixar.checked ? r.pagina : r.url);
        toast("link criado e copiado");
        abaCompartilhar();
      } catch (x) {
        toast(x.message, "err");
        b.disabled = false;
      }
    };
  }
}
document.addEventListener("click", async (e) => {
  const ab = e.target.closest("[data-abrir-aba]");
  if (ab) mostrarAba(ab.dataset.abrirAba);
  const cp = e.target.closest("[data-ccopy]"), en = e.target.closest("[data-cenviar]"), rv = e.target.closest("[data-crevogar]"), pr = e.target.closest("[data-pubrem]");
  if (pr && confirm("Fechar este endere\xE7o p\xFAblico? Quem tiver o link n\xE3o abre mais o site.")) {
    try {
      await post("pub_remover", { slug: pr.dataset.pubrem });
      toast("endere\xE7o fechado");
      abaCompartilhar();
    } catch (x) {
      toast(x.message, "err");
    }
  }
  if (cp) copiar(cp.dataset.ccopy);
  if (en) enviarLink(en.dataset.cenviar, sAtual ? sAtual.nome : "site");
  if (rv && confirm("Remover este link? Quem tiver o endere\xE7o n\xE3o consegue mais abrir.")) {
    try {
      await post("comp_revogar", { token: rv.dataset.crevogar });
      toast("link removido");
      abaCompartilhar();
    } catch (x) {
      toast(x.message, "err");
    }
  }
  const ap = e.target.closest("[data-mestre-aplicar]");
  if (ap) {
    ap.disabled = true;
    try {
      const r = await post("mestre_aplicar", { nome: ap.dataset.mestreAplicar });
      const lista = Object.entries(r.resultados);
      const ok = lista.filter(([, v]) => v.ok).length;
      toast(lista.length === 1 ? lista[0][1].msg : `login mestre: ${ok} de ${lista.length} sites com banco de usu\xE1rios`, lista.some(([, v]) => v.ok) ? "ok" : "err");
      mestreRes = Object.assign(mestreRes, r.resultados);
      if (st.view === "usuarios") cartaoMestre();
      else caixaLoginMestre();
    } catch (x) {
      toast(x.message, "err");
    }
    ap.disabled = false;
  }
});
let mestreCache = null;
async function infoMestre(forcar) {
  if (!mestreCache || forcar) mestreCache = await api("mestre_info");
  return mestreCache;
}
async function caixaLoginMestre() {
  if (st.papel !== "admin" || !sAtual) return;
  const c = $("#aba-corpo");
  if (!c || abaAtual !== "visao") return;
  try {
    const m = await infoMestre(true), info = m.sites[sAtual.nome];
    if (abaAtual !== "visao" || $("#caixa-mestre")) return;
    c.insertAdjacentHTML("beforeend", `<section class="pub" id="caixa-mestre" style="margin-top:16px"><h4>\u{1F511} login do sistema (mestre)</h4>
      ${info ? `<ul class="kv"><li><span>usu\xE1rio</span><b class="mono sel">${esc(m.login)}</b></li>
        <li><span>senha</span><b class="mono"><span class="sel" data-oculto="${esc(m.senha)}">\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022</span> <button class="btn btn-sm" data-mostrar>mostrar</button></b></li>
        <li><span>onde</span><b>tabela ${esc(info.tabela)}${info.papel ? " \xB7 perfil " + esc(info.papel) : ""} \xB7 ${tempo(info.quando)}</b></li></ul>
        <p class="hint">Use para entrar no sistema e criar os usu\xE1rios de verdade por l\xE1. N\xE3o aparece nas p\xE1ginas do site.</p>` : `<p class="c-muted">Cria no banco deste sistema um administrador com o login mestre (<b class="mono">${esc(m.login)}</b>), para voc\xEA conseguir entrar e criar os usu\xE1rios.</p>`}
      <div class="acts-row"><button class="btn ${info ? "" : "btn-primary"}" data-mestre-aplicar="${esc(sAtual.nome)}">${info ? "reaplicar" : "criar login mestre neste sistema"}</button></div></section>`);
  } catch (e) {
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-mostrar]");
  if (!b) return;
  const s = b.parentElement.querySelector("[data-oculto]");
  const ver = b.textContent === "mostrar";
  s.textContent = ver ? s.dataset.oculto : "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  b.textContent = ver ? "esconder" : "mostrar";
});
let mestreRes = {};
async function cartaoMestre() {
  if (st.papel !== "admin") return;
  const v = $("#v-usuarios"), ref = v && v.querySelector(".papeis-info");
  if (!ref) return;
  let el = $("#card-mestre");
  if (!el) {
    ref.insertAdjacentHTML("beforebegin", '<article class="card" id="card-mestre" style="margin-bottom:16px"></article>');
    el = $("#card-mestre");
  }
  try {
    const m = await infoMestre(true), sis = Object.entries(m.sistemas || {});
    const comBanco = sis.filter(([, b]) => b).length;
    const linha = ([n, banco]) => {
      const i = m.sites[n], r = mestreRes[n];
      let est;
      if (!banco) est = '<span class="c-muted">sem banco de dados \u2014 o login \xE9 do pr\xF3prio c\xF3digo</span>';
      else if (r && !r.ok) est = `<span class="c-red">\u2718 ${esc(r.msg)}</span>`;
      else if (i) est = `<span class="c-green">\u2714 cadastrado</span> <small class="c-muted">tabela ${esc(i.tabela)}${i.papel ? " \xB7 perfil " + esc(i.papel) : ""} \xB7 senha em ${esc(i.senha)} \xB7 ${tempo(i.quando)}</small>`;
      else est = '<span class="c-yellow">ainda n\xE3o cadastrado</span>';
      return `<li><span class="mono">${esc(n)}</span><b>${est}${banco ? ` <button class="btn btn-sm" data-mestre-aplicar="${esc(n)}">${i ? "recadastrar" : "cadastrar"}</button>` : ""}</b></li>`;
    };
    el.innerHTML = `<header class="card-h"><h2>\u{1F511} login mestre dos sistemas</h2></header>
      <p class="c-muted" style="margin-top:0">Escolha um login e uma senha: o painel cadastra esse administrador direto no banco de cada sistema hospedado (Spring, PHP\u2026), no formato de senha que o sistema usa. Serve para entrar e criar os usu\xE1rios de verdade. N\xE3o aparece nas p\xE1ginas dos sites.</p>
      <form id="f-mestre" class="grid" style="gap:10px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));align-items:end">
        <label class="field">login a usar em todos os sistemas<input name="login" value="${esc(m.login)}" spellcheck="false" autocomplete="off" placeholder="ex.: admin@minhaescola.com"></label>
        <label class="field">senha (m\xEDn. 8)<div class="form-inline"><input name="senha" type="password" value="${esc(m.senha)}" autocomplete="new-password" minlength="8"><button type="button" class="btn btn-sm" id="mestre-ver">mostrar</button></div></label>
        <button class="btn btn-primary"${comBanco ? "" : " disabled"}>salvar e cadastrar ${comBanco === 1 ? "no sistema" : `em todos (${comBanco})`}</button>
      </form>
      <h4 style="margin:16px 0 6px">sistemas</h4>
      <ul class="kv">${sis.length ? sis.map(linha).join("") : '<li class="c-muted">nenhum site acoplado ainda</li>'}</ul>
      <p class="hint">Se o login mudar, o usu\xE1rio antigo \xE9 renomeado (n\xE3o fica um administrador esquecido no banco).</p>`;
    $("#mestre-ver").onclick = () => {
      const i = $("#f-mestre").senha;
      i.type = i.type === "password" ? "text" : "password";
      $("#mestre-ver").textContent = i.type === "password" ? "mostrar" : "esconder";
    };
    $("#f-mestre").onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, b = f.querySelector("button.btn-primary");
      b.disabled = true;
      b.textContent = "cadastrando\u2026";
      try {
        const r = await post("mestre_salvar", { login: f.login.value.trim(), senha: f.senha.value, todos: 1 });
        mestreRes = r.resultados || {};
        toast(r.msg, Object.values(mestreRes).some((x) => !x.ok) ? "err" : "ok");
      } catch (x) {
        toast(x.message, "err");
      }
      cartaoMestre();
    };
  } catch (x) {
    el.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`;
  }
}
const _carregarUsuariosV3 = carregarUsuarios;
carregarUsuarios = async function() {
  cartaoMestre();
  return _carregarUsuariosV3();
};
