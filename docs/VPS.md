# VPS: acesso de qualquer lugar

O celular não recebe conexões da internet. Fica atrás do roteador e pode estar em qualquer Wi-Fi ou no 4G. Por isso ele
**abre** um túnel SSH até a VPS, e a VPS publica o painel no seu domínio.

## Peças

| Peça | Arquivo | Função |
|---|---|---|
| `tunel-a5` | `vps/tunel-a5/compose.yml` | OpenSSH só para túnel (porta 2222). O celular publica nele as portas 8090 (painel), 8081+ (sites) e 8022 (SSH, só dentro do container). |
| `tunel-ws` | `vps/tunel-ws/` | Rota reserva: `websocat` transforma websocket ↔ TCP, para usar SSH dentro de HTTPS (443) em redes que bloqueiam a 2222. |
| Caddy | `vps/Caddyfile.exemplo` | HTTPS do domínio; `/_tunel-XXXX` vai para o `tunel-ws` e o resto para `tunel-a5:8090`. |

Tudo fica na mesma rede Docker do Caddy (nos exemplos, `edge`).

## Passo a passo

```bash
# na VPS
cd vps/tunel-a5 && nano compose.yml          # cole a chave pública do celular (~/.ssh/tunel_vps.pub)
docker compose up -d
# restrinja a chave (só publicar portas):
docker exec -it tunel-a5 sh -c 'nano /config/.ssh/authorized_keys'   # deixe igual ao authorized_keys.exemplo
cd ../tunel-ws && docker compose up -d --build
# Caddy: acrescente o trecho do Caddyfile.exemplo (domínio + caminho _tunel- aleatório) e recarregue
```

No celular, em `~/.config/servidor-celular.env`, preencha `VPS_HOST` e `TUNEL_WS_URL=wss://seu-dominio/_tunel-XXXX`.
Depois:
```bash
tunel-vps start
tunel-vps status      # modo=direto (2222) ou modo=reserva (443)
```

## Cuidados que custaram caro

- **O Caddyfile montado como arquivo único** (`./Caddyfile:/etc/caddy/Caddyfile`) não pode ser editado com programas
  que salvam criando um arquivo novo (vim, `sed -i`, `mv`). O inode muda e o container continua lendo a versão velha:
  no projeto original, isso deixou o Caddy um mês com uma configuração antiga. Edite com `cat novo > Caddyfile` e
  confira com `docker exec caddy grep -c ALGO /etc/caddy/Caddyfile` antes de rodar `caddy reload`.
- `caddy validate` antes de todo `reload`.
- Portas publicadas pelo Docker (`2222`) passam por fora do UFW. Mantenha a chave do túnel restrita.
- `ClientAliveInterval 15` no sshd do container derruba túneis "fantasmas" em cerca de 30 s. Sem isso, a reconexão
  falha com "remote port forwarding failed" até o encaminhamento antigo expirar.

## SSH do PC para o celular, de qualquer rede

```
Host celular-fora
    HostName celular
    Port 8022
    User USUARIO-DO-TERMUX
    ProxyCommand ssh SUA-VPS docker exec -i tunel-a5 nc 127.0.0.1 8022
    IdentityFile ~/.ssh/id_ed25519_celular
    HostKeyAlias [IP-DO-CELULAR]:8022
```

## Consumo

Parado, o túnel e o servidor gastam cerca de 0,4 KB/s, o que dá uns 37 MB por dia ou cerca de 1 GB por mês. Cada
página servida passa duas vezes pela rede do celular, chegando e saindo.
