# Problemas conhecidos e soluções

O diário completo, com a causa de cada erro, está em [HISTORICO.md](HISTORICO.md) (seção "Lições aprendidas").

## Instalação

| Sintoma | Causa | Solução |
|---|---|---|
| `pkg` falha com erro de certificado | relógio do celular errado (ex.: ano 2015) | ligar data/hora automática; conferir com `date` |
| Termux mostra `iniciar.sh: 7: Syntax error: redirection unexpected` e a instalação nunca começa | Termux novo: o `sh` não é o bash (até a 2.5.2 o app mandava rodar com `sh`) | a 2.5.3 roda com `bash`; à mão: `bash /sdcard/Download/servidor-celular/iniciar.sh` |
| "Não terminou (código 1)" no fim da instalação, IP vazio; o PC não abre o painel (conexão fechada) | Android 11+: o Termux não pode usar `ifconfig` (`Permission denied`); a rede de casa ficava `192.168.0.0/24` | a 2.5.3 lê o IP com `ip-local` e corrige a rede de casa; à mão: ajustar a rede em Segurança → Rede local |
| A senha inicial mostrada pelo app não entra | instalou de novo por cima ("Tentar de novo"): o app gerou uma senha nova e o celular ficou com a da 1ª tentativa | a 2.5.3 troca a senha do `root` pela nova enquanto ninguém fez o primeiro acesso |
| Instalação ficou pela metade e quero recomeçar | sobras da tentativa anterior | app do Windows → Ferramentas → **Começar do zero neste aparelho** (ou o botão na tela "Não terminou") |
| Chave SSH pede senha que você não pôs | PowerShell passou `-N '""'` literalmente | gerar a chave no Git Bash com `-N ""`; tirar a senha com `ssh-keygen -p` |
| `Permission denied (publickey)` com chave copiada do Windows | `\r` no fim da linha | `tr -d '\r' < chave.pub >> ~/.ssh/authorized_keys` |
| `adb` mostra `offline` / some | cabo/adbd instável (comum em aparelhos velhos) | `adb kill-server`, trocar porta/cabo, religar a Depuração USB; passar para `adb tcpip 5555` |
| USB parou de funcionar depois de remover apps | removeu um pacote do sistema (no Samsung: `spayfw`) | `adb shell cmd package install-existing NOME` |
| Espaço não voltou depois de remover apps | `pm uninstall --user 0` mantém atualizações/dados | limpar dados e desinstalar atualizações antes |

## Servidor

| Sintoma | Causa | Solução |
|---|---|---|
| Comando via SSH "morre" sem saída | `pkill -f PADRÃO` casou com o próprio comando | colocar em script; usar `pkill -f "nome[d]"` |
| Site novo dá 404 por alguns segundos | reload do nginx é assíncrono / `open_file_cache` | o painel espera a porta; não usar `open_file_cache` |
| `nginx -s reload` diz que não há PID | uma limpeza apagou o `nginx.pid` em `tmp` | PID em `$PREFIX/var/run` (já configurado) |
| Tamanhos de disco errados/erro de float | PHP de 32 bits | usar `(float)` para bytes |
| ZIP do Windows extrai com pastas estranhas | caminhos com `\` | o painel normaliza; não use `..` |
| Edição no PHP "não pegou" | OPcache revalida a cada 2 s | esperar 2 s antes de testar |
| `Cannot redeclare function` | dois módulos com a mesma função | `php -l` + teste de fumaça antes de recarregar |
| `nginx: invalid condition` | regex com `{n}` sem aspas | colocar a regex entre aspas |

## Lentidão e horário

| Sintoma | Causa | Solução |
|---|---|---|
| Site "com lag" de fora (~0,3–0,4 s por página) | ida e volta casa → VPS (EUA) → casa | em casa use o IP local; para cair de verdade, VPS no Brasil ou Cloudflare Tunnel |
| Picos de 100 ms+ e instabilidade | Wi-Fi fraco (painel mostra o sinal; vigia avisa abaixo de −75 dBm) | celular perto do roteador ou rede de 5 GHz |
| Painel deixa o celular lento | `status` a cada 3 s | já otimizado (lê `/proc` uma vez: 0,08 s) |
| Horários 1 h errados (app, banco, logs, links) | Android 7 com tabela de fuso velha (horário de verão) | data/hora automática + `TZ=America/Sao_Paulo` nos serviços (`FUSO_HORARIO` no `servidor-celular.env`) |
| `remote port forwarding failed` em loop / túnel instável | dois laços do `tunel-vps` rodando | `tunel-vps stop && tunel-vps start` (a versão atual já recusa cópia dupla) |

## Apps Java / Spring Boot

| Sintoma | Causa | Solução |
|---|---|---|
| `Unable to determine Dialect` / `Unknown column 'RESERVED'` | driver MySQL num MariaDB | `-Dspring.jpa.database-platform=org.hibernate.dialect.MariaDBDialect -Dspring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false` no `java.env` |
| Links saem `/s/app/s/app/...` | prefixo aplicado duas vezes | já resolvido: apps Java têm rota própria com `X-Forwarded-Prefix` |
| "Conexão recusada" no visualizador (olho) | `X-Frame-Options: DENY` do Spring Security | já resolvido: o nginx troca por `SAMEORIGIN` |
| Projeto exige Java 21 mas o PC tem 17 | — | compilar com `-Djava.version=17` (roda no Java 21 do celular) |
| App demora para subir | celular fraco | Spring Boot leva de 30 s a 2 min; o vigia só reclama depois de 5 min |

## Acesso de fora

| Sintoma | Causa | Solução |
|---|---|---|
| Domínio dá 502 | túnel caiu | `tunel-vps status`; o vigia religa sozinho; Wi-Fi com página de login precisa do login no celular |
| `remote port forwarding failed` ao reconectar | VPS ainda segura o túnel antigo | `ClientAliveInterval 15` no container; esperar ~30 s |
| Mudança no Caddyfile "não vale" | arquivo montado sozinho + editor trocou o inode | ver [VPS.md](VPS.md) |
| Rede bloqueia a porta 2222 | firewall da rede | rota reserva automática (443); confira `TUNEL_WS_URL` |

## Tela remota e reinício

| Sintoma | Causa | Solução |
|---|---|---|
| Reiniciar pelo painel não faz nada | tela apagada / droidVNC parado | na tomada, tela "preta ligada"; droidVNC com "Iniciar no arranque" |
| VNC conecta mas não toca | precisa mover o ponteiro antes do toque | já tratado em `celular.php` |
| Depois de `force-stop` no droidVNC, toques não funcionam | Android desliga a acessibilidade | religar em Acessibilidade → droidVNC-NG |
| Campo "Interface de rede" cinza | o servidor VNC está rodando | Parar → mudar → Iniciar (pelo celular ou por `adb shell input`) |
| noVNC mostra o código-fonte da página | droidVNC não manda `Content-Type` | o painel serve uma cópia em `~/painel/tela` (`bin/tela-espelho.php`) |

## App Android

| Sintoma | Causa | Solução |
|---|---|---|
| App abre tela preta/branca | WebView antigo não entende JS moderno | o painel carrega a versão `.legado` automaticamente; rode `bin/gerar-legado.sh` após editar o JS/CSS |
| "O Instalador do pacote parou" | abrir o APK pelo Termux (`termux-open`) | instalar pelo app de arquivos ou pelo navegador; ou `adb install` |
| Login some ao fechar o app | cookie de sessão | no app o login dura 12 h (o painel detecta o app pelo User-Agent) |
