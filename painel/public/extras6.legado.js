const tamanho = (b) => b > 1073741824 ? (b / 1073741824).toFixed(1) + " GB" : b > 1048576 ? Math.round(b / 1048576) + " MB" : Math.round(b / 1024) + " KB";
const dataHora = (s) => s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "\u2014";
function cartaoManut(id, onde = "#v-sistema .grid") {
  const g = $(onde);
  if (!g) return null;
  let el = $("#" + id);
  if (!el) {
    g.insertAdjacentHTML("beforeend", `<article class="card" id="${id}"></article>`);
    el = $("#" + id);
  }
  return el;
}
async function cartaoBackup() {
  if (st.papel !== "admin") return;
  const el = cartaoManut("card-backup");
  if (!el) return;
  try {
    const b = await api("backup_info"), c = b.config, e = b.estado || {};
    const ult = b.lista[0];
    el.innerHTML = `<header class="card-h"><h2>\u{1F4BE} backups</h2>
        <button class="btn btn-sm btn-primary" id="bk-agora" ${b.rodando ? "disabled" : ""}>${b.rodando ? "fazendo backup\u2026" : "fazer backup agora"}</button></header>
      <p class="c-muted" style="margin-top:0">Sites, bancos, usu\xE1rios e configura\xE7\xE3o num arquivo s\xF3. O app do Windows copia o \xFAltimo para o PC sozinho.</p>
      <ul class="kv">
        <li><span>\xFAltimo</span><b>${ult ? `${dataHora(ult.quando)} \xB7 ${tamanho(ult.tamanho)}` : '<span class="c-yellow">nenhum ainda</span>'}</b></li>
        <li><span>resultado</span><b>${e.resultado === "erro" ? `<span class="c-red">\u2718 ${esc(e.msg || "")}</span>` : e.resultado === "ok" ? `<span class="c-green">\u2714 ${esc(e.msg || "")} em ${e.segundos}s</span>` : "\u2014"}</b></li>
        <li><span>agenda</span><b><label class="chk"><input type="checkbox" id="bk-ligado" ${c.ligado ? "checked" : ""}> todo dia \xE0s</label>
          <select id="bk-hora">${[...Array(24).keys()].map((h) => `<option value="${h}" ${h === c.hora ? "selected" : ""}>${String(h).padStart(2, "0")}h</option>`).join("")}</select>
          \xB7 guardar <select id="bk-manter">${[3, 5, 7, 14, 30].map((n) => `<option ${n === c.manter ? "selected" : ""}>${n}</option>`).join("")}</select></b></li>
        <li><span>espa\xE7o livre</span><b>${tamanho(b.livre)}</b></li>
      </ul>
      ${b.lista.length ? `<details style="margin-top:10px"><summary class="c-muted">${b.lista.length} backup(s) guardados</summary><ul class="kv">${b.lista.map((x) => `<li><span class="mono">${esc(x.nome)}</span><b>${tamanho(x.tamanho)} <a class="btn btn-sm" href="api?a=backup_baixar&nome=${encodeURIComponent(x.nome)}">baixar</a>
         <button class="btn btn-sm" data-bk-apagar="${esc(x.nome)}">apagar</button></b></li>`).join("")}</ul></details>` : ""}
      <p class="hint">Restaurar (no Termux): <code>tar xzf ARQUIVO -C ~</code> e <code>mariadb -u root &lt; ~/bancos.sql</code></p>`;
    $("#bk-agora").onclick = async () => {
      try {
        toast((await post("backup_agora", {})).msg);
        setTimeout(cartaoBackup, 2500);
        setTimeout(cartaoBackup, 2e4);
      } catch (x) {
        toast(x.message, "err");
      }
    };
    const salvar = async () => {
      try {
        toast((await post("backup_config", { ligado: $("#bk-ligado").checked, hora: +$("#bk-hora").value, manter: +$("#bk-manter").value })).msg);
      } catch (x) {
        toast(x.message, "err");
      }
    };
    ["#bk-ligado", "#bk-hora", "#bk-manter"].forEach((s) => $(s).onchange = salvar);
    if (b.rodando) setTimeout(cartaoBackup, 5e3);
  } catch (x) {
    el.innerHTML = `<header class="card-h"><h2>\u{1F4BE} backups</h2></header><p class="c-muted">${esc(x.message)}</p>`;
  }
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-bk-apagar]");
  if (!b) return;
  if (!confirm(`Apagar o backup ${b.dataset.bkApagar}? N\xE3o d\xE1 para desfazer.`)) return;
  try {
    toast((await post("backup_apagar", { nome: b.dataset.bkApagar })).msg);
    cartaoBackup();
  } catch (x) {
    toast(x.message, "err");
  }
});
let atualizandoTimer = null;
async function cartaoAtualizar(forcar) {
  if (st.papel !== "admin") return;
  const el = cartaoManut("card-atualizar");
  if (!el) return;
  try {
    const a = await api("atualizar_info", { query: forcar ? "&forcar=1" : "" }), g = a.github || {}, est = a.estado || {};
    const rodando = est.estado === "rodando" && Date.now() - new Date(est.quando) < 10 * 6e4;
    el.innerHTML = `<header class="card-h"><h2>\u2B06\uFE0F atualizar o servidor</h2><button class="btn btn-sm" id="atu-conferir">procurar agora</button></header>
      <ul class="kv">
        <li><span>instalada</span><b>${a.atual.versao ? esc(a.atual.versao) + " \xB7 " + dataHora(a.atual.quando) : '<span class="c-muted">instalada \xE0 m\xE3o (sem n\xFAmero)</span>'}</b></li>
        <li><span>mais nova</span><b>${g.tag ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.tag)}</a> \xB7 ${dataHora(g.publicada)}` : `<span class="c-muted">${esc(g.erro || "\u2014")}</span>`}</b></li>
      </ul>
      ${rodando ? `<div class="passo-atu"><b>${esc(est.texto)}</b><div class="barra"><i style="width:${Math.round(est.etapa / 7 * 100)}%"></i></div></div>` : est.estado === "erro" ? `<p class="c-red">\u2718 ${esc(est.texto)}</p>` : est.estado === "ok" ? `<p class="c-green">\u2714 ${esc(est.texto)}</p>` : ""}
      ${!rodando && a.tem_nova ? `<p>Tem vers\xE3o nova. A atualiza\xE7\xE3o troca o painel e os scripts; <b>n\xE3o mexe</b> em sites, bancos, senhas e configura\xE7\xF5es. Antes, guarda uma c\xF3pia; se algo falhar, volta sozinha.</p>
        <button class="btn btn-primary" id="atu-aplicar">atualizar para ${esc(g.tag)}</button>` : !rodando && g.tag ? '<p class="c-muted">Voc\xEA est\xE1 na vers\xE3o mais nova.</p>' : ""}
      ${g.notas && a.tem_nova ? `<details style="margin-top:8px"><summary class="c-muted">o que mudou</summary><pre class="mono" style="white-space:pre-wrap">${esc(g.notas)}</pre></details>` : ""}`;
    $("#atu-conferir").onclick = () => cartaoAtualizar(true);
    const ap = $("#atu-aplicar");
    if (ap) ap.onclick = async () => {
      if (!confirm(`Atualizar o servidor para ${g.tag}? O painel pode ficar fora do ar por alguns segundos.`)) return;
      try {
        toast((await post("atualizar_aplicar", { versao: g.tag })).msg);
        acompanharAtualizacao();
      } catch (x) {
        toast(x.message, "err");
      }
    };
    if (rodando) acompanharAtualizacao();
  } catch (x) {
    el.innerHTML = `<header class="card-h"><h2>\u2B06\uFE0F atualizar o servidor</h2></header><p class="c-muted">${esc(x.message)}</p>`;
  }
}
function acompanharAtualizacao() {
  clearTimeout(atualizandoTimer);
  atualizandoTimer = setTimeout(async () => {
    try {
      const e = (await api("atualizar_estado")).estado || {};
      if (e.estado === "ok") {
        toast(e.texto);
        setTimeout(() => location.reload(), 1500);
        return;
      }
      if (e.estado === "erro") {
        toast(e.texto, "err");
        cartaoAtualizar();
        return;
      }
    } catch (e) {
    }
    cartaoAtualizar();
  }, 2500);
}
async function cartaoAvisos() {
  if (st.papel !== "admin") return;
  const el = cartaoManut("card-avisos");
  if (!el) return;
  try {
    const a = await api("avisos_info");
    const ligado = a.telegram_tem_token && a.telegram_chat || a.ntfy_topico;
    el.innerHTML = `<header class="card-h"><h2>\u{1F4E3} avisos no seu celular</h2><span class="tag ${ligado ? "" : "tag-off"}">${ligado ? "ligados" : "desligados"}</span></header>
      <p class="c-muted" style="margin-top:0">Quando o vigia achar um problema (servidor caiu, disco cheio, ataque de login), al\xE9m do sininho manda uma mensagem para voc\xEA \u2014 de qualquer lugar.</p>
      <form id="f-avisos" class="grid" style="gap:10px">
        <details ${a.ntfy_topico ? "open" : ""}><summary><b>ntfy</b> <span class="c-muted">\u2014 o mais f\xE1cil: sem cadastro, gr\xE1tis</span></summary>
          <ol class="c-muted" style="margin:8px 0 8px 18px;padding:0">
            <li>Instale o app <b>ntfy</b> no seu celular do dia a dia: <a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Play Store</a>
              \xB7 <a href="https://f-droid.org/packages/io.heckel.ntfy/" target="_blank" rel="noopener">F-Droid</a> \xB7 <a href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a></li>
            <li>Assine o t\xF3pico abaixo: no app, <b>+</b> e digite o nome \u2014 ou, abrindo este painel no celular, toque em <b>assinar com um toque</b>.
              O nome \xE9 como uma senha: quem souber, recebe.</li>
            <li>Toque em <b>testar</b>. Pelo app do Windows d\xE1 para fazer tudo isso plugando o celular no cabo.</li></ol>
          ${a.ntfy_topico ? `<p class="acts-row" style="margin:0 0 8px"><a class="btn btn-sm btn-primary" href="ntfy://${esc(a.ntfy_servidor.replace(/^https?:\/\//, ""))}/${esc(a.ntfy_topico)}">assinar com um toque (no celular)</a>
            <button type="button" class="btn btn-sm" data-ccopy="${esc(a.ntfy_topico)}">copiar o t\xF3pico</button>
            <a class="btn btn-sm" href="${esc(a.ntfy_servidor)}/${esc(a.ntfy_topico)}" target="_blank" rel="noopener">ver no navegador \u2197</a></p>` : ""}
          <label class="field">t\xF3pico<div class="form-inline"><input name="ntfy_topico" value="${esc(a.ntfy_topico)}" placeholder="${esc(a.sugestao_topico)}" spellcheck="false">
            <button type="button" class="btn btn-sm" id="av-sugerir">gerar</button></div></label>
        </details>
        <details ${a.telegram_tem_token ? "open" : ""}><summary><b>Telegram</b> <span class="c-muted">\u2014 um bot s\xF3 seu</span></summary>
          <ol class="c-muted" style="margin:8px 0 8px 18px;padding:0">
            <li>No Telegram, abra <b>@BotFather</b> \u2192 <code>/newbot</code> \u2192 escolha um nome. Ele responde com um <b>token</b>.</li>
            <li>Cole o token aqui e salve.</li>
            <li>Abra o seu bot novo, toque em <b>Come\xE7ar</b> e depois em <b>achar meu chat</b> aqui.</li></ol>
          <label class="field">token do bot<input name="telegram_token" value="${a.telegram_tem_token ? "\u2022\u2022\u2022" : ""}" placeholder="123456789:ABC\u2026" spellcheck="false" autocomplete="off"></label>
          <label class="field">chat<div class="form-inline"><input name="telegram_chat" value="${esc(a.telegram_chat)}" placeholder="preenchido sozinho" spellcheck="false">
            <button type="button" class="btn btn-sm" id="av-chat">achar meu chat</button></div></label>
        </details>
        <label class="field">mandar<select name="nivel"><option value="aviso" ${a.nivel === "aviso" ? "selected" : ""}>problemas e avisos</option>
          <option value="critico" ${a.nivel === "critico" ? "selected" : ""}>s\xF3 problemas graves</option></select></label>
        <label class="chk"><input type="checkbox" name="resolvidos" ${a.resolvidos ? "checked" : ""}> avisar tamb\xE9m quando voltar ao normal</label>
        <div class="acts-row"><button class="btn btn-primary">salvar</button><button type="button" class="btn" id="av-testar" ${ligado ? "" : "disabled"}>testar</button></div>
      </form>`;
    const f = $("#f-avisos");
    $("#av-sugerir").onclick = () => {
      f.ntfy_topico.value = a.sugestao_topico;
    };
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        toast((await post("avisos_salvar", { ntfy_topico: f.ntfy_topico.value.trim(), telegram_token: f.telegram_token.value.trim(), telegram_chat: f.telegram_chat.value.trim(), nivel: f.nivel.value, resolvidos: f.resolvidos.checked })).msg);
        cartaoAvisos();
      } catch (x) {
        toast(x.message, "err");
      }
    };
    $("#av-chat").onclick = async () => {
      try {
        if (f.telegram_token.value.trim() && f.telegram_token.value !== "\u2022\u2022\u2022") await post("avisos_salvar", { telegram_token: f.telegram_token.value.trim() });
        const r = await post("avisos_telegram_chat", {});
        f.telegram_chat.value = r.chat;
        toast(r.msg);
        cartaoAvisos();
      } catch (x) {
        toast(x.message, "err");
      }
    };
    $("#av-testar").onclick = async () => {
      try {
        const r = await post("avisos_testar", {});
        toast(r.resultados.map((x) => `${x.canal}: ${x.ok ? "enviado \u2714" : "falhou (" + x.cod + ")"}`).join(" \xB7 "), r.resultados.every((x) => x.ok) ? "ok" : "err");
      } catch (x) {
        toast(x.message, "err");
      }
    };
  } catch (x) {
    el.innerHTML = `<header class="card-h"><h2>\u{1F4E3} avisos no seu celular</h2></header><p class="c-muted">${esc(x.message)}</p>`;
  }
}
async function cartaoDuasEtapas() {
  const g = $("#v-seguranca .grid");
  if (!g) return;
  let el = $("#card-2fa");
  if (!el) {
    g.insertAdjacentHTML("afterbegin", '<article class="card" id="card-2fa"></article>');
    el = $("#card-2fa");
  }
  try {
    const t = await api("totp_info");
    el.innerHTML = `<header class="card-h"><h2>\u{1F510} login em duas etapas</h2><span class="tag ${t.ativo ? "" : "tag-off"}">${t.ativo ? "ligado" : "desligado"}</span></header>
      <p class="c-muted" style="margin-top:0">Al\xE9m da senha, o login pede um c\xF3digo de 6 d\xEDgitos que muda a cada 30 s no seu celular. Mesmo que a senha vaze, ningu\xE9m entra sem o seu celular.</p>
      ${t.ativo ? `<form id="f-2fa-off" class="form-inline"><input name="codigo" inputmode="numeric" maxlength="7" placeholder="c\xF3digo atual" style="max-width:140px"><button class="btn">desligar</button></form>` : `<button class="btn btn-primary" id="b-2fa">ligar para a minha conta (${esc(st.user)})</button><div id="passos-2fa"></div>`}`;
    const b = $("#b-2fa");
    if (b) b.onclick = async () => {
      try {
        const r = await post("totp_gerar", {});
        $("#passos-2fa").innerHTML = `<ol class="c-muted" style="margin:12px 0 10px 18px;padding:0">
            <li>Instale um app autenticador no celular: <b>Google Authenticator</b>, Microsoft Authenticator ou Authy.</li>
            <li>No app: <b>+</b> \u2192 <b>Inserir chave de configura\xE7\xE3o</b> (ou "digitar c\xF3digo"). Nome: <b>${esc(st.user)}</b>; chave:</li></ol>
          <p class="mono sel" style="font-size:17px;letter-spacing:.08em;word-break:break-all">${esc(r.segredo.match(/.{1,4}/g).join(" "))}</p>
          <p class="hint">Tipo: baseado em tempo. No celular d\xE1 para abrir <a href="${esc(r.uri)}">este link</a> direto no app.</p>
          <form id="f-2fa-on" class="form-inline" style="margin-top:8px"><input name="codigo" inputmode="numeric" maxlength="7" placeholder="c\xF3digo que apareceu" style="max-width:180px"><button class="btn btn-primary">confirmar e ligar</button></form>`;
        $("#f-2fa-on").onsubmit = async (e) => {
          e.preventDefault();
          try {
            toast((await post("totp_ativar", { codigo: e.target.codigo.value })).msg);
            cartaoDuasEtapas();
          } catch (x) {
            toast(x.message, "err");
          }
        };
      } catch (x) {
        toast(x.message, "err");
      }
    };
    const off = $("#f-2fa-off");
    if (off) off.onsubmit = async (e) => {
      e.preventDefault();
      try {
        toast((await post("totp_desativar", { codigo: e.target.codigo.value })).msg);
        cartaoDuasEtapas();
      } catch (x) {
        toast(x.message, "err");
      }
    };
  } catch (x) {
    el.innerHTML = `<p class="c-muted">${esc(x.message)}</p>`;
  }
}
const _carregarInfoV6 = carregarInfo;
carregarInfo = async function() {
  const r = await _carregarInfoV6.apply(this, arguments);
  cartaoBackup();
  cartaoAtualizar();
  cartaoAvisos();
  return r;
};
const _carregarSegurancaV6 = carregarSeguranca;
carregarSeguranca = async function() {
  const r = await _carregarSegurancaV6.apply(this, arguments);
  cartaoDuasEtapas();
  return r;
};
(function() {
  const b = document.getElementById("m-app");
  if (!b || /A5PainelApp\//.test(navigator.userAgent)) return;
  b.hidden = false;
  b.onclick = async () => {
    try {
      const r = await fetch("api?a=app_android", { credentials: "same-origin" }).then((x) => x.json());
      if (r && r.url) location.href = r.url;
    } catch (e) {
    }
  };
})();
