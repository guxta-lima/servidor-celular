const NIVEL = { critico: ["crit", "cr\xEDtico"], aviso: ["avis", "aviso"], info: ["info", "info"] };
let sinoAberto = false, ultimosNaoLidos = -1;
(function montarSino() {
  const top = $(".top-r");
  if (!top || $("#sino")) return;
  top.insertAdjacentHTML("afterbegin", `<button class="icon-btn sino" id="sino" title="notifica\xE7\xF5es" aria-label="notifica\xE7\xF5es">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
      <b class="sino-n" id="sino-n" hidden>0</b></button>`);
  document.body.insertAdjacentHTML("beforeend", `<aside class="sino-painel" id="sino-painel" hidden>
      <header><b>notifica\xE7\xF5es</b><span class="c-muted mono" id="sino-vigia"></span>
        <span class="sino-acts"><button class="btn btn-sm" id="sino-agora" title="conferir agora">conferir</button><button class="btn btn-sm" id="sino-lidas">marcar lidas</button></span></header>
      <div id="sino-corpo"><p class="c-muted" style="padding:16px">carregando\u2026</p></div></aside>`);
  $("#sino").onclick = (e) => {
    e.stopPropagation();
    alternarSino();
    pedirPermissao();
  };
  $("#sino-lidas").onclick = async () => {
    try {
      await post("alertas_lidos", {});
      ultimosNaoLidos = 0;
      badge(0);
      abrirSino();
    } catch (x) {
      toast(x.message, "err");
    }
  };
  $("#sino-agora").onclick = async (e) => {
    e.target.disabled = true;
    try {
      await post("alertas_vigiar", {});
      await abrirSino();
      toast("conferido agora");
    } catch (x) {
      toast(x.message, "err");
    }
    e.target.disabled = false;
  };
  document.addEventListener("click", (e) => {
    if (sinoAberto && !e.target.closest("#sino-painel") && !e.target.closest("#sino")) fecharSino();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && sinoAberto) fecharSino();
  });
  setInterval(checarSino, 4e3);
  checarSino();
})();
function badge(n) {
  const b = $("#sino-n");
  if (!b) return;
  b.hidden = !n;
  b.textContent = n > 99 ? "99+" : n;
  $("#sino").classList.toggle("tem", n > 0);
}
function checarSino() {
  const n = st.status && typeof st.status.alertas === "number" ? st.status.alertas : null;
  if (n === null) return;
  if (n !== ultimosNaoLidos) {
    if (ultimosNaoLidos >= 0 && n > ultimosNaoLidos) notificarNavegador();
    ultimosNaoLidos = n;
    badge(n);
    if (sinoAberto) abrirSino();
  }
}
function alternarSino() {
  sinoAberto ? fecharSino() : abrirSino();
}
function fecharSino() {
  sinoAberto = false;
  $("#sino-painel").hidden = true;
}
async function abrirSino() {
  sinoAberto = true;
  $("#sino-painel").hidden = false;
  try {
    const j = await api("alertas");
    $("#sino-vigia").textContent = j.vigia ? j.ultima ? "vigia \xB7 " + tempo(new Date(j.ultima * 1e3).toISOString()) : "vigia ligado" : "\u26A0 vigia parado";
    const item = (a, aberto) => `<li class="al ${NIVEL[a.nivel][0]} ${a.novo ? "novo" : ""} ${a.resolvido && !aberto ? "ok" : ""}">
        <i></i><div><b>${esc(a.titulo)}</b>${a.det ? `<small>${esc(a.det)}</small>` : ""}
        <span class="mono">${NIVEL[a.nivel][1]} \xB7 ${tempo(new Date(a.t * 1e3).toISOString())}${a.resolvido && !aberto ? " \xB7 resolvido" : ""}</span></div></li>`;
    const abertos = j.abertos.filter((a) => a.nivel !== "info" || true);
    $("#sino-corpo").innerHTML = `
      <h5>agora ${abertos.length ? `<span class="tag">${abertos.length}</span>` : ""}</h5>
      <ul class="al-lista">${abertos.length ? abertos.map((a) => item(a, true)).join("") : '<li class="vazio">\u2714 tudo certo no servidor</li>'}</ul>
      <h5>hist\xF3rico</h5>
      <ul class="al-lista">${j.historico.length ? j.historico.slice(0, 40).map((a) => item(a, false)).join("") : '<li class="vazio">nada ainda</li>'}</ul>`;
  } catch (x) {
    $("#sino-corpo").innerHTML = `<p class="c-muted" style="padding:16px">${esc(x.message)}</p>`;
  }
}
function pedirPermissao() {
  try {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
  } catch (e) {
  }
}
async function notificarNavegador() {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const j = await api("alertas");
    const novos = j.historico.filter((a) => a.novo && a.nivel !== "info").slice(0, 3);
    novos.forEach((a) => new Notification((a.nivel === "critico" ? "\u{1F534} " : "\u{1F7E1} ") + a.titulo, { body: a.det || "servidor A5", tag: a.id }));
  } catch (e) {
  }
}
async function cartaoProtecoes() {
  if (st.papel !== "admin") return;
  const grid = $("#v-seguranca .grid");
  if (!grid) return;
  let el = $("#card-protecoes");
  if (!el) {
    grid.insertAdjacentHTML("afterbegin", '<article class="card" id="card-protecoes"></article><article class="card" id="card-rede"></article>');
    el = $("#card-protecoes");
  }
  try {
    const j = await api("alertas_seguranca"), r = j.resumo;
    const nomes = { painel: "painel", caminho: "caminho at\xE9 o celular", rede: "rede local", dados: "dados", aparelho: "aparelho" };
    const grupos = {};
    j.itens.forEach((x) => (grupos[x.grupo] = grupos[x.grupo] || []).push(x));
    el.innerHTML = `<header class="card-h"><h2>prote\xE7\xF5es do servidor</h2><span class="mono c-muted">\u2714 ${r.ok} \xB7 \u26A0 ${r.atencao} \xB7 \u2718 ${r.ruim}</span></header>
      ${Object.entries(grupos).map(([g, xs]) => `<h5 class="prot-g">${nomes[g] || g}</h5><ul class="prot">${xs.map((x) => `
        <li class="${x.estado}"><i>${x.estado === "ok" ? "\u2714" : x.estado === "ruim" ? "\u2718" : "!"}</i><div><b>${esc(x.nome)}</b><small>${esc(x.det)}</small></div></li>`).join("")}</ul>`).join("")}`;
  } catch (x) {
    el.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`;
  }
  cartaoRede();
}
async function cartaoRede() {
  var _a;
  const el = $("#card-rede");
  if (!el) return;
  try {
    const j = await api("rede_info"), a = j.atual;
    const jaConfia = a.faixa && j.redes.some((r) => r.faixa === a.faixa);
    el.innerHTML = `<header class="card-h"><h2>firewall da rede local</h2></header>
      <p class="c-muted" style="margin-top:0">Quem est\xE1 no mesmo Wi-Fi do celular pode abrir o painel e os sites direto pelo IP. Fora das redes confi\xE1veis o celular n\xE3o responde \u2014 o acesso continua pelo dom\xEDnio e pelo app.</p>
      <ul class="kv"><li><span>rede atual</span><b>${esc(a.tipo)} \xB7 ${esc(a.ip || "sem IP")} ${a.faixa ? "\xB7 " + esc(a.faixa) : ""} \xB7 ${a.confiavel ? '<span class="c-ok">confi\xE1vel</span>' : '<span class="c-err">bloqueada</span>'}</b></li></ul>
      <div class="field" style="margin-top:12px">quem pode acessar pela rede local<div class="chips" id="rede-modo">
        ${[["confiaveis", "s\xF3 redes confi\xE1veis"], ["nenhuma", "ningu\xE9m (s\xF3 dom\xEDnio)"], ["todas", "qualquer Wi-Fi"]].map(([m, t]) => `<button class="chip ${j.modo === m ? "on" : ""}" data-rmodo="${m}">${t}</button>`).join("")}</div></div>
      <h5 class="prot-g">redes confi\xE1veis</h5>
      <ul class="kv">${j.redes.map((r, i) => `<li><span>${esc(r.nome)}</span><b class="mono">${esc(r.faixa)} <button class="btn btn-sm" data-rdel="${i}">remover</button></b></li>`).join("") || '<li class="c-muted">nenhuma</li>'}</ul>
      ${a.faixa && !jaConfia ? `<button class="btn" style="margin-top:10px" id="rede-confiar">confiar nesta rede (${esc(a.faixa)})</button>` : ""}`;
    const salvar = async (dados) => {
      try {
        toast((await post("rede_salvar", dados)).msg);
        cartaoProtecoes();
      } catch (x) {
        toast(x.message, "err");
      }
    };
    $("#rede-modo").onclick = (e) => {
      const b = e.target.closest("[data-rmodo]");
      if (!b) return;
      if (b.dataset.rmodo === "todas" && !confirm("Liberar em qualquer Wi-Fi? Em rede p\xFAblica, qualquer um na mesma rede enxerga o painel e os sites.")) return;
      salvar({ modo: b.dataset.rmodo, redes: j.redes });
    };
    el.querySelectorAll("[data-rdel]").forEach((b) => b.onclick = () => {
      if (confirm("Remover esta rede das confi\xE1veis?")) salvar({ modo: j.modo, redes: j.redes.filter((_, i) => i !== +b.dataset.rdel) });
    });
    (_a = $("#rede-confiar")) == null ? void 0 : _a.addEventListener("click", () => {
      const nome = prompt("Nome desta rede (ex.: Casa, Faculdade):", "Rede");
      if (nome === null) return;
      salvar({ modo: j.modo, redes: [...j.redes, { faixa: a.faixa, nome: nome.trim() || "Rede" }] });
    });
  } catch (x) {
    el.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`;
  }
}
const _carregarSegurancaV4 = carregarSeguranca;
carregarSeguranca = async function() {
  await _carregarSegurancaV4();
  cartaoProtecoes();
};
