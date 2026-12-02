# VPS: acesso de qualquer lugar

O celular não recebe conexões da internet. Fica atrás do roteador e pode estar em qualquer Wi-Fi ou no 4G. Por isso ele
**abre** um túnel SSH até a VPS, e a VPS publica o painel no seu domínio.

Uma VPS atende **vários celulares-servidor** ao mesmo tempo: um único container, o **hub de túneis**, recebe todos.

```
 📱 A5      ──túnel──┐
 📱 tablet  ──túnel──┤   VPS: tunel-hub (SSH :2222, ~15 MB RAM)  ──►  Caddy  ──►  a5.seudominio
 📱 próximo ──túnel──┘                                                      ──►  tablet.seudominio
```

## Peças

| Peça | Arquivo | Função |
|---|---|---|
| `tunel-hub` | `vps/tunel-hub/compose.yml` | OpenSSH só para túneis (porta 2222). Cada celular tem a própria chave e a própria **faixa de portas** |
| `tunel-hub` (comando) | `vps/tunel-hub/tunel-hub` | `adicionar`, `remover`, `listar`, `aplicar`: gera as chaves travadas e os blocos do Caddy a partir de `servidores.conf` |
| `tunel-ws` | `vps/tunel-ws/` | rota reserva: `websocat` leva o SSH dentro de HTTPS (443) até o hub, para redes que bloqueiam a 2222 |
| Caddy | o da VPS | HTTPS de cada domínio; o hub escreve os blocos entre as marcas `# >>> tunel-hub` e `# <<< tunel-hub` |

Tudo fica na mesma rede Docker do Caddy (nos exemplos, `edge`).

## Faixas de portas

Cada celular publica as portas dele numa faixa própria do hub: `porta na VPS = faixa + (porta no celular − 8000)`.

| No celular | A5 (faixa 10000) | 2º celular (faixa 11000) |
|---|---|---|
| painel 8090 | 10090 | 11090 |
| sites 8081…8190 | 10081…10190 | 11081…11190 |
| SSH 8022 (só dentro da VPS) | 127.0.0.1:10022 | 127.0.0.1:11022 |

A chave de cada celular **só pode** publicar portas da própria faixa (`permitlisten`), não abre conexão para os outros
containers da VPS (`permitopen 127.0.0.1:9`) e não tem terminal (`restrict`, `command=/bin/false`). Um celular não
consegue se passar por outro nem chegar aos bancos e sistemas que rodam na VPS. A bateria de testes confere isso.

## Primeira vez (VPS nova)

O assistente **Acesso → VPS própria** do painel mostra estes comandos já com o seu domínio e a chave do celular.

```bash
# na VPS (Ubuntu), como root
curl -fsSL https://get.docker.com | sh
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw allow 2222/tcp && ufw --force enable
docker network create edge
mkdir -p /srv/tunel-hub && cd /srv/tunel-hub
B=https://raw.githubusercontent.com/guxta-lima/servidor-celular/main/vps/tunel-hub
curl -fsSLO $B/compose.yml && curl -fsSLO $B/tunel-hub && chmod +x tunel-hub && ln -sf $PWD/tunel-hub /usr/local/bin/tunel-hub
printf 'WS_CAMINHO=_tunel-%s\nCADDYFILE=/srv/proxy/Caddyfile\nCADDY_CONTAINER=caddy\n' "$(openssl rand -hex 8)" > hub.env
docker compose up -d
# Caddy + tunel-ws: compose em /srv/proxy (o assistente do painel mostra o arquivo pronto)
tunel-hub adicionar meu-celular painel.seudominio.com.br "ssh-ed25519 AAAA… (~/.ssh/tunel_vps.pub do celular)"
```

## Mais um celular

```bash
tunel-hub adicionar tablet tablet.seudominio.com.br "ssh-ed25519 AAAA…"
```

O comando escolhe a próxima faixa livre, trava a chave, cria o HTTPS do domínio e mostra o que pôr no celular
(`~/.config/servidor-celular.env`): `VPS_HOST`, `VPS_PORTA=2222`, `TUNEL_USUARIO=tunel`, **`TUNEL_BASE`** e `TUNEL_WS_URL`.
No painel do celular, o assistente **Acesso** tem o campo "faixa no hub". Falta só o registro A do domínio apontando
para a VPS.

```bash
tunel-hub listar           # servidores, faixas e quem está conectado agora
tunel-hub remover tablet   # a chave para de funcionar na hora
tunel-hub aplicar          # depois de editar servidores.conf à mão
```

## Celular

```bash
tunel-vps start
tunel-vps status      # modo=direto (2222) ou modo=reserva (443)
```

Sem `TUNEL_BASE`, o celular publica as portas com o mesmo número (o jeito antigo, de um celular por VPS).

## Cuidados que custaram caro

- **O Caddyfile montado como arquivo único** (`./Caddyfile:/etc/caddy/Caddyfile`) não pode ser editado com programas
  que salvam criando um arquivo novo (vim, `sed -i`, `mv`). O inode muda e o container continua lendo a versão velha:
  no projeto original, isso deixou o Caddy um mês com uma configuração antiga. O `tunel-hub` grava com `cat novo >
  Caddyfile`; faça igual se editar à mão.
- `caddy validate` antes de todo `reload`. O `tunel-hub` valida sozinho e não troca nada se o Caddy recusar.
- Portas publicadas pelo Docker (`2222`) passam por fora do UFW. Mantenha as chaves travadas.
- `ClientAliveInterval 15` no sshd do container derruba túneis "fantasmas" em cerca de 30 s. Sem isso, a reconexão
  falha com "remote port forwarding failed" até o encaminhamento antigo expirar.
- **Trocar o container do túnel sem derrubar os celulares:** copie a pasta `/config` do container antigo (ela tem as
  chaves de identidade do servidor SSH). Com chaves novas, os celulares recusam a conexão ("host key changed").

## SSH do PC para o celular, de qualquer rede

```
Host celular-fora
    HostName celular
    Port 8022
    User USUARIO-DO-TERMUX
    ProxyCommand ssh SUA-VPS docker exec -i tunel-hub nc 127.0.0.1 10022
    IdentityFile ~/.ssh/id_ed25519_celular
    HostKeyAlias [IP-DO-CELULAR]:8022
```

(`10022` = faixa do celular + 22.)

## Alerta externo: avisa quando um celular some

O vigia do painel roda **dentro** do celular. Se ele reinicia e o Termux não sobe, ou falta energia ou Wi-Fi, ninguém avisa
de nada (já aconteceu: um A5 ficou ~1h20 fora do ar sem alerta). O `vps/vigia-externo/vigia-externo` roda **na VPS** (cron a cada
2 min), confere `https://ENDEREÇO/api?a=identidade` (sem login) e avisa só quando o estado **muda**:

| Estado | Quando | Aviso |
|---|---|---|
| `parcial` | um caminho (ex.: Cloudflare ou VPS) falhou 3 vezes seguidas, outro responde | 🟡 "um caminho caiu" |
| `sumiu` | nenhum caminho responde (3 falhas ≈ 6 min) | 🔴 "sumiu" |
| `ok` | voltou | 🟢 "voltou (ficou ruim por X min)" |

Instalar (na VPS):
```bash
cp vps/vigia-externo/vigia-externo /srv/tunel-hub/ && chmod 755 /srv/tunel-hub/vigia-externo
cp vps/vigia-externo/vigia-externo.env.exemplo /srv/tunel-hub/vigia-externo.env && chmod 600 /srv/tunel-hub/vigia-externo.env
nano /srv/tunel-hub/vigia-externo.env          # ALVOS (um aparelho por linha, com todos os endereços dele) + NTFY_TOPICO ou TELEGRAM_*
/srv/tunel-hub/vigia-externo status            # confere cada endereço agora
/srv/tunel-hub/vigia-externo teste             # manda um aviso de teste
( crontab -l; echo '*/2 * * * * /srv/tunel-hub/vigia-externo >> /var/log/vigia-externo.log 2>&1' ) | crontab -
```
Use o **mesmo canal dos avisos do painel** (Sistema → avisos). O tópico ntfy e o token do Telegram vão pela entrada padrão do
`curl`, então não aparecem na lista de processos. O arquivo de configuração fica fora do Git (`chmod 600`).

## Consumo

Parado, o túnel e o servidor gastam cerca de 0,4 KB/s, o que dá uns 37 MB por dia ou cerca de 1 GB por mês. Cada
página servida passa duas vezes pela rede do celular, chegando e saindo.
