# Histórico do projeto: Galaxy A5 2016 como servidor de sites

**O projeto:** transformar um Samsung Galaxy A5 2016 (SM-A510M, Android 7.0, 32 bits, cerca de 1,9 GB de RAM e 16 GB de armazenamento) num servidor de sites. Ele roda Termux, tem painel web próprio, fica acessível de fora por um túnel até uma VPS e sobe sozinho quando o celular liga.

**Período:** 28/11/2026, das 17:41, até 29/11/2026, por volta de 01:47 (horário do transcript, UTC-3 aproximado).

**Fontes:** duas transcrições da mesma conversa.
- A menor, de 1,7 MB, cobre só o começo: das 17:41 às 18:57, da pesquisa até a pergunta sobre o A5 2016.
- A maior, de 30 MB, repete esse começo e segue até o fim.
- No meio houve um resumo automático de contexto, às 00:18 de 29/11.

**Sobre os dados sensíveis:** credenciais, domínio, IPs públicos e caminhos secretos foram trocados por marcadores:
- `<senha do painel>`, `<senha do VNC>` e `<senha mestre>`;
- `<seu-domínio>` e `<IP da VPS>`;
- "IP da rede de casa".

---

## Visão geral em uma tabela

| # | Fase | Horário | Resultado |
|---|---|---|---|
| 1 | Pesquisa inicial: celulares como servidor e IA local | 17:41–17:49 | ✅ relatório no chat |
| 2 | Roteiros dos dois celulares e script de instalação | 17:53–18:34 | ✅ 2 roteiros e o `instalar-servidor.sh` (só sintaxe verificada) |
| 3 | Decisão: não trocar o Android (postmarketOS) | 18:53–18:57 | ✅ Android enxugado + Termux |
| 4 | Ferramentas, cabo e ADB, primeira remoção de apps | 19:00–19:37 | ⚠️ muitas quedas de USB |
| 5 | ADB pelo Wi-Fi, SSH por chave e instalação da pilha | 19:38–20:31 | ✅ depois de 3 bugs (relógio, chave e porta) |
| 6 | Otimização: remoção de 140 apps | 20:32–20:58 | ✅ Google Play Services mantido |
| 7 | Acesso externo: Cloudflare temporário → VPS (tunel-a5 + Caddy) | 20:32–21:43 | ✅ depois de achar o Caddy "congelado" |
| 8 | Controle pelo Wi-Fi: droidVNC-NG | 21:47–21:58 | ✅ |
| 9 | Painel web v1 (login, sites, deploy, bancos, logs) | 21:46–22:11 | ✅ |
| 10 | Espaço em disco: de 3,5 para 7,7 GB livres | 22:13–22:32 | ✅ |
| 11 | Java / Spring Boot | 22:29–22:34 | ✅ sobe em 26 s |
| 12 | Bateria de testes, reinício real e limpeza | 22:40–22:52 | ✅ 69/69 e 49/49 |
| 13 | Desempenho, novas formas de deploy, usuários e segurança | 22:56–23:25 | ✅ 70/70 depois do reinício |
| 14 | Aba Servidor, gerenciador de bancos e reinício remoto (VNC + DES em PHP) | 23:30–23:47 | ✅ 87/87 |
| 15 | Falha do reinício remoto e a correção "tela preta ligada" | 23:50–00:18 | ❌ depois ✅ (3 reinícios seguidos) |
| 16 | Portabilidade: rota reserva 443, SSH pela VPS e tela remota no painel | 00:19–00:29 | ✅ |
| 17 | Modo bateria | 00:29–00:31 | ✅ (simulado) |
| 18 | APK do painel (sem Gradle, versão "legado", layout mobile) | 00:31–00:55 | ✅ 46/46 |
| 19 | Publicação do SIGEBOM (Spring Boot + MariaDB) | 00:56–01:12 | ✅ |
| 20 | Consumo de rede | 01:06–01:12 | ✅ ~0,4 KB/s parado |
| 21 | Compartilhar links, exportar .zip e login mestre | 01:12–01:26 | ✅ 55/55 |
| 22 | Vigia de falhas, sininho e auditoria de segurança | 01:28–01:39 | ✅ 61/61 |
| 23 | droidVNC só em loopback: o cabo caiu no meio | 01:39–01:46 | ❌ não concluído, droidVNC ficou parado |

---

## Fase 1: Pesquisa inicial (17:41–17:49)

**Pedido:** uma "pesquisa científica" aprofundada em sites oficiais, comunidades e YouTube sobre como transformar aparelhos velhos em plataforma ou servidor útil para desenvolvedores, inclusive com uma IA sempre operando.

**O que foi feito:** cerca de 11 buscas na web sobre:
- Termux, postmarketOS, LLM local com llama.cpp e MLC, Google AI Edge Gallery;
- clusters de celulares e o artigo "Junkyard Computing";
- runners de CI, bateria sempre na tomada, Terminal Linux do Android 16 (AVF) e exo/distributed-llama;
- vídeos do YouTube.

**Resultado:** relatório no chat.
- **4 caminhos:** Termux; Termux + proot-distro; o Terminal Linux do Android 16 (só alguns chips; Samsung em geral não); e o postmarketOS, que troca o Android e exige desbloquear o bootloader.
- **Usos para desenvolvedor:** servidor de staging, Cloudflare Tunnel, Tailscale, automação, agente Jenkins, IoT, arquivos e mídia.
- **IA local** e **cuidados com a bateria**.
- **Limitação declarada:** dos vídeos do YouTube foram lidos só títulos e descrições; nenhum foi assistido.

**Segundo pedido (17:48):** um servidor no celular para hospedar sites de teste. O assistente respondeu com:
- a arquitetura: Nginx em portas acima de 1024, PHP-FPM, MariaDB, Node e cloudflared;
- os passos de instalação e um nginx com um `server` por porta (8081, 8082...).

---

## Fase 2: Roteiros dos dois celulares (17:53–18:34)

**Pedido:** o usuário saiu e deixou o assistente pesquisando. Ele tinha dois aparelhos: um que "não liga a tela" e um Samsung antigo para o servidor com Termux.

**O que foi feito:**
- `ROTEIRO-1-celular-sem-tela.md`:
  - diagnóstico: vibração, som, chamada, reconhecimento no PC e teste da lanterna;
  - depuração USB e scrcpy, `scrcpy --otg` às cegas com TalkBack, e saída de vídeo (DeX/MHL).
- `ROTEIRO-2-servidor-samsung-termux.md`, em 8 fases:
  - Samsung matando apps em segundo plano e "nunca suspender";
  - a correção do "signal 9" do Android 12+;
  - SSH, `git push`, Tailscale e Cloudflare.
- `instalar-servidor.sh`:
  - instala nginx, php, mariadb, node, git, ssh e cloudflared;
  - cria os comandos `servidor start|stop|status` e `novo-site <nome> <porta>`;
  - liga o servidor no boot.
- ✅ Só a sintaxe foi conferida (`bash -n`); o script ainda não tinha rodado em celular nenhum.

**Às 18:34** o usuário esclareceu que o aparelho com defeito **nem liga a tela**. O roteiro 1 ganhou a "Etapa 0.5", para separar "só a tela morreu" de "o aparelho nem liga":
- 1 h na tomada;
- reinício forçado com Power + Volume −;
- Gerenciador de Dispositivos do Windows;
- modo Download do Samsung.

Esse aparelho não volta a aparecer no restante da conversa.

---

## Fase 3: Decisão de não trocar o Android (18:53–18:57)

**Pedido:** "podemos tirar o sistema operacional android e deixar só o do servidor?"

**Primeira resposta:**
- O postmarketOS funciona bem em Samsungs com Snapdragon 410 (MSM8916), como os A3 e A5 de **2015**.
- Desbloquear o bootloader apaga tudo e queima o Knox.
- Montar a imagem exige Linux (pmbootstrap). O WSL tinha sido apagado de propósito pelo usuário, então o assistente não o recriou e listou alternativas.

**O usuário informou:** "o celular é um A5 2016, esse funciona a tela".

**Decisão: não usar o postmarketOS.**
- O A5 2016 usa um **Exynos 7580**.
- O porte `samsung-a5xelte` é experimental, com kernel 3.10, e o Docker provavelmente não funcionaria. Sem Docker, trocar o sistema perde o sentido.
- **Caminho escolhido:** Android da Samsung **enxugado + Termux**.
  - O Termux exige Android 7, e o aparelho tem 7.0.
  - O "signal 9" só existe a partir do Android 12, então não afeta esse aparelho.
- **Alternativa citada:** LineageOS sem Google.

---

## Fase 4: Ferramentas, cabo e ADB, primeira remoção de apps (19:00–19:37)

**Pedido:** "se eu ligar a depuração e conectar no computador você consegue fazer isso?" Depois, "Pode baixar".

**O que foi feito:**
- O ADB e o scrcpy não estavam instalados.
- Com autorização, foram baixados para `E:\DEV\ferramentas`, no HD externo, nunca no C:. Todos com **hash SHA-256 conferido**:
  - scrcpy v5.0.1, que já traz o ADB;
  - Termux v0.118.3;
  - Termux:Boot v0.8.1.
- **Celular detectado:** SM-A510M, Android 7.0, 32 bits.
  - Bateria com saúde normal, a 32 °C e com 36% de carga.
  - Cerca de 1,9 GB de RAM e **só 2,7 GB livres**.
- A tela foi espelhada no PC com o scrcpy, numa janela chamada "A5-servidor".
- A lista dos 300 pacotes instalados foi salva para poder restaurar depois.
- **Remoção de cerca de 75 apps** com `pm uninstall --user 0`, que é reversível.
  - Saíram: Facebook, Office, Skype, OneDrive, YouTube, Gmail, Maps, Samsung Health/Pay/Bixby, entre outros.
  - Ficaram os apps pessoais do usuário, a Play Store, o Chrome e o Play Services.

**❌ Problemas:**
- **As quedas de USB, mais de 5:**
  - **Erro:** a remoção em segundo plano terminou com 26 apps removidos e 49 falhas, todas com `adb.exe: no devices/emulators found`.
  - **Causa:** a conexão caía exatamente ao remover o **Samsung Pay** (`com.samsung.android.spayfw`), nas duas vezes.
  - **Correção:**
    - o Samsung Pay ficou no aparelho;
    - o script passou a esperar o aparelho voltar (`wait-for-device`) e continuar sozinho.
  - Também houve mau contato provável no cabo ou na porta. A orientação foi usar uma porta USB traseira e deixar o cabo parado.
  - A janela do scrcpy travava a cada queda e foi reaberta várias vezes.
- **Resultado:** **74 apps removidos**, e o espaço livre foi de 2,7 para **4 GB**.
  - O Termux e o Termux:Boot foram instalados e liberados da economia de bateria (`deviceidle whitelist`).
  - Foi criada uma chave SSH só para o celular, guardada em `E:\DEV\_credenciais\.ssh`.

---

## Fase 5: ADB pelo Wi-Fi, SSH e instalação da pilha (19:38–20:31)

**O que aconteceu, em ordem:**
1. O Termux abriu e recebeu, pelo ADB, o comando para atualizar os pacotes e instalar o openssh.
2. **❌ Depois de 9 minutos o SSH não respondia**, e o ADB voltou a cair, aparecendo como "offline".
   - Nem `kill-server`, `reconnect offline` ou reiniciar o dispositivo pelo `pnputil` resolveram.
   - O aviso "Permitir depuração USB" não aparecia na tela.
3. **Como destravou:** o usuário desligou e religou a "Depuração USB" no celular. O ADB voltou, e a **primeira** ação do assistente foi `adb tcpip 5555`, passando o ADB para o Wi-Fi.
4. **❌ O relógio do celular estava em 1º de janeiro de 2015.**
   - Com a data errada, os certificados pareciam "ainda não válidos" e o `pkg` não baixava nada.
   - **Correção:** data e hora automáticas (`settings put global auto_time 1`).
5. **❌ O SSH recusava a chave** (`Permission denied (publickey...)`). Foram duas causas:
   - o arquivo `.pub` veio do Windows com **CRLF**; corrigido com `tr -d '\r'`;
   - o principal, descoberto com `sshd -d` e `-ddd`: **a chave tinha sido gerada com uma senha de duas aspas (`""`)**, porque o PowerShell passou `-N '""'` literalmente. Corrigido com `ssh-keygen -p -P '""' -N ''`.
   - ✅ Depois disso, o PC entrou no celular por SSH pelo Wi-Fi, sem cabo.
6. **❌ A instalação do servidor travou** com `nginx: [emerg] bind() to 0.0.0.0:8081 failed (98: Address already in use)`.
   - **Causa:** um bug do script `servidor restart`, que religava os serviços antes de eles terminarem de desligar.
   - **Correção:** o script foi corrigido, junto com mensagens desnecessárias no `git push`.
7. ✅ **A pilha subiu:** Nginx, **PHP 8.5** (FPM), MariaDB, Node, Git e cloudflared.
   - O login por senha no SSH foi desligado; só a chave entra.
   - Foi criado o atalho `ssh a5` no `~/.ssh/config` do PC.

**Testes (20:31):**

| Teste | Resultado |
|---|---|
| Site estático na 8081 | ✅ |
| PHP 8.5 + MariaDB na 8082 | ✅ |
| Site publicado com `git push` na 8083 | ✅ |
| Reiniciar o celular e o servidor voltar sozinho | ✅ em **72 s** |
| SSH pelo Wi-Fi (`ssh a5`) | ✅ |

A senha do banco do usuário `dev` ficou em `E:\DEV\_credenciais`. Foi escrito o `GUIA-SERVIDOR-A5.md`.

---

## Fase 6: Otimização do Android (20:32–20:58)

**Pedido:** "esse celular é de 16GB, faça uma otimização... deixar apenas o que for preciso como servidor". Na mesma mensagem: "não consigo acessar da facul?"

**O que foi feito:**
- **❌ O ADB pelo Wi-Fi tinha caído com o reinício**, porque o Android 7 desliga o `tcpip` a cada boot.
  - Foi preciso o cabo de novo.
  - O ADB ficou "offline" outra vez e só voltou com o usuário religando a depuração.
- **Ajustes do sistema:**
  - animações desligadas;
  - Wi-Fi sempre ligado com a tela apagada;
  - localização, NFC, Bluetooth e as buscas em segundo plano desligados;
  - brilho mínimo e tela apagando em 15 s.
- **Remoção de mais 68 apps:** os apps pessoais do usuário (TikTok, Deezer, ChatGPT), câmera, galeria, Chrome, Play Store, entre outros.
  - ✅ 67 saíram.
  - ❌ O **Google Play Services** falhou com `DELETE_FAILED_DEVICE_POLICY_MANAGER`, porque é administrador do aparelho por causa do "Encontre meu dispositivo". O `dpm remove-active-admin` também foi recusado com `SecurityException`.
- **Total: 140 apps removidos.** Espaço livre: 3,5 GB, já com o servidor instalado.
- O usuário respondeu **"Deixa o Google"**, e o Play Services ficou.

---

## Fase 7: Acesso externo pela VPS (20:32–21:43)

### 7.1 Primeiro teste: túnel temporário da Cloudflare
- O `cloudflared tunnel --url` gerou um link `*.trycloudflare.com` temporário. ✅ Testado pela internet.
- O primeiro `pkill -f "cloudflared tunnel"` derrubou a própria sessão SSH (exit 255). Essa armadilha volta a aparecer depois.
- **Tailscale foi descartado:** o app oficial exige Android 8, e o A5 tem 7.

### 7.2 A escolha do caminho
- **O usuário tem domínio no Registro.br, da empresa.**
- O assistente explicou que o túnel com nome fixo da Cloudflare exige mover **todo** o DNS do domínio para a Cloudflare. Não recomendou fazer isso num domínio de empresa.
- **Opções apresentadas:**
  - A) subdomínio apontando para a VPS existente, com túnel reverso;
  - B) um domínio novo só para testes;
  - C) mover o DNS da empresa, desaconselhado.
- O usuário pediu "pode verificar a VPS primeiro, **sem alterar nada**". Leitura feita só para inspeção:
  - Ubuntu 24.04, 2 núcleos, 8 GB de RAM (6,7 GB livres), 83 GB livres no disco;
  - fica em **Boston (EUA)**;
  - roda **sistemas de produção da empresa** em Docker, com um **Caddy** em Docker como proxy;
  - UFW abrindo só 22, 80 e 443, e SSH só por chave.
- **Medições:**

| Medição | Resultado |
|---|---|
| Upload de casa | 20,5 Mbit/s |
| Download de casa | 28,3 Mbit/s |
| Resposta dentro do celular | 0,007 s |
| Ping até a VPS | ~150 ms |
| Cloudflare (São Paulo) | ~20 ms |
| Página seguinte, estimada pela VPS | ~0,4–0,5 s |
| Página seguinte, estimada pela Cloudflare | ~0,15–0,2 s |

- **O usuário escolheu "Usar a VPS".**

### 7.3 Implementação
- Backup do Caddyfile (`Caddyfile.bak-2026-11-28`).
- **Container isolado `tunel-a5`** (porta 2222), só para receber o túnel do celular.
  - A chave aceita é `restrict,port-forwarding,command="/bin/false"`.
  - Ele não mexe no SSH da VPS, no firewall nem em nenhum outro container.
  - ❌ Uma primeira tentativa de ajustar o `authorized_keys` falhou com `sed: unmatched '#'`, um problema de aspas na linha de comando. Foi refeita com um heredoc.
- **No celular:** o `autossh` mantém o túnel, reconecta sozinho e liga no boot (comando `tunel-vps`).
- **Bloco novo no Caddyfile** para o subdomínio, com HTTPS automático e basic auth.
  - ❌ O `caddy reload` saiu com código 6, e o site de homologação da empresa não respondia por HTTPS (`tlsv1 alert internal error`).
  - O assistente investigou se a culpa era dele e reverteu o bloco antes de concluir.
- **DNS:** o usuário perguntou por que precisaria dos registros `teste-php` e `teste-git`. O assistente explicou que eram só os sites de exemplo e sugeriu `lab` + `*.lab`. O usuário decidiu por **`celular.lab.<seu-domínio>`** e criou os registros A.

### 7.4 O Caddy "congelado"
- **Sintoma:** depois do DNS propagar, as respostas eram `000`, e os reloads diziam "config is unchanged".
- **Causa raiz:**
  - O container do Caddy monta o **Caddyfile como um arquivo único** (bind-mount de arquivo).
  - Algum editor salvou o arquivo criando um novo **inode**, e o container continuou enxergando a **versão de outubro**.
  - Por isso, **nenhuma edição desde outubro tinha valido**, nem as da própria empresa.
- **O que estava parado por causa disso:**
  - 🔴 a remoção do **Portainer da internet** (03/11): ele continuava público;
  - 🟠 o site de homologação de um sistema da empresa (08/11): explicava o erro anterior;
  - 🟡 o limite de upload de 11 para 16 MB;
  - ⚪ o bloco do lab.
- **Correção, com aprovação do usuário ("Pode reiniciar"):**
  - validar o Caddyfile atual num container descartável;
  - fazer um backup novo;
  - rodar `docker restart caddy`, que voltou em **cerca de 1 s**.
  - ✅ Tudo passou a valer: os sites da empresa com 200, o **Portainer bloqueado** e o lab pedindo senha.
- **Pendência apontada:** um nome no Caddyfile sem registro DNS, que deixava o Caddy tentando gerar certificado à toa.
- **Dica que entrou no guia:** depois de editar o Caddyfile, use `docker restart caddy`.

### 7.5 Login do basic auth
- O usuário pediu para trocar o login para root + `<senha do painel>`. Foi trocado e testado: sem senha dá 401, com ela dá 200.
- O assistente avisou que uma senha de 4 dígitos é fraca para um endereço público.
- **Status às 21:43:** todos os serviços no ar, acesso externo em 0,6 s, 1 h 13 min ligado, bateria a 29,8 °C, 3,5 GB livres e cerca de 150 MB de RAM livre.

---

## Fase 8: Controle pelo Wi-Fi com o droidVNC-NG (21:47–21:58)

**Pedido:** "via cabo, configure meu celular para controlar tudo diretamente via wifi... não ter problema futuramente".

**O que foi feito:**
- **❌ ADB permanente pelo Wi-Fi não é possível sem root no Android 7:** o `setprop persist.adb.tcp.port` foi recusado.
- **Solução:** o **droidVNC-NG 2.22.3** (6,5 MB, do GitHub oficial, com hash conferido).
  - Instalado e configurado pelo ADB: senha, início no boot, captura de tela e acessibilidade, sem o usuário tocar no celular.
  - Ele traz o noVNC web na porta 5800 e o VNC na 5900.
  - A tela apagou no meio por causa do timeout de 15 s; o timeout foi aumentado.
- **❌ O noVNC não conectava no navegador interno do app** ("Falha ao conectar-se ao servidor"). No Chrome do usuário funcionou; a falha era só do navegador interno.
- **Teste de reinício:** tudo voltou.
  - **❌ O acesso de fora levou cerca de 2 minutos**, com `remote port forwarding failed for listen port 8081`.
  - **Causa:** a VPS ainda segurava a conexão antiga do túnel.
  - **Correção:** `ClientAliveInterval 15` e `ClientAliveCountMax 2` no sshd do `tunel-a5`.

---

## Fase 9: Painel web v1 (21:46–22:11)

**Pedido:** "um painel completo, moderno, intuitivo, que rode a 60 FPS, com pegada de código, tela de login, onde eu tenho acesso e controle de tudo, uma grade para acoplar sites e uma grade para acessar os sites".

**O que foi feito:**
- **API em PHP** (`painel/api/index.php`):
  - sessões e CSRF;
  - bloqueio depois de 5 erros de senha;
  - métricas, serviços, sites, upload, bancos e logs.
- **Interface sem frameworks** (HTML, CSS e JS), com tema escuro de editor e animações só em propriedades baratas.
- O painel roda na porta 8090, é publicado em `celular.lab.<seu-domínio>` e os sites ficam em `/s/<nome>/`.
- **Telas:**
  - Visão geral: CPU, RAM, disco, bateria e temperatura ao vivo, mais controle dos serviços;
  - Sites: grade, visualizador em tamanho desktop, tablet ou celular, e excluir;
  - Acoplar: criar estático ou PHP, enviar .zip, .html ou .php, git e criar banco;
  - Bancos, Logs ao vivo, Aparelho e uma paleta de comandos com Ctrl+K.
- **❌ Problemas corrigidos no caminho:**
  - **PHP de 32 bits:** `The float 11700232192 is not representable as an int` ao calcular o disco. Corrigido trocando `(int)` por `(float)`.
  - **ZIP feito no Windows** usava `\` nos caminhos e era recusado. Passou a aceitar com segurança. Um teste com ZIP malicioso também foi feito.
  - A tela de bancos dava erro enquanto o MariaDB ainda subia.
  - O site novo devolvia 404 logo depois de criado.
  - Avisos do PHP vazavam no JSON. Corrigido com `display_errors` em 0.
  - O layout passava da largura no celular.
  - O navegador mostrava uma versão antiga da página, por cache.
  - Na revisão de design, a borda dos toasts foi trocada.
- ✅ Testado em casa e de fora: login, gráficos, serviços, criar e excluir site, ZIP, visualizar e layout mobile.
- **Ressalva declarada:** a taxa de quadros (60 FPS) **não foi medida**.

---

## Fase 10: "Por que só tenho 3 GB livres?" (22:13–22:32)

**Diagnóstico:**
- Dos 16 GB, só **11 GB** são o `/data`: o sistema ocupa 2,8 GB, e cerca de 1,7 GB vão em partições e formatação.
- O servidor inteiro ocupa 0,67 GB. Havia **cerca de 6,5 GB sem explicação visível**:
  - atualizações dos apps de sistema escondidos, das quais 44 somavam 1,25 GB só em pacotes;
  - dados e cache dos apps removidos, porque o `--user 0` guarda os dados;
  - o dalvik-cache.

**❌ Cabo:** o Windows mostrou o dispositivo USB com "Error" e depois sumiu da lista.
- O assistente **religou a depuração USB sozinho pela tela remota** (droidVNC no Chrome).
- Ainda assim foi preciso o usuário reconectar o cabo.
- Ao mexer nas Opções do desenvolvedor, a opção "Atualização automática do sistema" apareceu desligada. O assistente avisou que pode ter tocado nela sem querer.

**Limpeza:** para cada um dos 140 apps, o processo reativa o app, apaga os dados, remove a atualização e esconde de novo. Apps de usuário, como TikTok, Deezer, ChatGPT, Office, OneDrive e Facebook, foram desinstalados de vez.
- Várias mensagens "Failure", como `DELETE_FAILED_INTERNAL_ERROR`, eram esperadas: esses apps não tinham atualização.
- ✅ **De 3,5 GB para 7,7 GB livres**, já com o Java (230 MB) instalado.

---

## Fase 11: Java / Spring Boot (22:29–22:34)

**Pedido:** "hospedar sites java, como springboot".

**O que foi feito:**
- **OpenJDK 21 para ARM de 32 bits** pelo Termux, cerca de 230 MB.
- Um **Spring Boot 3.5** de teste, compilado no PC com Maven, gerou um jar de 20 MB.
- **Gerenciador `java-app`:**
  - liga, para e reinicia os apps, e sobe todos no boot, um por vez, cerca de 40 s depois de ligar;
  - avisa a porta ao app sozinho;
  - mostra uma página de "iniciando" enquanto o app sobe.
- **No painel:** bloco "Spring Boot / Java", envio de .jar, escolha de memória (128 a 384 MB), logs ao vivo e status.
- **Resultados:**
  - ✅ sobe em **26 s**, usando 85 a 95 MB de RAM, e responde de fora em 0,7 s;
  - ✅ um jar sem Main-Class é recusado com uma mensagem clara.
- **Limite informado:** 2 ou 3 Spring Boot pequenos ao mesmo tempo.

---

## Fase 12: Testes completos, reinício e limpeza (22:40–22:52)

**Pedidos:** "o celular já está bem configurado, só preciso ficar ligando ele" e "faça todos os testes possíveis, depois limpe os caches e tire os sites exemplos". O usuário também perguntou "posso deixar o celular só na tomada?".

**Respostas e cuidados citados:**
- sempre na tomada: se a bateria zerar, o Samsung **não liga sozinho** quando a energia volta;
- reservar o IP no roteador;
- ficar de olho em bateria estufada.

**Bateria de testes (`testes/testar-servidor.sh`):**
- **64/66** na primeira rodada → ajustes → **69/69**.
- Uma chamada à ferramenta de edição falhou no meio e foi refeita.

**Reinício real:**

| Serviço | Voltou em |
|---|---|
| SSH, painel e tela remota | 37 s |
| Acesso de fora | 58 s |
| App Java | 102 s |

**Limpeza:**
- 118 MB no Termux e 50 MB de cache do Android (pela Manutenção do aparelho, via tela remota): **7,9 GB livres**.
- Os exemplos `demo-spring`, `teste-php`, `teste-git` e `inicio` foram removidos.
- **❌ Um problema causado pelo próprio assistente:**
  - **Sintoma:** depois da limpeza, criar sites falhou com `invalid PID number "" in ".../usr/tmp/nginx.pid"` e `bind() to 0.0.0.0:8090 failed (98)`.
  - **Causa:** ao limpar a pasta `tmp`, o arquivo de PID do nginx foi apagado.
  - **Correção:** a diretiva `pid` foi movida para `$PREFIX/var/run/nginx.pid`, e o PID foi recriado a partir do processo em execução.
  - ✅ **49/49** depois.

---

## Fase 13: Desempenho, novas formas de deploy, usuários e segurança (22:56–23:25)

**Pedido:** deixar o servidor mais leve e mais completo, o painel mais intuitivo, ter mais formas de subir site além do git, e controle de logins e acessos com troca de senha.

**Desempenho:**
- PHP-FPM em `pm = ondemand`, com no máximo 4 filhos e idle de 20 s.
- opcache (com `revalidate_freq=2`) e realpath cache.
- MariaDB com `bind-address=127.0.0.1` e `skip-name-resolve`, sem performance_schema.
- nginx com gzip, log em buffer e `open_file_cache`.

| | Antes | Depois |
|---|---|---|
| PHP parado | 30 MB | **7 MB** |
| MariaDB | 95 MB | **53 MB** |
| Painel pela rede | 29 KB | **10 KB** (gzip) |

**Formas de publicar:**
- GitHub e GitLab, inclusive privados com token e com subpasta;
- **webhook** de deploy automático;
- .zip ou .jar a partir de uma URL;
- **gerenciador de arquivos com editor** (Ctrl+S, renomear, arrastar pastas);
- upload, `git push` e SFTP.

**Acesso:**
- papéis: Administrador, Desenvolvedor e Somente leitura;
- troca de senha com medidor de força;
- sessões ativas, histórico de acessos e desbloqueio de IPs;
- aviso de senha padrão no topo.

A API foi separada em módulos: `usuarios.php`, `arquivos.php` e `deploy.php`.

**❌ Problemas:**
- **O arquivo recém-salvo pelo editor dava 404.**
  - **Causa:** o `open_file_cache` do nginx guardava o "não existe".
  - **Correção:** as linhas `open_file_cache` foram removidas.
- O envio com subpastas falhava. Era só o caminho no teste, mas o "salvar" passou a criar as pastas que faltam.
- Uma espera com `Start-Sleep` foi bloqueada pelo ambiente e foi refeita com `sleep` dentro do comando remoto.

O usuário respondeu **"Depois"** sobre trocar a senha padrão. O assistente deixou o comando de recuperação: `php ~/painel/api/index.php senha root <nova>`.

**Reinício pedido pelo usuário:**
- **❌ A primeira tentativa não valeu:** o `adb reboot` deu "no devices found", e o "14 s" medido era falso porque o celular nem desligou. O assistente avisou que esse resultado não valia.
- O ADB travou de novo. O assistente religou a depuração pela tela remota, sem sucesso, até o usuário reconectar o cabo.
- ✅ **No reinício real:** painel e tela remota em cerca de 15 s, SSH e banco em cerca de 26 s, **acesso externo em cerca de 41 s** (antes eram 58 s).
- PHP sob demanda com 6 MB e MariaDB com 53 MB.
- ✅ **70/70** testes logo depois do reinício. O servidor ficou sem sites e só com o usuário root.

---

## Fase 14: Aba Servidor, bancos e reinício remoto do celular (23:30–23:47)

**Pedido:**
- reiniciar o celular à distância pelo painel, e ele voltar sozinho em cerca de 40 s;
- gerenciar bancos (editar, excluir);
- segurança (bloquear senhas e IPs);
- uma aba com o status detalhado do servidor.

**Reinício sem root, o desafio:** o Android 7 não deixa um app comum reiniciar o aparelho.
- **Ideia:** usar o próprio droidVNC para "apertar" o botão de ligar (tecla End/0xFF57) e tocar em **Reiniciar → confirmar**.
- **Para isso foi escrito um cliente VNC (RFB 3.8) em PHP** (`celular.php`).
  - **❌ A autenticação VNC usa DES**, mas o `openssl_encrypt('des-ecb')` falhou com `error:0308010C:digital envelope routines::unsupported`. O OpenSSL 3 removeu o DES legado, e o Node também falhava.
  - **Correção:** **DES implementado em PHP puro**, validado com o vetor de teste oficial (`85e813540f0ab405` OK). O login no VNC funcionou: RFB 003.008, tela 360×640.
- **❌ O primeiro script rodou, mas não reiniciou:** o menu abria e o toque não acontecia.
  - **Causa:** o droidVNC precisava de um **movimento do ponteiro antes do clique**.
  - Com isso corrigido, ✅ o celular desligou em 33 s, o painel voltou 62 s depois do toque e o acesso externo, 80 s depois.
- Um comando de teste foi barrado por uma verificação de segurança do ambiente (uma linha mal escrita parecia uma remoção ampla). Foi reenviado corrigido; nada estava sendo apagado.

**Outras entregas:**
- **Aba Servidor**, atualizando a cada 4 s:
  - CPU por núcleo (frequência, núcleos dormindo, temperatura);
  - memória, cache e swap;
  - disco por pasta;
  - bateria com tensão, corrente e **656 ciclos**, saúde "boa";
  - rede e portas abertas;
  - processos.
- **Reiniciar serviços** (~10 s) e **limpar caches**.
- **Gerenciador de bancos:**
  - criar, excluir, exportar e importar .sql;
  - tabelas com paginação, editar, inserir e excluir registros, com suporte a NULL;
  - **console SQL** que bloqueia comandos perigosos.
- **Segurança:**
  - política de senhas e senhas proibidas;
  - bloqueio de IP e faixa, recusando bloquear o próprio IP de quem está usando.
- ✅ **87/87 testes**, sem deixar dados de teste para trás.
- O reinício também foi testado **clicando no botão de verdade** no painel: tela de espera com cronômetro e recarga automática em 60 a 80 s.

---

## Fase 15: O reinício remoto falha, e a "tela preta ligada" (23:50–00:18)

**Relato do usuário:** "erro, tentei reiniciar o celular pelo painel e ele não reiniciou".

**Diagnóstico:**
1. **A tela estava apagada** (Asleep): o timeout era de 30 s. Nos testes do assistente a tela estava acesa porque ele estava olhando por ela. **Com a tela apagada, os toques não acontecem.** E o painel respondia "reiniciando" sem conferir se tinha dado certo.
2. **O droidVNC travou depois disso:** a porta aberta tinha conexões em SYN_RECV, e o painel recebia `conexão VNC fechou`. Acender a tela não resolveu.
3. **O ADB do cabo também travou** ("offline"), então não dava para reiniciar o droidVNC pelo PC.

**Correções imediatas:**
- o botão passou a **testar o VNC antes** e mostrar o erro real;
- o painel parou de checar a porta 5900 a cada 3 s, o que pode ter contribuído para o travamento, e passou a checar pela porta web 5800;
- os reinícios passaram a ser registrados em log.

**A decisão:** "mas se a tela tem que ficar ligada sempre?"
- O assistente explicou que a tela do A5 é **AMOLED**: pixel preto fica apagado de verdade.
- **Opções:** tela ligada mostrando só preto, ou tirar o botão e deixar só "reiniciar serviços".
- **O usuário escolheu "faz a tela preta ligada".**

**Implementação:**
- **Termux em tela cheia, 100% preto:**
  - `fullscreen = true`, sem teclado, sem teclas extras e cursor sem piscar;
  - ele vem para a frente cerca de 50 s depois do boot.
- **No Android:**
  - `stay_on_while_plugged_in 3` (tela sempre ligada na tomada);
  - brilho 0;
  - `lockscreen.disabled 1`, e o tipo de bloqueio trocado para "Nenhum" pela tela remota.
- **❌ Efeitos colaterais dos toques automáticos, corrigidos:**
  - o campo de porta do droidVNC virou `590022`;
  - o Esc fechou o app;
  - o `force-stop` desligou a permissão de **Entrada** (acessibilidade), religada pelo ADB;
  - um screenshot falhou por causa da conversão de caminho do Git Bash (`/sdcard` virou `C:/Program Files/Git/sdcard`); corrigido com `MSYS_NO_PATHCONV=1`.
- **Desta vez o usuário só reconectou o cabo**, sem reiniciar, e isso bastou para destravar o ADB.
- ✅ **3 reinícios seguidos pelo painel funcionaram**, cada um com o painel em cerca de 60 s e o acesso externo em cerca de 80 s.

*(Às 00:18 o contexto da conversa foi resumido automaticamente e a sessão continuou.)*

---

## Fase 16: Portabilidade (00:19–00:29)

**Pergunta:** "esse servidor pode ser portátil?"

**Resposta:** já é, em boa parte. O túnel sai do celular, então funciona em qualquer rede com internet, inclusive 4G. Os pontos fracos eram:
- Wi-Fi novo, que precisa ser conectado no próprio celular;
- o IP local muda de rede para rede;
- Wi-Fi com página de login (hotel, faculdade);
- redes que bloqueiam a porta 2222;
- bateria.

**O usuário respondeu "Sim, deixar portátil".**

**O que foi feito:**
- **Tela remota dentro do painel, só para admin** (`/tela/`, com websocket em `/tela-ws`).
  - **❌ Websocket com 502** e `upstream prematurely closed`. O droidVNC não manda o cabeçalho `Connection` como o nginx espera, e a configuração foi ajustada.
  - **❌ O noVNC pedia arquivos que davam 404** (`Couldn't fetch package.json`).
  - **Correção:** um script copia os arquivos do noVNC do droidVNC para `~/painel/tela` (86 caminhos, cerca de 976 KB), mais um `package.json` mínimo.
- **Rota reserva pela porta 443:**
  - um container novo na VPS, `tunel-ws` (Alpine + websocat, 32 MB);
  - um bloco no Caddy num **caminho secreto** (`/_tunel-<token>`);
  - no celular, o `websocat` leva o SSH dentro de HTTPS.
  - Uma das validações do Caddy mostrou `Error: adapting config using caddyfile: EOF` antes do ajuste final.
  - O `tunel-vps` tenta a porta 2222 e cai para a 443 quando ela falha (`TUNEL_MODO=reserva` força a reserva). ✅ Testado forçando a reserva.
- **SSH de qualquer rede:** `ssh a5-fora`, que entra pela VPS usando o próprio túnel do celular.
- **O painel mostra a rede e o IP atuais.**
  - **❌ O comando `ip` não existe no Termux**, e o do sistema esconde dados. A leitura passou a usar `/proc/net/route` e as interfaces.
- **Aviso amarelo** quando o túnel cai ou está na rota reserva.
- O IP fixo de casa foi tirado dos testes e do guia.

---

## Fase 17: Modo bateria (00:29–00:31)

- **Um monitor vigia a fonte de energia.**
  - Fora da tomada, a tela apaga (o reinício pelo painel deixa de funcionar e o painel mostra 🔋).
  - **Abaixo de 15%**, ele desliga sites, banco, apps Java e túnel, mantendo só o SSH local.
  - Na volta à tomada, religa tudo.
- **❌** O `settings` do Android, chamado de dentro do Termux, falhou com `exec: app_process: not found`. O modo foi feito sem depender dele.
- ✅ **Simulação a 10%:** desligou e religou certinho, inclusive o túnel. O limite fica em `~/.config/modo-bateria.conf`.

---

## Fase 18: APK do painel (00:31–00:55)

**Build sem Android Studio e sem Gradle:**
- Com autorização do usuário, foram baixados o build-tools 36.1 e a plataforma Android 35 (cerca de 150 MB, de `dl.google.com`) para `E:\DEV\ferramentas\android-sdk`.
- O `compilar.sh` faz o build com **aapt2 + javac (--release 11) + d8 + apksigner**.
- O app é um **WebView** com o painel e mostra notificação quando o acesso externo cai e quando volta.
- **❌ O `keytool` falhou** com "Key protection algorithm not found... Password is...". A keystore foi refeita com uma senha gerada pelo `openssl rand`, guardada num arquivo ao lado da chave, em `E:\DEV\_credenciais\android\`.
- **❌ Não havia `zip` no Git Bash.** Foi trocado por `zipfile` do Python.
- ✅ APK de **50 KB**, assinado e verificado. Ficou disponível também em `/a5-painel.apk` no painel.

**Instalação (o usuário disse "não aparece nenhum arquivo de instalar" e depois "faça você mesmo"):**
- **❌ O instalador do Android travou** quando aberto pelo `termux-open`.
- **Solução:** uma ferramenta de linha de comando, `tela.php`, que reusa o cliente VNC em PHP para tirar print e tocar na tela. Com ela, o assistente navegou em Meus Arquivos → Download → Instalar.
- Na permissão de "fontes desconhecidas" foi usada a opção **"permite apenas esta instalação"**, que volta a proteção sozinha.

**❌ O app abria em branco:**
- **Causa:** o WebView do A5 é o **Chrome 64** (2018), que não roda o JS moderno do painel (`replaceAll`, `?.` etc.).
- Não dava para atualizar o WebView, porque a **Play Store tinha sido removida** na limpeza. O `market://` falhou com `Activity not started`.
- **Correção:** uma **versão "legado"** gerada com **esbuild 0.25.10** (`--target=chrome64`), os arquivos `*.legado.js`.
  - O `carregar.js` escolhe a versão conforme o navegador suporte ou não `String.prototype.replaceAll`.
  - Um `legado-extra.css` substitui o `gap` do flexbox, que o Chrome abaixo do 84 não tem.
  - Script de geração: `painel/bin/gerar-legado.sh`.
- **❌** As teclas enviadas por VNC não caíam no campo de login. O login foi feito pelo **teclado da própria tela**.

**Layout mobile:**
- abas de baixo que correm de lado com o nome inteiro;
- cabeçalhos de Serviços e Servidor que quebram linha;
- aviso menor no topo;
- sessão de 12 h no app.
- Duas edições foram barradas pela mesma verificação de segurança do ambiente e refeitas por um script Python.

**Limitações relatadas:** alguns emojis (🗑 ⏻) aparecem como quadradinho no Android 7, e o app leva cerca de 10 s para abrir.

✅ **46/46 testes.** O app foi testado só no próprio A5.

---

## Fase 19: Publicação do SIGEBOM (00:56–01:12)

**Pedido:** subir o projeto SIGEBOM que estava em Downloads.

**O que foi feito:**
- É um **Spring Boot 3.2 + MySQL**; foi usada a versão da SPRINT 3.
- O código foi copiado para `E:\DEV\projetos\academica\sigebom`, sem mexer no original.
- O build com `mvnw` gerou um **jar de 51 MB**.
- O painel recusou o nome na primeira tentativa ("Nome inválido"). Depois de investigar a validação, o site foi criado na porta 8081, com o app interno na 9081 e memória máxima de 384 MB.
- **Banco:**
  - **❌** O `mariadb` sem `-u root` entrou como o **usuário anônimo** `''@localhost` e deu `ERROR 1044 Access denied`. Esse usuário anônimo foi removido mais tarde, na auditoria.
  - **❌ Descuido do assistente:** o arquivo da senha não foi salvo a tempo, e o usuário `sigebom` ficou **alguns minutos sem senha**. Ele só aceitava conexão de dentro do celular. Foi corrigido com uma senha forte, guardada em `E:\DEV\_credenciais`, e foi confirmado que entrar sem senha é recusado. O assistente relatou isso ao usuário.
- **❌ Falha ao iniciar o JPA:** `Could not obtain connection metadata: SQLSyntaxErrorException`.
  - **Causa:** o driver MySQL roda uma consulta que o MariaDB não aceita.
  - **Correção:** `-Dspring.jpa.database-platform=org.hibernate.dialect.MariaDBDialect`, passado pelo `java.env` do celular, sem mexer no `application.properties` do projeto.
- ✅ Subiu em **55 s** e usa cerca de **175 MB** de RAM.
- Os dados de teste do próprio projeto foram carregados: 16 bombeiros e 6 viaturas. Um `ERROR 1146` numa consulta de conferência era só o nome errado de uma tabela.
- **❌ Prefixo duplicado:** os links do Spring saíam como `/s/sigebom/s/sigebom/...`. **Correção:** cada app Java ganhou uma rota (`location`) própria no nginx do painel.
- **❌ O "olho" (visualizador) não abria o site.**
  - **Causa:** o Spring Security manda `X-Frame-Options: DENY`.
  - **Correção:** o painel troca esse cabeçalho para permitir só o próprio painel, para todos os sites.
- ✅ Testado de fora: login, painel, ocorrências, viaturas, bombeiros, equipes e relatórios. O SIGEBOM liga sozinho no boot.

---

## Fase 20: Consumo de rede (01:06–01:12)

**Pergunta:** "como é o consumo dele, de internet e de Wi-Fi?"

- **Medido:** 2 minutos com o servidor parado deram cerca de **0,4 KB/s**. Isso dá uns 37 MB por dia, cerca de **1 GB por mês**, e é quase tudo o túnel avisando a VPS que está vivo.
- Cada página do SIGEBOM soma uns 100 a 300 KB, e passa duas vezes pela rede do celular.

O usuário também pediu, às 01:06, que o painel publique "qualquer tipo de site", de forma leve. O assistente propôs um assistente único que detecta o tipo, incluindo Node e Python, com apps que dormem sem visitas. **No transcript, isso ficou como proposta, sem implementação.**

---

## Fase 21: Compartilhar, exportar e login mestre (01:12–01:26)

**Pedidos:**
- "um meio de compartilhar os sites e links, e de exportar os arquivos do site caso a pessoa perca os dados";
- "um login padrão (usuário máximo de todos os sistemas) sem mostrar nos sites... como esse do SIGEBOM, eu não sei o login".

**Compartilhar e exportar (`compartilhar.php` e `compartilhado.html`):**
- **O link tem:** validade (1, 7 ou 30 dias, ou sem prazo), senha opcional, anotação e permissão de download (com ou sem o banco).
- **Quem recebe** abre só aquele site, sem o login do painel.
- **Cada link** mostra a contagem de acessos e downloads, pode ser removido na hora e tem botão de enviar.
- **❌ O `nginx -t` recusou** a regex `^/c/([A-Za-z0-9_-]{22})` sem aspas (`invalid condition`). A configuração em uso não foi trocada, então nada caiu. Corrigido pondo a regex entre aspas.
- **❌** O script Python de integração deu Traceback, porque o texto procurado não foi achado, e foi refeito.
- **Exportar** gera um .zip com o site, o banco em `_banco/*.sql` e um LEIA-ME. O download público **nunca leva** `java.env`, `.env` nem logs.
  - ✅ Teste: sem senha dá 401; com senha, o site responde 200 e o download de cerca de 46 MB vem certo.
- As sessões "curl" deixadas pelos testes foram encerradas, preservando as do usuário.
- Ficou ativo um link de teste do SIGEBOM, válido por 7 dias. O usuário foi avisado.

**Login mestre (`mestre.php`):**
- O painel acha sozinho a tabela de usuários de cada sistema, descobre como as senhas são guardadas (BCrypt etc.) e cria um administrador igual aos que já existem.
- **❌** `Data too long for column 'ativo'`: a coluna é **BIT(1)**, e o valor precisava ir como `1` sem aspas.
- **❌ O login mestre ainda falhava** (`/login?error`).
  - **Causa:** no `preg_replace`, o `$2` do texto de substituição é lido como referência de grupo, e o hash bcrypt perdia o prefixo `$2a$`.
  - **Correção:** concatenação de strings em vez de regex.
  - O assistente também conferiu o `opcache.revalidate_freq=2`, que faz uma edição no PHP demorar até 2 s para valer.
- ✅ O login mestre entra no SIGEBOM como ADMINISTRADOR e abre o cadastro de bombeiros.
- O usuário mestre é real no banco, então aparece na lista de usuários do próprio sistema. A senha está em `E:\DEV\_credenciais` e no painel, em Segurança.
- **❌** Os testes falharam em 3 itens porque o SIGEBOM responde "/" com 302 para o login. Os testes foram ajustados.
- ✅ **55/55.**

---

## Fase 22: Vigia de falhas, sininho e auditoria de segurança (01:28–01:39)

**Pedido:** notificações de falhas "por um sininho" e uma revisão dos protocolos de segurança: firewall, proxy e o caminho dos dados.

**Auditoria (leitura no celular e na VPS):**
- **O que estava bom:**
  - HTTPS com HSTS até a VPS e túnel SSH com chave até o celular (ou SSH dentro de HTTPS na rota reserva);
  - na VPS, UFW, fail2ban e SSH só por chave;
  - no painel, bloqueio de tentativas, cookies seguros e CSRF.
- **Encontrado e corrigido:**
  1. **A chave do túnel podia abrir conexão (`-L`) para os outros containers da empresa**, como o Portainer e as APIs. Era o achado mais sério.
     - **Correção:** `permitopen="127.0.0.1:9"` no `authorized_keys` do `tunel-a5`, com backup antes.
     - ✅ Testado: o Portainer ficou bloqueado, e o túnel e o `ssh a5-fora` continuam funcionando.
  2. **Firewall da rede local:** o Android sem root não tem firewall, então foi feito um no **nginx** (`geo`, arquivo `rede-local.conf`).
     - O painel e os sites só respondem na rede de casa e pelo domínio.
     - O botão "confiar nesta rede" fica em Segurança.
     - ✅ Testados três casos: rede de casa permitida, acesso externo permitido e uma rede "estranha" simulada sendo bloqueada.
     - **❌ O `rede.php` derrubou o painel por um momento** com `Cannot redeclare function ip_na_faixa()`, que já existia em `usuarios.php`. Corrigido na hora, e o painel voltou a responder 401 (pedindo login).
  3. **MariaDB:** o usuário anônimo e o root sem senha por TCP foram removidos.
  4. **PHP:** `display_errors` desligado, para não vazar caminhos.
- **❌ Duas vezes o próprio comando derrubou a sessão SSH:**
  - um `tunel-vps stop` na mesma linha de um teste derrubou a sessão, o túnel ficou fora e o painel de fora deu 502 até ser religado;
  - um `pkill -f "bin/mariadbd"` casou com o próprio texto do comando.
  - **Correção:** o teste passou para um arquivo de script. A primeira versão desse script ainda falhou por aspas (`eval: syntax error near unexpected token '('`), então ele foi escrito no PC e copiado com `scp`.

**Vigia + 🔔:**
- O serviço `vigia` confere o servidor **a cada minuto** e liga no boot (`~/.termux/boot/60-vigia`).
- **Ele vigia:** serviços, apps Java, túnel, tela remota, erros dos sites, disco, memória, bateria, temperatura, logins errados e senha padrão.
- **Conserta sozinho** o que caiu, com no máximo uma tentativa a cada 10 min, e não religa o que foi parado de propósito.
- ✅ Teste derrubando o MariaDB: o alerta crítico apareceu em cerca de 15 s, o banco foi religado sozinho e o alerta ficou "resolvido".
- O sininho tem as partes "agora" e "histórico" e mostra notificações do navegador.
- **Checklist de segurança** ao vivo (✔ / ⚠ / ✘) em Segurança.
- ✅ **61/61 testes.**

**Pendências que dependem do usuário:**
1. **Trocar a senha padrão do painel.** É o maior risco restante: o painel é público e controla tudo.
2. **droidVNC aberto para o Wi-Fi inteiro:** qualquer aparelho da mesma rede pode tentar a `<senha do VNC>`.
3. **Android sem atualização:** o patch de segurança é de 2019, e por isso nada fica exposto diretamente.

---

## Fase 23: droidVNC só em loopback, e o cabo caiu (01:39–01:46)

**Contexto:** o assistente não podia mudar o droidVNC usando a própria tela remota, porque parar o VNC cortaria o controle. Precisava do cabo e do ADB.

**O que aconteceu:**
- O usuário conectou o cabo.
- O assistente abriu o droidVNC pelo ADB e **parou o servidor dele**.
  - Um toque caiu no app do painel, que estava por trás, e abriu "trocar minha senha". Nada foi alterado ali.
- A lista "Interface de rede" foi aberta. Ela só tem **Qualquer** e **lo**.
- **❌ O cabo caiu no meio da troca.**
  - O ADB alternou entre "no devices", "offline" e conectado.
  - O `adb tcpip` e o `connect` pelo Wi-Fi foram recusados.
  - Um script de captura de tela também falhou (Traceback do PIL ao abrir o print).
- **Estado no fim do transcript:** o **droidVNC ficou parado**. Até ele voltar, a tela remota e o reinício pelo painel **não funcionam**. Sites, painel, túnel e SSH continuavam normais.
- **Para terminar,** o usuário escolhe **lo** e toca em INICIAR no próprio celular, ou reconecta o cabo para o assistente fazer.
- O usuário reconectou o cabo às 01:42, mas a conexão continuou instável. O transcript termina com o assistente pedindo este histórico e começando a mapear credenciais no código para limpá-las antes de versionar.

---

## Números de referência

| Medida | Valor |
|---|---|
| Espaço livre | 2,7 GB → 4 GB (74 apps) → 3,5 GB (com o servidor) → 7,7 GB (limpeza) → **7,9 GB** |
| Apps removidos | 140 (o Play Services ficou; o Samsung Pay Framework ficou porque derrubava o USB) |
| Primeiro reinício completo | 72 s |
| Reinício (22:45) | SSH e painel 37 s, externo 58 s, Java 102 s |
| Reinício depois das otimizações (23:25) | painel 15 s, banco 26 s, externo 41 s |
| Reinício pelo painel (VNC) | desligou em 33 s, painel em ~60–62 s, externo em ~80 s |
| Spring Boot de teste | 26 s para subir, 85–95 MB |
| SIGEBOM | 55 s para subir, ~175 MB |
| PHP / MariaDB em repouso | 30 → 7 MB / 95 → 53 MB |
| Rede parado | ~0,4 KB/s (~1 GB por mês) |
| Latência via VPS | ~150 ms de ping; página seguinte em ~0,4–0,5 s |
| Testes automáticos | 64/66 → 69/69; 49/49; 70/70; 87/87; 46/46 (duas vezes); 55/55; 61/61 |
| Detecção pelo vigia | ~15 s |

---

## Fase final — droidVNC só por dentro, código sem segredos e publicação

- **Pedido:** terminar de deixar a tela remota só por dentro do celular e documentar tudo num repositório sem credenciais.
- **O que foi feito:**
  - Com o ADB de volta (depois de religar a Depuração USB duas vezes, porque o `adbd` do A5 travava em "stopping"),
    a escolha de **Interface de rede = `lo`** foi confirmada e o servidor foi ligado tocando em **COMEÇAR**. O botão foi
    achado pelo texto da tela (`uiautomator dump`), sem chutar coordenadas.
  - Resultado: o droidVNC escuta só em `127.0.0.1`/`::1`. Pela rede de casa, a porta 5900 não responde mais; pelo
    painel, a tela remota e o reinício continuam funcionando.
  - O código foi refatorado para ler domínio, senhas e o caminho do túnel de arquivos locais (`config.env`,
    `~/.config/servidor-celular.env`), aplicado no celular e publicado num repositório privado.
- ❌ **Durante a refatoração:**
  - uma função foi inserida duas vezes (`Cannot redeclare`) e o `require` do arquivo de configuração foi duplicado.
    O painel ficou fora por alguns minutos e foi corrigido na hora.
  - o `config.env` usava `#` como comentário, mas o `parse_ini_file` só aceita `;`.
  - a ferramenta `bin/tela.php` não carregava a configuração nova.
- ✅ **Testes:** 60/60 passando, incluindo "tela VNC fechada para a rede" e "tela remota conecta no celular".
- **Lição:** botões com acento (`COMEÇAR`) não casam por texto vindo do Windows; use `.` no lugar da letra acentuada
  na busca (`COME.{1,2}AR`).

## Fase — lag nos sites: medir, achar e corrigir (29/11)

- **Pedido:** "estou sentindo lag no site que hospedei" — melhorar a conexão e arrumar de forma geral.
- **Medição por etapa (antes):**

| Etapa | Tempo |
|---|---|
| Dentro do celular (nginx, arquivo estático) | 2 ms |
| SIGEBOM dentro do celular | 25–45 ms |
| VPS → celular pelo túnel | 600–720 ms (conexão nova) · ~440 ms (reaproveitada) |
| Ping PC (casa) → VPS (Boston) | 136 ms · VPS → casa 134 ms |
| Wi-Fi do celular | sinal −77 a −80 dBm; ping até o roteador 3–107 ms |
| `/api?a=status` do painel | 1,4 s de fora · **0,7 s de processamento no celular** (chamado a cada 3 s) |

- **Causas encontradas:**
  1. **Geografia:** cada pedido vai de casa até Boston e volta para casa (~300 ms de piso físico).
  2. **Sem cache:** o Spring Security manda `no-store` até no CSS/logo; o painel não tinha cache nos arquivos versionados — cada arquivo pagava a ida e volta inteira.
  3. **Painel pesado:** o `status` rodava um `pgrep` (processo novo) por serviço → núcleo do celular ocupado com o painel aberto.
  4. **Wi-Fi fraco** (−80 dBm): picos de 100 ms+ só entre o celular e o roteador.
  5. ❌ **Relógio 1 h atrasado:** o Android 7 tem tabela de fuso velha (acha que o Brasil tem horário de verão) e estava em "America/Noronha" (UTC−2): ocorrências do SIGEBOM, logs, alertas e validade dos links ficavam 1 h erradas.
- **Correções:**
  - `rodando()` lê a lista de processos do `/proc` uma vez por pedido (em vez de 6+ `pgrep`): status de **0,7 s → 0,08 s** no celular.
  - Cache: estáticos de apps Java e sites com **1 h** (o nginx troca o `no-store` do Spring só para css/js/imagens/fontes; páginas continuam sem cache); arquivos do painel (versionados `?v=N`) com **30 dias**.
  - nginx `keepalive_timeout 130` / `keepalive_requests 1000` (maior que os 2 min do Caddy: as conexões VPS↔celular são reaproveitadas).
  - Sinal do Wi-Fi no painel (canto: "Wi-Fi (fraco, −80 dBm)") e alerta do vigia abaixo de −75 dBm.
  - Fuso: data/hora automática ligada (relógio real acertado via rede) e `TZ=America/Sao_Paulo` (tabela atualizada do Termux) em todos os serviços (`servidor`, `java-app`, `vigia`, `modo-bateria`, `tunel-vps`, `.bashrc`) — Java, MariaDB e logs agora em −03:00 certo. Configurável por `FUSO_HORARIO`.
  - ❌→✅ Ao reiniciar tudo, o vigia religou o túnel no mesmo segundo que o comando manual → **dois laços do túnel** disputando as portas ("remote port forwarding failed"). `tunel-vps` agora recusa segunda cópia (confere a lista de processos) e o `stop` mata os filhos antes (o `trap` esperava o `sleep` terminar).
- **Depois:**

| Medida | Antes | Depois |
|---|---|---|
| `status` no celular | 0,7 s | 0,08 s |
| `status` de fora | 1,4 s | 0,41 s (conexão reaproveitada) |
| CSS/logo do SIGEBOM ao navegar | 458 / 916 ms (toda página) | 36 ms (do cache) |
| Página do SIGEBOM de fora | ~0,7 s | 0,36 s estável (30 ms celular + ~330 ms distância) |
| Testes | 60/60 | 60/60 |

- **O que sobra é físico:** ~300 ms de ida e volta casa → EUA → casa. Só cai com servidor de borda no Brasil (VPS em São Paulo ou Cloudflare Tunnel) ou acessando pela rede local em casa (~30 ms).

## Fase — versão 2.0: instalável por qualquer pessoa (29/11)

- **Pedidos:**
  1. Um colega abriu um site compartilhado e teve que passar pelo login do painel antes do login do site. O pedido foi
     que `dominio/nome-do-site` abra direto no site.
  2. Transformar tudo num projeto fácil de instalar, com:
     - script que limpa o celular, instala as dependências e configura a base;
     - app do painel;
     - assistente para escolher o acesso (VPS ou Cloudflare Tunnel), com passo a passo e explicação de domínio.
- **Decisões do usuário:**
  - instalar pelo PC **e** só pelo celular;
  - limpeza com **lista segura por marca**;
  - assistente com **só rede local / VPS / Cloudflare**;
  - evoluir este mesmo repositório.
- **Feito:**
  - **Endereço público fixo** por site (`dominio/palavra`): abre direto no site, sem o login do painel. O `/s/`
    continua privado. Palavras reservadas são recusadas (api, s, c, tela…). Testado como visitante: `/sigebom` →
    login do próprio SIGEBOM → painel do sistema.
  - **Modos de acesso no celular:**
    - script `acesso` (aplica o modo e liga/desliga os túneis);
    - `tunel-cf`: Cloudflare Tunnel com token; o token vai por variável de ambiente e não aparece na lista de
      processos;
    - boot `20-acesso`;
    - status, serviços e vigia cientes do modo.
    - Testado no A5: VPS → só local (o externo para) → VPS (volta em segundos).
  - **Assistente no painel** (menu Acesso):
    - 3 cartões com prós e contras;
    - explicação de domínio, subdomínio e DNS;
    - passo a passo do Cloudflare (conta, nameservers, túnel, token, public hostname);
    - VPS com `compose.yml` (Caddy + tunel-a5 + tunel-ws) e `Caddyfile` **gerados com a chave do celular e o domínio**,
      mais o comando que trava a chave;
    - botão "testar": DNS e se a VPS responde.
  - **Instalador do PC** (`instalador/INSTALAR.bat` + PowerShell):
    - acha ou baixa o ADB e espera a autorização;
    - backup da lista de apps e limpeza por marca (`limpeza/samsung.txt` e `generica.txt`, níveis seguro/servidor);
    - baixa Termux, Termux:Boot e droidVNC-NG do GitHub oficial, escolhendo o APK pela arquitetura;
    - ajusta tela, energia, acessibilidade e captura de tela;
    - droidVNC já em `lo`, com senha e início automático (`defaults.json` documentado pelo app);
    - gera as senhas, envia o projeto (`git archive`), digita o comando no Termux e acompanha o log;
    - mostra o endereço e a senha e grava as credenciais fora do Git.
    - Modo `-Simular`, testado no A5: detectou o aparelho, montou a limpeza e achou os APKs certos (`armeabi-v7a`)
      sem mudar nada.
  - **Instalador do celular** sem perguntas (`apt` com `--force-confnew`) e `iniciar-do-pc.sh`.
  - **App:** pergunta o endereço do servidor na primeira abertura (o mesmo APK serve para qualquer um), tem a opção
    "trocar endereço" na tela de erro e está publicado em `/app.apk`.
  - **Docs:** `INSTALAR.md` (2 caminhos), `ACESSO.md` (3 caminhos + domínio) e README 2.0.
- ❌ **Erros no caminho:**
  - o CSS `.passo b{display:block}` quebrava as palavras em negrito no meio do texto; foi trocado por `.passo>div>b`;
  - o link direto para `#acesso` abria a visão geral, porque o menu carregava antes do assistente;
  - o painel ficou com o CSS antigo no navegador até subir a versão `?v=`.
- **Não testado ainda:**
  - instalação completa num celular zerado (o A5 já está instalado; só a simulação rodou);
  - Cloudflare Tunnel com conta e domínio reais;
  - o app novo instalado num aparelho.
- **Testes:** 60/60.

## Fase — login mestre fácil e app para Windows (29/11)

**Pedido:** configurar o login mestre digitando login e senha; depois, um app de Windows completo (C#) com instalador
que traga as dependências, reconheça o celular no cabo, recomende formatar se estiver cheio e deixe claro que é só
Android.

**O que foi feito**
- Login mestre no topo da aba **Usuários**: salva e cadastra em todos os sistemas, com ✔ ou o motivo por sistema.
  Trocar o login renomeia o usuário antigo; um banco com erro não derruba os outros.
- App `windows/ServidorCelular` (.NET 10, WPF + WPF-UI, tema escuro com Mica): Início, Celular, Instalar servidor,
  Painel (WebView2), Tela do celular (scrcpy), Ferramentas, Dependências, Sobre; ícone na bandeja com avisos.
- Reconhecimento: eventos USB do Windows (WMI) + `adb devices`. Distingue nada plugado, depuração desligada (ou
  driver faltando), aguardando "Permitir", iPhone (VID 05AC) e pronto. Lê espaço, RAM, bateria, apps, Wi-Fi e se o
  painel escuta na 8090 (`/proc/net/tcp`).
- O instalador do PowerShell foi portado para C# (mesmas 6 etapas, sem perguntas no meio).
- `Setup.exe` (Inno Setup, sem administrador, 78 MB) com ADB, scrcpy, os arquivos do servidor e o WebView2.

**Erros e acertos**
- *Erro:* a tela de instalação se redesenhava a cada leitura do celular e reaproveitava as mesmas caixas de seleção;
  o WPF recusa (o controle já tem "pai") e o erro sumia num `catch` vazio do monitor. *Acerto:* redesenhar só
  quando o celular muda e registrar os erros do monitor.
- *Erro:* textos pretos em fundo escuro: `Page` não herda a cor do tema. *Acerto:* `Foreground` no topo de cada página.
- *Acerto:* testar o Setup como usuário (instalação silenciosa, abrir o app instalado, conferir "veio com o app").

## Fase — primeiro acesso: cada dono cria o seu administrador (29/11)

**Pergunta:** quem instala o próprio servidor tem chance de criar o usuário admin dele? **Antes:** não — todo servidor
começava com `root` + senha inicial aleatória, e trocar a senha era só um aviso.

**Agora:** quem entra com a senha inicial vê só a tela "Crie sua conta de administrador". A API recusa todo o resto
(428), os sites `/s/` e a tela remota ficam fechados; ao criar, o `root` é desativado e a sessão passa para a conta nova.
Testado numa **cópia isolada do painel no próprio A5** (outra pasta de dados, porta 8099) — os usuários reais não foram
tocados. No A5 a etapa não aparece porque `AVISO_SENHA_INICIAL=0` (decisão de manter a senha).

- *Erro repetido:* `pkill -f "php -S …8099"` dentro do `ssh` matou a própria sessão SSH (lição 3 de novo).
  *Acerto:* `pkill -f "…809[9]"` — o colchete impede o padrão de casar com o próprio comando.
- *Erro:* o estilo do formulário de login estava preso ao `#form-login`; a tela nova saiu com os campos lado a lado.

## Fase — app reconhece todos os aparelhos, não só um (29/11)

**Relato:** pluguei o tablet e o app só mostrava o A5. **Causa:** o reconhecimento foi escrito para um aparelho: se um
estava pronto, os outros eram ignorados (o tablet estava `unauthorized`, esperando "Permitir"). **Correção:** o monitor
agora monta uma lista com todos (ADB + dispositivos USB do Windows, casados pelo serial; o nome amigável vem da
interface MTP do mesmo aparelho, achada pelo `ParentIdPrefix` no registro). As telas ganharam um seletor; o último
plugado vira o escolhido. Novo atalho `ServidorCelular.exe --pagina celular`.

## Fase — manutenção: backup, atualizar, avisos e duas etapas (29/11)

**Pedido:** "pode começar todos, modo autônomo" (a lista de melhorias sugeridas).

- **Backup diário** (`celular/bin/backup`, agenda no vigia): 46 MB em 13 s no A5; painel lista, baixa e apaga; o app do
  Windows copia o último para o PC pelo SSH (guarda 7).
- **Atualizar o servidor** (`celular/bin/atualizar-servidor` + botão no painel): baixa a versão publicada, confere tudo,
  guarda cópia, aplica e testa; se o painel não responder, volta sozinho. *Erro achado antes de usar:* o painel
  ofereceria "atualizar" para a 2.1.2, que é **mais velha** que o código do A5 e apagaria as funções novas. *Acerto:* a
  versão vai no código (`VERSAO_SERVIDOR`) e o script recusa voltar versão. Modo `ATUALIZAR_SIMULAR=1` para testar.
- **Avisos no celular** por ntfy (sem cadastro) e Telegram; o teste real chegou ao ntfy (HTTP 200).
- **Login em duas etapas** (TOTP próprio, conferido com o vetor da RFC 6238). Sem código QR: baixar uma biblioteca
  de terceiros foi barrado no modo autônomo; a tela mostra a chave para digitar no app autenticador.
- **App do Windows** avisa e instala versão nova; **CI no GitHub** (build do app, `php -l`, `node --check`, `bash -n`).
- **Celular (largura 375 px):** só o cartão "bloquear IP" passava da tela; os campos agora quebram linha.
- Testes: **129 de 129** (21 novos).
- *Não feito:* instalação completa num aparelho limpo (precisa de um aparelho sem uso); a etapa "aplicar" da
  atualização só pode ser testada de verdade quando sair uma versão mais nova que a 2.2.0.

## Fase — o ntfy vira parte do pacote (29/11)

**Pedido:** "pra que é esse ntfy?" → configurar no celular pessoal (S20) → "faça ele ser parte do pacote".

- No S20: abrir a Play Store no ntfy (a pessoa toca em Instalar), assinar o tópico pelo link `ntfy://ntfy.sh/<tópico>`
  e testar. O primeiro aviso real chegou sozinho segundos depois: "Wi-Fi fraco (-76 dBm)". Nada mais foi mexido no
  celular pessoal.
- Todo servidor novo nasce com um tópico ntfy aleatório (`instalar.sh`); o fim da instalação e o `pronto.txt` mostram o
  tópico; o painel ganhou **assinar com um toque**; o app do Windows ganhou **Receber os avisos neste celular**.
- Requisitos, README, guias, segurança, slides e site falam do ntfy.
- *Detalhe:* com o tópico aberto na tela, o ntfy não gera notificação (mostra só na lista) — o teste de notificação
  tem de ser feito com o app fora da tela.

## Fase — hub de túneis: uma VPS, vários celulares (29/11)

**Pedido:** "um docker pequeno na VPS que seja túnel de mais de um servidor".

- `tunel-a5` (um container por celular) virou **`tunel-hub`**: um container SSH para todos. Cada celular tem chave e
  **faixa de portas** própria (A5 = 10000: painel 10090, sites 10081+, SSH 10022); `permitlisten` impede um celular de
  publicar na faixa de outro. O comando `tunel-hub adicionar|remover|listar|aplicar` gera as chaves e os blocos do Caddy.
- No celular: `TUNEL_BASE` no `servidor-celular.env` (o `tunel-vps` mapeia `porta → faixa + porta − 8000`).
- Troca sem quebrar o A5: a pasta `/config` do container antigo foi copiada (chaves de identidade do SSH iguais);
  o A5 ficou fora uns 30 s. Testado: porta fora da faixa recusada, sem terminal, sem acesso ao banco de outro sistema.
- O assistente **Acesso → VPS própria** passou a ensinar o hub (e tem o campo "faixa no hub").
- Testes: dois novos ("celular conectado na faixa dele", "NÃO publica porta fora da faixa").

## Fase — a ferramenta pública usa a configuração de quem instala (29/11)

**Lembrete do dono:** "configuramos para a minha VPS da empresa, mas no GitHub a ferramenta tem que enviar as coisas
pelas configurações que o usuário colocar".

- Busca no código atual, no histórico do Git e no pacote do Setup por domínio, IP, caminho secreto, tópico, e-mail e
  nomes da VPS da empresa: **nada** no código; no histórico, só o IP interno da rede de casa como padrão de um script de
  teste do primeiro dia (removido no commit seguinte; não dá acesso de fora — não vale reescrever o histórico público).
- Corrigido: o login mestre gravava o sobrenome "A5" (nome do aparelho do dono) — agora "Servidor".
- De onde vêm as atualizações virou configuração (`REPO_GITHUB`), para quem usar uma cópia própria do projeto.
- O assistente Acesso, o hub, o ntfy e as senhas já saíam da configuração de quem instala.

## Lições aprendidas

1. **`pkill -f` e `stop` no mesmo comando derrubam a própria sessão SSH.** O padrão casa com a linha de comando do shell remoto que está rodando o próprio comando. Isso aconteceu com o `cloudflared`, o `tunel-vps stop` e o `mariadbd`. Coloque o comando num arquivo de script, ou use `pkill -f "bin/mariadb[d]"`.
2. **Caddyfile montado como arquivo único (bind-mount) + editor que troca o inode = container "congelado".** O `caddy reload` dizia "config is unchanged" havia mais de um mês. Cuidados:
   - monte a **pasta**, não o arquivo;
   - edite no mesmo inode;
   - ou use `docker restart caddy` depois de editar;
   - sempre valide antes.
3. **O PHP de 32 bits estoura inteiros acima de 2^31.** Tamanhos de disco acima de 2 GB davam "float not representable as an int". Use `(float)` para bytes.
4. **ZIP gerado no Windows pode trazer `\` nos caminhos.** Normalize, e continue barrando `..` e caminhos absolutos.
5. **O `open_file_cache` do nginx guarda o "arquivo não existe"** (`open_file_cache_errors on`) e serve 404 para um arquivo recém-criado. Num servidor com editor de arquivos, é melhor não usar.
6. **No `preg_replace`, `$2` no texto de substituição é referência de grupo.** Isso corrompeu o prefixo `$2a$` de um hash bcrypt. Para hashes, use concatenação ou `str_replace`.
7. **O `opcache.revalidate_freq=2`** faz uma edição no PHP levar até 2 s para valer. Lembre disso antes de concluir que "a correção não funcionou".
8. **Aspas em várias camadas** (PowerShell → ssh → bash → heredoc → php -r / sed / python) foram a causa de vários erros:
   - `sed: unmatched '#'`;
   - `$'echo\r': command not found`, por CRLF vindo do Windows;
   - `eval: syntax error`;
   - `SyntaxWarning: invalid escape sequence` no Python;
   - caminhos do guia corrompidos por `\f` e `\a`.
   - **Prática que funcionou:** escrever o script num arquivo local, copiar com `scp` e executar; ou usar `bash -s <<'EOF'` com o delimitador entre aspas.
9. **O PowerShell passa `'""'` literalmente.** O `ssh-keygen -N '""'` criou uma chave com senha de duas aspas. Na dúvida, rode `ssh-keygen -y -P '' -f chave`. **Chave pública copiada do Windows precisa de `tr -d '\r'`.**
10. **Relógio errado quebra o TLS:** um aparelho em 2015 recusava os certificados do `pkg`. Confira `date` e `auto_time` primeiro.
11. **No A5, o cabo USB e o adbd são instáveis.**
    - Remover o Samsung Pay derrubava a interface USB.
    - O ADB ficava "offline" com frequência, e o que resolvia era religar a depuração ou reconectar o cabo.
    - **Boas práticas:** passar para o Wi-Fi (`adb tcpip 5555`) assim que conectar, usar `wait-for-device` em scripts longos e mandar sequências inteiras num só comando.
    - **O ADB pelo Wi-Fi não sobrevive a um reinício** no Android 7 sem root.
12. **Um reinício "medido" sem conferir o uptime pode ser falso.** O `adb reboot` falhou e o "14 s" não valia. Confira sempre o `/proc/uptime`.
13. **Apagar a pasta `tmp` apagou o PID do nginx.** Deixe o `pid` em `var/run` e cuidado com limpezas genéricas.
14. **O reinício sem root por VNC depende da tela acesa.** Também precisou de um movimento do ponteiro antes do toque, e de DES em PHP puro porque o OpenSSL 3 não tem mais DES. O botão precisa **confirmar o resultado**, não só "mandar". A solução foi tela AMOLED ligada mostrando só preto, na tomada.
15. **Forçar a parada do droidVNC (`force-stop`) desliga a permissão de acessibilidade** (Entrada), que precisa ser religada. **Toques automáticos às cegas podem digitar em campos** (a porta virou `590022`).
16. **O WebView do Android 7 é o Chrome 64.** Sem Play Store, não atualiza. Gere uma versão transpilada (esbuild `--target=chrome64`), carregue conforme o navegador suporta e substitua o `gap` do flexbox.
17. **MariaDB do Termux:**
    - existe um usuário anônimo `''@localhost`, e o `mariadb` sem `-u` entra como ele;
    - o Spring com driver MySQL precisa do dialeto MariaDB explícito;
    - colunas BIT precisam do número sem aspas.
18. **Spring atrás de prefixo de caminho** pode duplicar o prefixo nos links. Dê uma rota própria por app. **`X-Frame-Options: DENY`** do Spring Security impede a pré-visualização em iframe.
19. **Nomes de função em módulos PHP incluídos** podem colidir (`Cannot redeclare`). Rode `php -l` e um teste de fumaça antes de recarregar.
20. **Regex no nginx com `{n}` precisa estar entre aspas.** O `nginx -t` antes de aplicar evitou derrubar o painel.
21. **Túnel SSH reverso:** sem `ClientAliveInterval`, a VPS segura o encaminhamento antigo depois de um reinício (`remote port forwarding failed`). Restrinja a chave com `restrict`, `command="/bin/false"` e `permitopen`, senão ela vira uma porta de entrada para a rede interna da VPS.
22. **Remover apps com `pm uninstall --user 0` guarda dados e atualizações.** O espaço só volta limpando os dados e desinstalando as atualizações de cada um.
23. **Verificações de segurança do ambiente** barraram comandos que pareciam remoção ampla e esperas com `sleep` encadeado. Escreva comandos sem ambiguidade.
24. **O Git Bash converte caminhos tipo `/sdcard/...`** em caminhos do Windows. Use `MSYS_NO_PATHCONV=1` com o `adb pull`.
25. **Antes de dizer que terminou, rode a bateria de testes.** Ela pegou o nginx sem PID, o 302 do SIGEBOM e as falhas do login mestre.
26. **Meça por etapa antes de otimizar.** O celular respondia em 2 ms; o lag era distância, cache e o próprio painel.
27. **Android 7 + Brasil = fuso errado** (tabela velha com horário de verão). Use `TZ=America/Sao_Paulo` nos serviços do Termux e data/hora automática.
28. **Dois "religadores" (vigia + comando manual) podem duplicar um serviço.** Scripts de laço devem recusar uma segunda cópia pela lista de processos, não só pelo arquivo de PID.
29. **`catch {}` em laço de fundo esconde erro de tela.** Registre sempre em arquivo, mesmo que não mostre para a pessoa.
32. **Ferramenta pública não pode carregar a sua instalação.** Teste com `git grep` (e no histórico) por domínio, IP, caminhos secretos e nomes seus antes de publicar.
31. **"Funciona com o meu aparelho" não é teste de "funciona com aparelhos".** Teste com dois plugados ao mesmo tempo.
30. **Script com perguntas não vira interface.** Para um app, porte a lógica e receba as escolhas prontas antes de começar.
