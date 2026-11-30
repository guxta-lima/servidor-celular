const ENV_IGNORAR = ["node_modules", ".git", ".svn", ".hg", ".idea", ".vscode", "__MACOSX", ".gradle", ".next", ".nuxt", ".cache", ".parcel-cache", ".turbo", ".angular"];
const ENV_PRONTAS = ["dist", "build", "out", ".output/public", "_site", "www"];
const envFmt = (b) => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(2)} GB`;
const envIgnorado = (c) => c.split("/").some((p) => ENV_IGNORAR.includes(p)) || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(c);
function envDeLista(files) {
  return [...files].map((f) => ({ file: f, caminho: (f.webkitRelativePath || f.name).replace(/\\/g, "/") }));
}
async function envDeArraste(dt) {
  const itens = [...dt.items || []].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!itens.length) return envDeLista(dt.files || []);
  const r = [];
  const ler = (entrada, base) => new Promise((ok) => {
    if (entrada.isFile) entrada.file((f) => {
      r.push({ file: f, caminho: base + f.name });
      ok();
    }, () => ok());
    else if (entrada.isDirectory) {
      if (ENV_IGNORAR.includes(entrada.name)) return ok();
      const leitor = entrada.createReader(), filhos = [];
      const lote = () => leitor.readEntries(async (l) => {
        if (l.length) {
          filhos.push(...l);
          lote();
        } else {
          for (const f of filhos) await ler(f, base + entrada.name + "/");
          ok();
        }
      }, () => ok());
      lote();
    } else ok();
  });
  for (const e of itens) await ler(e, "");
  return r;
}
function envPreAnalise(lista) {
  const uteis = lista.filter((x) => !envIgnorado(x.caminho));
  const ignorados = lista.length - uteis.length;
  const total = (l) => l.reduce((s, x) => s + x.file.size, 0);
  const pre = (() => {
    const p = uteis.map((x) => x.caminho.split("/"));
    if (!p.length || p.some((x) => x.length < 2)) return "";
    const a = p[0][0];
    return p.every((x) => x[0] === a) ? a + "/" : "";
  })();
  const rel = (x) => x.caminho.slice(pre.length);
  const tem = (n) => uteis.some((x) => rel(x) === n);
  const jars = uteis.filter((x) => /\.(jar|war)$/i.test(x.caminho) && !/(-plain|-sources|-javadoc|-tests)\.(jar|war)$|(^|\/)original-/i.test(x.caminho) && (/^[^/]+$/.test(rel(x)) || /^(target|build\/libs)\/[^/]+$/.test(rel(x))));
  if (jars.length && (tem("pom.xml") || tem("build.gradle") || tem("build.gradle.kts") || uteis.every((x) => /\.(jar|war)$/i.test(x.caminho))))
    return { enviar: jars, rotulo: `App Java: ${jars.map((j) => rel(j)).join(", ")}`, deixados: lista.length - jars.length, bytes: total(jars) };
  if (tem("package.json")) for (const p of ENV_PRONTAS) {
    const dentro = uteis.filter((x) => rel(x).startsWith(p + "/"));
    if (dentro.some((x) => /(^|\/)index\.html?$/i.test(rel(x)))) {
      const env = [...dentro, ...uteis.filter((x) => rel(x) === "package.json")];
      return { enviar: env, rotulo: `Pasta pronta ${p}/ (${dentro.length} arquivos)`, deixados: lista.length - env.length, bytes: total(env) };
    }
  }
  const unico = uteis.length === 1 ? uteis[0].caminho.toLowerCase() : "";
  const rot = unico.endsWith(".zip") ? "Arquivo .zip (o servidor abre e analisa)" : /\.(jar|war)$/.test(unico) ? "Arquivo .jar" : tem("package.json") ? "Projeto Node (c\xF3digo-fonte)" : tem("pom.xml") ? "Projeto Java (Maven) \u2014 c\xF3digo-fonte" : tem("build.gradle") || tem("build.gradle.kts") ? "Projeto Java (Gradle) \u2014 c\xF3digo-fonte" : tem("index.html") || tem("index.php") || tem("index.htm") ? `Site com p\xE1gina inicial (${uteis.length} arquivos)` : `${uteis.length} arquivo(s)`;
  return { enviar: uteis, rotulo: rot, deixados: ignorados, bytes: total(uteis) };
}
function envParte(id, i, pos, blob, onProg) {
  return new Promise((ok, falha) => {
    const fd = new FormData();
    fd.append("id", id);
    fd.append("i", i);
    fd.append("pos", pos);
    fd.append("parte", blob, "parte");
    const x = new XMLHttpRequest();
    x.open("POST", "api?a=envio_parte");
    x.setRequestHeader("X-CSRF", st.csrf);
    x.upload.onprogress = (e) => onProg && onProg(e.loaded);
    x.onload = () => {
      let j = {};
      try {
        j = JSON.parse(x.responseText);
      } catch (e) {
      }
      x.status === 200 && j.ok ? ok(j) : falha(Object.assign(new Error(j.erro || `erro ${x.status}`), { fatal: x.status === 400 && !!j.erro && !/conexão/.test(j.erro) }));
    };
    x.onerror = () => falha(new Error("conex\xE3o caiu"));
    x.send(fd);
  });
}
async function envEnviar(lista, onProg, controle = {}) {
  const ini = await api("envio_iniciar", { method: "POST", body: { arquivos: lista.map((x) => ({ caminho: x.caminho, tamanho: x.file.size })) } });
  const id = ini.id, PARTE = ini.parte, total = lista.reduce((s, x) => s + x.file.size, 0) || 1;
  controle.id = id;
  let enviado = 0, prox = 0;
  const emCurso = /* @__PURE__ */ new Map();
  const informa = () => onProg && onProg((enviado + [...emCurso.values()].reduce((a, b) => a + b, 0)) / total, enviado);
  const umArquivo = async (i) => {
    const f = lista[i].file;
    for (let pos = 0; pos < f.size || pos === 0 && f.size === 0; pos += PARTE) {
      if (controle.cancelado) throw new Error("cancelado");
      const blob = f.slice(pos, Math.min(f.size, pos + PARTE));
      for (let tent = 1; ; tent++) {
        try {
          await envParte(id, i, pos, blob, (b) => {
            emCurso.set(i, b);
            informa();
          });
          break;
        } catch (e) {
          if (e.fatal || tent >= 3 || controle.cancelado) throw e;
          await new Promise((r) => setTimeout(r, 1500 * tent));
        }
      }
      emCurso.delete(i);
      enviado += blob.size;
      informa();
      if (f.size === 0) break;
    }
  };
  const trabalhador = async () => {
    while (prox < lista.length) await umArquivo(prox++);
  };
  await Promise.all([trabalhador(), trabalhador(), trabalhador()]);
  return id;
}
const envSlug = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
function gavetaPublicar(nome) {
  let lista = [], pre = null, controle = {}, analise = null;
  const sites = st.sites || [];
  gaveta("publicar no site", `
    <div class="env">
      <label class="drop" id="env-drop">
        <b>solte aqui a pasta do projeto ou os arquivos</b>
        <span>pasta inteira, .zip, .jar/.war, .html ou .php \xB7 sem limite de tamanho al\xE9m do espa\xE7o do celular</span>
        <input type="file" id="env-arqs" multiple hidden>
      </label>
      <div class="acts-row env-esc">
        <label class="btn btn-sm">escolher pasta<input type="file" id="env-pasta" webkitdirectory multiple hidden></label>
        <label class="btn btn-sm">escolher arquivos<input type="file" id="env-arqs2" multiple hidden></label>
      </div>
      <div id="env-pre" hidden></div>
      <div class="field" id="env-destino">destino
        <div class="seg" id="env-modo"><button type="button" class="${sites.length ? "on" : ""}" data-m="existe" ${sites.length ? "" : "disabled"}>site que j\xE1 existe</button><button type="button" class="${sites.length ? "" : "on"}" data-m="novo">site novo</button></div>
        <select id="env-site" class="sel-site" ${sites.length ? "" : "hidden"}>${sites.map((s) => `<option value="${esc(s.nome)}" ${s.nome === nome ? "selected" : ""}>${esc(s.nome)} \xB7 ${esc(s.tipo || "")}</option>`).join("")}</select>
        <input id="env-novo" placeholder="nome do site novo, ex.: minha-loja" spellcheck="false" autocapitalize="off" ${sites.length ? "hidden" : ""}>
      </div>
      <button class="btn btn-primary" id="env-ir" disabled>enviar e analisar</button>
      <div id="env-prog" hidden><div class="prog"><i id="env-barra"></i></div><p class="hint" id="env-prog-t"></p><button class="btn btn-sm" id="env-cancelar">cancelar</button></div>
      <div id="env-res" hidden></div>
    </div>`);
  let modo = sites.length ? "existe" : "novo";
  $("#env-modo").onclick = (e) => {
    const b = e.target.closest("[data-m]");
    if (!b || b.disabled) return;
    modo = b.dataset.m;
    $$("#env-modo button").forEach((x) => x.classList.toggle("on", x === b));
    $("#env-site").hidden = modo !== "existe";
    $("#env-novo").hidden = modo !== "novo";
  };
  const escolheu = (l) => {
    lista = l;
    if (!lista.length) return;
    pre = envPreAnalise(lista);
    if (!pre.enviar.length) {
      toast("nada para enviar: s\xF3 havia pastas ignoradas (node_modules, .git\u2026)", "err");
      return;
    }
    const pasta = lista[0].caminho.includes("/") ? lista[0].caminho.split("/")[0] : lista[0].caminho.replace(/\.[^.]+$/, "");
    if (!$("#env-novo").value) $("#env-novo").value = envSlug(pasta);
    $("#env-pre").hidden = false;
    $("#env-pre").innerHTML = `<div class="env-card"><b>${esc(pre.rotulo)}</b>
      <small>vou enviar ${pre.enviar.length} arquivo(s), ${envFmt(pre.bytes)}${pre.deixados ? ` \xB7 ficam de fora ${pre.deixados} (node_modules, .git, c\xF3digo que n\xE3o vai para o site\u2026)` : ""}</small></div>`;
    $("#env-ir").disabled = false;
  };
  $("#env-arqs").onchange = (e) => escolheu(envDeLista(e.target.files));
  $("#env-arqs2").onchange = (e) => escolheu(envDeLista(e.target.files));
  $("#env-pasta").onchange = (e) => escolheu(envDeLista(e.target.files));
  const drop = $("#env-drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => {
    e.preventDefault();
    drop.classList.add("over");
  }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => {
    e.preventDefault();
    drop.classList.remove("over");
  }));
  drop.addEventListener("drop", async (e) => {
    $("#env-pre").hidden = false;
    $("#env-pre").innerHTML = '<p class="hint">lendo a pasta\u2026</p>';
    escolheu(await envDeArraste(e.dataTransfer));
  });
  $("#env-cancelar").onclick = async () => {
    controle.cancelado = true;
    if (controle.id) api("envio_cancelar", { method: "POST", body: { id: controle.id } }).catch(() => {
    });
  };
  $("#env-ir").onclick = async () => {
    const destino = modo === "novo" ? envSlug($("#env-novo").value) : $("#env-site").value;
    if (!destino) return toast("escolha o site de destino", "err");
    if (modo === "novo" && sites.some((s) => s.nome === destino)) return toast("j\xE1 existe um site com esse nome", "err");
    $("#env-ir").disabled = true;
    $("#env-prog").hidden = false;
    $("#env-res").hidden = true;
    controle = {};
    const t0 = Date.now();
    try {
      const id = await envEnviar(pre.enviar, (f, bytes) => {
        $("#env-barra").style.transform = `scaleX(${f})`;
        const s = (Date.now() - t0) / 1e3, vel = bytes / Math.max(s, 0.5);
        $("#env-prog-t").textContent = `enviando ${Math.round(f * 100)}% de ${envFmt(pre.bytes)}` + (s > 2 && f < 1 ? ` \xB7 ${envFmt(vel)}/s \xB7 falta ~${Math.ceil((pre.bytes - bytes) / Math.max(vel, 1))} s` : "");
      }, controle);
      $("#env-prog-t").textContent = "analisando\u2026";
      analise = (await api("envio_analisar", { method: "POST", body: { id } })).analise;
      $("#env-prog").hidden = true;
      ["#env-drop", ".env-esc", "#env-ir"].forEach((sel) => {
        const el = $(sel);
        if (el) el.hidden = true;
      });
      $$("#env-destino button, #env-destino select, #env-destino input").forEach((el) => {
        el.disabled = true;
      });
      envMostrarAnalise(id, analise, modo, destino);
    } catch (x) {
      $("#env-prog").hidden = true;
      $("#env-ir").disabled = false;
      toast(controle.cancelado ? "envio cancelado" : x.message, controle.cancelado ? "ok" : "err");
    }
  };
}
function envMostrarAnalise(id, a, modo, destino) {
  var _a, _b;
  const site = (st.sites || []).find((s) => s.nome === destino);
  const virar = site && a.tipo === "java" !== (site.tipo === "java");
  const php = /PHP|Laravel|Symfony/.test(a.rotulo);
  const res = $("#env-res");
  res.hidden = false;
  res.innerHTML = `<div class="env-card ok">
      <b>${esc(a.rotulo)}</b>
      <small>${a.tipo === "java" ? a.jar ? `vai publicar ${esc(a.jar)}` : "" : `pasta publicada: ${esc(a.raiz || "(raiz do envio)")}${a.docroot ? ` \xB7 raiz p\xFAblica ${esc(a.docroot)}/` : ""} \xB7 ${a.arquivos} arquivo(s), ${envFmt(a.bytes)}`}</small>
      ${a.candidatos && a.candidatos.length > 1 ? `<label class="field">${a.tipo === "java" ? "qual .jar" : "qual pasta"}<select id="env-cand" class="sel-site">${a.candidatos.map((c) => `<option>${esc(c)}</option>`).join("")}</select></label>` : ""}
    </div>
    ${a.tipo === "java" && ((_a = a.banco) == null ? void 0 : _a.tipo) === "mysql" ? `<div class="env-card"><b>Banco de dados</b>
      <small>O app usa MySQL/MariaDB${a.banco.banco_projeto ? ` (no projeto: ${esc(a.banco.banco_projeto)})` : ""}. Se o site ainda n\xE3o tiver banco, o painel cria um s\xF3 dele e entrega ao app: n\xE3o usa o usu\xE1rio e a senha do seu PC.</small>
      <label class="field">dados do banco novo<select id="env-banco" class="sel-site"><option value="">come\xE7ar vazio${["update", "create", "create-drop"].includes(a.banco.ddl) ? " (o app cria as tabelas sozinho)" : ""}</option></select></label>
      ${a.banco.ddl && !["update", "create", "create-drop"].includes(a.banco.ddl) ? '<small class="hint">Este app n\xE3o cria as tabelas sozinho (ddl-auto=' + esc(a.banco.ddl) + "): copie os dados de um banco que j\xE1 tenha as tabelas.</small>" : ""}</div>` : ""}
    ${(a.avisos || []).map((t) => `<div class="env-aviso">${esc(t)}</div>`).join("")}
    ${a.montar ? `<div class="env-aviso">Precisa montar no celular (${esc(a.montar)}). Pode levar v\xE1rios minutos e pesa no aparelho; o recomendado \xE9 mandar a pasta pronta (dist/ ou o .jar). Se a montagem falhar, o site continua como est\xE1.</div>` : ""}
    ${virar ? `<div class="env-aviso">O site <b>${esc(destino)}</b> hoje \xE9 ${site.tipo === "java" ? "um app Java" : "um site web"} e vai virar ${a.tipo === "java" ? "um app Java" : "um site web"}. O conte\xFAdo atual fica guardado (d\xE1 para voltar).</div>` : ""}
    ${a.tipo !== "java" && !a.montar && modo === "existe" && (site == null ? void 0 : site.tipo) !== "java" ? `<label class="chk env-chk"><input type="checkbox" id="env-apagar" ${php ? "" : "checked"}><span>apagar do site os arquivos que n\xE3o vieram neste envio<small class="hint">${php ? "desmarcado: sites PHP costumam guardar os arquivos que os visitantes enviam" : "o site fica igual ao que foi enviado"}</small></span></label>` : ""}
    ${a.tipo === "java" && !site ? `<div class="field">mem\xF3ria m\xE1xima do app<div class="chips" id="env-xmx">${["128m", "200m", "256m", "384m"].map((m) => `<button type="button" class="chip ${m === "200m" ? "on" : ""}" data-v="${m}">${m}</button>`).join("")}</div></div>` : ""}
    <div class="acts-row"><button class="btn btn-primary" id="env-pub" ${a.sem_saida ? "disabled" : ""}>${a.montar ? "montar e publicar" : "publicar"} em ${esc(destino)}${modo === "novo" ? " (novo)" : ""}</button>
    <button class="btn btn-sm" id="env-desc">descartar</button></div>
    <div id="env-fim"></div>`;
  let xmx = "200m";
  if ($("#env-banco")) api("bancos").then((r) => {
    const sel = $("#env-banco");
    if (!sel) return;
    (r.bancos || []).filter((b) => !["mysql", "information_schema", "performance_schema", "sys"].includes(b.nome)).forEach((b) => {
      const o = document.createElement("option");
      o.value = b.nome;
      o.textContent = `copiar os dados de ${b.nome} (${b.tabelas} tabelas)`;
      sel.append(o);
    });
    if (a.banco.ddl && !["update", "create", "create-drop"].includes(a.banco.ddl) && [...sel.options].some((o) => o.value === a.banco.banco_projeto)) sel.value = a.banco.banco_projeto;
  }).catch(() => {
  });
  (_b = $("#env-xmx")) == null ? void 0 : _b.addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b) return;
    xmx = b.dataset.v;
    $$("#env-xmx .chip").forEach((c) => c.classList.toggle("on", c === b));
  });
  $("#env-desc").onclick = () => {
    api("envio_cancelar", { method: "POST", body: { id } }).catch(() => {
    });
    gavetaPublicar(destino);
  };
  $("#env-pub").onclick = async () => {
    var _a2, _b2;
    const b = $("#env-pub");
    b.disabled = true;
    b.textContent = a.montar ? "come\xE7ando\u2026" : "publicando\u2026";
    const corpo = { id, xmx };
    if (modo === "novo") corpo.novo_site = destino;
    else corpo.site = destino;
    const cand = (_a2 = $("#env-cand")) == null ? void 0 : _a2.value;
    if (cand) corpo[a.tipo === "java" ? "jar" : "raiz"] = cand;
    if ($("#env-apagar")) corpo.apagar_resto = $("#env-apagar").checked;
    if ((_b2 = $("#env-banco")) == null ? void 0 : _b2.value) corpo.copiar_banco = $("#env-banco").value;
    try {
      const r = await api("envio_publicar", { method: "POST", body: corpo });
      if (r.montando) return envAcompanhar(id, r.site);
      envPronto(r.site, r.msg);
    } catch (x) {
      toast(x.message, "err");
      b.disabled = false;
      b.textContent = "tentar de novo";
    }
  };
}
function envAcompanhar(id, site) {
  const fim = $("#env-fim");
  fim.innerHTML = `<p class="hint" id="env-mt">montando no celular\u2026</p><pre class="code log env-log" id="env-log"></pre>`;
  const t = setInterval(async () => {
    var _a, _b, _c;
    if (!document.body.contains(fim)) return clearInterval(t);
    try {
      const r = await api("envio_estado", { query: `&id=${id}` });
      $("#env-log").textContent = r.log || "\u2026";
      $("#env-log").scrollTop = 1e9;
      const f = (_a = r.estado) == null ? void 0 : _a.fase;
      if (f === "publicado") {
        clearInterval(t);
        envPronto(site, r.estado.msg);
      } else if (f === "erro") {
        clearInterval(t);
        $("#env-mt").innerHTML = `<b class="c-red">${esc(r.estado.msg)}</b> O site continua como estava. <button class="btn btn-sm" id="env-remontar">tentar de novo</button>`;
        $("#env-remontar").onclick = async () => {
          try {
            await api("envio_remontar", { method: "POST", body: { id } });
            envAcompanhar(id, site);
          } catch (x) {
            toast(x.message, "err");
          }
        };
      } else {
        const s = Math.round((Date.now() - Date.parse(((_b = r.estado) == null ? void 0 : _b.inicio) || Date.now())) / 1e3);
        $("#env-mt").textContent = `montando no celular\u2026 ${Math.floor(s / 60)} min ${s % 60} s` + (((_c = r.estado) == null ? void 0 : _c.limite) ? ` (limite ${Math.round(r.estado.limite / 60)} min)` : "");
      }
    } catch (e) {
    }
  }, 2500);
}
function envPronto(site, msg) {
  var _a;
  toast(msg || "publicado");
  $("#env-fim").innerHTML = `<div class="env-card ok"><b>${esc(msg || "Publicado.")}</b>
    <div class="acts-row" style="margin-top:8px"><a class="btn btn-sm btn-primary" href="${urlSite(site)}" target="_blank" rel="noopener">abrir o site</a>
    <button class="btn btn-sm" id="env-voltar">voltar \xE0 vers\xE3o anterior</button></div></div>`;
  (_a = $("#env-pub")) == null ? void 0 : _a.remove();
  $("#env-voltar").onclick = async () => {
    if (!confirm(`Voltar ${site} para a vers\xE3o anterior?`)) return;
    try {
      toast((await api("envio_voltar", { method: "POST", body: { site } })).msg);
      carregarSites();
    } catch (x) {
      toast(x.message, "err");
    }
  };
  carregarSites();
  setTimeout(carregarSites, 3e4);
}
gavetaEnviar = (nome) => gavetaPublicar(nome);
enviarArquivo = async (nome, arq, onProg) => {
  const id = await envEnviar([{ file: arq, caminho: arq.name }], (f) => onProg && onProg(f));
  await api("envio_analisar", { method: "POST", body: { id } });
  const r = await api("envio_publicar", { method: "POST", body: { id, site: nome } });
  toast(r.msg);
  return r;
};
enviarVarios = async (arqs) => {
  const lista = arqs.length && arqs[0].file ? arqs : envDeLista(arqs);
  if (!lista.length) return;
  toast(`enviando ${lista.length} arquivo(s)\u2026`);
  try {
    const id = await envEnviar(lista);
    await api("envio_analisar", { method: "POST", body: { id, bruto: true } });
    const r = await api("envio_publicar", { method: "POST", body: { id, site: sAtual.nome, modo: "juntar", dir: dirAtual } });
    toast(r.msg);
    listarArquivos();
  } catch (x) {
    toast(x.message, "err");
  }
};
document.addEventListener("drop", async (e) => {
  var _a, _b;
  const d = e.target.closest && e.target.closest("#fm-drop");
  if (!d || !((_b = (_a = e.dataTransfer) == null ? void 0 : _a.items) == null ? void 0 : _b.length)) return;
  if (![...e.dataTransfer.items].some((i) => {
    var _a2, _b2;
    return (_b2 = (_a2 = i.webkitGetAsEntry) == null ? void 0 : _a2.call(i)) == null ? void 0 : _b2.isDirectory;
  })) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  d.classList.remove("over");
  enviarVarios(await envDeArraste(e.dataTransfer));
}, true);
(() => {
  const t = document.querySelector('[data-acoplar="zip"]');
  if (!t) return;
  t.querySelector(".t-ico").textContent = "\u21EA";
  t.querySelector("b").textContent = "Publicar pasta ou arquivo";
  t.querySelector("small").textContent = "Solte a pasta do projeto, um .zip ou o .jar: o painel descobre o tipo e publica.";
})();
new MutationObserver(async () => {
  const alvo = document.getElementById("pub-versao");
  if (!alvo || alvo.dataset.ok || !sAtual) return;
  alvo.dataset.ok = "1";
  try {
    const r = await api("envio_versoes", { query: `&site=${encodeURIComponent(sAtual.nome)}` });
    if (!r.anterior) return;
    const quando = r.anterior.quando ? new Date(r.anterior.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
    alvo.innerHTML = `<button class="btn" id="pub-voltar">voltar \xE0 vers\xE3o anterior</button> <small class="hint">publicada antes de ${esc(quando)}</small>`;
    document.getElementById("pub-voltar").onclick = async () => {
      if (!confirm(`Voltar ${sAtual.nome} para a vers\xE3o anterior? A que est\xE1 no ar fica guardada (d\xE1 para voltar de novo).`)) return;
      try {
        toast((await api("envio_voltar", { method: "POST", body: { site: sAtual.nome } })).msg);
        carregarSites();
      } catch (x) {
        toast(x.message, "err");
      }
    };
  } catch (e) {
  }
}).observe(document.body, { childList: true, subtree: true });
