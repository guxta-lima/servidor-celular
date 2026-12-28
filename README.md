<div align="center">

# 📱 Servidor no celular

**Transforme um Android velho num servidor de sites de verdade.**
PHP, Java/Spring Boot, Node e MariaDB, com painel web, acesso de qualquer lugar pelo seu domínio. Ele **se conserta
sozinho** e não precisa de root.

[![Android 7+](https://img.shields.io/badge/Android-7%2B-3fb950?logo=android&logoColor=white)](docs/INSTALAR.md)
[![sem root](https://img.shields.io/badge/root-não%20precisa-39c5cf)](docs/INSTALAR.md)
[![versão](https://img.shields.io/github/v/release/guxta-lima/servidor-celular?label=versão&color=a371f7)](https://github.com/guxta-lima/servidor-celular/releases/latest)
[![testes](https://img.shields.io/badge/testes-passando-3fb950)](testes/testar-servidor.sh)
[![instalação](https://img.shields.io/badge/instalação-10%20etapas-d29922)](#-instalação-em-10-etapas)
[![app Windows](https://img.shields.io/badge/app-Windows%2010%2F11-0078d4?logo=windows&logoColor=white)](#-app-para-windows)
[![licença MIT](https://img.shields.io/badge/licença-MIT-3fb950)](LICENSE)

**[⬇ Baixar o app para Windows](https://github.com/guxta-lima/servidor-celular/releases/latest)** ·
**[▶ Ver a demonstração do painel](https://guxta-lima.github.io/servidor-celular/demo/)** ·
**[🎞 Slides](https://guxta-lima.github.io/servidor-celular/slides/)** ·
**[📖 Como instalar](docs/INSTALAR.md)**

<img src="docs/img/visao-geral.jpg" alt="Visão geral do painel" width="900">

<sub>Painel rodando num Galaxy A5 2016 (2 GB de RAM). Prints da demonstração, com dados fictícios.</sub>

</div>

---

## ✨ Por que isso é legal

> Aquele celular parado na gaveta tem 4–8 núcleos, alguns GB de RAM, Wi-Fi, bateria (nobreak de graça!) e gasta ~2 W.
> Dá para hospedar seus projetos, APIs de faculdade, sites de teste e demonstrações, **24 horas por dia, de graça**.

| | |
|---|---|
| 🚀 **Publica qualquer site** | estático, PHP ou Spring Boot (`.jar`) — por upload, `git push`, GitHub ou link |
| 🌍 **Acesso de qualquer lugar** | só rede local, **rápido sem domínio** (grátis, um clique), **Cloudflare Tunnel** ou **VPS própria** — com assistente passo a passo |
| 🔗 **Link direto para o site** | `seudominio/loja` abre direto no site — perfeito para mandar para alguém |
| 🔔 **Se cuida sozinho** | vigia a cada minuto: religa o que cai e avisa no sininho — e no seu celular, por **Telegram ou ntfy** |
| 💾 **Backup todo dia** | sites, bancos e configuração às 3h; guarda 7 e o app do Windows copia o último para o PC |
| ⬆️ **Atualiza por um botão** | o painel avisa a versão nova e atualiza; se algo falhar, volta sozinho |
| 🔐 **Login em duas etapas** | código de 6 dígitos do Google Authenticator (opcional, por usuário) |
| 🛡️ **Seguro** | firewall da rede local, bloqueio de força bruta, HTTPS, túnel com chave restrita, nenhum segredo no Git |
| 🔋 **Feito para celular** | modo bateria, tela preta ligada, reinício remoto, consumo de ~1 GB/mês parado |
| 🖥️ **App para Windows** | instala tudo pelo cabo, reconhece o celular, espelha a tela e avisa quando algo cai |
| 📲 **App Android** | o mesmo painel em tela cheia, com notificação quando o servidor cai |

<table>
<tr>
<td width="50%"><img src="docs/img/sites.jpg" alt="Sites"><br><sub><b>Sites</b> — cada um com sua porta, status, deploy e atalhos</sub></td>
<td width="50%"><img src="docs/img/acesso.jpg" alt="Assistente de acesso"><br><sub><b>Acesso</b> — escolha o caminho e siga o passo a passo (arquivos da VPS já preenchidos)</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/img/servidor.jpg" alt="Servidor"><br><sub><b>Servidor</b> — CPU por núcleo, temperatura, memória, bateria, disco, processos</sub></td>
<td width="50%"><img src="docs/img/seguranca-notificacoes.jpg" alt="Segurança e notificações"><br><sub><b>Segurança + 🔔</b> — checklist de proteções ao vivo e notificações do vigia</sub></td>
</tr>
</table>

---

## ⚡ Instalação em 10 etapas

> Pelo app para Windows, o caminho mais fácil. Também dá pelo [script no PC](docs/INSTALAR.md#caminho-2--script-no-pc-windows)
> ou [só pelo celular](docs/INSTALAR.md#caminho-3--só-pelo-celular). **Só Android** — iPhone (iOS) ainda não funciona.

| # | O que fazer | Tempo |
|:-:|---|:-:|
| 1 | Separe um **Android 7+**, ligue no carregador e no Wi-Fi | 1 min |
| 2 | Ligue a **Depuração USB**: Sobre o telefone → toque 7× em *Número de compilação* → Opções do desenvolvedor | 1 min |
| 3 | Baixe e instale o **[app para Windows](https://github.com/guxta-lima/servidor-celular/releases/latest)** (`ServidorCelular-Setup.exe`) | 2 min |
| 4 | Plugue o celular no cabo e toque em **Permitir** — o app reconhece e mostra espaço, memória e bateria | 1 min |
| 5 | **Instalar servidor** → escolha a **limpeza** (*segura* é a recomendada) e confira a lista | 2 min |
| 6 | **Espere** — o assistente instala Termux, tela remota e todo o servidor, mostrando cada etapa | 20–40 min |
| 7 | Abra o painel, entre com `root` e a senha inicial e **crie sua conta de administrador** (o `root` é desativado) | 1 min |
| 8 | Menu **Acesso** → escolha *só rede local*, *rápido sem domínio*, *Cloudflare Tunnel* ou *VPS* e siga o assistente | 5–30 min |
| 9 | **Acoplar** → crie seu primeiro site → em *compartilhar*, crie o **endereço público** | 2 min |
| 10 | (opcional) No celular do dia a dia, instale o app: `seu-endereço/app.apk` | 1 min |

Pronto: mande `https://seudominio/seu-site` para quem quiser. 🎉

> 📣 **Receba os avisos no seu celular do dia a dia:** instale o app **[ntfy](https://play.google.com/store/apps/details?id=io.heckel.ntfy)** (grátis, sem cadastro) e assine o tópico que a instalação mostra — ou plugue o celular no PC e use **Celular → Receber os avisos** no app do Windows, que faz tudo sozinho. Servidor caiu, disco enchendo, ataque de login: chega na hora, como uma mensagem.

---

## 🖥️ App para Windows

Um programa só faz tudo pelo cabo: confere o PC e instala o que falta, **reconhece o celular ao plugar**, avisa se o
armazenamento está cheio (e recomenda formatar), avisa que **iPhone ainda não é suportado**, instala o servidor com um
assistente, abre o painel numa janela, **espelha a tela** do celular e fica perto do relógio avisando quando um servidor
cai. Interface moderna no estilo do Windows 11, tema escuro.

<table>
<tr>
<td width="50%"><img src="docs/img/app-celular.jpg" alt="Celular reconhecido"><br><sub><b>Celular</b> — plugou, reconheceu: espaço, memória, bateria e se já tem servidor</sub></td>
<td width="50%"><img src="docs/img/app-instalar.jpg" alt="Assistente de instalação"><br><sub><b>Instalar</b> — limpeza com a lista para conferir, ajustes e progresso de cada etapa</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/img/app-inicio.jpg" alt="Início"><br><sub><b>Início</b> — seus servidores com status ao vivo e atalhos</sub></td>
<td width="50%"><img src="docs/img/app-dependencias.jpg" alt="Dependências"><br><sub><b>Dependências</b> — o que o PC precisa; já vem tudo no instalador</sub></td>
</tr>
</table>

Detalhes em [docs/APP-WINDOWS.md](docs/APP-WINDOWS.md). Código em [`windows/`](windows/) (C# / .NET 10 / WPF).

---

## 📋 Requisitos

| | Precisa | Observação |
|---|---|---|
| 📱 **Celular-servidor** | Android 7+, 2 GB de RAM, 3 GB livres, Wi-Fi | um aparelho dedicado; iPhone não serve como servidor |
| 🖥️ **PC** (para instalar) | Windows 10 (1809+) ou 11, 64 bits, cabo USB de dados | o app instala sozinho o resto (ADB, espelhador, WebView2) |
| 📣 **Seu celular do dia a dia** (opcional) | app **ntfy** — [Android](https://play.google.com/store/apps/details?id=io.heckel.ntfy) · [iPhone](https://apps.apple.com/app/ntfy/id1625396347) | para receber os avisos do servidor; funciona no iPhone também |
| 🌐 **Domínio** (opcional) | ~R$ 40/ano | só para ter um endereço fixo (Cloudflare ou VPS); sem ele, use o acesso rápido |

---

## 🧭 Como funciona

```mermaid
flowchart LR
    V[🌐 Visitante<br/>navegador ou app] -->|HTTPS| E{Caminho de acesso}
    E -->|Cloudflare Tunnel| CF[☁️ Cloudflare<br/>São Paulo]
    E -->|VPS própria| VPS[🖥️ VPS<br/>Caddy + túnel]
    E -->|mesmo Wi-Fi| L[🏠 rede local]
    CF -->|túnel aberto pelo celular| N
    VPS -->|túnel SSH 2222 / 443| N
    L --> N
    subgraph C[📱 Celular · Termux · sem root]
      N[nginx] --> P[painel :8090]
      N --> S[sites :8081+]
      S --> PHP[PHP-FPM]
      S --> J[apps Java]
      PHP --> DB[(MariaDB)]
      J --> DB
      G[vigia 🔔] -.religa.-> N
    end
    G -.avisos.-> NT[📣 ntfy<br/>seu celular]
```

O celular **sempre abre a conexão de saída**: não precisa abrir porta no roteador nem ter IP fixo. Funciona em qualquer
Wi-Fi ou no 4G. Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

---

## 📚 Documentação

| | |
|---|---|
| [INSTALAR.md](docs/INSTALAR.md) | instalar pelo app do Windows, pelo script ou só pelo celular |
| [APP-WINDOWS.md](docs/APP-WINDOWS.md) | o app para Windows: telas, reconhecimento do celular, instalador |
| [ACESSO.md](docs/ACESSO.md) | só rede local, Cloudflare Tunnel ou VPS — e domínio/DNS explicados do zero |
| [PAINEL.md](docs/PAINEL.md) | cada tela, papéis de usuário e a API |
| [SEGURANCA.md](docs/SEGURANCA.md) | o que protege o servidor e a auditoria feita |
| [VPS.md](docs/VPS.md) | túnel, Caddy, rota reserva e armadilhas |
| [PROBLEMAS.md](docs/PROBLEMAS.md) | erros conhecidos e soluções |
| [HISTORICO.md](docs/HISTORICO.md) | o diário do projeto, com **acertos, erros e 30 lições** |
| [Slides](https://guxta-lima.github.io/servidor-celular/slides/) | a apresentação do passo a passo |

## 🗂️ Estrutura

```
windows/        app para Windows (C#/WPF) e o gerador do instalador (empacotar.ps1)
instalador/     INSTALAR.bat (script antigo) + listas de limpeza por marca
celular/        instalar.sh, scripts do servidor (servidor, acesso, tunel-vps, tunel-cf, vigia…), boot e configs
painel/         painel web: api/ (PHP), public/ (HTML/JS/CSS), bin/ (ferramentas)
app-android/    app do painel (Java puro, compila sem Gradle)
vps/            modelos do túnel (Docker) e do Caddy
testes/         bateria de testes automáticos
docs/           guias, histórico, slides e a demonstração (GitHub Pages)
```

## 🔒 Sem segredos no repositório

**O projeto não aponta para o servidor de ninguém.** Domínio, VPS, chaves do túnel, caminho da rota reserva, tópico do
ntfy e senhas vêm da configuração de quem instala (assistente **Acesso**, `hub.env`, `servidores.conf`) ou são gerados
na instalação. Só as **atualizações** vêm do GitHub do projeto — quem usa uma cópia própria troca em `REPO_GITHUB`
(`~/painel/config.env`).

Senhas, domínio, chaves e tokens vivem só em arquivos locais ignorados pelo Git: `~/painel/config.env`,
`~/.config/servidor-celular.env`, `~/db.env` e `testes/.env`. Os modelos comentados estão no repositório. O instalador
gera as senhas e as entrega só para você.

## 📏 Limites honestos

- Android antigo não recebe atualizações de segurança. Por isso nada fica exposto direto: tudo passa por túnel + nginx.
- 2 GB de RAM aguentam alguns sites e **um** app Spring Boot (~180 MB) com folga.
- O reinício remoto pela tela precisa do celular na tomada (tela preta ligada).
- Cada pedido vai até o ponto de entrada (Cloudflare ou VPS) e volta. Escolha um perto de quem acessa.

## 📄 Licença

Código aberto sob a [licença MIT](LICENSE): pode usar, copiar, modificar e distribuir, inclusive para fins comerciais, mantendo o aviso de copyright.

<div align="center"><sub>Feito com um Galaxy A5 2016 que ia para a gaveta. ♻️</sub></div>
