// Demonstração do painel no GitHub Pages: responde às chamadas da API (api?a=AÇÃO) usando o servidor fictício
// do demo-estado.js. As ações mudam esse estado e a tela acompanha — tudo só neste navegador, nada é enviado
// a lugar nenhum. Recarregar a página volta ao início.
(function () {
  'use strict';
  const E = window.DEMO_ESTADO, S = E.S, D = E.D;
  const { agora, seg, isoBR, agoraISO, inteiro, entre, sorteia, clone, hex, aleat } = E;
  const NUNCA = 9e15, B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  class ErroApi extends Error { constructor(msg, code) { super(msg); this.code = code || 400; } }
  const erro = (msg, code) => { throw new ErroApi(msg, code); };
  const RESERVADOS = ['painel', 'api', 's', 'admin', 'root'];
  const SLUGS_RESERVADOS = ['api', 's', 'c', 'tela', 'tela-ws', 'app', 'core', 'vendor', 'painel', 'admin', 'login', 'logout', 'compartilhado',
    'compartilhado.html', 'index', 'index.html', 'favicon.ico', 'robots.txt', 'static', 'assets', '_tunel'];
  const nomeValido = n => /^[a-z0-9][a-z0-9-]{1,29}$/.test(n) && !RESERVADOS.includes(n);
  const slugValido = s => /^[a-z0-9][a-z0-9-]{1,29}$/.test(s) && !SLUGS_RESERVADOS.includes(s) && !s.startsWith('_tunel');
  const site = n => S.sites.find(s => s.nome === n);
  const siteOuErro = n => site(n) || erro('Site não encontrado.');
  const bancoDoSite = n => { const b = String(n).replace(/-/g, '_'); return S.bancos[b] ? b : null; };
  const NGINX_OK = 'nginx: the configuration file /data/data/com.termux/files/usr/etc/nginx/nginx.conf syntax is ok\nnginx: configuration file /data/data/com.termux/files/usr/etc/nginx/nginx.conf test is successful\n';
  const recarregarNginx = () => E.ng(agora(), 'notice', 'signal process started');
  const tamFs = n => Object.values(S.fs[n] || {}).reduce((a, x) => a + (x.dir ? 0 : x.kb), 0);

  // ================= STATUS =================
  const t0 = agora();
  const onda = (n, base, amp) => Math.max(1, Math.min(99, Math.round(base + amp * Math.sin((agora() - t0) / 9000 + n) + (Math.random() - 0.5) * amp)));
  function estadoTunel() {
    const on = E.ligado('tunel'), m = S.acesso.modo || 'vps';
    return { tunel: { modo: on ? 'direto' : 'parado', on, desde: Math.round(S.bootEm / 1000), caiu: 0, ultimo: null },
             acesso: { modo: m, on: m === 'local' ? true : on, detalhe: m === 'local' ? 'só rede local' : on ? (m === 'cloudflare' ? 'conectado' : 'direto') : 'desligado', caiu: 0, ligado: on } };
  }
  const sinal = dbm => dbm >= -60 ? 'ótimo' : dbm >= -67 ? 'bom' : dbm >= -75 ? 'fraco' : 'muito fraco';
  function status() {
    E.assentar();
    const s = clone(D.status), t = agora();
    const java = S.sites.filter(x => x.java).map(E.javaEstado);
    const iniciando = java.some(j => j.rodando && !j.pronto), javaMb = java.reduce((a, j) => a + j.mb, 0);
    s.cpu = iniciando ? onda(1, 74, 16) : onda(1, 18, 12);
    s.load = [s.cpu / 22 + 1.2, s.cpu / 30 + 1.6, 2.4].map(v => +v.toFixed(2));
    s.uptime = Math.max(0, Math.round((t - S.bootEm) / 1000));
    s.mem.livre = Math.max(52000, Math.round(s.mem.total * (0.47 + 0.04 * Math.sin((t - t0) / 15000)) - javaMb * 1024 + 182 * 1024));
    s.bateria = { nivel: S.bateria.nivel, temp: E.tempAtual(), estado: S.bateria.estado };
    const dbm = E.dbmAtual(); Object.assign(s.rede, { sinal_dbm: dbm, sinal: sinal(dbm) });
    const et = estadoTunel(); s.tunel = et.tunel; s.acesso = et.acesso;
    s.alertas = E.naoLidos(); s.dominio = S.acesso.dominio || E.DOM; s.nome = 'meu-servidor';
    s.servicos = s.servicos.map(x => {
      const on = !!(S.svc[x.id] && S.svc[x.id].on);
      if (x.id !== 'tunel') return Object.assign(x, { on });
      if (et.acesso.modo === 'local') return Object.assign(x, { nome: 'Acesso de fora', desc: 'só rede local (sem túnel)', on: true });
      if (et.acesso.modo === 'rapido') return Object.assign(x, { nome: 'Acesso rápido', desc: on ? 'acesso externo · endereço temporário' : 'acesso externo · desligado', on });
      if (et.acesso.modo === 'cloudflare') return Object.assign(x, { nome: 'Túnel Cloudflare', desc: on ? 'acesso externo · conectado' : 'acesso externo · desligado', on });
      return Object.assign(x, { nome: 'Túnel VPS', desc: on ? 'acesso externo · rota principal (2222)' : 'acesso externo · sem conexão', on });
    });
    s.hora = agoraISO();
    return s;
  }

  // ================= SERVIÇOS =================
  function servico({ id, op }) {
    const t = agora();
    const ok = { nginx: ['restart'], php: ['restart'], mariadb: ['start', 'stop', 'restart'], tunel: ['start', 'stop', 'restart'], tudo: ['restart'] };
    if (!(ok[id] || []).includes(op)) erro('ação não permitida');
    if (id !== 'tudo') { if (op === 'stop') S.parados[id] = true; else delete S.parados[id]; }
    if (id === 'nginx') recarregarNginx();
    if (id === 'php') { E.agendar('php', 400, false); E.agendar('php', 1600, true); E.phpDesceu(t + 400); E.phpSubiu(t + 1600); }
    if (id === 'mariadb') {
      const on = E.ligado('mariadb');
      if (op === 'stop' && on) { E.agendar('mariadb', 1500, false); E.mariaDesceu(t + 100); }
      if (op === 'start' && !on) { E.agendar('mariadb', 3500, true); E.mariaSubiu(t + 200); }
      if (op === 'restart') { if (on) { E.agendar('mariadb', 1500, false); E.mariaDesceu(t + 100); } E.agendar('mariadb', 4500, true); E.mariaSubiu(t + 3200); }
    }
    if (id === 'tunel') {
      const on = E.ligado('tunel');
      if (op === 'stop' && on) { E.agendar('tunel', 300, false); E.tunelDesceu(t + 200, true); }
      if (op === 'start' && !on) { E.agendar('tunel', 2600, true); E.tunelSubiu(t + 600); }
      if (op === 'restart') { if (on) { E.agendar('tunel', 300, false); E.tunelDesceu(t + 200, false); } E.agendar('tunel', 3200, true); E.tunelSubiu(t + 1200); }
    }
    if (id === 'tudo') {
      // "servidor restart": nginx, PHP, MariaDB e túnel caem juntos e voltam; o painel fica fora uns segundos
      S.foraAte = t + 6500; S.parados = {};
      ['php', 'mariadb', 'tunel'].forEach(x => { E.agendar(x, 600, false); E.agendar(x, 5600 + inteiro(0, 700), true); });
      E.ng(t + 500, 'notice', 'signal 15 (SIGTERM) received from 4412, exiting'); E.phpDesceu(t + 500); E.mariaDesceu(t + 550); E.tunelDesceu(t + 600, false);
      E.nginxSubiu(t + 5200); E.phpSubiu(t + 5400); E.mariaSubiu(t + 5500); E.tunelSubiu(t + 6000);
    }
    return { ok: true, msg: `${id}: ${op} enviado` };
  }
  function reiniciarCelular(b) {
    if ((b.confirmar || '') !== 'REINICIAR') erro('Confirmação inválida.');
    E.registrar(true, 'reiniciou o celular pelo painel');
    const t = agora(), volta = t + 13000;
    S.foraAte = volta; S.parados = {};
    E.ng(t + 2500, 'notice', 'signal 15 (SIGTERM) received from 1, exiting'); E.phpDesceu(t + 2500); E.mariaDesceu(t + 2600); E.tunelDesceu(t + 2600, false);
    ['nginx', 'php', 'mariadb', 'tunel', 'ssh', 'vnc'].forEach(x => { E.agendar(x, 2500, false); E.agendar(x, 12000 + inteiro(0, 800), true); });
    setTimeout(() => { S.bootEm = volta - 9000; }, 3000);
    E.nginxSubiu(volta - 1200); E.phpSubiu(volta - 1000); E.mariaSubiu(volta - 900); E.tunelSubiu(volta - 400);
    S.sites.forEach(s => { if (s.java && s.java.jar && s.java.rodando) { E.javaParar(s, 'desligando'); E.javaLigar(s, volta - t + 3000); } });
    return { ok: true, msg: 'Reiniciando o celular. Ele volta sozinho em cerca de 1 minuto.' };
  }

  // ================= SITES =================
  // como o `git log --format=%cr` escreve a data do último push
  function relGit(iso) {
    const x = Date.parse(iso); if (!x) return iso || '';
    const d = Math.max(1, Math.round((agora() - x) / 1000)), u = (n, p) => `${n} ${p}${n === 1 ? '' : 's'} ago`;
    return d < 60 ? u(d, 'second') : d < 3600 ? u(Math.round(d / 60), 'minute') : d < 86400 ? u(Math.round(d / 3600), 'hour') : u(Math.round(d / 86400), 'day');
  }
  function sitesLista() {
    E.assentar();
    const web = E.ligado('nginx');
    return S.sites.map(s => {
      const j = s.java ? E.javaEstado(s) : null, b = S.base[s.nome] || { kb: 0, arquivos: 0 }, dep = S.deploys[s.nome];
      const pub = S.publicos.find(p => p.site === s.nome);
      return { nome: s.nome, publico: pub ? pub.url : null, porta: s.porta, online: j ? j.pronto : web && (!s.php || E.ligado('php')),
        kb: b.kb + tamFs(s.nome), arquivos: b.arquivos + Object.keys(S.fs[s.nome] || {}).length, tipo: s.tipo || (s.java ? 'java' : s.php ? 'php' : 'estatico'),
        php: !!s.php, java: j, git: s.git ? Object.assign({}, s.git, { quando: relGit(s.git.quando) }) : null, desc: s.desc || '', criado: s.criado || null, cor: s.cor || null,
        repo: dep && dep.url ? { url: dep.url, branch: dep.branch, auto: !!dep.webhook, ultimo: dep.historico[0] || null } : null };
    });
  }
  function siteCriar(b) {
    const n = String(b.nome || '').trim().toLowerCase(), modelo = b.modelo || 'html';
    if (!nomeValido(n)) erro('Nome inválido: use 2 a 30 letras minúsculas, números ou hífen.');
    if (site(n)) erro('Já existe um site com esse nome.');
    const usadas = S.sites.map(s => s.porta).concat([8090]); let porta = 8081; while (usadas.includes(porta)) porta++;
    const s = { nome: n, porta, tipo: modelo === 'java' ? 'java' : modelo === 'php' ? 'php' : 'estatico', php: modelo === 'php', java: null, git: null,
      desc: String(b.desc || ''), criado: agoraISO(), cor: b.cor || null };
    if (modelo === 'java') {
      const xmx = ['128m', '200m', '256m', '384m'].includes(b.xmx) ? b.xmx : '200m';
      s.java = { jar: false, rodando: false, xmx, porta_app: porta + 1000, jar_kb: 0, jar_data: null, pid: 0, iniciaEm: 0, prontoEm: NUNCA, morreEm: null, caiu: false };
    }
    S.sites.push(s); S.fs[n] = E.arquivosIniciais(s, true); S.base[n] = { kb: 0, arquivos: 0 };
    recarregarNginx();
    return { ok: true, site: n, porta, log: NGINX_OK };
  }
  function siteExcluir(b) {
    const n = String(b.nome || ''), s = site(n);
    if (!s || (b.confirmar || '') !== n) erro('Confirmação inválida.');
    if (s.java) E.javaParar(s, 'site excluído');
    S.sites = S.sites.filter(x => x !== s);
    delete S.fs[n]; delete S.base[n]; delete S.deploys[n]; delete S.mestre.sites[n];
    S.links = S.links.filter(l => l.site !== n); S.publicos = S.publicos.filter(p => p.site !== n);
    recarregarNginx();
    return { ok: true, log: NGINX_OK };
  }
  function java(b) {
    const s = site(String(b.nome || '')); if (!s || !s.java) erro('App Java não encontrado.');
    let op = String(b.op || '');
    if (op === 'xmx') {
      if (!['128m', '200m', '256m', '384m'].includes(b.xmx)) erro('Memória inválida.');
      s.java.xmx = b.xmx; const f = (S.fs[s.nome] || {})['java.env']; if (f) f.conteudo = f.conteudo.replace(/^XMX=.*$/m, 'XMX=' + b.xmx);
      op = 'restart';
    }
    if (!['start', 'stop', 'restart'].includes(op)) erro('Ação inválida.');
    if (op === 'stop') E.javaParar(s, 'parado pelo painel');
    else if (!s.java.jar) erro('Envie o .jar do app antes de ligar.');
    else { if (s.java.rodando) E.javaParar(s, 'reiniciando'); E.javaLigar(s, op === 'restart' ? 1500 : 300); }
    return { ok: true, msg: `${s.nome}: ${op} enviado` };
  }
  async function publicarArquivo(n, f) {
    const s = siteOuErro(n); if (!f) erro('Falha no envio (limite: 64 MB).');
    const nome = (f.name || '').toLowerCase(), kb = Math.max(1, Math.ceil(f.size / 1024)), fs = S.fs[n] || (S.fs[n] = {}), mod = agoraISO();
    if (/\.(jar|war)$/.test(nome)) {
      if (!s.java) erro('Este site não é Java. Crie um site do tipo "Spring Boot / Java" para enviar um .jar.');
      Object.assign(s.java, { jar: true, jar_kb: kb, jar_data: mod }); fs['app.jar'] = { dir: false, conteudo: null, kb, mod };
      if (s.java.rodando) E.javaParar(s, 'jar novo'); E.javaLigar(s, 1500);
      return 'Jar recebido. O app está reiniciando (1 a 2 min para ficar no ar).';
    }
    if (s.java) erro('Site Java: envie o arquivo .jar do seu projeto.');
    if (/\.(html?|php)$/.test(nome)) {
      const alvo = nome.endsWith('.php') ? 'index.php' : 'index.html';
      fs[alvo] = { dir: false, conteudo: f.size < 1048576 ? await f.text() : null, kb, mod };
      return 'Arquivo publicado como ' + alvo;
    }
    if (!nome.endsWith('.zip')) erro('Envie um .zip, .html, .php ou .jar.');
    // o .zip não é aberto na demonstração: o site passa a ter o tamanho e a quantidade de arquivos aproximados
    S.fs[n] = { 'index.html': { dir: false, conteudo: E.PAGINA_HTML(s.desc || s.nome).replace('Site novo no servidor do celular. Envie seus arquivos pelo painel ou com git push.', `Publicado a partir de ${f.name}.`), kb: 2, mod } };
    S.base[n] = { kb: Math.round(kb * 2.4), arquivos: Math.max(3, Math.round(kb / 35)) };
    return 'Site publicado a partir do ZIP.';
  }

  // ---------- envio inteligente (simplificado: detecta pelo nome, publica no site da demonstração) ----------
  const ENVIOS = {};
  function envioIniciar(b) {
    const arqs = Array.isArray(b.arquivos) ? b.arquivos : []; if (!arqs.length) erro('Nenhum arquivo para enviar.');
    const id = hex(16); ENVIOS[id] = { arquivos: arqs.map(a => ({ caminho: String(a.caminho), tamanho: +a.tamanho || 0 })), partes: {} };
    return { ok: true, id, parte: 8 * 1024 * 1024 };
  }
  function envioDe(id) { const e = ENVIOS[id]; if (!e) erro('Esse envio não existe mais. Envie de novo.'); return e; }
  function envioParte(fd) {
    const e = envioDe(String(fd.get('id') || '')), i = +fd.get('i'), blob = fd.get('parte');
    (e.partes[i] = e.partes[i] || []).push(blob); return { ok: true, recebido: e.partes[i].reduce((a, x) => a + (x.size || 0), 0) };
  }
  function envioDetectar(e) {
    const nomes = e.arquivos.map(a => a.caminho), pre = (() => { const p = nomes.map(x => x.split('/')); const a = p[0][0]; return p.every(x => x.length > 1 && x[0] === a) ? a + '/' : ''; })();
    const rel = nomes.map(n => n.slice(pre.length)), tem = n => rel.includes(n);
    const jar = rel.find(n => /\.(jar|war)$/i.test(n) && !/(-plain|-sources|-javadoc)\.|original-/i.test(n));
    const base = { tipo: 'web', raiz: pre.replace(/\/$/, ''), docroot: '', jar: null, montar: null, indice: null, avisos: [], candidatos: [], arquivos: nomes.length,
      bytes: e.arquivos.reduce((a, x) => a + x.tamanho, 0) };
    if (rel.some(n => /(^|\/)\.env(\.|$)/.test(n))) base.avisos.push('Ficam de fora por segurança (abririam para qualquer um): .env.');
    if (jar) return { ...base, tipo: 'java', jar: pre + jar, rotulo: `App Java / Spring Boot (${jar.split('/').pop()})`, arquivos: 1,
      banco: { tipo: 'mysql', banco_projeto: jar.split('/').pop().split(/[-.]/)[0], ddl: 'update' } };
    if (tem('pom.xml') || tem('build.gradle')) return { ...base, tipo: 'java', montar: tem('mvnw') ? 'mvnw' : null, sem_saida: !tem('mvnw'), rotulo: 'Código-fonte Java — gere o .jar no PC',
      avisos: ['Projeto Java sem o .jar pronto: gere o .jar no PC ("mvn package") e envie de novo.'] };
    for (const d of ['dist', 'build', 'out']) if (tem(d + '/index.html')) return { ...base, raiz: pre + d, rotulo: `React/Vite — pasta pronta (${d})` };
    if (tem('package.json')) return { ...base, montar: 'npm', rotulo: 'Projeto Node — código-fonte, precisa montar (npm run build)' };
    if (rel.length === 1 && /\.zip$/i.test(rel[0])) return { ...base, rotulo: 'Site estático (conteúdo do .zip)' };
    if (tem('public/index.php')) return { ...base, docroot: 'public', rotulo: 'Laravel — raiz do site em public/' };
    if (tem('index.html') || tem('index.php')) return { ...base, rotulo: tem('index.php') ? 'Site PHP' : 'Site estático (HTML, CSS, JS)' };
    return { ...base, rotulo: `${nomes.length} arquivo(s)` };
  }
  function envioAnalisar(b) { const e = envioDe(String(b.id || '')); e.analise = b.bruto ? { tipo: 'web', raiz: '', rotulo: 'Arquivos', arquivos: e.arquivos.length, bytes: 0, avisos: [], candidatos: [] } : envioDetectar(e); return { ok: true, analise: e.analise }; }
  async function envioPublicar(b) {
    const e = envioDe(String(b.id || '')), a = e.analise; if (!a) erro('Analise o envio antes de publicar.');
    let n = String(b.site || '');
    if (b.novo_site) { n = String(b.novo_site); siteCriar({ nome: n, modelo: a.tipo === 'java' ? 'java' : 'html', xmx: b.xmx }); }
    const s = siteOuErro(n), fs = S.fs[n] || (S.fs[n] = {});
    if (a.montar) { e.estado = { fase: 'montando', inicio: agoraISO() }; e.log = '> npm ci\nadded 214 packages in 41s\n> npm run build\n';
      setTimeout(() => { e.log += 'vite v5 building for production...\n✓ 38 modules transformed.\ndist/index.html  0.46 kB\n✓ built in 12.7s\n'; e.estado = { fase: 'publicado', msg: 'Site publicado (montado no celular).' }; }, 6000);
      return { ok: true, montando: true, site: n, msg: 'Montando no celular.' }; }
    S.versoes = S.versoes || {}; S.versoes[n] = { fs: JSON.parse(JSON.stringify(fs)), java: s.java ? JSON.parse(JSON.stringify(s.java)) : null };
    if (a.tipo === 'java') {
      if (!s.java) s.java = { jar: false, rodando: false, xmx: '200m', porta_app: s.porta + 1000, jar_kb: 0, jar_data: null, pid: 0, iniciaEm: 0, prontoEm: NUNCA, morreEm: null, caiu: false };
      s.tipo = 'java'; const kb = Math.max(1, Math.ceil((e.arquivos.find(x => x.caminho === a.jar) || {}).tamanho / 1024 || 48000));
      Object.assign(s.java, { jar: true, jar_kb: kb, jar_data: agoraISO() }); fs['app.jar'] = { dir: false, conteudo: null, kb, mod: agoraISO() };
      if (s.java.rodando) E.javaParar(s, 'jar novo'); E.javaLigar(s, 1500);
      const nb = n.replace(/-/g, '_');
      return { ok: true, site: n, msg: `App Java publicado (banco ${nb} criado${b.copiar_banco ? ', dados copiados de ' + b.copiar_banco : ' (vazio: o app cria as tabelas se usar ddl-auto=update)'}). Ele está iniciando: 1 a 2 minutos para ficar no ar.` };
    }
    if (s.java) { E.javaParar(s, 'virou site web'); s.java = null; s.tipo = 'estatico'; }
    const raiz = a.raiz ? a.raiz + '/' : '', novo = {};
    for (let i = 0; i < e.arquivos.length; i++) {
      const c = e.arquivos[i].caminho; if (b.modo !== 'juntar' && raiz && !c.startsWith(raiz)) continue;
      const rel = b.modo === 'juntar' ? (b.dir ? b.dir + '/' : '') + c : c.slice(raiz.length); if (!rel || /(^|\/)\.env/.test(rel)) continue;
      const blob = new Blob(e.partes[i] || []), texto = E.textoExt(rel) && blob.size < 1048576;
      criarPais(novo, rel); novo[rel] = { dir: false, conteudo: texto ? await blob.text() : null, kb: Math.max(1, Math.ceil(blob.size / 1024)), mod: agoraISO() };
    }
    if (b.modo === 'juntar' || b.apagar_resto === false) Object.assign(fs, novo); else S.fs[n] = novo;
    if (Object.keys(novo).some(k => k.endsWith('.php'))) { s.tipo = 'php'; s.php = true; }
    return { ok: true, site: n, msg: b.modo === 'juntar' ? `${e.arquivos.length} arquivo(s) enviados.` : 'Site publicado.' };
  }
  function envioVoltar(b) {
    const n = String(b.site || ''), s = siteOuErro(n), v = (S.versoes || {})[n]; if (!v) erro('Não há versão anterior guardada deste site.');
    const agoraFs = S.fs[n], agoraJava = s.java; S.fs[n] = v.fs; s.java = v.java; s.tipo = v.java ? 'java' : 'estatico';
    S.versoes[n] = { fs: agoraFs, java: agoraJava }; if (s.java && s.java.jar) E.javaLigar(s, 800);
    return { ok: true, msg: 'Voltou para a versão anterior (e a que estava no ar ficou guardada: dá para voltar de novo).' };
  }

  // ---------- publicar (git / link) ----------
  const COMMITS = ['ajusta layout do rodapé', 'corrige cálculo do frete', 'nova página de contato', 'atualiza dependências', 'melhora o carregamento das imagens', 'adiciona paginação na listagem'];
  function deployInfo(n) {
    siteOuErro(n);
    const d = S.deploys[n] ? clone(S.deploys[n]) : null;
    if (d) { if (d.webhook) { d.webhook_url = `${E.URL_EXT}/api?a=hook&site=${n}`; d.webhook_segredo = d.webhook; } delete d.webhook; }
    return { ok: true, deploy: d, sftp: { host: '192.168.0.94', fora_de_casa: 'no PC: ssh a5-fora (passa pela VPS)', porta: 8022, usuario: 'u0_a123', pasta: `${E.HOME}/sites/${n}` } };
  }
  function novoCommit(s, d, ok = true) {
    const c = { hash: hex(7), msg: sorteia(COMMITS) };
    d.historico.unshift({ ok, t: agoraISO(), commit: `${c.hash} ${c.msg}` }); d.historico = d.historico.slice(0, 10);
    return c;
  }
  function gitImportar(b) {
    const s = siteOuErro(String(b.nome || '')), url = String(b.url || '').trim(), br = String(b.branch || '').trim() || 'main', pasta = String(b.pasta || '').trim();
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}\/[\w.\-/]+?(\.git)?$/i.test(url)) erro('Use o link HTTPS do repositório (ex.: https://github.com/usuario/projeto).');
    if (!/^[\w./-]{1,100}$/.test(br)) erro('Branch inválida.');
    if (s.java && !/\.(jar|war)$/i.test(pasta)) erro('Informe o caminho do .jar dentro do repositório (ex.: target/app.jar).');
    const ant = S.deploys[s.nome] || {};
    const d = S.deploys[s.nome] = { url, branch: br, pasta, webhook: ant.webhook || null, historico: ant.historico || [] };
    const c = novoCommit(s, d);
    if (s.java) { const kb = inteiro(42000, 56000); Object.assign(s.java, { jar: true, jar_kb: kb, jar_data: agoraISO() }); S.fs[s.nome]['app.jar'] = { dir: false, conteudo: null, kb, mod: agoraISO() }; if (s.java.rodando) E.javaParar(s, 'deploy'); E.javaLigar(s, 1500); }
    else S.base[s.nome] = { kb: inteiro(800, 9000), arquivos: inteiro(12, 140) };
    return { ok: true, msg: `Publicado: ${c.hash} · ${c.msg}${s.java ? ' (o app está reiniciando)' : ''}` };
  }
  function gitAtualizar(b) {
    const s = siteOuErro(String(b.nome || '')), d = S.deploys[s.nome]; if (!d || !d.url) erro('Importe um repositório primeiro.');
    if (Math.random() < 0.4 && d.historico.length) return { ok: true, msg: `Já está na versão mais recente (${String(d.historico[0].commit).split(' ')[0]}).` };
    const c = novoCommit(s, d);
    if (s.java && s.java.jar) { if (s.java.rodando) E.javaParar(s, 'deploy'); E.javaLigar(s, 1500); }
    return { ok: true, msg: `Atualizado: ${c.hash} · ${c.msg}` };
  }
  function webhook(b) {
    const s = siteOuErro(String(b.nome || '')), d = S.deploys[s.nome]; if (!d || !d.url) erro('Importe um repositório antes de ativar o deploy automático.');
    if (b.desativar === true) { d.webhook = null; return { ok: true, msg: 'Deploy automático desativado.' }; }
    d.webhook = aleat(32, '0123456789abcdef');
    return { ok: true, url: `${E.URL_EXT}/api?a=hook&site=${s.nome}`, segredo: d.webhook };
  }
  async function urlImportar(b) {
    const s = siteOuErro(String(b.nome || '')); let u;
    try { u = new URL(String(b.url || '').trim()); } catch (e) { erro('Informe um link http(s) válido.'); }
    if (!/^https?:$/.test(u.protocol)) erro('Informe um link http(s) válido.');
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1)/.test(u.hostname)) erro('Só é permitido baixar de endereços públicos da internet.');
    const arq = decodeURIComponent(u.pathname.split('/').pop() || 'site.zip');
    const falso = { name: /\.(zip|html?|php|jar|war)$/i.test(arq) ? arq : arq + '.zip', size: inteiro(200, 6000) * 1024, text: async () => E.PAGINA_HTML(s.desc || s.nome) };
    return { ok: true, msg: await publicarArquivo(s.nome, falso) };
  }

  // ---------- arquivos do site ----------
  function caminhoSeguro(p) {
    const ps = String(p || '').replace(/\\/g, '/').split('/').filter(x => x && x !== '.');
    if (ps.includes('..') || /\0/.test(p || '')) erro('Caminho inválido.');
    return ps.join('/');
  }
  const fsDe = n => { siteOuErro(n); return S.fs[n] || (S.fs[n] = {}); };
  function criarPais(fs, p) { const ps = p.split('/'); for (let i = 1; i < ps.length; i++) { const d = ps.slice(0, i).join('/'); if (!fs[d]) fs[d] = { dir: true, mod: agoraISO() }; } }
  function arqListar(q) {
    const n = q.get('nome') || '', fs = fsDe(n), dir = caminhoSeguro(q.get('dir'));
    if (dir && !(fs[dir] && fs[dir].dir)) erro('Pasta não encontrada.');
    const pre = dir ? dir + '/' : '';
    const itens = Object.keys(fs).filter(k => k.startsWith(pre) && k.length > pre.length && !k.slice(pre.length).includes('/')).map(k => {
      const x = fs[k], nome = k.slice(pre.length);
      return { nome, dir: !!x.dir, kb: x.dir ? null : x.kb, mod: x.mod, texto: !x.dir && E.textoExt(nome) && x.conteudo !== null && x.kb < 1024 };
    }).sort((a, b) => (b.dir - a.dir) || a.nome.toLowerCase().localeCompare(b.nome.toLowerCase()));
    return { ok: true, dir, itens };
  }
  function arqLer(q) {
    const n = q.get('nome') || '', fs = fsDe(n), c = caminhoSeguro(q.get('caminho')), f = fs[c];
    if (!f || f.dir || f.conteudo === null || !E.textoExt(c)) erro('Esse arquivo não pode ser editado aqui.');
    const conteudo = c === 'logs/app.log' ? E.lerLog('java:' + n) : f.conteudo;
    return { ok: true, conteudo, mod: f.mod };
  }
  function arqSalvar(b) {
    const n = String(b.nome || ''), fs = fsDe(n), c = caminhoSeguro(b.caminho);
    if (!c) erro('Informe o nome do arquivo.');
    if (fs[c] && fs[c].dir) erro('Já existe uma pasta com esse nome.');
    if (!E.textoExt(c)) erro('Tipo de arquivo não editável. Use extensões de texto (.html, .css, .js, .php, .json…).');
    const conteudo = String(b.conteudo || ''); if (conteudo.length > 1048576) erro('Conteúdo grande demais (máx. 1 MB).');
    criarPais(fs, c); fs[c] = { dir: false, conteudo, kb: Math.max(1, Math.ceil(new Blob([conteudo]).size / 1024)), mod: agoraISO() };
    if (c === 'java.env') { const m = /^XMX=(\S+)/m.exec(conteudo); const s = site(n); if (m && s && s.java) s.java.xmx = m[1]; }
    return { ok: true, msg: 'Salvo: ' + c };
  }
  function arqPasta(b) {
    const fs = fsDe(String(b.nome || '')), c = caminhoSeguro(b.caminho); if (!c) erro('Informe o nome da pasta.');
    if (fs[c]) erro('Já existe.'); criarPais(fs, c); fs[c] = { dir: true, mod: agoraISO() }; return { ok: true };
  }
  function arqRenomear(b) {
    const fs = fsDe(String(b.nome || '')), de = caminhoSeguro(b.de), para = caminhoSeguro(b.para);
    if (!de) erro('Não dá para renomear a pasta raiz.'); if (!fs[de]) erro('Arquivo não encontrado.'); if (fs[para]) erro('Já existe um item com esse nome.');
    Object.keys(fs).forEach(k => { if (k === de || k.startsWith(de + '/')) { fs[para + k.slice(de.length)] = fs[k]; delete fs[k]; } });
    return { ok: true };
  }
  function arqExcluir(b) {
    const fs = fsDe(String(b.nome || '')), c = caminhoSeguro(b.caminho);
    if (!c) erro('Não dá para apagar a pasta raiz do site (exclua o site).');
    if (['java.env', 'app.pid'].includes(c.split('/').pop())) erro('Arquivo de controle do app Java: não apague.');
    if (!fs[c]) erro('Arquivo não encontrado.');
    Object.keys(fs).forEach(k => { if (k === c || k.startsWith(c + '/')) delete fs[k]; });
    return { ok: true };
  }
  async function arqEnviar(fd) {
    const n = String(fd.get('nome') || ''), fs = fsDe(n), dir = caminhoSeguro(fd.get('dir')), arqs = fd.getAll('arquivos[]');
    if (!arqs.length) erro('Nenhum arquivo recebido.');
    let ok = 0;
    for (const f of arqs) {
      const rel = caminhoSeguro((dir ? dir + '/' : '') + (f.name || 'arquivo')); if (!rel) continue;
      const texto = E.textoExt(rel) && f.size < 1048576;
      criarPais(fs, rel); fs[rel] = { dir: false, conteudo: texto ? await f.text() : null, kb: Math.max(1, Math.ceil(f.size / 1024)), mod: agoraISO() }; ok++;
    }
    return { ok: true, msg: `${ok} de ${arqs.length} arquivo(s) enviados.` };
  }

  // ================= BANCOS (com um mini-interpretador de SQL) =================
  const precisaBanco = () => { if (!E.ligado('mariadb')) erro("MariaDB indisponível: Can't connect to server on '127.0.0.1' (111 \"Connection refused\")"); };
  const bancoOk = n => { if (!/^[A-Za-z0-9_]{1,64}$/.test(n) || ['mysql', 'information_schema', 'performance_schema', 'sys'].includes(String(n).toLowerCase()) || !S.bancos[n]) erro('Banco inválido.'); return S.bancos[n]; };
  const erroDb = m => erro('Erro do MariaDB: ' + m);
  const kbBanco = b => Object.values(b).reduce((a, t) => a + t.kb, 0);
  const pkDe = t => t.colunas.filter(c => c.chave === 'PRI').map(c => c.nome);
  const numerico = c => /^(tiny|small|medium|big)?int|^bit|^decimal|^double|^float/i.test(c.tipo);
  function tabelaDe(bn, nome) { const n = String(nome || '').replace(/`/g, ''), t = S.bancos[bn][n]; if (!t) erroDb(`Table '${bn}.${n}' doesn't exist`); return t; }
  function ajustaKb(t) { t.kb = Math.max(t.kb, 16 + Math.ceil(t.linhas.length * 0.4)); }
  function converte(c, v) { if (v === null || v === undefined) return null; if (numerico(c) && !/^decimal/i.test(c.tipo) && /^-?\d+$/.test(String(v))) return Number(v); return String(v); }
  function proximoId(t, c) { return t.linhas.reduce((m, l) => Math.max(m, Number(l[c.nome]) || 0), 0) + 1; }
  function inserir(bn, t, valores) {
    Object.keys(valores).forEach(k => { if (!t.colunas.some(c => c.nome === k)) erroDb(`Unknown column '${k}' in 'field list'`); });
    const linha = {};
    t.colunas.forEach(c => {
      let v = Object.prototype.hasOwnProperty.call(valores, c.nome) ? valores[c.nome] : undefined;
      if ((v === undefined || v === null || v === '') && c.extra.includes('auto_increment')) v = proximoId(t, c);
      if (v === undefined) v = (!c.nulo && c.chave !== 'PRI') ? (numerico(c) ? 0 : '') : null;
      if (v === null && !c.nulo) erroDb(`Column '${c.nome}' cannot be null`);
      linha[c.nome] = converte(c, v);
    });
    const pk = pkDe(t);
    if (pk.length && t.linhas.some(l => pk.every(k => String(l[k]) === String(linha[k])))) erroDb(`Duplicate entry '${pk.map(k => linha[k]).join('-')}' for key 'PRIMARY'`);
    t.linhas.push(linha); ajustaKb(t);
  }
  // divide por um separador fora de aspas e parênteses
  function partir(txt, sep) {
    const out = []; let cur = '', q = null, nivel = 0;
    for (const ch of txt) {
      if (q) { cur += ch; if (ch === q) q = null; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; }
      if (ch === '(') nivel++; if (ch === ')') nivel--;
      if (ch === sep && nivel === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out.map(x => x.trim()).filter(Boolean);
  }
  function valor(tok, bn) {
    const t = String(tok).trim();
    if (/^null$/i.test(t)) return null;
    const m = /^'([\s\S]*)'$/.exec(t) || /^"([\s\S]*)"$/.exec(t); if (m) return m[1].replace(/''/g, "'").replace(/\\'/g, "'").replace(/\\n/g, '\n');
    if (/^-?\d+(\.\d+)?$/.test(t)) return t.includes('.') ? t : Number(t);
    if (/^(now|current_timestamp)\s*(\(\s*\))?$/i.test(t)) return E.dt(0);
    if (/^curdate\s*\(\s*\)$/i.test(t)) return E.dt(0).slice(0, 10);
    if (/^version\s*\(\s*\)$/i.test(t)) return '13.1.2-MariaDB';
    if (/^database\s*\(\s*\)$/i.test(t)) return bn;
    if (/^(true|false)$/i.test(t)) return /^true$/i.test(t) ? 1 : 0;
    if (/^[\d\s+\-*/().]+$/.test(t)) { try { const r = Function('"use strict";return (' + t + ')')(); if (Number.isFinite(r)) return r; } catch (e) { /* cai no erro abaixo */ } }
    return undefined;
  }
  function condicao(where, t, bn) {
    if (!where) return () => true;
    const partes = where.split(/\s+and\s+/i).map(p => {
      let m = /^`?(\w+)`?\s+is\s+(not\s+)?null$/i.exec(p.trim());
      if (m) { const col = m[1], nao = !!m[2]; return l => (l[col] === null) !== nao; }
      m = /^`?(\w+)`?\s*(=|!=|<>|>=|<=|>|<|\s+like\s+)\s*(.+)$/i.exec(p.trim());
      if (!m) erroDb(`You have an error in your SQL syntax; check the manual that corresponds to your MariaDB server version for the right syntax to use near '${p.trim().slice(0, 40)}' at line 1`);
      const col = m[1], op = m[2].trim().toLowerCase(), v = valor(m[3], bn);
      if (!t.colunas.some(c => c.nome === col)) erroDb(`Unknown column '${col}' in 'where clause'`);
      if (op === 'like') { const re = new RegExp('^' + String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i'); return l => re.test(String(l[col] == null ? '' : l[col])); }
      return l => { const a = l[col], na = Number(a), nb = Number(v), num = !isNaN(na) && !isNaN(nb) && a !== null && v !== null;
        const x = num ? na : String(a), y = num ? nb : String(v);
        return op === '=' ? x === y : op === '!=' || op === '<>' ? x !== y : op === '>' ? x > y : op === '<' ? x < y : op === '>=' ? x >= y : x <= y; };
    });
    return l => partes.every(f => f(l));
  }
  function executarSQL(bn, sqlTodo) {
    const banco = S.bancos[bn], res = [];
    const sql = sqlTodo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*(--|#).*$/gm, '');
    for (const cmd of partir(sql, ';')) {
      const c = cmd.replace(/\s+/g, ' ').trim(); let m;
      if (/^show tables$/i.test(c)) { const ns = Object.keys(banco).sort(); res.push({ colunas: ['Tables_in_' + bn], linhas: ns.map(n => [n]), total: ns.length }); continue; }
      if ((m = /^(?:describe|desc|show columns from) `?(\w+)`?$/i.exec(c))) {
        const t = tabelaDe(bn, m[1]);
        res.push({ colunas: ['Field', 'Type', 'Null', 'Key', 'Default', 'Extra'], linhas: t.colunas.map(x => [x.nome, x.tipo, x.nulo ? 'YES' : 'NO', x.chave, null, x.extra]), total: t.colunas.length }); continue;
      }
      if ((m = /^select (.+?) from `?(\w+)`?(?: where (.+?))?(?: order by `?(\w+)`?(?: (asc|desc))?)?(?: limit (\d+)(?: ?, ?(\d+))?)?$/i.exec(c))) {
        const t = tabelaDe(bn, m[2]); let l = t.linhas.filter(condicao(m[3], t, bn));
        if (m[4]) {
          const k = m[4], d = /desc/i.test(m[5] || '') ? -1 : 1;
          const cmp = (x, y) => { const nx = Number(x), ny = Number(y); if (x !== null && y !== null && x !== '' && y !== '' && !isNaN(nx) && !isNaN(ny)) return nx - ny; return String(x ?? '').localeCompare(String(y ?? '')); };
          l = l.slice().sort((a, b) => cmp(a[k], b[k]) * d);
        }
        if (m[6]) l = m[7] ? l.slice(+m[6], +m[6] + +m[7]) : l.slice(0, +m[6]);
        const campos = m[1].trim();
        if (/^count\s*\(\s*\*\s*\)(\s+as\s+\w+)?$/i.test(campos)) { const al = /as\s+(\w+)/i.exec(campos); res.push({ colunas: [al ? al[1] : 'COUNT(*)'], linhas: [[String(l.length)]], total: 1 }); continue; }
        const cols = campos === '*' ? t.colunas.map(x => x.nome) : partir(campos, ',').map(x => x.replace(/`/g, ''));
        cols.forEach(k => { if (!t.colunas.some(x => x.nome === k)) erroDb(`Unknown column '${k}' in 'field list'`); });
        res.push({ colunas: cols, linhas: l.slice(0, 500).map(r => cols.map(k => r[k] === null ? null : String(r[k]))), total: l.length }); continue;
      }
      if ((m = /^select (.+)$/i.exec(c))) {
        const exprs = partir(m[1], ','), vals = exprs.map(x => { const v = valor(x.replace(/\s+as\s+\w+$/i, ''), bn); if (v === undefined) erroDb(`Unknown column '${x}' in 'field list'`); return v; });
        res.push({ colunas: exprs.map(x => (/\s+as\s+(\w+)$/i.exec(x) || [0, x])[1]), linhas: [vals.map(v => v === null ? null : String(v))], total: 1 }); continue;
      }
      if ((m = /^create table (?:if not exists )?`?(\w+)`? ?\(([\s\S]+)\)[^)]*$/i.exec(c))) {
        if (banco[m[1]]) { if (/if not exists/i.test(c)) { res.push({ afetadas: 0 }); continue; } erroDb(`Table '${m[1]}' already exists`); }
        const cols = [], pks = [];
        partir(m[2], ',').forEach(def => {
          let k = /^primary key ?\(([^)]+)\)/i.exec(def); if (k) { pks.push(...k[1].split(',').map(x => x.trim().replace(/`/g, ''))); return; }
          if (/^(unique|key|index|constraint|foreign|fulltext|check)\b/i.test(def)) return;
          k = /^`?(\w+)`? +([a-z]+(?: ?\([^)]*\))?(?: unsigned)?)(.*)$/i.exec(def); if (!k) erroDb(`You have an error in your SQL syntax near '${def.slice(0, 40)}' at line 1`);
          let tipo = k[2].toLowerCase().replace(/\s+/g, ''); if (tipo === 'int') tipo = 'int(11)'; if (tipo === 'bigint') tipo = 'bigint(20)';
          const resto = k[3];
          cols.push({ nome: k[1], tipo, nulo: !/not null|primary key/i.test(resto), chave: /primary key/i.test(resto) ? 'PRI' : /unique/i.test(resto) ? 'UNI' : '', extra: /auto_increment/i.test(resto) ? 'auto_increment' : '' });
        });
        pks.forEach(p => { const x = cols.find(y => y.nome === p); if (x) { x.chave = 'PRI'; x.nulo = false; } });
        if (!cols.length) erroDb('A table must have at least 1 column');
        banco[m[1]] = { kb: 16, motor: /engine ?= ?myisam/i.test(c) ? 'MyISAM' : 'InnoDB', colunas: cols, linhas: [] }; res.push({ afetadas: 0 }); continue;
      }
      if ((m = /^drop table (if exists )?`?(\w+)`?$/i.exec(c))) { if (!banco[m[2]]) { if (m[1]) { res.push({ afetadas: 0 }); continue; } tabelaDe(bn, m[2]); } delete banco[m[2]]; res.push({ afetadas: 0 }); continue; }
      if ((m = /^truncate (?:table )?`?(\w+)`?$/i.exec(c))) { tabelaDe(bn, m[1]).linhas = []; res.push({ afetadas: 0 }); continue; }
      if ((m = /^insert into `?(\w+)`? ?(?:\(([^)]*)\))? ?values ?([\s\S]+)$/i.exec(c))) {
        const t = tabelaDe(bn, m[1]), cols = m[2] ? m[2].split(',').map(x => x.trim().replace(/`/g, '')) : t.colunas.map(x => x.nome);
        let n = 0;
        partir(m[3], ',').forEach(g => {
          const dentro = /^\(([\s\S]*)\)$/.exec(g.trim()); if (!dentro) erroDb(`You have an error in your SQL syntax near '${g.slice(0, 30)}' at line 1`);
          const vs = partir(dentro[1], ','); if (vs.length !== cols.length) erroDb(`Column count doesn't match value count at row ${n + 1}`);
          const obj = {}; cols.forEach((k, i) => { const v = valor(vs[i], bn); if (v === undefined) erroDb(`Unknown column '${vs[i]}' in 'field list'`); obj[k] = v; });
          inserir(bn, t, obj); n++;
        });
        res.push({ afetadas: n }); continue;
      }
      if ((m = /^update `?(\w+)`? set (.+?)(?: where (.+))?$/i.exec(c))) {
        const t = tabelaDe(bn, m[1]), f = condicao(m[3], t, bn);
        const sets = partir(m[2], ',').map(a => { const x = /^`?(\w+)`? ?= ?(.+)$/.exec(a); if (!x) erroDb(`You have an error in your SQL syntax near '${a}' at line 1`);
          const col = t.colunas.find(y => y.nome === x[1]); if (!col) erroDb(`Unknown column '${x[1]}' in 'field list'`); return [col, valor(x[2], bn)]; });
        let n = 0; t.linhas.forEach(l => { if (f(l)) { sets.forEach(([col, v]) => { l[col.nome] = converte(col, v); }); n++; } });
        res.push({ afetadas: n }); continue;
      }
      if ((m = /^delete from `?(\w+)`?(?: where (.+))?$/i.exec(c))) {
        const t = tabelaDe(bn, m[1]), f = condicao(m[2], t, bn), antes = t.linhas.length;
        t.linhas = t.linhas.filter(l => !f(l)); res.push({ afetadas: antes - t.linhas.length }); continue;
      }
      if (/^(set|lock|unlock|start transaction|begin|commit|rollback|alter|create index|create unique index|analyze|optimize)\b/i.test(c)) { res.push({ afetadas: 0 }); continue; }
      erroDb(`You have an error in your SQL syntax; check the manual that corresponds to your MariaDB server version for the right syntax to use near '${c.slice(0, 40)}' at line 1`);
    }
    return res;
  }
  function dumpSQL(bn) {
    const b = S.bancos[bn], q = v => v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
    let out = `-- MariaDB dump 10.19  Distrib 13.1.2-MariaDB, for Android (aarch64)\n--\n-- Host: 127.0.0.1    Database: ${bn}\n-- (demonstração: dados fictícios)\n\n`;
    Object.keys(b).sort().forEach(n => {
      const t = b[n], pk = pkDe(t);
      out += `DROP TABLE IF EXISTS \`${n}\`;\nCREATE TABLE \`${n}\` (\n${t.colunas.map(c => `  \`${c.nome}\` ${c.tipo}${c.nulo ? ' DEFAULT NULL' : ' NOT NULL'}${c.extra ? ' AUTO_INCREMENT' : ''}`).concat(pk.length ? [`  PRIMARY KEY (${pk.map(k => '`' + k + '`').join(',')})`] : []).join(',\n')}\n) ENGINE=${t.motor} DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n`;
      if (t.linhas.length) out += `INSERT INTO \`${n}\` VALUES ${t.linhas.map(l => '(' + t.colunas.map(c => q(l[c.nome])).join(',') + ')').join(',')};\n`;
      out += '\n';
    });
    return out + `-- Dump completed on ${E.dt(0)}\n`;
  }
  function bancos(metodo, b) {
    precisaBanco();
    if (metodo === 'POST') {
      const n = String(b.nome || '');
      if (!/^[a-z][a-z0-9_]{1,40}$/.test(n)) erro('Nome inválido: letras minúsculas, números e _.');
      if (!S.bancos[n]) { S.bancos[n] = {}; E.registrar(true, `criou o banco ${n}`); }
    }
    const lista = Object.keys(S.bancos).sort().map(n => ({ nome: n, kb: kbBanco(S.bancos[n]), tabelas: Object.keys(S.bancos[n]).length }));
    return { ok: true, bancos: lista, acesso: { host: '127.0.0.1', porta: 3306, usuario: 'dev' }, versao: '13.1.2-MariaDB' };
  }

  // ================= LOGIN MESTRE =================
  function tabelaUsuarios(bn) {
    const b = S.bancos[bn]; if (!b) return null;
    for (const n of Object.keys(b)) {
      const cs = b[n].colunas.map(c => c.nome), ach = re => cs.find(c => re.test(c)) || null;
      const login = ach(/^(email|login|usuario|username|user)$/i), senha = ach(/^(senha|password|senha_hash|pass|hash)$/i);
      if (login && senha) return { t: n, login, senha, papel: ach(/^(papel|perfil|role|tipo)$/i), ativo: ach(/^(ativo|enabled|active)$/i), nome: ach(/^(nome|name)$/i) };
    }
    return null;
  }
  function aplicarMestre(n, antigo) {
    const s = site(n); if (!s) erro('Site não encontrado.');
    if (!E.ligado('mariadb')) return { ok: false, msg: 'MariaDB indisponível.' };
    const bn = bancoDoSite(n); if (!bn) return { ok: false, msg: 'Este sistema não tem banco de dados: o login é do próprio código.' };
    const u = tabelaUsuarios(bn); if (!u) return { ok: false, msg: `Não achei a tabela de usuários no banco ${bn} (o sistema já criou as tabelas?).` };
    const t = S.bancos[bn][u.t], hashTipo = s.java ? 'BCrypt' : 'bcrypt (password_hash)', papel = u.papel ? (s.java ? 'ADMINISTRADOR' : 'admin') : null;
    const hash = s.java ? E.BCR() : E.PHPH();
    const l = t.linhas.find(x => x[u.login] === S.mestre.login) || (antigo && t.linhas.find(x => x[u.login] === antigo));
    let acao;
    if (l) { l[u.login] = S.mestre.login; l[u.senha] = hash; if (u.papel) l[u.papel] = papel; if (u.ativo) l[u.ativo] = 1; acao = 'atualizado'; }
    else {
      const v = { [u.login]: S.mestre.login, [u.senha]: hash };
      if (u.papel) v[u.papel] = papel; if (u.ativo) v[u.ativo] = 1; if (u.nome) v[u.nome] = 'Mestre';
      try { inserir(bn, t, v); } catch (e) { return { ok: false, msg: 'O banco recusou: ' + String(e.message).replace(/^Erro do MariaDB: /, '') }; }
      acao = 'criado';
    }
    const info = { tabela: u.t, coluna_login: u.login, senha: hashTipo, papel, quando: agoraISO(), banco: bn };
    S.mestre.sites[n] = info;
    return { ok: true, msg: `Login mestre ${acao} no ${n} (tabela ${u.t}, senha em ${hashTipo}${papel ? ', perfil ' + papel : ''}).`, info };
  }

  // ================= USUÁRIOS E SEGURANÇA =================
  const usuario = n => S.usuarios.find(u => u.user === n);
  const papelDe = n => (usuario(n) || {}).papel || 'leitura';
  function senhaOk(s) {
    if ([...s].length < S.politica.min) return `A senha precisa ter pelo menos ${S.politica.min} caracteres.`;
    if (S.politica.proibidas.some(x => x.toLowerCase() === s.toLowerCase())) return 'Essa senha está na lista de senhas proibidas.';
    return null;
  }
  const encerrarDe = (nome, menos) => { const antes = S.sessoes.length; S.sessoes = S.sessoes.filter(x => x.user !== nome || x.id === menos); return antes - S.sessoes.length; };
  function sessaoNova(user) {
    const id = 's' + hex(6);
    S.sessoes.forEach(x => { x.atual = false; });
    S.sessoes.unshift({ id, user, ip: E.MEU_IP, navegador: 'Chrome Windows', inicio: agoraISO(), visto: agoraISO(), atual: true });
    return id;
  }
  const sessaoAtual = () => S.sessoes.find(x => x.atual);
  function login(b) {
    const user = String(b.user || '').trim(), pass = String(b.pass || ''), u = usuario(user);
    if (!u || !u.ativo || !pass) {
      E.registrar(false, 'senha incorreta', user || '?');
      erro(u && !u.ativo ? 'Usuário desativado.' : 'Usuário ou senha incorretos. (Na demonstração: root, ana ou professor, com qualquer senha.)', 401);
    }
    S.eu = user; S.logado = true; u.ultimo_login = agoraISO(); sessaoNova(user);
    E.registrar(true, '', user);
    return { ok: true, user, papel: u.papel, csrf: 'demo', senha_fraca: false };
  }
  function usuarioSalvar(b) {
    const nome = String(b.user || '').trim().toLowerCase(), papel = String(b.papel || 'dev'), senha = String(b.senha || ''), ativo = b.ativo === undefined ? true : !!b.ativo;
    if (!/^[a-z][a-z0-9._-]{1,23}$/.test(nome)) erro('Usuário inválido: 2 a 24 letras minúsculas, números, ponto, hífen ou _ (começando com letra).');
    if (!S.papeis[papel]) erro('Papel inválido.');
    const u = usuario(nome), novo = !u;
    if (novo && !senha) erro('Defina uma senha para o novo usuário.');
    if (senha) { const m = senhaOk(senha); if (m) erro(m); }
    const admins = S.usuarios.filter(x => x.papel === 'admin' && x.ativo && x.user !== nome).length;
    if ((papel !== 'admin' || !ativo) && admins === 0) erro('É preciso manter pelo menos um administrador ativo.');
    if (novo) S.usuarios.push({ user: nome, papel, ativo, criado: agoraISO(), ultimo_login: null });
    else Object.assign(u, { papel, ativo });
    if (!ativo || (senha && !novo)) encerrarDe(nome, nome === S.eu ? (sessaoAtual() || {}).id : null);
    E.registrar(true, `${novo ? 'criou' : 'alterou'} usuário ${nome} (${papel}${ativo ? '' : ', desativado'})`);
    return { ok: true, msg: novo ? `Usuário ${nome} criado.` : `Usuário ${nome} atualizado.` };
  }
  function usuarioExcluir(b) {
    const nome = String(b.user || ''), u = usuario(nome);
    if (!u) erro('Usuário não encontrado.');
    if (nome === S.eu) erro('Você não pode excluir o próprio usuário.');
    if (u.papel === 'admin' && S.usuarios.filter(x => x.papel === 'admin' && x.ativo).length <= 1) erro('É o último administrador.');
    S.usuarios = S.usuarios.filter(x => x !== u); encerrarDe(nome);
    E.registrar(true, `excluiu usuário ${nome}`);
    return { ok: true, msg: `Usuário ${nome} excluído.` };
  }
  const ipValido = ip => /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(\/(\d|[12]\d|3[0-2]))?$/.test(ip) && ip.split('/')[0].split('.').every(x => +x <= 255);
  function naFaixa(ip, faixa) {
    const n = s => s.split('.').reduce((a, x) => ((a << 8) >>> 0) + (+x), 0) >>> 0;
    const [base, bits] = faixa.split('/'), b = bits === undefined ? 32 : +bits, mask = b === 0 ? 0 : (~0 << (32 - b)) >>> 0;
    return ((n(ip) & mask) >>> 0) === ((n(base) & mask) >>> 0);
  }
  function segurancaChecklist() {
    const j = clone(D.alertas_seguranca || { itens: [] }), ativos = S.links.filter(l => !l.expira || l.expira > seg()).length;
    j.itens.forEach(i => {
      if (i.nome === 'Firewall da rede local') {
        i.estado = { confiaveis: 'ok', nenhuma: 'ok', todas: 'ruim' }[S.rede.modo] || 'ok';
        i.det = { confiaveis: `Painel e sites só respondem nas redes confiáveis (${(S.rede.redes || []).map(r => r.nome).join(', ') || 'nenhuma'}) e pelo domínio.`,
          nenhuma: 'Rede local fechada: só pelo domínio e pelo app.', todas: 'Qualquer aparelho de qualquer Wi-Fi enxerga o painel e os sites.' }[S.rede.modo] + ' Rede atual: confiável.';
      }
      if (i.nome === 'Links compartilhados') { i.estado = ativos ? 'atencao' : 'ok'; i.det = ativos ? `${ativos} link(s) ativo(s) abrem sites sem login. Remova os que não usa (gerenciar → compartilhar).` : 'Nenhum link público ativo.'; }
      if (i.nome === 'Túnel celular → VPS' && S.acesso.modo === 'cloudflare') { i.nome = 'Túnel celular → Cloudflare'; i.det = 'cloudflared com token próprio; nenhuma porta aberta no celular nem no roteador.'; }
    });
    j.resumo = { ok: 0, atencao: 0, ruim: 0 }; j.itens.forEach(i => { j.resumo[i.estado]++; });
    return j;
  }

  // ================= SERVIDOR (aba Servidor) =================
  function servidor() {
    E.assentar();
    const d = clone(D.servidor), t = agora(), up = Math.max(0, Math.round((t - S.bootEm) / 1000)), st = status();
    d.aparelho.uptime = up; d.aparelho.ligado_desde = isoBR(S.bootEm); d.aparelho.load = st.load;
    d.cpu.nucleos.forEach(n => { if (n.online) { n.uso = Math.max(0, Math.min(100, Math.round(st.cpu + entre(-15, 15)))); n.mhz = n.uso > 60 ? 1600 : n.uso > 25 ? sorteia([800, 1094, 1200]) : sorteia([400, 691]); } });
    d.cpu.temps.forEach(x => { x.c = +(st.bateria.temp + 6 + entre(-0.5, 0.8)).toFixed(1); });
    const livre = st.mem.livre, cache = 628572 + Math.round(entre(-9000, 9000));
    Object.assign(d.memoria, { livre: Math.max(30000, livre - cache), cache, disponivel: livre });
    const rx = entre(1500, 22000) * (S.sites.length / 4), tx = entre(9000, 160000) * (S.sites.length / 4);
    S.redeTotal.rx += rx * 4; S.redeTotal.tx += tx * 4;
    d.rede = { ip: '192.168.0.94', rx_total: S.redeTotal.rx, tx_total: S.redeTotal.tx, rx_s: Math.round(rx), tx_s: Math.round(tx) };
    d.bateria.temp = st.bateria.temp;
    const sitesKb = sitesLista().reduce((a, s) => a + s.kb, 0), bancosKb = Object.values(S.bancos).reduce((a, b) => a + kbBanco(b), 0);
    const logsKb = Math.round(Object.values(S.logs).reduce((a, l) => a + l.length, 0) * 0.12 + 300);
    d.disco.pastas.forEach(p => { if (p.nome === 'Sites') p.kb = sitesKb; if (p.nome === 'Bancos de dados') p.kb = 158000 + bancosKb; if (p.nome === 'Logs') p.kb = logsKb; });
    d.disco.calculado = isoBR(S.limpezaEm || t - 240e3);
    const portas = [];
    if (E.ligado('mariadb')) portas.push({ porta: 3306, desc: 'MariaDB (só local)' });
    portas.push({ porta: 5800, desc: 'tela no navegador' }, { porta: 5900, desc: 'tela VNC' }, { porta: 8022, desc: 'SSH' });
    if (E.ligado('nginx')) { S.sites.forEach(s => portas.push({ porta: s.porta, desc: 'site ' + s.nome })); portas.push({ porta: 8090, desc: 'painel' }); }
    S.sites.forEach(s => { if (s.java && E.javaEstado(s).pronto) portas.push({ porta: s.java.porta_app, desc: 'app java ' + s.nome }); });
    d.portas = portas.sort((a, b) => a.porta - b.porta);
    let procs = d.processos.filter(p => p.nome !== 'java');
    if (!E.ligado('mariadb')) procs = procs.filter(p => p.nome !== 'mariadbd');
    if (!E.ligado('php')) procs = procs.filter(p => p.nome !== 'php-fpm');
    if (!E.ligado('tunel')) procs = procs.filter(p => !/^(ssh|tunel-vps)$/.test(p.nome));
    S.sites.forEach(s => { const j = s.java && E.javaEstado(s); if (j && j.rodando) procs.push({ pid: s.java.pid, nome: 'java', mb: +(j.mb + entre(-0.4, 0.4)).toFixed(1),
      cmd: `java -Xmx${j.xmx} -Xss512k -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -jar app.jar --server.port=${j.porta_app}`.slice(0, 90) }); });
    procs.forEach(p => { if (p.nome !== 'java') p.mb = +Math.max(0.5, p.mb + entre(-0.2, 0.2)).toFixed(1); });
    d.processos = procs.sort((a, b) => b.mb - a.mb).slice(0, 20);
    return d;
  }

  // ================= ROTAS =================
  const LENTAS = { site_criar: 1300, git_importar: 2400, git_atualizar: 1400, url_importar: 1800, mestre_salvar: 900, mestre_aplicar: 700, limpar: 1200,
    acesso_testar: 1500, acesso_salvar: 700, comp_criar: 450, pub_salvar: 450, site_excluir: 800, db_importar: 1000, arq_enviar: 500, site_upload: 300, envio_analisar: 700, envio_publicar: 900, rede_salvar: 500, login: 500 };
  const ABERTAS = ['me', 'login', 'logout'];
  const LOGS = { nginx: '/data/data/com.termux/files/usr/var/log/nginx/error.log', acessos: '/data/data/com.termux/files/usr/var/log/nginx/access.log',
    mariadb: '/data/data/com.termux/files/usr/var/lib/mysql/localhost.err', php: '/data/data/com.termux/files/usr/var/log/php-fpm.log', tunel: E.HOME + '/tunel-vps.log' };
  const R = {
    me: () => { const u = usuario(S.eu); return S.logado && u && u.ativo ? { ok: true, logado: true, user: S.eu, papel: u.papel, csrf: 'demo', senha_fraca: false } : { ok: false, logado: false }; },
    login: ({ b }) => login(b),
    logout: () => { const a = sessaoAtual(); if (a) S.sessoes = S.sessoes.filter(x => x !== a); S.logado = false; return { ok: true }; },
    status: () => status(),
    info: () => clone(D.info),
    servico: ({ b }) => servico(b),
    servidor: () => servidor(),
    reiniciar_celular: ({ b }) => reiniciarCelular(b),
    limpar: () => {
      const qs = ['nginx', 'acessos', 'php', 'tunel'], total = qs.reduce((a, q) => a + (S.logs[q] || []).length, 0), t = agora();
      qs.forEach(q => { S.logs[q] = (S.logs[q] || []).filter(x => x[0] > t); });
      S.limpezaEm = t; E.registrar(true, 'limpou caches e logs');
      const kb = S.limpouUmaVez ? Math.round(total * 0.15 + inteiro(40, 300)) : inteiro(18, 46) * 1024 + Math.round(total * 0.15); S.limpouUmaVez = true;
      return { ok: true, msg: 'Limpeza feita: ' + (kb > 1024 ? Math.round(kb / 1024) + ' MB' : kb + ' KB') + ' liberados.' };
    },
    sites: () => ({ ok: true, sites: sitesLista() }),
    site_criar: ({ b }) => siteCriar(b),
    site_excluir: ({ b }) => siteExcluir(b),
    java: ({ b }) => java(b),
    logs: ({ q }) => {
      const k = q.get('q') || 'nginx';
      if (k.startsWith('java:')) { const s = site(k.slice(5)); if (!s || !s.java) erro('App Java não encontrado.'); }
      else if (!LOGS[k]) erro('log desconhecido');
      return { ok: true, texto: E.lerLog(k) || '(vazio)', arquivo: LOGS[k] || `${E.HOME}/sites/${k.slice(5)}/logs/app.log` };
    },
    deploy_info: ({ q }) => deployInfo(q.get('nome') || ''),
    git_importar: ({ b }) => gitImportar(b),
    git_atualizar: ({ b }) => gitAtualizar(b),
    webhook_gerar: ({ b }) => webhook(b),
    url_importar: ({ b }) => urlImportar(b),
    arq_listar: ({ q }) => arqListar(q),
    arq_ler: ({ q }) => arqLer(q),
    arq_salvar: ({ b }) => arqSalvar(b),
    arq_pasta: ({ b }) => arqPasta(b),
    arq_renomear: ({ b }) => arqRenomear(b),
    arq_excluir: ({ b }) => arqExcluir(b),
    arq_enviar: ({ fd }) => arqEnviar(fd),
    envio_iniciar: ({ b }) => envioIniciar(b),
    envio_parte: ({ fd }) => envioParte(fd),
    envio_analisar: ({ b }) => envioAnalisar(b),
    envio_publicar: ({ b }) => envioPublicar(b),
    envio_estado: ({ q }) => { const e = envioDe(q.get('id') || ''); return { ok: true, estado: e.estado || {}, log: e.log || '' }; },
    envio_cancelar: ({ b }) => { delete ENVIOS[String(b.id || '')]; return { ok: true }; },
    envio_voltar: ({ b }) => envioVoltar(b),
    envio_remontar: ({ b }) => { const e = envioDe(String(b.id || '')); e.estado = { fase: 'montando', inicio: agoraISO() }; setTimeout(() => { e.estado = { fase: 'publicado', msg: 'Site publicado (montado no celular).' }; }, 5000); return { ok: true, montando: true }; },
    envio_versoes: ({ q }) => ({ ok: true, anterior: (S.versoes || {})[q.get('site') || ''] ? { quando: agoraISO() } : null }),
    site_upload: async ({ fd }) => ({ ok: true, msg: await publicarArquivo(String(fd.get('nome') || ''), fd.get('arquivo')) }),
    bancos: ({ metodo, b }) => bancos(metodo, b),
    db_tabelas: ({ q }) => { precisaBanco(); const b = bancoOk(q.get('db') || '');
      return { ok: true, tabelas: Object.keys(b).sort().map(n => ({ nome: n, linhas: b[n].linhas.length, kb: b[n].kb, motor: b[n].motor })) }; },
    db_dados: ({ q }) => {
      precisaBanco(); const bn = q.get('db') || ''; bancoOk(bn); const t = tabelaDe(bn, q.get('tabela')), pag = Math.max(0, +(q.get('pagina') || 0)), por = 50;
      return { ok: true, colunas: clone(t.colunas), linhas: t.linhas.slice(pag * por, pag * por + por).map(clone), total: t.linhas.length, pagina: pag, por_pagina: por, pk: pkDe(t) };
    },
    db_linha_salvar: ({ b }) => {
      precisaBanco(); const bn = String(b.db || ''); bancoOk(bn); const t = tabelaDe(bn, b.tabela), vals = b.valores || {};
      if (!Object.keys(vals).length) erro('Nada para salvar.');
      if (b.pk && Object.keys(b.pk).length) {
        const pk = pkDe(t); if (!pk.length) erro('Essa tabela não tem chave primária: edite pelo console SQL.');
        const l = t.linhas.find(x => pk.every(k => String(x[k]) === String(b.pk[k]))); if (!l) erro('Registro não encontrado (foi apagado?).');
        Object.keys(vals).forEach(k => { const c = t.colunas.find(x => x.nome === k); if (!c) erroDb(`Unknown column '${k}' in 'field list'`); if (vals[k] === null && !c.nulo) erroDb(`Column '${k}' cannot be null`); });
        Object.keys(vals).forEach(k => { l[k] = converte(t.colunas.find(x => x.nome === k), vals[k]); });
        return { ok: true, msg: 'Registro atualizado.' };
      }
      inserir(bn, t, vals); return { ok: true, msg: 'Registro inserido.' };
    },
    db_linha_excluir: ({ b }) => {
      precisaBanco(); const bn = String(b.db || ''); bancoOk(bn); const t = tabelaDe(bn, b.tabela), pk = pkDe(t);
      if (!pk.length) erro('Essa tabela não tem chave primária: edite pelo console SQL.');
      const i = t.linhas.findIndex(x => pk.every(k => String(x[k]) === String((b.pk || {})[k]))); if (i >= 0) t.linhas.splice(i, 1);
      return { ok: true, msg: 'Registro excluído.' };
    },
    db_sql: ({ b }) => {
      const bn = String(b.db || ''), sql = String(b.sql || '').trim();
      bancoOk(bn); if (!sql) erro('Escreva um comando SQL.');
      if (/\b(DROP|CREATE)\s+DATABASE\b|\bUSE\s|\bGRANT\b|\bREVOKE\b|\b(CREATE|DROP|ALTER)\s+USER\b|\bINTO\s+OUTFILE\b|\bLOAD_FILE\s*\(/i.test(sql))
        erro('Esse comando não é permitido no console (bancos, usuários e arquivos do servidor são gerenciados pelo painel).');
      precisaBanco(); const ini = performance.now(), res = executarSQL(bn, sql);
      E.registrar(true, `SQL em ${bn}: ${sql.replace(/\s+/g, ' ').slice(0, 120)}`);
      return { ok: true, resultados: res, ms: Math.max(1, Math.round(performance.now() - ini + entre(1, 9))) };
    },
    db_excluir: ({ b }) => { const n = String(b.db || ''); bancoOk(n); if ((b.confirmar || '') !== n) erro('Confirmação inválida.'); precisaBanco();
      delete S.bancos[n]; E.registrar(true, `excluiu o banco ${n}`); return { ok: true, msg: `Banco ${n} excluído.` }; },
    db_tabela_excluir: ({ b }) => { const n = String(b.db || ''); bancoOk(n); const t = String(b.tabela || ''); if ((b.confirmar || '') !== t) erro('Confirmação inválida.'); precisaBanco();
      tabelaDe(n, t); delete S.bancos[n][t]; E.registrar(true, `excluiu a tabela ${n}.${t}`); return { ok: true, msg: `Tabela ${t} excluída.` }; },
    db_importar: async ({ fd }) => {
      const n = String(fd.get('db') || ''); bancoOk(n); const f = fd.get('arquivo'); if (!f) erro('Envie um arquivo .sql (até 64 MB).'); precisaBanco();
      try { executarSQL(n, await f.text()); } catch (e) { erro('Erro ao importar: ' + String(e.message).replace(/^Erro do MariaDB: /, '').slice(0, 400)); }
      E.registrar(true, `importou ${f.name} no banco ${n}`); return { ok: true, msg: 'Importado com sucesso.' };
    },
    senha: ({ b }) => {
      if (!String(b.atual || '')) erro('Senha atual incorreta.');
      const nova = String(b.nova || ''), m = senhaOk(nova); if (m) erro(m);
      if (nova === b.atual) erro('A nova senha é igual à atual.');
      const n = encerrarDe(S.eu, (sessaoAtual() || {}).id); E.registrar(true, 'senha alterada');
      return { ok: true, msg: 'Senha alterada.' + (n ? ` ${n} outra(s) sessão(ões) desse usuário foram encerradas.` : '') };
    },
    usuarios: () => ({ ok: true, usuarios: S.usuarios.map(u => Object.assign(clone(u), { eu: u.user === S.eu })), papeis: S.papeis }),
    usuario_salvar: ({ b }) => usuarioSalvar(b),
    usuario_excluir: ({ b }) => usuarioExcluir(b),
    sessoes: () => {
      const a = sessaoAtual(); if (a) a.visto = agoraISO();
      const l = S.sessoes.filter(x => papelDe(S.eu) === 'admin' || x.user === S.eu).map(clone).sort((x, y) => Date.parse(y.visto) - Date.parse(x.visto));
      return { ok: true, sessoes: l };
    },
    sessao_encerrar: ({ b }) => { const s = S.sessoes.find(x => x.id === b.id); if (!s) erro('Sessão não encontrada.');
      S.sessoes = S.sessoes.filter(x => x !== s); E.registrar(true, `encerrou sessão de ${s.user} (${s.ip})`); return { ok: true, msg: 'Sessão encerrada.' }; },
    sessoes_encerrar_todas: () => { const n = S.sessoes.filter(x => !x.atual).length; S.sessoes = S.sessoes.filter(x => x.atual);
      E.registrar(true, `encerrou todas as outras sessões (${n})`); return { ok: true, msg: `${n} sessão(ões) encerrada(s).` }; },
    acessos: () => ({ ok: true, acessos: S.acessos.map(a => Object.assign(clone(a), { navegador: a.navegador || a.ua })) }),
    bloqueios: () => ({ ok: true, ips: S.bloqueios.map(x => ({ ip: x.ip, falhas: x.falhas, ate: x.ate && Date.parse(x.ate) > agora() ? x.ate : null })), global_recentes: S.bloqGlobal }),
    bloqueio_limpar: ({ b }) => { const ip = String(b.ip || ''); if (ip === '*') { S.bloqueios = []; S.bloqGlobal = 0; } else S.bloqueios = S.bloqueios.filter(x => x.ip !== ip);
      E.registrar(true, `desbloqueou ${ip}`); return { ok: true, msg: 'Desbloqueado.' }; },
    ips: () => ({ ok: true, ips: clone(S.ips), meu_ip: E.MEU_IP }),
    ip_bloquear: ({ b }) => {
      const ip = String(b.ip || '').trim(), motivo = String(b.motivo || '').trim().slice(0, 120);
      if (!ipValido(ip)) erro('Informe um IP (ex.: 45.12.3.4) ou faixa (ex.: 45.12.3.0/24).');
      if (naFaixa(E.MEU_IP, ip)) erro(`Esse bloqueio incluiria o seu próprio IP (${E.MEU_IP}) e você perderia o acesso.`);
      if (naFaixa('127.0.0.1', ip)) erro('Esse endereço é usado internamente pelo servidor; não pode ser bloqueado.');
      S.ips = S.ips.filter(x => x.ip !== ip).concat([{ ip, motivo, criado: agoraISO(), por: S.eu }]);
      E.registrar(true, `bloqueou o IP ${ip}${motivo ? ` (${motivo})` : ''}`); return { ok: true, msg: `IP ${ip} bloqueado.` };
    },
    ip_desbloquear: ({ b }) => { const ip = String(b.ip || ''); if (!S.ips.some(x => x.ip === ip)) erro('Esse IP não está na lista.');
      S.ips = S.ips.filter(x => x.ip !== ip); E.registrar(true, `desbloqueou o IP ${ip}`); return { ok: true, msg: `IP ${ip} liberado.` }; },
    politica: ({ metodo, b }) => {
      if (metodo === 'POST') {
        S.politica.min = Math.max(4, Math.min(64, parseInt(b.min, 10) || 4));
        S.politica.proibidas = [...new Set((b.proibidas || []).map(s => String(s).trim().slice(0, 64)).filter(Boolean))].slice(0, 200);
        E.registrar(true, `alterou a política de senhas (mínimo ${S.politica.min}, ${S.politica.proibidas.length} proibidas)`);
      }
      return { ok: true, min: S.politica.min, proibidas: S.politica.proibidas.slice(), usuarios_com_senha_proibida: [] };
    },
    alertas: () => {
      const e = S.alertas, ordem = { critico: 0, aviso: 1, info: 2 };
      const abertos = Object.values(e.abertos).map(clone).sort((a, b) => (ordem[a.nivel] - ordem[b.nivel]) || (b.t - a.t));
      const historico = e.historico.slice(-80).reverse().map(h => Object.assign(clone(h), { novo: h.t > S.lido }));
      return { ok: true, abertos, historico, nao_lidos: E.naoLidos(), ultima: e.ultima, vigia: true };
    },
    alertas_lidos: () => { S.lido = seg(); return { ok: true }; },
    alertas_vigiar: () => Object.assign({ ok: true }, E.vigiar()),
    alertas_seguranca: () => Object.assign({ ok: true }, segurancaChecklist()),
    comp_listar: ({ q }) => {
      const n = q.get('nome') || '';
      const links = S.links.filter(l => !n || l.site === n).map(l => Object.assign(clone(l), { ativo: !l.expira || l.expira > seg() })).sort((a, b) => Date.parse(b.criado) - Date.parse(a.criado));
      return { ok: true, links, publicos: S.publicos.filter(p => !n || p.site === n).map(clone) };
    },
    comp_criar: ({ b }) => {
      const n = String(b.nome || ''); siteOuErro(n);
      const dias = parseInt(b.dias, 10) || 0; if (dias < 0 || dias > 365) erro('Validade inválida.');
      const senha = String(b.senha || '').trim(); if (senha && senha.length < 4) erro('Senha do link: no mínimo 4 caracteres.');
      const t = aleat(22, B64URL);
      const l = { token: t, site: n, url: `${E.URL_EXT}/c/${t}/`, pagina: `${E.URL_EXT}/compartilhado.html?t=${t}`, criado: agoraISO(), por: S.eu,
        expira: dias ? seg() + dias * 86400 : null, senha: !!senha, baixar: !!b.baixar, baixar_banco: !!b.baixar && !!b.baixar_banco, acessos: 0, downloads: 0, ultimo: null,
        nota: String(b.nota || '').trim().slice(0, 60) };
      S.links.push(l); recarregarNginx(); E.registrar(true, `criou link de compartilhamento do site ${n}`);
      return { ok: true, token: t, url: l.url, pagina: l.pagina };
    },
    comp_revogar: ({ b }) => { const l = S.links.find(x => x.token === b.token); if (!l) erro('Link não encontrado.');
      S.links = S.links.filter(x => x !== l); recarregarNginx(); E.registrar(true, `removeu um link de compartilhamento do site ${l.site}`); return { ok: true }; },
    pub_salvar: ({ b }) => {
      const n = String(b.nome || ''), slug = String(b.slug || '').trim().toLowerCase(); siteOuErro(n);
      if (!slugValido(slug)) erro('Endereço inválido ou reservado: use 2 a 30 letras minúsculas, números ou hífen (ex.: loja, sigebom).');
      const ja = S.publicos.find(p => p.slug === slug); if (ja && ja.site !== n) erro(`O endereço /${slug} já é do site ${ja.site}.`);
      S.publicos = S.publicos.filter(p => p.slug !== slug).concat([{ slug, site: n, url: `${E.URL_EXT}/${slug}/`, criado: agoraISO(), por: S.eu }]);
      recarregarNginx(); E.registrar(true, `abriu o endereço público /${slug} para o site ${n}`);
      return { ok: true, url: `${E.URL_EXT}/${slug}/` };
    },
    pub_remover: ({ b }) => { const slug = String(b.slug || ''); if (!S.publicos.some(p => p.slug === slug)) erro('Endereço não encontrado.');
      S.publicos = S.publicos.filter(p => p.slug !== slug); recarregarNginx(); E.registrar(true, `fechou o endereço público /${slug}`); return { ok: true }; },
    mestre_info: () => {
      const sistemas = {}; S.sites.forEach(s => { sistemas[s.nome] = bancoDoSite(s.nome); });
      const sites = {}; Object.keys(S.mestre.sites).forEach(n => { if (site(n)) sites[n] = clone(S.mestre.sites[n]); });
      return { ok: true, login: S.mestre.login, senha: S.mestre.senha, sites, sistemas };
    },
    mestre_salvar: ({ b }) => {
      const login = String(b.login || '').trim(), senha = String(b.senha || '');
      if (!/^[A-Za-z0-9._@+-]{3,60}$/.test(login)) erro('Login inválido (3 a 60 letras, números, . _ @ + -).');
      if (senha.length < 8) erro('A senha mestre precisa de pelo menos 8 caracteres.');
      const antigo = S.mestre.login; S.mestre.login = login; S.mestre.senha = senha;
      E.registrar(true, 'alterou o login mestre dos sistemas');
      const alvos = b.todos ? S.sites.map(s => s.nome).filter(bancoDoSite) : Object.keys(S.mestre.sites).filter(site);
      const resultados = {}; alvos.forEach(n => { resultados[n] = aplicarMestre(n, antigo); });
      const ok = Object.values(resultados).filter(r => r.ok).length;
      return { ok: true, msg: 'Login mestre salvo' + (alvos.length ? ` e cadastrado em ${ok} de ${alvos.length} sistema(s).` : '.'), resultados };
    },
    mestre_aplicar: ({ b }) => {
      const alvos = b.nome === '*' ? S.sites.map(s => s.nome) : [String(b.nome || '')];
      const resultados = {}; alvos.forEach(n => { resultados[n] = aplicarMestre(n); });
      E.registrar(true, 'aplicou o login mestre em ' + Object.keys(resultados).join(', '));
      return { ok: true, resultados };
    },
    rede_info: () => { const dbm = E.dbmAtual(); return { ok: true, modo: S.rede.modo, redes: clone(S.rede.redes || []),
      atual: { ip: '192.168.0.94', interface: 'wlan0', tipo: 'Wi-Fi', sinal_dbm: dbm, sinal: sinal(dbm), faixa: '192.168.0.0/24', confiavel: S.rede.modo === 'todas' || (S.rede.redes || []).some(r => naFaixa('192.168.0.94', r.faixa)) } }; },
    rede_salvar: ({ b }) => {
      const modo = String(b.modo || ''); if (!['confiaveis', 'todas', 'nenhuma'].includes(modo)) erro('Modo inválido.');
      const redes = (b.redes || []).map(r => { const f = String(r.faixa || '').trim(); if (!ipValido(f) || !f.includes('/')) erro(`Faixa inválida: ${f} (ex.: 192.168.0.0/24)`);
        return { faixa: f, nome: String(r.nome || 'Rede').trim().slice(0, 40) || 'Rede', criado: r.criado || agoraISO() }; });
      S.rede.modo = modo; S.rede.redes = redes; recarregarNginx();
      E.registrar(true, `rede local: modo ${modo}, ${redes.length} rede(s) confiável(is)`);
      return { ok: true, msg: { confiaveis: 'Rede local liberada só nas redes confiáveis.', todas: 'Rede local liberada em qualquer Wi-Fi (menos seguro).', nenhuma: 'Rede local fechada: só pelo domínio e pelo app.' }[modo] };
    },
    acesso_info: () => { const a = clone(S.acesso); a.estado = estadoTunel().acesso; return Object.assign(a, { ok: true }); },
    acesso_testar: ({ b }) => {
      const m = b.modo || S.acesso.modo, dom = String(b.dominio || S.acesso.dominio || '').trim(), et = estadoTunel().acesso;
      if (m === 'local') return { ok: true, dns: '', vps: '', estado: et };
      if (m === 'cloudflare') return { ok: true, dns: dom ? `${dom} aponta para o Cloudflare (proxy ativo) ✔` : 'informe o endereço do painel', vps: '', estado: et };
      const host = String(b.host || (S.acesso.vps || {}).host || '203.0.113.10');
      return { ok: true, dns: dom ? `${dom} aponta para ${host}` : 'informe o endereço do painel', vps: `a VPS ${host} responde na porta ${b.porta || 2222} ✔`, estado: et };
    },
    acesso_salvar: ({ b }) => {
      const modo = String(b.modo || ''); if (!['local', 'rapido', 'vps', 'cloudflare'].includes(modo)) erro('Modo inválido.');
      const dom = modo === 'rapido' ? 'exemplo-sorteado-pelo-cloudflare.trycloudflare.com' : String(b.dominio || '').trim().toLowerCase();
      if (modo !== 'local' && !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(dom)) erro('Informe o domínio do painel (ex.: painel.seudominio.com.br).');
      if (modo === 'vps') {
        const host = String(b.host || '').trim(); if (!/^[A-Za-z0-9.:-]{3,100}$/.test(host)) erro('Informe o IP (ou nome) da VPS.');
        const porta = parseInt(b.porta || 2222, 10); if (!(porta >= 1 && porta <= 65535)) erro('Porta inválida.');
        S.acesso.vps = Object.assign({}, S.acesso.vps, { host, porta: String(porta) });
      }
      if (modo === 'cloudflare') {
        const tok = (/eyJ[A-Za-z0-9_=-]{40,}/.exec(String(b.cf_token || '')) || [])[0];
        if (String(b.cf_token || '').trim() && !tok) erro('Token do Cloudflare inválido: copie o token (começa com "eyJ") da tela "Install connector".');
        if (!tok && !(S.acesso.cf || {}).tem_token) erro('Cole o token do túnel do Cloudflare.');
        S.acesso.cf = Object.assign({}, S.acesso.cf, { tem_token: true });
      }
      const antes = S.acesso.modo; S.acesso.modo = modo; if (modo !== 'local') S.acesso.dominio = dom;
      delete S.parados.tunel; const t = agora();
      if (E.ligado('tunel')) { E.agendar('tunel', 300, false); E.tunelDesceu(t + 200, false); }
      if (modo !== 'local') { E.agendar('tunel', 3500, true); E.tunelSubiu(t + 1500); } else E.tunelSubiu(t + 400);
      E.registrar(true, `acesso de fora: ${antes} → ${modo}`);
      return { ok: true, msg: { local: 'Modo só rede local: túneis desligados.', rapido: 'Pedindo um endereço ao Cloudflare…', vps: 'Túnel da VPS ligando…', cloudflare: 'Túnel do Cloudflare ligando…' }[modo] };
    },    // ---- manutenção (backups, atualizar, avisos, duas etapas) ----
    backup_info: () => {
      const M = S.manut || (S.manut = { cfg: { ligado: true, hora: 3, manter: 7 }, lista: [0, 1, 2].map(d => { const t = new Date(Date.now() - d * 864e5); t.setHours(3, 0, 12, 0);
        return { nome: 'backup-' + t.toISOString().slice(0, 10) + '-0300.tar.gz', tamanho: 46e6 + d * 31e4, quando: t.toISOString() }; }),
        estado: { resultado: 'ok', msg: 'backup de 46M', segundos: 13 }, rodando: false, avisos: { ntfy_topico: '', telegram_chat: '', tem_token: false, nivel: 'aviso', resolvidos: true }, totp: false });
      return { ok: true, config: clone(M.cfg), estado: clone(M.estado), rodando: M.rodando, lista: clone(M.lista), livre: 7.8e9 };
    },
    backup_agora: () => {
      R.backup_info(); const M = S.manut; if (M.rodando) erro('Já tem um backup rodando.');
      M.rodando = true;
      setTimeout(() => { const t = new Date(); M.lista.unshift({ nome: 'backup-' + t.toISOString().slice(0, 10) + '-' + String(t.getHours()).padStart(2, '0') + String(t.getMinutes()).padStart(2, '0') + '.tar.gz', tamanho: 46.3e6, quando: t.toISOString() });
        M.lista = M.lista.slice(0, M.cfg.manter); M.estado = { resultado: 'ok', msg: 'backup de 46M', segundos: 13 }; M.rodando = false; }, 6000);
      E.registrar(true, 'pediu um backup'); return { ok: true, msg: 'Backup começou. Leva menos de 1 minuto.' };
    },
    backup_config: ({ b }) => { R.backup_info(); const c = S.manut.cfg; if ('ligado' in b) c.ligado = !!b.ligado; if ('hora' in b) c.hora = +b.hora; if ('manter' in b) c.manter = +b.manter; return { ok: true, msg: 'Agenda de backup salva.', config: clone(c) }; },
    backup_apagar: ({ b }) => { R.backup_info(); S.manut.lista = S.manut.lista.filter(x => x.nome !== b.nome); return { ok: true, msg: 'Backup apagado.' }; },
    atualizar_info: () => ({ ok: true, atual: { versao: 'v2.4.1' }, github: { tag: 'v2.4.1', url: 'https://github.com/guxta-lima/servidor-celular/releases', publicada: new Date().toISOString() }, tem_nova: false, estado: {} }),
    atualizar_estado: () => ({ ok: true, estado: {} }),
    app_android: () => ({ ok: true, url: 'https://github.com/guxta-lima/servidor-celular/releases/latest/download/ServidorCelular-Painel.apk' }),
    atualizar_aplicar: () => erro('A v2.4.1 não é mais nova que a instalada (v2.4.1).'),
    avisos_info: () => { R.backup_info(); const a = S.manut.avisos; return { ok: true, telegram_tem_token: a.tem_token, telegram_chat: a.telegram_chat, ntfy_topico: a.ntfy_topico, ntfy_servidor: 'https://ntfy.sh', nivel: a.nivel, resolvidos: a.resolvidos, sugestao_topico: 'servidor-' + Math.random().toString(16).slice(2, 14) }; },
    avisos_salvar: ({ b }) => {
      R.backup_info(); const a = S.manut.avisos;
      if ('ntfy_topico' in b) { const t = String(b.ntfy_topico || '').trim(); if (t && !/^[A-Za-z0-9_-]{6,64}$/.test(t)) erro('O tópico do ntfy usa só letras, números, - e _ (6 a 64).'); a.ntfy_topico = t; }
      if ('telegram_token' in b && b.telegram_token !== '•••') { const t = String(b.telegram_token || '').trim(); if (t && !/^\d+:[A-Za-z0-9_-]{30,}$/.test(t)) erro('O token do Telegram tem o formato 123456789:ABC… (copie inteiro da mensagem do BotFather).'); a.tem_token = !!t; }
      if ('telegram_chat' in b) a.telegram_chat = String(b.telegram_chat || '').replace(/[^\d-]/g, '');
      if ('nivel' in b) a.nivel = b.nivel === 'critico' ? 'critico' : 'aviso'; if ('resolvidos' in b) a.resolvidos = !!b.resolvidos;
      return { ok: true, msg: (a.ntfy_topico || (a.tem_token && a.telegram_chat)) ? 'Avisos salvos e ligados.' : 'Salvo. Os avisos ficam desligados até configurar Telegram ou ntfy.' };
    },
    avisos_telegram_chat: () => { R.backup_info(); if (!S.manut.avisos.tem_token) erro('Salve o token do bot primeiro.'); S.manut.avisos.telegram_chat = '123456789'; return { ok: true, chat: '123456789', msg: 'Chat encontrado e salvo.' }; },
    avisos_testar: () => { R.backup_info(); const a = S.manut.avisos, r = []; if (a.tem_token && a.telegram_chat) r.push({ canal: 'Telegram', ok: true, cod: '200' }); if (a.ntfy_topico) r.push({ canal: 'ntfy', ok: true, cod: '200' }); if (!r.length) erro('Configure o Telegram ou o ntfy primeiro.'); return { ok: true, resultados: r }; },
    totp_info: () => { R.backup_info(); return { ok: true, ativo: S.manut.totp }; },
    totp_gerar: () => ({ ok: true, segredo: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/demo?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP' }),
    totp_ativar: ({ b }) => { if (!/^\d{6}$/.test(String(b.codigo || '').trim())) erro('Código errado. Confira se o relógio do celular está certo e use o código que aparece agora.'); S.manut.totp = true; return { ok: true, msg: 'Login em duas etapas ligado. A partir de agora o painel pede o código no login.' }; },
    totp_desativar: ({ b }) => { if (!/^\d{6}$/.test(String(b.codigo || '').trim())) erro('Código errado.'); S.manut.totp = false; return { ok: true, msg: 'Login em duas etapas desligado.' }; },
  };

  // o que cada papel pode fazer (mesma tabela do painel de verdade); admin pode tudo
  const PERMISSOES = {
    dev: ['status', 'sites', 'info', 'logs', 'bancos', 'site_criar', 'site_excluir', 'site_upload', 'site_arquivos', 'java',
      'arq_listar', 'arq_ler', 'arq_salvar', 'arq_pasta', 'arq_renomear', 'arq_excluir', 'arq_enviar', 'arq_baixar',
      'envio_iniciar', 'envio_parte', 'envio_analisar', 'envio_publicar', 'envio_estado', 'envio_cancelar', 'envio_voltar', 'envio_versoes',
      'deploy_info', 'git_importar', 'git_atualizar', 'url_importar', 'webhook_gerar', 'servidor',
      'db_tabelas', 'db_dados', 'db_linha_salvar', 'db_linha_excluir', 'db_sql', 'db_excluir', 'db_tabela_excluir', 'db_exportar', 'db_importar',
      'comp_listar', 'comp_criar', 'comp_revogar', 'site_exportar', 'pub_salvar', 'pub_remover', 'rede_info', 'acesso_info', 'alertas', 'alertas_lidos', 'alertas_vigiar',
      'senha', 'sessoes', 'sessao_encerrar', 'logout', 'totp_info', 'totp_gerar', 'totp_ativar', 'totp_desativar'],
    leitura: ['status', 'sites', 'info', 'logs', 'site_arquivos', 'arq_listar', 'arq_ler', 'arq_baixar', 'deploy_info', 'servidor',
      'db_tabelas', 'db_dados', 'comp_listar', 'rede_info', 'alertas', 'alertas_lidos', 'senha', 'sessoes', 'sessao_encerrar', 'logout', 'totp_info', 'totp_gerar', 'totp_ativar', 'totp_desativar'],
  };
  const SO_ADMIN = /^(mestre_|rede_salvar|acesso_(salvar|testar)|backup_|atualizar_|avisos_)/;
  function pode(papel, a, metodo) {
    if (papel === 'admin') return true;
    if (SO_ADMIN.test(a)) return false;
    if (papel === 'leitura' && a === 'bancos') return metodo === 'GET';
    return (PERMISSOES[papel] || []).includes(a);
  }
  async function responder(a, q, metodo, b, fd) {
    if (!ABERTAS.includes(a) && !S.logado) erro('não autenticado', 401);
    const papel = papelDe(S.eu);
    if (!ABERTAS.includes(a) && !pode(papel, a, metodo)) erro(`Seu usuário (${S.papeis[papel] || papel}) não tem permissão para isso.`, 403);
    const f = R[a]; if (!f) erro('ação desconhecida', 404);
    return await f({ q, metodo, b: b || {}, fd });
  }
  async function chamar(url, metodo, corpo) {
    const p = new URLSearchParams(String(url).slice(4)), a = p.get('a') || '';
    let b = null, fd = null;
    if (corpo instanceof FormData) fd = corpo;
    else if (typeof corpo === 'string' && corpo) { try { b = JSON.parse(corpo); } catch (e) { b = {}; } }
    await new Promise(r => setTimeout(r, 110 + Math.random() * 170 + (metodo === 'POST' ? (LENTAS[a] || 0) : 0)));
    if (S.foraAte) {
      if (agora() < S.foraAte) throw new TypeError('Failed to fetch'); // celular/serviços reiniciando: sem resposta
      S.foraAte = 0; S.voltouEm = agora();
    }
    let j, code = 200;
    try { j = await responder(a, p, metodo, b, fd); }
    catch (e) { j = { ok: false, erro: e.message }; code = e instanceof ErroApi ? e.code : 500; }
    return { code, texto: JSON.stringify(j) };
  }

  // ---------- fetch e XMLHttpRequest falsos para "api?" ----------
  const fetchReal = window.fetch.bind(window);
  window.fetch = async function (url, opt = {}) {
    const u = typeof url === 'string' ? url : url && url.url ? url.url : String(url);
    if (!/^api\?/.test(u)) return fetchReal(url, opt);
    const r = await chamar(u, (opt.method || 'GET').toUpperCase(), opt.body);
    return new Response(r.texto, { status: r.code, headers: { 'Content-Type': 'application/json' } });
  };
  const XHR = window.XMLHttpRequest;
  class XHRDemo extends XHR {
    open(m, url, ...r) { this._demo = /^api\?/.test(String(url)) ? { m: String(m).toUpperCase(), url: String(url) } : null; if (!this._demo) super.open(m, url, ...r); }
    setRequestHeader(k, v) { if (!this._demo) super.setRequestHeader(k, v); }
    send(corpo) {
      if (!this._demo) return super.send(corpo);
      const tam = corpo instanceof FormData ? [...corpo.values()].reduce((a, v) => a + (v && v.size ? v.size : 0), 0) : 0;
      const def = (k, v) => Object.defineProperty(this, k, { value: v, configurable: true });
      let p = 0;
      const fim = () => chamar(this._demo.url, this._demo.m, corpo).then(r => {
        def('readyState', 4); def('status', r.code); def('responseText', r.texto); def('response', r.texto);
        if (typeof this.onload === 'function') this.onload({ target: this });
      }, () => { if (typeof this.onerror === 'function') this.onerror({ target: this }); });
      const passo = () => { // barra de progresso do envio
        p = Math.min(1, p + entre(0.12, 0.3));
        if (this.upload && typeof this.upload.onprogress === 'function') this.upload.onprogress({ lengthComputable: true, loaded: Math.round(tam * p), total: tam || 1 });
        if (p < 1) setTimeout(passo, 120); else fim();
      };
      setTimeout(passo, 80);
    }
  }
  window.XMLHttpRequest = XHRDemo;

  // ---------- páginas dos sites (visualizar / abrir) e downloads ----------
  const pubSite = u => {
    try {
      const x = new URL(u, location.href);
      if (x.hostname === E.DOM || x.origin === location.origin) {
        let m = /^\/s\/([a-z0-9-]+)\/?/.exec(x.pathname); if (m && site(m[1])) return site(m[1]);
        m = /^\/([a-z0-9-]+)\/?/.exec(x.pathname); const p = m && S.publicos.find(y => y.slug === m[1]); if (p && x.hostname === E.DOM) return site(p.site);
      }
    } catch (e) { /* link qualquer */ }
    return null;
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function paginaDoSite(s) {
    E.assentar();
    const fs = S.fs[s.nome] || {}, aviso = (t, m) => `<!doctype html><meta charset="utf-8"><title>${esc(s.nome)}</title><body style="font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;min-height:100vh;margin:0"><div style="text-align:center"><h2>${t}</h2><p>${m}</p></div>`;
    if (!E.ligado('nginx')) return aviso('Não foi possível conectar', 'O servidor não respondeu (nginx parado).');
    if (s.java) {
      const j = E.javaEstado(s);
      if (!j.pronto) return aviso(`☕ ${esc(s.nome)} está iniciando ou parado`, 'Apps Java levam 1 a 2 minutos para subir neste servidor. A página recarrega sozinha.');
      const oc = ((S.bancos.api_spring || {}).ocorrencia || { linhas: [] }).linhas.filter(o => o.status !== 'ENCERRADA');
      return `<!doctype html><meta charset="utf-8"><title>${esc(s.nome)}</title><body style="font-family:ui-monospace,monospace;background:#fff;color:#222;padding:24px"><pre>${esc(JSON.stringify({ app: s.nome, status: 'UP', versao: '1.0.0', ocorrencias_abertas: oc.length, hora: agoraISO() }, null, 2))}</pre>`;
    }
    if (s.php && !E.ligado('php')) return aviso('502 Bad Gateway', 'nginx');
    const idx = fs['index.php'] && fs['index.php'].conteudo != null ? fs['index.php'] : fs['index.html'] && fs['index.html'].conteudo != null ? fs['index.html'] : null;
    if (!idx) return aviso('403 Forbidden', 'nginx');
    let html = idx.conteudo;
    if (idx === fs['index.php']) {
      const db = S.bancos[s.nome.replace(/-/g, '_')] || {}, prod = db.produtos, posts = db.posts;
      const lista = prod ? prod.linhas.slice(-12).reverse().map(p => `<li><a href="#">${esc(p.nome)}</a> — R$ ${Number(p.preco).toFixed(2).replace('.', ',')}</li>`).join('\n')
        : posts ? posts.linhas.filter(p => p.publicado_em).sort((a, b) => String(b.publicado_em).localeCompare(String(a.publicado_em))).map(p => `<article><h2><a href="#">${esc(p.titulo)}</a></h2></article>`).join('\n') : '';
      html = html.replace(/<\?php\s+while[\s\S]*?endwhile;\s*\?>/, lista)
        .replace(/<\?=\s*PHP_VERSION\s*\?>/g, '8.5.13').replace(/<\?=\s*\$agora\s*\?>/g, new Date().toLocaleString('pt-BR')).replace(/<\?(php|=)[\s\S]*?(\?>|$)/g, '');
    }
    // junta CSS e JS do próprio site na página (os arquivos existem só na memória da demonstração)
    html = html.replace(/<link[^>]+href="([^"]+\.css)"[^>]*>/g, (m, h) => fs[h] && fs[h].conteudo != null ? `<style>${fs[h].conteudo}</style>` : '')
      .replace(/<script[^>]+src="([^"]+\.js)"[^>]*><\/script>/g, (m, h) => fs[h] && fs[h].conteudo != null ? `<script>${fs[h].conteudo}<\/script>` : '');
    return html;
  }
  const avisar = (m, tipo) => { if (typeof window.toast === 'function') window.toast(m, tipo); };
  function baixar(nome, texto, tipo) {
    const u = URL.createObjectURL(new Blob([texto], { type: tipo || 'text/plain' })), a = document.createElement('a');
    a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a || a.closest('.demo-faixa')) return;
    const href = a.getAttribute('href') || '';
    if (/^api\?/.test(href)) {
      e.preventDefault(); e.stopPropagation();
      const p = new URLSearchParams(href.slice(4)), acao = p.get('a');
      if (acao === 'db_exportar' && S.bancos[p.get('db')]) { if (!E.ligado('mariadb')) return avisar('Falha ao exportar: MariaDB indisponível.', 'err'); return baixar(p.get('db') + '.sql', dumpSQL(p.get('db')), 'application/sql'); }
      if (acao === 'arq_baixar') { const f = (S.fs[p.get('nome')] || {})[p.get('caminho')];
        if (f && f.conteudo != null) return baixar(p.get('caminho').split('/').pop(), p.get('caminho') === 'logs/app.log' ? E.lerLog('java:' + p.get('nome')) : f.conteudo); }
      return avisar('Demonstração: aqui o download começaria (os arquivos binários não existem de verdade).');
    }
    if (a.target !== '_blank') return;
    const s = pubSite(href);
    if (s) { e.preventDefault(); const u = URL.createObjectURL(new Blob([paginaDoSite(s)], { type: 'text/html' })); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000); return; }
    let x = null; try { x = new URL(href, location.href); } catch (err) { /* ignora */ }
    if (x && (x.hostname === E.DOM || /^192\.168\./.test(x.hostname) || x.pathname.startsWith('/tela/'))) {
      e.preventDefault();
      avisar(x.pathname.startsWith('/tela/') ? 'Demonstração: a tela remota só funciona no servidor de verdade.' : 'Demonstração: este endereço é fictício.');
    }
  }, true);
  addEventListener('DOMContentLoaded', () => {
    // visualizador embutido: mostra a página do site em vez de buscar /s/NOME/ (que não existe no GitHub Pages)
    const fr = document.getElementById('v-frame');
    if (fr) new MutationObserver(() => {
      const src = fr.getAttribute('src') || '', s = pubSite(src);
      if (s) fr.srcdoc = paginaDoSite(s); else fr.removeAttribute('srcdoc');
    }).observe(fr, { attributes: true, attributeFilter: ['src'] });
    // faixa avisando que é demonstração
    const b = document.createElement('div');
    b.className = 'demo-faixa';
    b.innerHTML = '🧪 <b>Demonstração</b> — dados fictícios; as ações funcionam só neste navegador (recarregar volta ao início). <a href="https://github.com/guxta-lima/servidor-celular" target="_blank" rel="noopener">ver o projeto ↗</a>';
    document.body.prepend(b);
  });
})();
