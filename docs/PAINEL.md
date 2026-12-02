# Painel web

Abre em `http://IP-DO-CELULAR:8090` (rede confiável) ou `https://seu-dominio` (qualquer lugar). Leve:
HTML/CSS/JS puro sem framework, API em PHP puro e dados em JSON. Pensado para rodar a 60 FPS e funcionar no celular.

## Abas

| Aba | O que tem |
|---|---|
| **Visão geral** | CPU, memória, disco, bateria ao vivo; serviços (ligar/parar/reiniciar); links de acesso; sites recentes |
| **Sites** | cards dos sites: gerenciar, ver (visualizador desktop/tablet/celular), abrir |
| **Acoplar** | criar site: estático, PHP ou Spring Boot/Java (heap 128–384 MB) |
| **Bancos** | bancos e tabelas: ver/editar/excluir registros, console SQL (comandos perigosos bloqueados), exportar/importar `.sql` |
| **Logs** | nginx, acessos, MariaDB, túnel, apps Java (ao vivo) |
| **Servidor** | aparelho, CPU por núcleo + temperatura, memória/swap, disco por pasta, bateria, rede, portas, processos; limpar caches; **desligar / ligar o servidor** (sem desligar o celular); **reiniciar o celular** |
| **Aparelho** | dados do aparelho e tela remota (noVNC pelo próprio painel, só admin) |
| **Segurança** | sessões ativas, histórico de acessos, bloqueios, IPs bloqueados, política de senhas, **proteções do servidor** (checklist), **firewall da rede local** |
| **Sistema → manutenção** | **backups** (todo dia na hora escolhida, guarda N, baixar/apagar, fazer agora); **atualizar o servidor** (versão instalada × publicada, aplica com cópia de segurança e volta sozinho se falhar); **avisos no seu celular** (ntfy e/ou Telegram, nível, avisar quando resolver, testar; todo servidor novo já vem com um tópico ntfy aleatório — botões **assinar com um toque**, copiar e ver no navegador) |
| **Segurança → login em duas etapas** | cada usuário liga para a própria conta: chave para o Google Authenticator (ou Authy/Microsoft) e confirmação com o código |
| **Primeiro acesso** | quem entra com a senha inicial do servidor cria a própria conta de administrador antes de qualquer coisa; o `root` é desativado |
| **Usuários** | **login mestre dos sistemas** (no topo: escolha login + senha → cadastra no banco de cada site, com o resultado de cada um); criar/editar/desativar usuários e papéis |
| 🔔 | notificações do vigia (agora + histórico, marcar lidas, conferir agora) |

### Dentro de um site (gerenciar)

| Aba | O que tem |
|---|---|
| visão geral | endereços, tamanho, último deploy, app Java (ligar/parar/reiniciar), **login do sistema (mestre)** |
| arquivos | gerenciador com editor, upload de arquivos e de pastas inteiras (arrastar pasta também; sem limite de quantidade), criar/renomear/excluir |
| publicar | **envio inteligente** ([como funciona](ENVIO-INTELIGENTE.md)): solte a pasta do projeto, um `.zip`, o `.jar` ou páginas soltas; o painel descobre o tipo (dist/ do React/Vite, `.jar` em `target/`, `public/` do Laravel…), envia em partes sem limite de arquivos, publica sem derrubar o site e guarda a versão anterior (**voltar** com um clique); também importar do GitHub/GitLab, baixar de link, deploy automático (webhook), `git push` |
| logs | log do app Java |
| compartilhar | **endereço público fixo** (`seu-dominio/palavra` abre direto no site, sem login do painel), links com validade/senha/download, **exportar .zip com banco** |
| configurações | memória do app Java, excluir site |

## Papéis

| Papel | Pode |
|---|---|
| admin | tudo (inclui usuários, segurança, tela remota, reiniciar, login mestre, rede local) |
| dev | sites, publicar, arquivos, bancos, links, exportar, logs |
| leitura | só ver (status, sites, arquivos, logs, bancos em modo leitura) |

## API (resumo)

Todas as chamadas são `GET/POST /api?a=AÇÃO` com JSON. Escrita exige o cabeçalho `X-CSRF` da sessão.

- **Sessão**: `login`, `me`, `logout`, `senha`, `sessoes`, `sessao_encerrar`, `sessoes_encerrar_todas`
- **Sistema**: `status`, `info`, `servico`, `energia` (ligar/desligar/reiniciar), `servidor`, `limpar`, `reiniciar_celular`, `logs`
- **Sites**: `sites`, `site_criar`, `site_excluir`, `site_upload`, `site_arquivos`, `java`, `site_exportar`
- **Arquivos**: `arq_listar|ler|salvar|pasta|renomear|excluir|enviar|baixar`
- **Deploy**: `deploy_info`, `git_importar`, `git_atualizar`, `url_importar`, `webhook_gerar`, `hook` (público: assinatura X-Hub-Signature-256, X-Gitlab-Token ou token antigo)
- **Conta do GitHub** (GitHub App "Servidor Celular", login por código): `github_status`, `github_conectar`, `github_conferir`, `github_desconectar` (só admin), `github_repos`, `github_publicar`
  - `github_publicar` (e cada push que chega pelo webhook) passa pelo **mesmo caminho do envio inteligente**: o clone vira um envio,
    o painel descobre o tipo (site pronto, React/Vite, PHP/Laravel, `.jar`, código-fonte Java com Maven/Gradle), monta no celular se
    precisar e publica. Resposta: `fase` = `publicado` ou `montando` (com `envio`, para acompanhar em `envio_estado`), `url` e `sincronizado`.
  - Com `publico: true` (padrão da tela) já abre o endereço `https://DOMINIO/NOME/`.
  - Uma montagem por site de cada vez; se um commit falhar ao montar, a conferência a cada 10 min não repete o mesmo commit
    (espera um push novo ou o botão "atualizar agora").
- **Bancos**: `bancos`, `db_tabelas|dados|linha_salvar|linha_excluir|sql|excluir|tabela_excluir|exportar|importar`
- **Usuários e segurança**: `usuarios`, `usuario_salvar`, `usuario_excluir`, `acessos`, `bloqueios`, `bloqueio_limpar`,
  `ips`, `ip_bloquear`, `ip_desbloquear`, `politica`
- **Compartilhar**: `comp_listar`, `comp_criar`, `comp_revogar`, `pub_salvar`, `pub_remover` (endereço público); públicos: `comp_info`, `comp_entrar`, `comp_baixar`,
  `comp_check` (nginx)
- **Manutenção** (admin): `backup_info`, `backup_agora`, `backup_config`, `backup_baixar` (GET `&nome=`), `backup_apagar`,
  `atualizar_info` (`&forcar=1`), `atualizar_aplicar` (`{versao}`), `atualizar_estado`, `avisos_info`, `avisos_salvar`,
  `avisos_telegram_chat`, `avisos_testar`. **Duas etapas** (qualquer papel, na própria conta): `totp_info`, `totp_gerar`,
  `totp_ativar` (`{codigo}`), `totp_desativar` (`{codigo}`); `login` aceita `codigo` e responde `precisa_codigo`.
- **Primeiro acesso**: `login` e `me` devolvem `primeiro_acesso`; `primeiro_admin` (`{user, senha}`) cria o admin e troca a sessão. Até lá, as outras ações respondem 428.
- **Login mestre**: `mestre_info`, `mestre_salvar`, `mestre_aplicar`
- **Vigia**: `alertas`, `alertas_lidos`, `alertas_vigiar`, `alertas_seguranca`
- **Rede local**: `rede_info`, `rede_salvar`

Comandos de terminal (no celular):
```bash
php ~/painel/api/index.php gerar-conf            # reescreve o painel.conf do nginx
php ~/painel/api/index.php aplicar-redes         # regrava o firewall da rede local
php ~/painel/api/index.php senha root NOVA       # recuperar a senha
php ~/painel/api/index.php vigiar                # uma conferida do vigia
php ~/painel/api/index.php deploy NOME           # atualizar do repositório (usado pelo webhook)
```

## Como funcionam algumas partes

**Ligar e desligar o servidor.** O script `servidor-energia` (no celular) faz o trabalho e é usado pelo painel, pela
notificação fixa do aparelho (botões Ligar / Desligar / Reiniciar, com o app Termux:API) e pode ser chamado pelo SSH.
Desligar para os apps Java e o MariaDB e tira os sites do nginx (as configurações vão para `sites-pausados`); o painel,
o SSH e o túnel continuam no ar. A marca `~/.servidor-pausado` faz o servidor continuar desligado depois de reiniciar o
celular e avisa o vigia para não religar o banco.

- **Reiniciar o celular**:
  1. O painel confirma que a tela remota responde.
  2. Ele conecta no VNC local, "aperta" a tecla End (menu de desligar) e toca em Reiniciar e em Confirmar.
  3. As coordenadas são proporcionais à tela do A5; em outro aparelho, ajuste em `api/celular.php`.
  4. Só funciona com a tela ligada, ou seja, na tomada.
- **Prefixos**: o site aparece em `/s/NOME/`.
  - Sites estáticos/PHP têm os links reescritos (`sub_filter`).
  - Apps Java recebem `X-Forwarded-Prefix` e montam os links sozinhos. Por isso não passam pelo `sub_filter`, que antes
    gerava `/s/NOME/s/NOME/`.
- **Visualizador (olho)**: abre o site num iframe do painel. O nginx troca `X-Frame-Options: DENY` (comum no Spring
  Security) por `SAMEORIGIN`.
- **Login mestre**:
  1. Acha a tabela de usuários (colunas de login + senha).
  2. Descobre o formato da senha (BCrypt, Argon2, MD5, SHA, texto).
  3. Copia os campos obrigatórios de um admin existente; nas colunas únicas, troca os dígitos e as letras por valores
     aleatórios.
  4. Cria o usuário mestre com papel de admin (ou atualiza a senha, se já existe).
  5. Se o login mudou, renomeia o usuário antigo em vez de criar outro.
  6. Um sistema com erro não impede os outros: cada um mostra ✔ ou o motivo da falha.
- **Navegador antigo**: o `carregar.js` testa `String.prototype.replaceAll`. Sem ele (Chrome < 85), carrega
  `*.legado.js` e `app.legado.css`, gerados pelo esbuild com alvo Chrome 64, mais margens no lugar de `gap` em flexbox.
