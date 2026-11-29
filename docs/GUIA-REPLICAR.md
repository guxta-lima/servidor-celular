# Guia: transformar outro celular em servidor (do zero)

> **Desde a versão 2.0 isso é automático:** use o instalador ([INSTALAR.md](INSTALAR.md)) e o menu **Acesso** do painel
> ([ACESSO.md](ACESSO.md)). Este guia fica como referência do passo a passo manual, que é o que o instalador faz.

Este é o caminho completo, na ordem certa, já sem os tropeços do primeiro projeto (eles estão no
[HISTORICO.md](HISTORICO.md)). Tempo estimado: 2 a 3 horas na primeira vez.

**Você vai precisar de:**
- um celular Android 7 ou mais novo, de preferência com 2 GB de RAM ou mais;
- um cabo USB que transmita dados (não só carga);
- um PC com Windows/Linux;
- para acesso de fora: uma VPS com Docker e Caddy, e um domínio seu.

Convenções: comandos `adb …` rodam no **PC**; comandos sem prefixo rodam no **Termux** (pelo SSH ou no celular).

---

## Parte 1 — Preparar o celular

### 1.1 Escolher e resetar
- Faça backup, restaure de fábrica e conecte num Wi-Fi.
- **Ajuste data e hora** (automático). Com o relógio errado, nada baixa: TLS e `pkg` falham.
  No A5 ele voltou para 2015 e quebrou toda a instalação.
- Remova a conta Google só se não for usar a Play Store. Ela é útil para atualizar o WebView do sistema.

### 1.2 Modo desenvolvedor e ADB
1. Configurações → Sobre → Informações do software → toque 7 vezes em **Número de compilação**.
2. Opções do desenvolvedor → **Depuração USB** ligada.
3. No PC, baixe o [scrcpy](https://github.com/Genymobile/scrcpy) (já traz o `adb`).
4. Conecte o cabo, aceite "Permitir depuração" no celular e rode `adb devices`. O aparelho tem que aparecer como `device`.

> O cabo do A5 ficava `offline` com frequência. Se acontecer: `adb kill-server`, troque de porta USB ou desligue e
> ligue a Depuração USB. Para não depender do cabo, use `adb tcpip 5555` e `adb connect IP:5555`. Esse modo volta
> ao normal a cada reinício do celular.

### 1.3 Instalar os apps (sem Play Store)
Baixe do F-Droid ou do GitHub oficial (o Termux da Play Store está abandonado):
- **Termux**: <https://github.com/termux/termux-app/releases> (use o `universal.apk` se não souber a arquitetura);
- **Termux:Boot**: <https://github.com/termux/termux-boot/releases>;
- **droidVNC-NG**: <https://github.com/bk138/droidVNC-NG/releases> (tela remota sem root).

```bash
adb install termux-app_*.apk
adb install termux-boot_*.apk
adb install droidvnc-ng-*.apk
```
Abra o **Termux:Boot** uma vez. Sem isso, os scripts de boot não rodam.

### 1.4 Tirar o que não precisa (opcional, recomendado)
Libera RAM e armazenamento. Exemplo:
```bash
adb shell pm list packages > apps-originais.txt          # guarde esta lista!
adb shell pm uninstall -k --user 0 com.facebook.katana   # remove para o usuário (volta com: cmd package install-existing NOME)
```
**Cuidado:**
- não remova o launcher, o teclado, o `com.android.*` do sistema nem o Google Play Services (se for usar a Play Store);
- no Samsung, remover `com.samsung.android.spayfw` derrubou o USB;
- vá aos poucos, testando.

No A5 foram removidos 140 apps, e o espaço livre subiu de cerca de 3,5 GB para 7,7 GB.

### 1.5 Tela para servidor
O reinício remoto pelo painel precisa da tela acesa. Por isso o servidor fica com a tela **preta, mas ligada**:
```bash
adb shell settings put global stay_on_while_plugged_in 3   # nunca apaga na tomada (AC+USB)
adb shell settings put system screen_brightness_mode 0
adb shell settings put system screen_brightness 0
```
- Bloqueio de tela: **Nenhum**. Faça pela tela; o `lockscreen.disabled` não funcionou no A5.
- Na tela AMOLED, preto é pixel apagado, então gasta quase nada. O Termux fica na frente, 100% preto, com o
  `termux.properties` e o trecho do `.bashrc` que o instalador coloca.

---

## Parte 2 — Instalar o servidor

### 2.1 SSH primeiro (para trabalhar pelo PC)
No Termux, pela tela do celular ou por `scrcpy`:
```bash
pkg update -y && pkg install -y openssh
passwd                       # senha temporária, só até colar a chave
sshd                         # porta 8022
```
No PC, gere uma chave **sem senha**. No PowerShell, `-N '""'` cria uma senha de duas aspas por engano; use o Git Bash:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_celular -N ""
ssh-copy-id -i ~/.ssh/id_ed25519_celular -p 8022 USUARIO@IP-DO-CELULAR     # USUARIO: rode "whoami" no Termux
```
Atalho no `~/.ssh/config` do PC:
```
Host celular
    HostName IP-DO-CELULAR
    Port 8022
    User USUARIO-DO-TERMUX
    IdentityFile ~/.ssh/id_ed25519_celular
    IdentitiesOnly yes
```

### 2.2 Rodar o instalador
```bash
ssh celular
pkg install -y git
git clone https://github.com/<voce>/servidor-celular && cd servidor-celular
bash celular/instalar.sh
```
O instalador:
- instala nginx, PHP-FPM, MariaDB, Java 21, Node, git, autossh e websocat;
- copia os scripts e os arquivos de boot;
- configura nginx, PHP e MariaDB para pouca memória;
- cria o usuário do banco do painel (`~/db.env`);
- deixa o SSH só com chave;
- instala o painel e gera a chave do túnel.

Pode rodar de novo para atualizar.

### 2.3 Configurar (valores que NÃO vão para o Git)
```bash
nano ~/painel/config.env                 # DOMINIO, VNC_SENHA, SENHA_INICIAL, REDE_CASA
nano ~/.config/servidor-celular.env      # VPS_HOST, TUNEL_WS_URL
servidor restart
```
Teste em casa: `http://IP-DO-CELULAR:8090`, usuário `root` e a senha inicial. **No primeiro acesso o painel pede para criar a sua conta de administrador** (o `root` é desativado). Para trocar a senha depois: Segurança →
trocar minha senha.

### 2.4 Tela remota (droidVNC-NG)
No app droidVNC-NG:
1. **Interface de rede: `lo`**. Assim ele só aceita conexão de dentro do celular; o painel usa por dentro. Esse campo
   só fica editável com o servidor do VNC **parado**.
2. **Senha**: a mesma do `VNC_SENHA`.
3. **Iniciar no arranque**: ligado.
4. Dê as permissões: Acessibilidade e Captura de tela. Para a captura não pedir confirmação a cada boot:
   ```bash
   adb shell appops set net.christianbeier.droidvnc_ng PROJECT_MEDIA allow
   ```
5. Toque em **Iniciar**.

No painel, abra Aparelho → abrir tela remota. Depois, em Segurança → proteções, o item "Tela remota na rede" tem que
ficar ✔.

---

## Parte 3 — Acesso de qualquer lugar (VPS)

Detalhes e cuidados em [VPS.md](VPS.md). O resumo:

1. **DNS**: crie um registro `A` do seu subdomínio (ex.: `painel.seudominio.com.br`) para o IP da VPS.
2. **Túnel**: suba o hub (`vps/tunel-hub`, ver VPS.md) e cadastre o celular com
   `tunel-hub adicionar NOME DOMINIO "$(cat ~/.ssh/tunel_vps.pub)"` — a chave fica travada na faixa de portas dele.
   No celular, ponha a faixa mostrada em `TUNEL_BASE` (`~/.config/servidor-celular.env`).
3. **Rota reserva**: em `vps/tunel-ws`, rode `docker compose up -d --build`.
4. **Caddy**: acrescente o trecho do `vps/Caddyfile.exemplo`, com o seu domínio e um caminho `_tunel-…` aleatório.
   Use o mesmo caminho no `TUNEL_WS_URL` do celular.
5. No celular: `tunel-vps start && tunel-vps status`. O status deve mostrar `modo=direto` (ou `reserva`).
6. Abra `https://seu-dominio`.

SSH pelo PC de qualquer rede, passando pela VPS. No `~/.ssh/config`:
```
Host celular-fora
    HostName celular
    Port 8022
    User USUARIO-DO-TERMUX
    ProxyCommand ssh SUA-VPS docker exec -i tunel-hub nc 127.0.0.1 10022
    IdentityFile ~/.ssh/id_ed25519_celular
    HostKeyAlias [IP-DO-CELULAR]:8022
```

---

## Parte 4 — Usar

| Tarefa | Como |
|---|---|
| Criar site | Painel → Acoplar → estático / PHP / Spring Boot |
| Publicar | Painel → Sites → gerenciar → publicar (upload, GitHub, link, webhook) ou `git push` para `celular:~/repos/NOME.git` |
| Site Java | Gere o `.jar` no PC (`mvnw package`; Java 17 serve) e envie pelo painel. Para MySQL/MariaDB, passe `-Dspring.jpa.database-platform=org.hibernate.dialect.MariaDBDialect` no `java.env` |
| Mostrar para alguém | gerenciar → compartilhar → criar link (validade/senha/download) |
| Entrar nos sistemas | Segurança → login mestre → aplicar em todos |
| Ver problemas | 🔔 no topo do painel |
| Backup de um site | gerenciar → compartilhar → baixar .zip com banco |

---

## Parte 5 — App Android do painel (opcional)

No PC, sem Android Studio:
1. Baixe para `ferramentas/android-sdk`, a partir do repositório da Google:
   - o `build-tools` (`build-tools_rXX_windows.zip`);
   - o `platform-35_r02.zip`.
2. Instale um JDK 17 ou mais novo.
3. Crie a chave de assinatura **fora do repositório** e guarde-a: sem ela não dá para atualizar o app.
   ```bash
   keytool -genkeypair -keystore /fora/do/repo/painel.jks -alias painel -keyalg RSA -keysize 3072 -validity 10000
   ```
4. Compile:
   ```bash
   cd app-android
   KEYSTORE=/fora/do/repo/painel.jks URL_EXTERNA=https://seu-dominio NOME_APP="Meu Servidor" ./compilar.sh
   ```
5. Instale com `adb install saida/painel-servidor.apk`, ou deixe o arquivo em `~/painel/public/` para baixar pelo
   navegador.

Para navegador antigo (WebView do Android 7 = Chrome 64), o painel já traz uma cópia "legado". Depois de editar
`app.js`, `extras*.js` ou `app.css`, rode `painel/bin/gerar-legado.sh` no PC. Ele precisa do `esbuild`:
`npm install esbuild`.

---

## Parte 6 — Conferir

No PC: copie `testes/.env.exemplo` para `testes/.env`, preencha e rode `bash testes/testar-servidor.sh`. O projeto
original fechou com **61/61** (ou mais) testes passando.

Faça também uma checagem manual:
- reinicie o celular pelo painel; ele volta em cerca de 60 s;
- tire da tomada e veja o aviso 🔋;
- troque de Wi-Fi: o painel continua pelo domínio e some do IP local;
- derrube um serviço (ex.: o MariaDB). O 🔔 avisa e religa sozinho.
