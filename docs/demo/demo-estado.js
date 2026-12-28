// Demonstração do painel (GitHub Pages): o "servidor" fictício em memória — serviços, sites, bancos, usuários,
// alertas e logs. Vive só nesta aba do navegador: nada é enviado a lugar nenhum e recarregar a página volta ao início.
// Quem responde às chamadas da API é o demo-mock.js; aqui ficam os dados e o que muda sozinho com o tempo.
(function () {
  'use strict';
  const D = JSON.parse(JSON.stringify(window.DEMO || {}));
  const DOM = 'painel.meuservidor.com.br', URL_EXT = 'https://' + DOM, MEU_IP = '198.51.100.23';
  const HOME = '/data/data/com.termux/files/home';
  const agora = () => Date.now(), seg = () => Math.floor(Date.now() / 1000);
  const entre = (a, b) => a + Math.random() * (b - a);
  const inteiro = (a, b) => Math.floor(entre(a, b + 1));
  const sorteia = a => a[Math.floor(Math.random() * a.length)];
  const clone = o => JSON.parse(JSON.stringify(o));
  const hex = n => Array.from({ length: n }, () => '0123456789abcdef'[inteiro(0, 15)]).join('');
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const aleat = (n, abc = B64) => Array.from({ length: n }, () => abc[inteiro(0, abc.length - 1)]).join('');

  // ---------- datas (horário de Brasília, como no celular) ----------
  const isoBR = ms => new Date(ms - 3 * 3600e3).toISOString().slice(0, 19) + '-03:00';
  const agoraISO = () => isoBR(agora());
  const dt = (dias, horas = 0) => isoBR(agora() - dias * 864e5 - horas * 36e5).slice(0, 19).replace('T', ' '); // DATETIME do MariaDB
  // Os dados foram gravados num horário fixo: desloca tudo para parecer "de agora".
  (function deslocar() {
    const ancora = Date.parse(D.status && D.status.hora); if (!ancora) return;
    const desl = agora() - ancora;
    const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/;
    const SEG = new Set(['t', 'visto', 'resolvido', 'ultima', 'expira', 'desde', 'caiu']);
    (function anda(o) {
      for (const k in o) {
        const v = o[k];
        if (typeof v === 'string' && ISO.test(v)) o[k] = isoBR(Date.parse(v) + desl);
        else if (typeof v === 'number' && SEG.has(k) && v > 1e9) o[k] = Math.round(v + desl / 1000);
        else if (v && typeof v === 'object') anda(v);
      }
    })(D);
  })();
  const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p2 = n => String(n).padStart(2, '0');
  const partes = ms => { const d = new Date(ms - 3 * 3600e3); return { a: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), ms: d.getUTCMilliseconds() }; };
  const hora = p => `${p2(p.h)}:${p2(p.mi)}:${p2(p.s)}`;
  const FMT = {
    acesso: ms => { const p = partes(ms); return `${p2(p.d)}/${MES[p.m]}/${p.a}:${hora(p)} -0300`; },
    nginx: ms => { const p = partes(ms); return `${p.a}/${p2(p.m + 1)}/${p2(p.d)} ${hora(p)}`; },
    php: ms => { const p = partes(ms); return `[${p2(p.d)}-${MES[p.m]}-${p.a} ${hora(p)}]`; },
    maria: ms => { const p = partes(ms); return `${p.a}-${p2(p.m + 1)}-${p2(p.d)} ${hora(p)}`; },
    java: ms => { const p = partes(ms); return `${p.a}-${p2(p.m + 1)}-${p2(p.d)}T${hora(p)}.${String(p.ms).padStart(3, '0')}-03:00`; },
  };

  // ---------- bancos de dados fictícios ----------
  const C = (nome, tipo, o = '') => ({ nome, tipo, nulo: o.includes('n'), chave: o.includes('k') ? 'PRI' : o.includes('u') ? 'UNI' : '', extra: o.includes('a') ? 'auto_increment' : '' });
  const T = (kb, cols, linhas) => ({ kb, motor: 'InnoDB', colunas: cols, linhas: linhas.map(l => Object.fromEntries(cols.map((c, i) => [c.nome, l[i] === undefined ? null : l[i]]))) });
  const ID = () => C('id', 'int(11)', 'ka');
  const PHPH = () => '$2y$10$' + aleat(53, B64 + './');
  const BCR = () => '$2a$10$' + aleat(53, B64 + './');
  const dia = n => dt(n).slice(0, 10);
  function bancosIniciais() {
    return {
      api_spring: {
        bombeiro: T(32, [C('id', 'bigint(20)', 'ka'), C('nome', 'varchar(120)'), C('email', 'varchar(160)', 'u'), C('senha', 'varchar(100)'), C('perfil', 'varchar(30)'), C('ativo', 'bit(1)')],
          [[1, 'Sgt. Carla Mendes', 'carla@exemplo.com', BCR(), 'COMANDANTE', 1], [2, 'Cb. André Silva', 'andre@exemplo.com', BCR(), 'BOMBEIRO', 1], [3, 'Sd. Paula Ramos', 'paula@exemplo.com', BCR(), 'BOMBEIRO', 1],
           [4, 'Sd. Diego Faria', 'diego@exemplo.com', BCR(), 'BOMBEIRO', 0], [5, 'Mestre', 'mestre@servidor.local', BCR(), 'ADMINISTRADOR', 1]]),
        ocorrencia: T(48, [C('id', 'bigint(20)', 'ka'), C('tipo', 'varchar(40)'), C('endereco', 'varchar(160)'), C('status', 'varchar(20)'), C('aberta_em', 'datetime')],
          [[1, 'Incêndio em vegetação', 'Estrada Municipal, km 4', 'ENCERRADA', dt(6, 3)], [2, 'Resgate de animal', 'Rua das Palmeiras, 210', 'ENCERRADA', dt(4, 7)], [3, 'Vazamento de gás', 'Av. Central, 88', 'ENCERRADA', dt(2, 1)],
           [4, 'Acidente de trânsito', 'Rodovia Exemplo, km 31', 'EM_ATENDIMENTO', dt(0, 2)], [5, 'Queda de árvore', 'Praça da Matriz', 'ABERTA', dt(0, 1)]]),
        viatura: T(16, [C('id', 'bigint(20)', 'ka'), C('prefixo', 'varchar(12)', 'u'), C('tipo', 'varchar(30)'), C('situacao', 'varchar(20)')],
          [[1, 'ABT-12', 'Auto Bomba Tanque', 'DISPONIVEL'], [2, 'UR-07', 'Unidade de Resgate', 'EM_OCORRENCIA'], [3, 'AS-03', 'Auto Salvamento', 'MANUTENCAO']]),
        escala: T(16, [C('id', 'bigint(20)', 'ka'), C('bombeiro_id', 'bigint(20)'), C('data', 'date'), C('turno', 'varchar(10)')],
          [[1, 1, dia(0), 'DIA'], [2, 2, dia(0), 'DIA'], [3, 3, dia(0), 'NOITE'], [4, 1, dia(-1), 'NOITE'], [5, 4, dia(-1), 'DIA']]),
        unidade: T(16, [C('id', 'bigint(20)', 'ka'), C('nome', 'varchar(80)'), C('cidade', 'varchar(60)')], [[1, 'Posto Central', 'Cidade Exemplo'], [2, 'Posto Norte', 'Cidade Exemplo']]),
        flyway_schema_history: T(16, [C('installed_rank', 'int(11)', 'k'), C('version', 'varchar(50)', 'n'), C('description', 'varchar(200)'), C('success', 'tinyint(1)')],
          [[1, '1', 'criar tabelas', 1], [2, '2', 'escala e unidade', 1], [3, '3', 'perfil do bombeiro', 1]]),
      },
      loja: {
        categorias: T(16, [ID(), C('nome', 'varchar(60)'), C('slug', 'varchar(60)', 'u')], [[1, 'Camisetas', 'camisetas'], [2, 'Canecas', 'canecas'], [3, 'Adesivos', 'adesivos'], [4, 'Moletons', 'moletons'], [5, 'Bonés', 'bones'], [6, 'Acessórios', 'acessorios']]),
        produtos: T(128, [ID(), C('nome', 'varchar(120)'), C('preco', 'decimal(10,2)'), C('estoque', 'int(11)'), C('categoria_id', 'int(11)', 'n')],
          [[1, 'Camiseta preta', '59.90', 34, 1], [2, 'Caneca dev', '39.00', 12, 2], [3, 'Adesivos (kit)', '15.00', 200, 3], [4, 'Moletom cinza', '149.90', 8, 4], [5, 'Boné preto', '49.90', 21, 5],
           [6, 'Camiseta branca', '59.90', 27, 1], [7, 'Caneca "funciona na minha máquina"', '42.00', 9, 2], [8, 'Chaveiro teclado', '19.90', 55, 6], [9, 'Moletom azul', '149.90', 5, 4], [10, 'Mousepad grande', '69.90', 14, 6]]),
        clientes: T(96, [ID(), C('nome', 'varchar(100)'), C('email', 'varchar(120)', 'u'), C('cidade', 'varchar(60)', 'n'), C('criado_em', 'datetime')],
          [[1, 'Mariana Costa', 'mariana@exemplo.com', 'Campinas', dt(40)], [2, 'João Pereira', 'joao.p@exemplo.com', 'São Paulo', dt(33)], [3, 'Lucas Almeida', 'lucas@exemplo.com', 'Sorocaba', dt(21)],
           [4, 'Beatriz Souza', 'bia.souza@exemplo.com', 'Jundiaí', dt(15)], [5, 'Rafael Lima', 'rafael@exemplo.com', 'Itu', dt(9)], [6, 'Camila Rocha', 'camila@exemplo.com', 'Campinas', dt(4)],
           [7, 'Pedro Santos', 'pedro.s@exemplo.com', 'Salto', dt(2)], [8, 'Larissa Dias', 'larissa@exemplo.com', 'Indaiatuba', dt(1)]]),
        pedidos: T(240, [ID(), C('cliente_id', 'int(11)'), C('total', 'decimal(10,2)'), C('status', 'varchar(20)'), C('criado_em', 'datetime')],
          [[1, 1, '98.90', 'entregue', dt(30)], [2, 2, '149.90', 'entregue', dt(25)], [3, 3, '64.90', 'entregue', dt(18)], [4, 1, '39.00', 'enviado', dt(6)],
           [5, 4, '209.80', 'enviado', dt(4)], [6, 5, '15.00', 'pago', dt(2)], [7, 6, '119.80', 'pago', dt(1)], [8, 8, '59.90', 'aguardando', dt(0, 3)]]),
        pedido_itens: T(512, [ID(), C('pedido_id', 'int(11)'), C('produto_id', 'int(11)'), C('qtd', 'int(11)'), C('preco', 'decimal(10,2)')],
          [[1, 1, 1, 1, '59.90'], [2, 1, 2, 1, '39.00'], [3, 2, 4, 1, '149.90'], [4, 3, 5, 1, '49.90'], [5, 3, 3, 1, '15.00'], [6, 4, 2, 1, '39.00'],
           [7, 5, 9, 1, '149.90'], [8, 5, 6, 1, '59.90'], [9, 6, 3, 1, '15.00'], [10, 7, 1, 2, '59.90'], [11, 8, 6, 1, '59.90']]),
        usuarios: T(16, [ID(), C('nome', 'varchar(100)'), C('email', 'varchar(120)', 'u'), C('senha', 'varchar(255)'), C('papel', 'varchar(20)'), C('ativo', 'tinyint(1)')],
          [[1, 'Dona da loja', 'contato@exemplo.com', PHPH(), 'admin', 1], [2, 'Atendimento', 'atendimento@exemplo.com', PHPH(), 'atendente', 1]]),
        cupons: T(16, [ID(), C('codigo', 'varchar(30)', 'u'), C('desconto_pct', 'int(11)'), C('valido_ate', 'date', 'n')], [[1, 'BEMVINDO10', 10, dia(-30)], [2, 'FRETEGRATIS', 0, dia(-7)], [3, 'BLACKDEV', 25, dia(-2)]]),
        enderecos: T(16, [ID(), C('cliente_id', 'int(11)'), C('cep', 'char(9)'), C('rua', 'varchar(120)'), C('numero', 'varchar(10)')],
          [[1, 1, '13010-000', 'Rua das Flores', '120'], [2, 2, '01310-000', 'Avenida Exemplo', '1000'], [3, 4, '13201-000', 'Rua do Comércio', '45'], [4, 6, '13015-000', 'Rua Sete', '7']]),
        avaliacoes: T(16, [ID(), C('produto_id', 'int(11)'), C('nota', 'tinyint(4)'), C('comentario', 'text', 'n')],
          [[1, 1, 5, 'Tecido ótimo, chegou rápido.'], [2, 2, 4, 'Caneca bonita, a tinta é firme.'], [3, 4, 5, 'Muito quentinho!'], [4, 7, 5, 'Rindo até agora'], [5, 5, 3, 'Achei pequeno.']]),
      },
      blog: {
        autores: T(16, [ID(), C('nome', 'varchar(100)'), C('email', 'varchar(120)', 'u'), C('senha', 'varchar(255)'), C('papel', 'varchar(20)')],
          [[1, 'Turma 3º ADS', 'turma@exemplo.com', PHPH(), 'admin'], [2, 'Monitoria', 'monitoria@exemplo.com', PHPH(), 'autor']]),
        posts: T(160, [ID(), C('titulo', 'varchar(160)'), C('slug', 'varchar(160)', 'u'), C('autor_id', 'int(11)'), C('publicado_em', 'datetime', 'n')],
          [[1, 'Bem-vindos ao blog da turma', 'bem-vindos', 1, dt(4)], [2, 'Como publicar um site no servidor do celular', 'publicar-no-celular', 2, dt(3)],
           [3, 'Resumo da aula de banco de dados', 'resumo-banco-de-dados', 1, dt(1)], [4, 'Rascunho: projeto integrador', 'projeto-integrador', 1, null]]),
        comentarios: T(48, [ID(), C('post_id', 'int(11)'), C('nome', 'varchar(80)'), C('texto', 'text'), C('criado_em', 'datetime')],
          [[1, 1, 'Ana', 'Ficou ótimo!', dt(4)], [2, 2, 'Bruno', 'Funcionou aqui também, valeu.', dt(2)], [3, 3, 'Carla', 'Faltou a parte de índices.', dt(0, 5)]]),
        tags: T(16, [ID(), C('nome', 'varchar(40)', 'u')], [[1, 'aulas'], [2, 'tutorial'], [3, 'avisos']]),
        post_tags: T(16, [C('post_id', 'int(11)', 'k'), C('tag_id', 'int(11)', 'k')], [[1, 3], [2, 2], [3, 1]]),
      },
    };
  }

  // ---------- arquivos de cada site ----------
  const PAGINA_HTML = t => `<!doctype html><html lang="pt-br"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t}</title>\n<style>body{font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;min-height:100vh;margin:0}</style>\n<main><h1>${t}</h1><p>Site novo no servidor do celular. Envie seus arquivos pelo painel ou com git push.</p></main></html>\n`;
  const PAGINA_PHP = t => `<?php\n$agora = date('d/m/Y H:i:s');\n?>\n<!doctype html><html lang="pt-br"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t}</title>\n<style>body{font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;min-height:100vh;margin:0}code{color:#7ee787}</style>\n<main><h1>${t}</h1><p>PHP <code><?= PHP_VERSION ?></code> rodando no celular — <?= $agora ?></p></main></html>\n`;
  function arquivosIniciais(s, novo) {
    const f = {}, mod = s.criado || agoraISO();
    const arq = (p, conteudo, kb) => {
      const ps = p.split('/'); for (let i = 1; i < ps.length; i++) f[ps.slice(0, i).join('/')] = { dir: true, mod };
      f[p] = { dir: false, conteudo, kb: kb != null ? kb : Math.max(1, Math.ceil((conteudo || '').length / 1024)), mod };
    };
    const titulo = s.desc || s.nome;
    if (s.java) {
      if (s.java.jar) arq('app.jar', null, s.java.jar_kb);
      arq('java.env', `PORTA_APP=${s.java.porta_app}\nXMX=${s.java.xmx}\nJAVA_OPTS_EXTRA=""\n`);
      arq('logs/app.log', '');
    } else if (novo) {
      s.php ? arq('index.php', PAGINA_PHP(titulo)) : arq('index.html', PAGINA_HTML(titulo));
    } else if (s.php && s.nome !== 'loja') {
      arq('index.php', `<?php
require __DIR__ . '/inc/conexao.php';
$posts = $db->query('SELECT titulo, slug, publicado_em FROM posts WHERE publicado_em IS NOT NULL ORDER BY publicado_em DESC');
?>
<!doctype html>
<html lang="pt-br">
<head><meta charset="utf-8"><title>${titulo}</title><link rel="stylesheet" href="assets/estilo.css"></head>
<body>
  <h1>${titulo}</h1>
  <?php while ($p = $posts->fetch_assoc()): ?>
    <article><h2><a href="post.php?slug=<?= $p['slug'] ?>"><?= htmlspecialchars($p['titulo']) ?></a></h2></article>
  <?php endwhile; ?>
</body>
</html>
`);
      arq('post.php', `<?php
require __DIR__ . '/inc/conexao.php';
$st = $db->prepare('SELECT * FROM posts WHERE slug = ?');
$st->bind_param('s', $_GET['slug']); $st->execute();
$post = $st->get_result()->fetch_assoc() ?: http_response_code(404);
`);
      arq('admin/index.php', `<?php
session_start();
if (empty($_SESSION['autor'])) { header('Location: login.php'); exit; }
// painel de posts da turma
`);
      arq('admin/login.php', `<?php
session_start();
// confere e-mail e senha (password_verify) na tabela autores
`);
      arq('inc/conexao.php', `<?php
// conexão com o MariaDB do celular (usuário e senha ficam no db.env, fora da pasta do site)
$cfg = parse_ini_file(getenv('HOME') . '/db.env');
$db = new mysqli('127.0.0.1', $cfg['DB_USER'], $cfg['DB_PASS'], '${s.nome.replace(/-/g, '_')}');
$db->set_charset('utf8mb4');
`);
      arq('assets/estilo.css', `body{font-family:Georgia,serif;max-width:720px;margin:40px auto;padding:0 16px;line-height:1.7}
article h2{font-size:1.3rem}
`);
    } else if (s.php) {
      arq('index.php', `<?php\nrequire __DIR__ . '/inc/conexao.php';\n$produtos = $db->query('SELECT id, nome, preco FROM produtos ORDER BY id DESC LIMIT 12');\n?>\n<!doctype html>\n<html lang="pt-br">\n<head><meta charset="utf-8"><title>${titulo}</title><link rel="stylesheet" href="assets/app.css"></head>\n<body>\n  <h1>${titulo}</h1>\n  <ul class="vitrine">\n  <?php while ($p = $produtos->fetch_assoc()): ?>\n    <li><a href="produto.php?id=<?= $p['id'] ?>"><?= htmlspecialchars($p['nome']) ?></a> — R$ <?= number_format($p['preco'], 2, ',', '.') ?></li>\n  <?php endwhile; ?>\n  </ul>\n  <script src="assets/app.js"></script>\n</body>\n</html>\n`);
      arq('produto.php', `<?php\nrequire __DIR__ . '/inc/conexao.php';\n$id = (int)($_GET['id'] ?? 0);\n$st = $db->prepare('SELECT * FROM produtos WHERE id = ?');\n$st->bind_param('i', $id); $st->execute();\n$p = $st->get_result()->fetch_assoc() ?: http_response_code(404);\n`);
      arq('carrinho.php', `<?php\nsession_start();\n$_SESSION['carrinho'] ??= [];\n// adiciona, remove e calcula o frete\n`);
      arq('inc/conexao.php', `<?php\n// conexão com o MariaDB do celular (usuário e senha ficam no db.env, fora da pasta do site)\n$cfg = parse_ini_file(getenv('HOME') . '/db.env');\n$db = new mysqli('127.0.0.1', $cfg['DB_USER'], $cfg['DB_PASS'], '${s.nome.replace(/-/g, '_')}');\n$db->set_charset('utf8mb4');\n`);
      arq('assets/app.css', `body{font-family:system-ui;margin:0 auto;max-width:960px;padding:24px}\n.vitrine{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}\n`);
      arq('assets/app.js', `document.querySelectorAll('.vitrine a').forEach(a => a.addEventListener('mouseenter', () => a.classList.add('ok')));\n`);
      arq('img/banner.webp', null, 184);
    } else {
      arq('index.html', `<!doctype html>\n<html lang="pt-br">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>${titulo}</title>\n  <link rel="stylesheet" href="css/estilo.css">\n</head>\n<body>\n  <header><h1>${titulo}</h1><nav><a href="projetos.html">projetos</a> · <a href="contato.html">contato</a></nav></header>\n  <main><p>Olá! Este site roda num celular antigo transformado em servidor.</p></main>\n  <script src="js/main.js"></script>\n</body>\n</html>\n`);
      arq('projetos.html', `<!doctype html>\n<html lang="pt-br"><meta charset="utf-8"><title>Projetos</title><link rel="stylesheet" href="css/estilo.css">\n<h1>Projetos</h1>\n<ul><li>Servidor no celular</li><li>Loja virtual</li><li>API de ocorrências</li></ul>\n</html>\n`);
      arq('contato.html', `<!doctype html>\n<html lang="pt-br"><meta charset="utf-8"><title>Contato</title><link rel="stylesheet" href="css/estilo.css">\n<h1>Contato</h1>\n<p>contato@exemplo.com</p>\n</html>\n`);
      arq('css/estilo.css', `:root{--cor:#39c5cf}\nbody{font-family:system-ui;max-width:780px;margin:40px auto;padding:0 16px;line-height:1.6}\na{color:var(--cor)}\n`);
      arq('js/main.js', `// realça o link da página atual\ndocument.querySelectorAll('nav a').forEach(a => { if (location.pathname.endsWith(a.getAttribute('href'))) a.style.fontWeight = 700; });\n`);
      arq('img/foto-1.webp', null, 96); arq('img/foto-2.webp', null, 121); arq('favicon.ico', null, 4);
    }
    return f;
  }
  const textoExt = n => /\.(html?|php|css|m?js|json|txt|md|xml|svg|env|ini|conf|log|sql|ts|jsx|tsx|ya?ml|htaccess)$/i.test(n) || /(^|\/)\.[a-z]+$/i.test(n);

  // ---------- estado inicial ----------
  function estadoInicial() {
    const t = agora();
    const sites = clone((D.sites && D.sites.sites) || []);
    // o endereço /api é reservado no painel de verdade: a API de exemplo fica em /bombeiros
    sites.forEach(s => { if (s.publico && /\/api\/$/.test(s.publico)) s.publico = URL_EXT + '/bombeiros/'; });
    const publicos = clone((D.comp_listar && D.comp_listar.publicos) || []);
    sites.forEach(s => {
      if (s.publico && !publicos.some(p => p.site === s.nome)) {
        const slug = s.publico.replace(/\/$/, '').split('/').pop();
        publicos.push({ slug, site: s.nome, url: s.publico, criado: s.criado || agoraISO(), por: 'root' });
      }
      if (s.java) Object.assign(s.java, { pid: inteiro(11000, 13000), iniciaEm: t - 9500e3, prontoEm: t - 9450e3, morreEm: null, caiu: false });
    });
    const fs = {}, base = {};
    sites.forEach(s => {
      fs[s.nome] = arquivosIniciais(s, false);
      const kbFs = Object.values(fs[s.nome]).reduce((a, x) => a + (x.dir ? 0 : x.kb), 0), nFs = Object.keys(fs[s.nome]).length;
      base[s.nome] = { kb: Math.max(0, (s.kb || 0) - kbFs), arquivos: Math.max(0, (s.arquivos || 0) - nFs) };
    });
    const alertas = clone(D.alertas || { abertos: [], historico: [] });
    const hist = alertas.historico.slice().reverse().map(a => { delete a.novo; return a; });
    const naoInfo = hist.filter(a => a.nivel !== 'info').map(a => a.t).sort((a, b) => b - a);
    const S = {
      v: 1, eu: 'root', logado: true,
      bootEm: t - ((D.status && D.status.uptime) || 9926) * 1000, foraAte: 0, voltouEm: 0,
      svc: Object.fromEntries(((D.status && D.status.servicos) || []).map(x => [x.id, { on: !!x.on, prox: [] }])),
      parados: {}, transicao: {},
      sites, fs, base, publicos,
      links: clone((D.comp_listar && D.comp_listar.links) || []),
      deploys: Object.fromEntries(sites.filter(s => s.repo).map(s => [s.nome, { url: s.repo.url, branch: s.repo.branch, pasta: '', webhook: null,
        historico: s.repo.ultimo ? [{ ok: true, t: s.repo.ultimo.t, commit: s.repo.ultimo.commit }] : [] }])),
      usuarios: clone((D.usuarios && D.usuarios.usuarios) || []).map(u => { delete u.eu; return u; }),
      papeis: (D.usuarios && D.usuarios.papeis) || { admin: 'Administrador', dev: 'Desenvolvedor', leitura: 'Somente leitura' },
      sessoes: clone((D.sessoes && D.sessoes.sessoes) || []),
      acessos: clone((D.acessos && D.acessos.acessos) || []),
      bloqueios: [], bloqGlobal: (D.bloqueios && D.bloqueios.global_recentes) || 0,
      ips: [], politica: { min: 4, proibidas: [] },
      bancos: bancosIniciais(),
      mestre: { login: (D.mestre_info && D.mestre_info.login) || 'mestre@servidor.local', senha: (D.mestre_info && D.mestre_info.senha) || 'Demo-Mestre-2026',
                sites: clone((D.mestre_info && D.mestre_info.sites) || {}) },
      acesso: clone(D.acesso_info || {}), rede: clone(D.rede_info || {}),
      alertas: { abertos: Object.fromEntries(alertas.abertos.map(a => [a.chave, a])), historico: hist, ultima: seg() },
      lido: naoInfo.length > 5 ? naoInfo[5] : 0,
      cond: { wifi: { ate: t + 35e3, dbm: -76 }, temp: null }, proxAlerta: t + 90e3, giro: 0,
      bateria: { nivel: 100, estado: 'Full' },
      logs: {}, pid: { nginx: 12046, php: 12035, maria: 12153, conexao: 8000 }, ultimoKeepalive: t,
      redeTotal: { rx: 5145220 * 1024, tx: 5084930 * 1024 }, limpezaEm: 0,
    };
    // o login mestre aponta para o banco certo
    Object.values(S.mestre.sites).forEach(i => { if (i.banco === 'api-spring') i.banco = 'api_spring'; });
    return S;
  }

  // restaura o estado só na volta de um "reinício" simulado (a tela de espera recarrega a página)
  let S = null;
  try {
    const salvo = sessionStorage.getItem('demo-estado');
    if (salvo) { sessionStorage.removeItem('demo-estado'); const x = JSON.parse(salvo); if (x && x.v === 1) { S = x; S.voltouEm = 0; } }
  } catch (e) { /* sem sessionStorage: começa do zero */ }
  const restaurado = !!S;
  if (!S) S = estadoInicial();
  addEventListener('beforeunload', () => {
    if (S.voltouEm && agora() - S.voltouEm < 8e3) { try { sessionStorage.setItem('demo-estado', JSON.stringify(S)); } catch (e) { /* ignora */ } }
  });

  // ---------- serviços ----------
  function assentar() {
    const t = agora();
    for (const id in S.svc) {
      const s = S.svc[id];
      while (s.prox.length && s.prox[0].t <= t) { s.on = s.prox.shift().on; }
      if (!s.prox.length) delete S.transicao[id];
    }
    S.sites.forEach(s => { const j = s.java; if (j && j.morreEm && t >= j.morreEm) { j.rodando = false; j.morreEm = null; j.caiu = true; } });
  }
  function agendar(id, emMs, on) {
    const s = S.svc[id]; if (!s) return;
    s.prox.push({ t: agora() + emMs, on }); s.prox.sort((a, b) => a.t - b.t); S.transicao[id] = true;
  }
  const ligado = id => { assentar(); return !!(S.svc[id] && S.svc[id].on); };
  // como o serviço vai estar no instante t, contando as mudanças já agendadas
  const ligadoEm = (id, t) => { const s = S.svc[id]; if (!s) return false; let on = s.on; s.prox.forEach(p => { if (p.t <= t) on = p.on; }); return on; };

  // ---------- logs ----------
  function log(q, t, linha) {
    const l = S.logs[q] || (S.logs[q] = []);
    l.push([t, linha]);
    if (l.length > 900) { l.sort((a, b) => a[0] - b[0]); l.splice(0, l.length - 700); }
  }
  function lerLog(q, max = 400) {
    const t = agora(), l = (S.logs[q] || []).filter(x => x[0] <= t).sort((a, b) => a[0] - b[0]);
    return l.slice(-max).map(x => x[1]).join('\n');
  }
  const ng = (t, nivel, msg) => log('nginx', t, `${FMT.nginx(t)} [${nivel}] ${S.pid.nginx}#${S.pid.nginx}: ${msg}`);
  const ph = (t, nivel, msg) => log('php', t, `${FMT.php(t)} ${nivel}: ${msg}`);
  const mr = (t, nivel, msg) => log('mariadb', t, `${FMT.maria(t)} 0 [${nivel}] ${msg}`);
  const tn = (t, msg) => log('tunel', t, `${FMT.maria(t)} ${msg}`);
  const classe = n => n.split('-').map(p => p[0].toUpperCase() + p.slice(1)).join('') + 'Application';
  const jv = (s, t, nivel, onde, msg) => log('java:' + s.nome, t,
    `${FMT.java(t)}  ${nivel.padStart(5)} ${s.java.pid} --- [${s.nome}] [${onde.padStart(15)}] ${('c.e.' + s.nome.replace(/-/g, '') + '.' + classe(s.nome)).slice(0, 40).padEnd(40)} : ${msg}`);

  function nginxSubiu(t) {
    ng(t, 'notice', 'using the "epoll" event method'); ng(t + 2, 'notice', 'nginx/1.31.10'); ng(t + 4, 'notice', 'OS: Linux 3.10.61');
    ng(t + 6, 'notice', 'start worker processes'); ng(t + 8, 'notice', `start worker process ${S.pid.nginx + 1}`);
  }
  function phpSubiu(t) { ph(t, 'NOTICE', `fpm is running, pid ${S.pid.php}`); ph(t + 5, 'NOTICE', 'ready to handle connections'); }
  function phpDesceu(t) { ph(t, 'NOTICE', 'Terminating ...'); ph(t + 300, 'NOTICE', 'exiting, bye-bye!'); }
  function mariaSubiu(t) {
    mr(t, 'Note', `Starting MariaDB 13.1.2-MariaDB source revision as process ${S.pid.maria}`);
    mr(t + 400, 'Note', 'InnoDB: Compressed tables use zlib 1.3.1'); mr(t + 900, 'Note', 'InnoDB: Number of transaction pools: 1');
    mr(t + 1500, 'Note', 'InnoDB: Initializing buffer pool, total size = 64.000MiB, chunk size = 1.000MiB');
    mr(t + 2600, 'Note', 'InnoDB: log sequence number 48215931; transaction id 18044'); mr(t + 3000, 'Note', 'Plugin \'FEEDBACK\' is disabled.');
    mr(t + 3300, 'Note', 'Server socket created on IP: \'127.0.0.1\', port: \'3306\'.');
    mr(t + 3600, 'Note', `${HOME.replace('/home', '/usr')}/bin/mariadbd: ready for connections.`);
    mr(t + 3601, 'Note', "Version: '13.1.2-MariaDB'  socket: '/data/data/com.termux/files/usr/var/run/mysqld.sock'  port: 3306  MariaDB Server");
    mr(t + 5200, 'Note', 'InnoDB: Buffer pool(s) load completed');
  }
  function mariaDesceu(t) {
    mr(t, 'Note', `${HOME.replace('/home', '/usr')}/bin/mariadbd (initiated by: unknown): Normal shutdown`);
    mr(t + 300, 'Note', 'InnoDB: FTS optimize thread exiting.'); mr(t + 700, 'Note', 'InnoDB: Starting shutdown...');
    mr(t + 900, 'Note', 'InnoDB: Dumping buffer pool(s) to ib_buffer_pool'); mr(t + 1400, 'Note', 'InnoDB: Shutdown completed; log sequence number 48216407; transaction id 18051');
    mr(t + 1500, 'Note', `${HOME.replace('/home', '/usr')}/bin/mariadbd: Shutdown complete`);
  }
  const vpsHost = () => (S.acesso.vps && S.acesso.vps.host) || '203.0.113.10';
  function tunelSubiu(t) {
    if (S.acesso.modo === 'local') { tn(t, 'acesso: modo só rede local, nenhum túnel ligado'); return; }
    if (['cloudflare', 'rapido'].includes(S.acesso.modo)) { tn(t, 'tunel-cf: iniciando cloudflared'); tn(t + 1800, 'tunel-cf: Registered tunnel connection connIndex=0 location=gru01 protocol=quic'); return; }
    tn(t, `tunel-vps: conectando a ${vpsHost()}:${(S.acesso.vps && S.acesso.vps.porta) || 2222} (rota principal)`);
    tn(t + 1900, 'tunel-vps: conectado; portas publicadas: 8090 → VPS'); S.ultimoKeepalive = t + 1900;
  }
  function tunelDesceu(t, porVoce) { tn(t, porVoce ? 'tunel-vps: parado pelo painel' : 'tunel-vps: encerrando conexão'); }

  // ---------- apps Java ----------
  function javaLigar(s, atraso = 0) {
    const j = s.java; if (!j || !j.jar) return false;
    const t0 = agora() + atraso, d = inteiro(19000, 24000);
    Object.assign(j, { rodando: true, pid: inteiro(13000, 19000), iniciaEm: t0, prontoEm: t0 + d, morreEm: null, caiu: false });
    const C = classe(s.nome);
    log('java:' + s.nome, t0, `java-app: iniciando ${s.nome} (Xmx${j.xmx}, porta ${j.porta_app})`);
    log('java:' + s.nome, t0 + 2200, '  .   ____          _            __ _ _\n /\\\\ / ___\'_ __ _ _(_)_ __  __ _ \\ \\ \\ \\\n( ( )\\___ | \'_ | \'_| | \'_ \\/ _` | \\ \\ \\ \\\n \\\\/  ___)| |_)| | | | | || (_| |  ) ) ) )\n  \'  |____| .__|_| |_|_| |_\\__, | / / / /\n =========|_|==============|___/=/_/_/_/\n\n :: Spring Boot ::                (v3.5.8)\n');
    jv(s, t0 + 3100, 'INFO', 'main', `Starting ${C} v1.0.0 using Java 21.0.13 with PID ${j.pid}`);
    jv(s, t0 + 3300, 'INFO', 'main', 'No active profile set, falling back to 1 default profile: "default"');
    jv(s, t0 + 7800, 'INFO', 'main', 'Bootstrapping Spring Data JPA repositories in DEFAULT mode.');
    jv(s, t0 + 9100, 'INFO', 'main', 'Finished Spring Data repository scanning in 412 ms. Found 4 JPA repository interfaces.');
    jv(s, t0 + 11800, 'INFO', 'main', `Tomcat initialized with port ${j.porta_app} (http)`);
    jv(s, t0 + 12400, 'INFO', 'main', 'Root WebApplicationContext: initialization completed in 8921 ms');
    jv(s, t0 + 13600, 'INFO', 'main', 'HikariPool-1 - Starting...');
    if (!ligadoEm('mariadb', t0 + 13600)) { // sem banco o Spring não sobe
      jv(s, t0 + 15200, 'ERROR', 'main', 'HikariPool-1 - Exception during pool initialization.\njava.sql.SQLNonTransientConnectionException: Could not connect to address=(host=127.0.0.1)(port=3306)(type=master) : Connection refused');
      jv(s, t0 + 15400, 'WARN', 'main', 'Exception encountered during context initialization - cancelling refresh attempt: org.springframework.beans.factory.BeanCreationException: Error creating bean with name \'entityManagerFactory\'');
      jv(s, t0 + 15600, 'ERROR', 'main', 'Application run failed');
      log('java:' + s.nome, t0 + 15800, `java-app: ${s.nome} terminou (código 1)`);
      j.prontoEm = 9e15; j.morreEm = t0 + 15800;
      return true;
    }
    jv(s, t0 + 14900, 'INFO', 'main', `HikariPool-1 - Added connection org.mariadb.jdbc.Connection@${hex(7)}`);
    jv(s, t0 + 15100, 'INFO', 'main', 'HikariPool-1 - Start completed.');
    jv(s, t0 + 17300, 'INFO', 'main', 'Initialized JPA EntityManagerFactory for persistence unit \'default\'');
    jv(s, d + t0 - 600, 'INFO', 'main', `Tomcat started on port ${j.porta_app} (http) with context path '/'`);
    jv(s, d + t0, 'INFO', 'main', `Started ${C} in ${(d / 1000 - 1.2).toFixed(2)} seconds (process running for ${(d / 1000).toFixed(2)})`);
    return true;
  }
  function javaParar(s, motivo = 'stop') {
    const j = s.java; if (!j) return;
    const t = agora();
    if (j.rodando) {
      jv(s, t + 300, 'INFO', 'ionShutdownHook', 'Commencing graceful shutdown. Waiting for active requests to complete');
      jv(s, t + 700, 'INFO', 'tomcat-shutdown', 'Graceful shutdown complete');
      jv(s, t + 900, 'INFO', 'ionShutdownHook', 'HikariPool-1 - Shutdown initiated...');
      jv(s, t + 1100, 'INFO', 'ionShutdownHook', 'HikariPool-1 - Shutdown completed.');
      log('java:' + s.nome, t + 1200, `java-app: ${s.nome} parado (${motivo})`);
    }
    Object.assign(j, { rodando: false, prontoEm: 9e15, morreEm: null, caiu: false });
  }
  function javaEstado(s) {
    const j = s.java; if (!j) return null;
    assentar();
    const t = agora(), pronto = j.rodando && t >= j.prontoEm;
    const alvo = { '128m': 118, '200m': 151, '256m': 164, '384m': 182 }[j.xmx] || 150;
    let mb = 0;
    if (pronto) mb = Math.round(alvo + entre(-2, 3));
    else if (j.rodando) mb = Math.round(38 + (alvo - 38) * Math.min(1, Math.max(0, (t - j.iniciaEm) / Math.max(1, (j.prontoEm >= 9e15 ? 15000 : j.prontoEm - j.iniciaEm)))));
    return { jar: !!j.jar, rodando: !!j.rodando, pronto, mb, xmx: j.xmx, porta_app: j.porta_app, jar_kb: j.jar_kb || 0, jar_data: j.jar_data || null };
  }

  // ---------- acessos fictícios aos sites (log do nginx) ----------
  const UAS = ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15'];
  const CAMINHOS = { loja: ['/', '/', '/produto.php?id=12', '/produto.php?id=7', '/carrinho.php', '/assets/app.css', '/assets/app.js', '/img/banner.webp', '/?busca=caneca'],
    php: ['/', '/', '/post.php?slug=bem-vindos', '/post.php?slug=resumo-banco-de-dados', '/assets/estilo.css', '/admin/', '/?pagina=2'],
    estatico: ['/', '/', '/css/estilo.css', '/js/main.js', '/img/foto-1.webp', '/img/foto-2.webp', '/projetos.html', '/contato.html', '/favicon.ico'],
    java: ['/api/ocorrencias', '/api/ocorrencias/4', '/api/viaturas', '/login', '/actuator/health', '/api/escalas?semana=48'] };
  const SONDAS = ['/wp-login.php', '/.env', '/phpmyadmin/', '/xmlrpc.php', '/.git/config', '/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php'];
  const ipFora = () => `${sorteia(['203.0.113', '198.51.100'])}.${inteiro(2, 254)}`;
  function acessoFicticio(t) {
    const sites = S.sites; if (!sites.length) return;
    const s = sorteia(sites), tipo = s.java ? 'java' : s.nome === 'loja' ? 'loja' : s.php ? 'php' : 'estatico';
    const pub = S.publicos.find(p => p.site === s.nome), base = pub ? '/' + pub.slug : '/s/' + s.nome;
    const resto = sorteia(CAMINHOS[tipo]);
    let caminho = base + resto, cod = Math.random() < 0.82 ? 200 : sorteia([304, 304, 302, 404]);
    const ip = Math.random() < 0.15 ? `192.168.0.${inteiro(2, 60)}` : ipFora(), ua = sorteia(UAS);
    const j = s.java ? javaEstado(s) : null;
    if (Math.random() < 0.035) { caminho = sorteia(SONDAS); cod = 404; }
    else if (j && !j.pronto) cod = 503;
    else if (s.php && !ligado('php')) cod = 502;
    const bytes = cod === 304 ? 0 : cod >= 500 ? 612 : cod === 404 ? 153 : inteiro(900, 48000);
    log('acessos', t, `${ip} - - [${FMT.acesso(t)}] "GET ${caminho} HTTP/1.1" ${cod} ${bytes} "-" "${cod === 404 && SONDAS.includes(caminho) ? 'Mozilla/5.0 zgrab/0.x' : ua}"`);
    if (cod === 503) ng(t, 'error', `*${++S.pid.conexao} connect() failed (111: Connection refused) while connecting to upstream, client: ${ip}, server: ${s.nome}, request: "GET ${caminho} HTTP/1.1", upstream: "http://127.0.0.1:${s.java.porta_app}${resto}", host: "${DOM}"`);
    if (cod === 502) ng(t, 'error', `*${++S.pid.conexao} connect() to unix:/data/data/com.termux/files/usr/var/run/php-fpm.sock failed (111: Connection refused) while connecting to upstream, client: ${ip}, server: ${s.nome}, request: "GET ${caminho} HTTP/1.1", host: "${DOM}"`);
    if (cod === 404 && SONDAS.includes(caminho) && Math.random() < 0.5) ng(t, 'error', `*${++S.pid.conexao} open() "/data/data/com.termux/files/usr/share/nginx/html${caminho}" failed (2: No such file or directory), client: ${ip}, server: _, request: "GET ${caminho} HTTP/1.1", host: "${DOM}"`);
    if (j && j.pronto && resto.startsWith('/api') && Math.random() < 0.35) jv(s, t + 40, 'INFO', `nio-${s.java.porta_app}-exec-${inteiro(1, 9)}`, `GET ${resto} -> 200 (${inteiro(9, 140)} ms)`);
  }

  // ---------- logs do passado (para a tela não começar vazia) ----------
  function semearLogs() {
    const t = agora(), boot = S.bootEm;
    nginxSubiu(boot + 6e3); phpSubiu(boot + 7e3); mariaSubiu(boot + 9e3);
    ng(boot + 40e3, 'warn', `*12 an upstream response is buffered to a temporary file /data/data/com.termux/files/usr/var/lib/nginx/proxy/1/00/0000000001 while reading upstream, client: 192.168.0.12, server: loja, request: "GET /loja/img/banner.webp HTTP/1.1"`);
    ph(boot + 3600e3, 'WARNING', `[pool www] child ${S.pid.php + 7} said into stderr: "PHP Warning:  Undefined array key "cupom" in ${HOME}/sites/loja/carrinho.php on line 88"`);
    ph(boot + 5400e3, 'WARNING', '[pool www] seems busy (you may need to increase pm.start_servers, or pm.min/max_spare_servers), spawning 8 children, there are 0 idle, and 3 total children');
    mr(boot + 4200e3, 'Warning', "Aborted connection 31 to db: 'loja' user: 'dev' host: 'localhost' (Got timeout reading communication packets)");
    tunelSubiu(boot + 11e3);
    for (let x = boot + 11e3 + 60e3; x < t; x += 60e3 * inteiro(4, 9)) tn(x, `tunel-vps: ativo (keepalive ${inteiro(28, 61)} ms)`);
    S.alertas.historico.filter(a => a.chave === 'tunel').forEach(a => {
      tn(a.t * 1000 - 50e3, 'tunel-vps: conexão caiu (Connection timed out during banner exchange)');
      tn(a.t * 1000 - 20e3, 'tunel-vps: tentando de novo (rota principal 2222 e reserva 443)…');
      if (a.resolvido) tn(a.resolvido * 1000 - 5e3, `tunel-vps: reconectado a ${vpsHost()} (rota principal)`);
    });
    S.sites.forEach(s => { if (s.java && s.java.rodando) { const j = s.java, ini = j.iniciaEm; javaLigar(s, ini - agora()); Object.assign(j, { iniciaEm: ini, prontoEm: ini + 21e3 }); } });
    for (let x = t - 2 * 3600e3; x < t; x += entre(5e3, 40e3)) acessoFicticio(x);
  }

  // ---------- vigia (sininho) ----------
  const NOMES_SVC = { nginx: 'Nginx (sites e painel)', php: 'PHP-FPM', mariadb: 'MariaDB (banco de dados)', ssh: 'SSH' };
  function dbmAtual() { return S.cond.wifi && agora() < S.cond.wifi.ate ? S.cond.wifi.dbm : -61 - Math.round(3 * Math.sin(agora() / 20000)); }
  function tempAtual() { return S.cond.temp && agora() < S.cond.temp.ate ? S.cond.temp.c : +(27.7 + 0.8 * Math.sin(agora() / 60000)).toFixed(1); }
  function falhasRecentes() {
    const lim = agora() - 600e3, l = S.acessos.filter(a => !a.ok && /senha|login/.test(a.motivo || '') && Date.parse(a.t) > lim);
    return { n: l.length, ips: [...new Set(l.map(a => a.ip))] };
  }
  function achados() {
    assentar();
    const a = {}, add = (k, nivel, titulo, det = '') => { a[k] = { nivel, titulo, det }; };
    for (const id of ['nginx', 'php', 'mariadb', 'ssh']) {
      const s = S.svc[id]; if (!s || s.on || S.transicao[id]) continue;
      if (S.parados[id]) add('parado:' + id, 'info', `${NOMES_SVC[id]} parado por você`, 'Ligue de novo em Visão geral → serviços.');
      else add('servico:' + id, 'critico', `${NOMES_SVC[id]} caiu`, 'Já tentei religar há pouco; veja os logs.');
    }
    const tu = S.svc.tunel;
    if (S.acesso.modo !== 'local' && tu && !tu.on && !S.transicao.tunel) {
      if (S.parados.tunel) add('parado:tunel', 'info', 'Túnel parado por você', 'Ninguém de fora acessa o painel nem os sites.');
      else add('tunel', 'critico', ['cloudflare', 'rapido'].includes(S.acesso.modo) ? 'Túnel do Cloudflare desligado' : 'Túnel até a VPS desligado', 'Já tentei religar há pouco.');
    }
    S.sites.forEach(s => { if (s.java && s.java.caiu) add('java:' + s.nome, 'critico', `App Java ${s.nome} caiu`, 'Já tentei religar há pouco; veja os logs do app.'); });
    const temp = tempAtual(); if (temp >= 45) add('temperatura', 'aviso', `Celular esquentando (${temp} °C)`, '');
    const dbm = dbmAtual(); if (dbm <= -75) add('wifi-fraco', 'aviso', `Wi-Fi fraco (${dbm} dBm)`, 'Os sites ficam lentos e instáveis. Aproxime o celular do roteador ou use a rede de 5 GHz.');
    const f = falhasRecentes();
    if (f.n >= 5) add('login-falhas', 'aviso', `${f.n} tentativas de login erradas em 10 min`, `De: ${f.ips.slice(0, 5).join(', ')}. O bloqueio automático já age; se não foi você, bloqueie o IP em Segurança.`);
    if (S.rede.modo === 'todas') add('rede-aberta', 'aviso', 'Rede local liberada em qualquer Wi-Fi', 'Em Wi-Fi público, qualquer um na mesma rede vê o painel e os sites. Segurança → rede local.');
    return a;
  }
  function vigiar() {
    const e = S.alertas, achou = achados(), t = seg(), novos = [];
    for (const k in achou) {
      const x = achou[k];
      if (e.abertos[k]) { Object.assign(e.abertos[k], { det: x.det, nivel: x.nivel, titulo: x.titulo, visto: t }); continue; }
      const novo = Object.assign({}, x, { chave: k, t, visto: t, id: hex(10) });
      e.abertos[k] = novo; e.historico.push(Object.assign({}, novo)); novos.push(novo);
    }
    for (const k in e.abertos) if (!achou[k]) {
      const a = e.abertos[k]; delete e.abertos[k];
      e.historico.forEach(h => { if (h.id === a.id) h.resolvido = t; });
      if (a.nivel === 'critico') e.historico.push({ chave: 'ok:' + k, nivel: 'info', titulo: 'Resolvido: ' + a.titulo, det: '', t, id: hex(10), resolvido: t });
    }
    e.historico = e.historico.slice(-300); e.ultima = t; S.ultimaVigiaMs = agora();
    return { abertos: Object.keys(e.abertos).length, novos };
  }
  const naoLidos = () => S.alertas.historico.filter(a => a.t > S.lido && a.nivel !== 'info').length;

  // de vez em quando acontece alguma coisa (Wi-Fi fraco, celular quente, alguém chutando senha)
  function proximoAcontecimento() {
    const t = agora(), qual = ['wifi', 'temp', 'wifi', 'login', 'wifi'][S.giro++ % 5];
    if (qual === 'wifi') S.cond.wifi = { ate: t + entre(35e3, 50e3), dbm: -inteiro(76, 79) };
    if (qual === 'temp') S.cond.temp = { ate: t + entre(40e3, 60e3), c: +entre(45.1, 46.4).toFixed(1) };
    if (qual === 'login') {
      const ip = `192.0.2.${inteiro(10, 250)}`, user = sorteia(['admin', 'root', 'teste', 'administrador']);
      for (let i = 6; i >= 1; i--) registrar(false, 'senha incorreta', user, ip, 'curl/8.11.0', t - i * 9e3);
      S.bloqueios = S.bloqueios.filter(b => b.ip !== ip).concat([{ ip, falhas: 6, ate: isoBR(t + 900e3) }]);
      S.bloqGlobal += 6;
    }
    S.proxAlerta = t + entre(85e3, 100e3);
  }

  // histórico de acessos ao painel (Segurança → histórico)
  function registrar(ok, motivo, user = S.eu, ip = MEU_IP, ua = 'Chrome Windows', t = agora()) {
    S.acessos.unshift({ t: isoBR(t), user, ip, ua, ok, motivo });
    S.acessos.sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
    if (S.acessos.length > 200) S.acessos.length = 200;
  }

  // ---------- o relógio da demonstração ----------
  function tick() {
    const t = agora();
    if (t < S.foraAte) return; // "desligado"
    assentar();
    if (ligado('nginx')) { const n = Math.random() < 0.45 ? 0 : Math.random() < 0.75 ? 1 : 2; for (let i = 0; i < n; i++) acessoFicticio(t - inteiro(0, 1900)); }
    if (ligado('php') && Math.random() < 0.01) ph(t, 'WARNING', `[pool www] child ${S.pid.php + inteiro(2, 30)} said into stderr: "PHP Notice:  Undefined index: pagina in ${HOME}/sites/blog/index.php on line 14"`);
    if (ligado('mariadb') && Math.random() < 0.005) mr(t, 'Warning', `Aborted connection ${inteiro(30, 400)} to db: '${sorteia(['loja', 'blog', 'api_spring'])}' user: 'dev' host: 'localhost' (Got timeout reading communication packets)`);
    if (S.acesso.modo !== 'local' && ligado('tunel') && t - S.ultimoKeepalive > 60e3) { tn(t, ['cloudflare', 'rapido'].includes(S.acesso.modo) ? 'tunel-cf: conexão ativa (gru01)' : `tunel-vps: ativo (keepalive ${inteiro(28, 61)} ms)`); S.ultimoKeepalive = t; }
    S.links.forEach(l => { if (Math.random() < 0.02 && (!l.expira || l.expira > seg())) { l.acessos = (l.acessos || 0) + 1; l.ultimo = agoraISO(); } });
    if (t >= S.proxAlerta) proximoAcontecimento();
    if (!S.ultimaVigiaMs || t - S.ultimaVigiaMs > 5e3) vigiar();
  }
  if (!restaurado) semearLogs();
  setInterval(tick, 2000);

  window.DEMO_ESTADO = {
    S, D, DOM, URL_EXT, MEU_IP, HOME, agora, seg, entre, inteiro, sorteia, clone, hex, aleat, isoBR, agoraISO, dt,
    assentar, agendar, ligado, log, lerLog, ng, ph, mr, tn, jv, nginxSubiu, phpSubiu, phpDesceu, mariaSubiu, mariaDesceu, tunelSubiu, tunelDesceu,
    javaLigar, javaParar, javaEstado, arquivosIniciais, textoExt, PAGINA_HTML, PAGINA_PHP, PHPH, BCR,
    vigiar, naoLidos, dbmAtual, tempAtual, registrar, falhasRecentes,
  };
})();
