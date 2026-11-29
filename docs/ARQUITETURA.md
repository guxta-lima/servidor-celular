# Arquitetura

## Visão geral

```
                ┌──────────────────────── VPS (Docker) ────────────────────────┐
 navegador ─────┤ Caddy :443 (HTTPS automático, HSTS)                          │
 app Android    │   ├── /_tunel-XXXX ──► tunel-ws (websocat)  ─┐  rota reserva │
                │   └── resto        ──► tunel-hub:10090 ◄─────┤  (443)        │
                │                       (openssh, só portas)   │               │
                └──────────────────────────────▲───────────────┴───────────────┘
                                               │ túnel SSH reverso, aberto PELO celular
                                               │ (porta 2222; se bloqueada → websocket/443)
 ┌──────────────────────── Celular (Termux, sem root) ───────────────────────────┐
 │ nginx :8090 painel ──► PHP-FPM (socket) ──► api/index.php                      │
 │ nginx :8081.. sites ──► arquivos / PHP-FPM / app Java em :9081..              │
 │ MariaDB 127.0.0.1:3306      sshd :8022 (só chave)     droidVNC 127.0.0.1:5900 │
 │ vigia (1/min) · modo-bateria (30 s) · tunel-vps (laço) · Termux:Boot          │
 └───────────────────────────────────────────────────────────────────────────────┘
```

## Portas no celular

| Porta | Serviço | Quem acessa |
|---|---|---|
| 8022 | sshd (Termux) | PC na rede confiável, ou de qualquer lugar via VPS (`celular-fora`) |
| 8090 | nginx → painel | túnel (domínio), app no próprio celular, rede confiável |
| 8081… | nginx → um site cada | túnel, rede confiável |
| 9081… | apps Java (porta do site + 1000), só 127.0.0.1 | nginx do site |
| 3306 | MariaDB, só 127.0.0.1 | painel e sites |
| 5800/5900 | droidVNC-NG (noVNC / VNC), interface `lo` | painel (tela remota e reinício) |

## Pedido de um visitante (de fora)

1. O navegador chama `https://seu-dominio/...`, e o Caddy responde com HTTPS.
2. O Caddy encaminha para `tunel-hub:10090` (faixa do celular + 90), que é a porta publicada pelo túnel SSH do celular.
3. O pedido chega no nginx do celular (`127.0.0.1:8090`), e o `realip` recupera o IP verdadeiro (X-Forwarded-For).
4. O nginx decide pelo caminho:
   - `/` e os arquivos estáticos → `painel/public`;
   - `/api` → PHP;
   - `/s/NOME/` → site, mas só logado (`auth_request /_auth`);
   - `/c/TOKEN/` → site compartilhado (`auth_request /_auth_comp`);
   - `/tela/` e `/tela-ws` → droidVNC, só admin.

## Arquivos no celular

| Caminho | O que é |
|---|---|
| `~/painel/api/*.php` | API do painel (ver [PAINEL.md](PAINEL.md)) |
| `~/painel/public/` | interface (HTML/JS/CSS + cópia `.legado` para navegador antigo) |
| `~/painel/data/` | estado: usuários, sessões, alertas, links, logins, redes (JSON) |
| `~/painel/config.env` | configuração local (fora do Git) |
| `~/sites/NOME/` | arquivos de cada site (Java: `app.jar`, `java.env`, `logs/`) |
| `~/repos/NOME.git` | repositório para `git push` (hook publica no site) |
| `~/deploys/NOME` | clone do GitHub/GitLab (importação/atualização) |
| `$PREFIX/etc/nginx/sites/*.conf` | um `server {}` por site + `painel.conf` (gerado pelo painel) |
| `$PREFIX/etc/nginx/rede-local.conf` | firewall da rede local (`geo $rede_permitida`) |
| `$PREFIX/bin/{servidor,novo-site,java-app,tunel-vps,modo-bateria,vigia}` | scripts do sistema |
| `~/.termux/boot/10..60-*` | ordem de subida no boot |

## Ordem do boot (Termux:Boot)

| Script | Espera | Faz |
|---|---|---|
| `10-servidor` | 0 s | trava de energia + nginx, PHP-FPM, MariaDB e sshd |
| `20-tunel-vps` | 20 s | túnel até a VPS |
| `50-modo-bateria` | 30 s | monitor de energia |
| `30-java-apps` | 40 s | apps Java |
| `60-vigia` | 45 s | monitor de falhas |
| `40-tela-preta` | 50 s | Termux 100% preto na frente |

Medido no A5: painel em cerca de 15–37 s, acesso externo em cerca de 41–80 s e apps Java em cerca de 100 s.

## Como os componentes conversam

- **Painel → sistema**: o PHP roda os scripts com `rodar()` (com tempo limite) e `rodar_solto()` (em segundo plano,
  para ações que derrubam a própria conexão).
- **Painel → droidVNC**: `celular.php` implementa o protocolo VNC e o DES em PHP puro (o OpenSSL do Termux não traz
  DES). É assim que ele toca na tela para reiniciar o celular.
- **Vigia**: `php index.php vigiar` a cada minuto. Ele grava `data/alertas.json`, e o status do painel lê só a contagem
  de não lidos.
- **Túnel**: `tunel-vps` é um laço em bash. Tenta a 2222 e, depois de 2 falhas seguidas, passa para a reserva (SSH via
  `websocat` em `wss://dominio/_tunel-…`). Grava a rota atual em `~/.tunel-estado`.
- **Modo bateria**: lê `/sys/class/power_supply` e grava `~/.modo-bateria`.

## Desempenho (para 2 GB de RAM)

- nginx: 1 worker, gzip, log em buffer (grava a cada 30 s), sem `open_file_cache` (causava 404 em arquivo novo).
- PHP-FPM `ondemand` (no máximo 4 filhos, que somem em 20 s ociosos) e OPcache com 24 MB.
- MariaDB com buffers pequenos, só em 127.0.0.1.
- Java com `-Xss512k -XX:+UseSerialGC -XX:TieredStopAtLevel=1` e heap escolhido por site (128 a 384 MB).
- Medido: PHP caiu de cerca de 30 para 7 MB, e o MariaDB de cerca de 95 para 53 MB.
- Cache: estáticos dos sites/apps 1 h (o `no-store` do Spring é trocado só para css/js/imagens/fontes); painel 30 dias (arquivos versionados).
- nginx `keepalive_timeout 130` (> 2 min do Caddy) para reaproveitar as conexões VPS ↔ celular.
- O painel lê processos direto do `/proc` (status em ~0,08 s no celular).

## Latência (medida em 29/11/2026)

| Trecho | Tempo |
|---|---|
| celular processando uma página do SIGEBOM | ~30 ms |
| casa ↔ VPS (Boston) | ~135–150 ms cada sentido de ida e volta |
| página vista de fora (conexão reaproveitada) | ~360 ms |
| arquivo estático já em cache | ~0 (não sai do navegador) |

O piso de ~300 ms é físico (casa → EUA → casa). Para cair para ~50 ms seria preciso uma VPS no Brasil ou Cloudflare Tunnel.
