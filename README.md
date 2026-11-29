# Servidor no celular

Transforma um **celular Android velho** num **servidor de sites de verdade**: PHP, Java/Spring Boot, Node,
sites estáticos e MariaDB. Ele tem **painel web próprio**, fica **acessível de qualquer lugar** pelo seu domínio
(túnel até uma VPS), **liga sozinho** quando o celular reinicia e se **conserta sozinho** quando algo cai.

> Feito e testado num **Samsung Galaxy A5 2016** (SM-A510M, Android 7, 32 bits, 1,9 GB de RAM, 16 GB) com Termux.
> Não precisa de root.

```
 Navegador / app  ──HTTPS──►  VPS (Caddy)  ──túnel SSH (2222 ou 443)──►  Celular (Termux)
 (qualquer lugar)            seu domínio       iniciado PELO celular        nginx · PHP · MariaDB · Java
                                                                            painel :8090 · sites :8081+
```

## O que ele faz

| Área | Recursos |
|---|---|
| **Sites** | Estático, PHP e Java (`.jar` do Spring Boot e outros). Publicação por upload (.zip/.html/.php/.jar), `git push`, importação do GitHub/GitLab, link direto e webhook de deploy automático. |
| **Painel** | Login com papéis (admin/dev/leitura), visão geral ao vivo, gerenciador de arquivos com editor, logs, bancos (tabelas, editar/excluir, SQL, exportar/importar), aba Servidor (CPU por núcleo, temperatura, RAM, disco, bateria, rede, processos), limpeza de cache e **reinício remoto do celular**. |
| **Acesso** | Assistente com 3 caminhos: só rede local, **Cloudflare Tunnel** ou **VPS própria**. De qualquer rede pelo domínio. A rota reserva pela porta 443 entra em ação quando a rede bloqueia a 2222. Tem SSH pela VPS (`ssh celular-fora`) e a tela remota do celular dentro do painel. |
| **Compartilhar** | Links públicos por site, com validade, senha, contador de acessos e download opcional dos arquivos. Exporta `.zip` do site com o banco. |
| **Login mestre** | Um admin igual em todos os sistemas hospedados que têm banco de usuários, para você entrar e criar os usuários. |
| **Vigia + 🔔** | Confere tudo a cada minuto (serviços, apps, túnel, erros 5xx, disco, memória, bateria, temperatura, ataques de login) e mostra no sininho. Religa sozinho o que cair. |
| **Segurança** | Firewall da rede local (só redes confiáveis), bloqueio de força bruta, CSRF, cookies seguros e chave do túnel que só publica portas. O checklist de proteções fica ao vivo no painel. |
| **Energia** | Na tomada, tela "preta ligada" (necessária para reiniciar remoto). Na bateria, modo economia: abaixo de 15% desliga tudo e religa ao carregar. |
| **App Android** | APK leve com o mesmo painel em tela cheia e notificação quando o servidor cai. Funciona até no WebView antigo do Android 7. |

## Começo rápido (versão 2.0 — instalável)

**Pelo PC (recomendado):** ligue a Depuração USB no celular, conecte o cabo e dê dois cliques em
**`instalador\INSTALAR.bat`**. Ele:
- limpa os apps inúteis (lista segura por marca, com backup);
- instala Termux, Termux:Boot e a tela remota;
- ajusta tela e energia;
- instala o servidor e mostra o endereço do painel e a senha.

**Só pelo celular:** instale o Termux e o Termux:Boot (GitHub/F-Droid) e rode:
```bash
pkg install -y git && git clone https://github.com/<voce>/servidor-celular && bash servidor-celular/celular/instalar.sh
```

Depois, no painel, abra o menu **Acesso** e escolha como as pessoas chegam no servidor:
- **só rede local**;
- **Cloudflare Tunnel** (grátis, rápido no Brasil);
- **VPS própria**.

O assistente explica domínio e DNS e entrega os arquivos prontos. O app Android do painel pergunta o endereço na primeira
abertura. Detalhes em **[docs/INSTALAR.md](docs/INSTALAR.md)** e **[docs/ACESSO.md](docs/ACESSO.md)**.

## Documentação

| Documento | Conteúdo |
|---|---|
| [docs/INSTALAR.md](docs/INSTALAR.md) | **Instalar** num celular: pelo PC (automático) ou só pelo celular |
| [docs/ACESSO.md](docs/ACESSO.md) | **Acesso de fora**: só rede local, Cloudflare Tunnel ou VPS; domínio e DNS |
| [docs/GUIA-REPLICAR.md](docs/GUIA-REPLICAR.md) | O passo a passo manual (como foi feito à mão no projeto original) |
| [docs/ARQUITETURA.md](docs/ARQUITETURA.md) | Como as peças se encaixam, portas, arquivos, fluxo de cada pedido |
| [docs/PAINEL.md](docs/PAINEL.md) | Cada aba e recurso do painel, API e papéis |
| [docs/SEGURANCA.md](docs/SEGURANCA.md) | O que protege o servidor, auditoria e pendências |
| [docs/VPS.md](docs/VPS.md) | Túnel, Caddy, rota reserva e cuidados com o Caddyfile |
| [docs/PROBLEMAS.md](docs/PROBLEMAS.md) | Erros conhecidos e como resolver |
| [docs/HISTORICO.md](docs/HISTORICO.md) | O diário do projeto: tudo o que foi feito, os acertos, os erros e as lições |
| [docs/slides/index.html](docs/slides/index.html) | Apresentação do passo a passo (abrir no navegador; setas para navegar) |

## Estrutura

```
instalador/     instalador do PC (INSTALAR.bat + PowerShell) e listas de limpeza por marca
celular/        instalar.sh, scripts do servidor (bin/: servidor, acesso, tunel-vps, tunel-cf, vigia…), boot, configs
painel/         painel web: api/ (PHP), public/ (HTML/JS/CSS), bin/ (ferramentas), config.exemplo.env
app-android/    APK do painel (Java puro, compilado sem Gradle: compilar.sh)
vps/            container do túnel, rota reserva (websocket) e trecho do Caddyfile
testes/         bateria de testes automáticos (roda no PC): testar-servidor.sh
docs/           guias, histórico e slides
```

## Sem segredos no repositório

Senhas, domínio, IP da VPS, chaves e tokens **não** estão aqui. Cada valor vem de um arquivo local ignorado pelo Git:

| Arquivo (no celular / PC) | Para quê | Modelo |
|---|---|---|
| `~/painel/config.env` | domínio, senha do VNC, senha inicial, rede de casa | `painel/config.exemplo.env` |
| `~/.config/servidor-celular.env` | VPS e rota reserva do túnel | `celular/config/servidor-celular.exemplo.env` |
| `~/db.env` | usuário do banco do painel (gerado pelo instalador) | — |
| `testes/.env` | domínio e login para os testes | `testes/.env.exemplo` |
| chave `.jks` do APK | assinatura do app | — (fora do repositório) |

## Limites honestos

- Android 7 não recebe mais atualização de segurança. Por isso nada fica exposto direto: tudo passa pelo túnel e pelo nginx.
- Celular com pouca RAM: um Spring Boot ocupa cerca de 175 MB e sobe em cerca de 55 s.
- O reinício remoto depende do droidVNC-NG e da tela ligada, então só funciona na tomada.
- A rede de casa é reconhecida pela faixa de IP. Outra rede com a mesma faixa também seria tratada como confiável.
