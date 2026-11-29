# Instalar o servidor num celular

Três caminhos. Todos terminam com o painel no ar em `http://IP-DO-CELULAR:8090`. Depois, o acesso de fora é
configurado pelo próprio painel, no menu **Acesso** (ver [ACESSO.md](ACESSO.md)).

| | App para Windows (recomendado) | Script no PC | Só pelo celular |
|---|---|---|---|
| Precisa de | PC Windows 10/11 + cabo USB | PC Windows + cabo USB | só o celular |
| Interface | janelas, botões, progresso | terminal com perguntas | Termux |
| Instala o que falta no PC | ✔ (ADB, espelhador e WebView2 vêm junto) | baixa o ADB | — |
| Reconhece o celular, avisa espaço cheio e iPhone | ✔ | — | — |
| Limpa os apps inúteis | ✔ lista segura por marca (com backup) | ✔ | — |
| Instala Termux, Termux:Boot e a tela remota | ✔ automático | ✔ automático | você instala |
| Ajusta tela, energia e permissões | ✔ automático | ✔ automático | você ajusta |
| Depois de instalado | painel, espelhar a tela, avisos na bandeja | — | — |
| Tempo | ~20–40 min (quase tudo sozinho) | ~20–40 min | ~40–60 min |

**Requisitos do celular:** Android 7 ou mais novo, de preferência com 2 GB de RAM ou mais e 4 GB livres. Não precisa
de root. Ideal é usar um aparelho dedicado a ser servidor.

**No seu celular do dia a dia (opcional, recomendado):** o app **ntfy** ([Play Store](https://play.google.com/store/apps/details?id=io.heckel.ntfy), [F-Droid](https://f-droid.org/packages/io.heckel.ntfy/), [iPhone](https://apps.apple.com/app/ntfy/id1625396347)). É por ele que o servidor te avisa quando algo dá errado. Grátis e sem cadastro.

**Só Android.** iPhone e iPad (iOS) ainda não funcionam: o servidor roda dentro do Termux, que só existe no Android.

---

## Caminho 1 — app para Windows

<img src="img/app-celular.jpg" alt="App reconhecendo o celular" width="760">

1. Baixe o **`ServidorCelular-Setup-<versão>.exe`** em [Releases](https://github.com/guxta-lima/servidor-celular/releases/latest)
   e abra. Não precisa de administrador. Se o Windows mostrar "O Windows protegeu o computador", clique em
   **Mais informações → Executar assim mesmo** (o instalador não é assinado digitalmente).
2. Abra o app. Ele confere o PC e instala sozinho o que faltar (menu **Dependências**).
3. No celular, ligue a **Depuração USB** (o app mostra o passo a passo) e plugue o cabo. Toque em **Permitir**.
4. A tela **Celular** mostra o aparelho: espaço, memória, bateria e se já tem servidor.
   - **Armazenamento quase cheio** (menos de 2 GB livres ou mais de 85% usado): o app recomenda **formatar** o celular
     e explica como. Ele nunca formata sozinho.
   - **iPhone** plugado: o app avisa que ainda não é suportado.
   - **Samsung** que não aparece: falta o driver USB da Samsung (botão para baixar).
5. **Instalar servidor** → escolha a limpeza (com a lista para conferir) → **Começar instalação**. Cada etapa aparece
   com progresso; pode usar outras telas enquanto isso.
6. No fim aparecem o endereço do painel, a **senha inicial** e a senha da tela remota. Ficam guardados também em
   `%LOCALAPPDATA%\ServidorCelular\credenciais-MODELO.txt`. O servidor entra na sua lista (tela **Início**).
7. **Abrir o painel** (dentro do próprio app). Entre com `root` e a senha inicial: o painel pede para você **criar a sua
   conta de administrador** (seu nome e sua senha) e desativa o `root`. Depois, vá em **Acesso**.
8. **Avisos no seu celular:** plugue o **seu celular do dia a dia** no cabo, escolha-o na tela **Celular** e toque em
   **Receber os avisos do servidor neste celular**. O app abre a Play Store no ntfy (você toca em Instalar), assina o tópico
   do servidor e manda um teste. Ele não mexe em mais nada no seu celular.

Depois de instalado, o app continua útil: abre o painel de cada servidor, **espelha a tela** do celular (scrcpy, pelo
cabo ou Wi-Fi), abre o SSH, reinicia o celular, restaura os apps removidos e fica na bandeja avisando quando um
servidor cai e volta. Detalhes em [APP-WINDOWS.md](APP-WINDOWS.md).

**Gerar o instalador a partir do código:** `powershell -ExecutionPolicy Bypass -File windows\empacotar.ps1`
(precisa do .NET SDK 10, git e Inno Setup 6). Sai em `windows\saida\`.

---

## Caminho 2 — script no PC (Windows)

1. No celular, faça o seguinte:
   - Configurações → **Sobre o telefone** → Informações do software → toque 7 vezes em **Número de compilação**;
   - volte → **Opções do desenvolvedor** → ligue **Depuração USB**;
   - conecte num Wi-Fi.
2. No PC, baixe este projeto (GitHub → Code → Download ZIP) e descompacte.
3. Conecte o celular pelo cabo e dê dois cliques em **`instalador\INSTALAR.bat`**. No celular, toque em
   **Permitir** e marque "sempre".
4. Responda às perguntas:
   - **limpeza:** `seguro` remove só propaganda, telemetria e serviços de fundo. `servidor` também tira câmera,
     galeria e afins, e serve para aparelho dedicado. `nenhuma` não remove nada. Ele mostra a lista antes de remover.
   - **brilho mínimo:** recomendado.
   - **chave SSH:** recomendado, para entrar no celular pelo PC sem senha.
5. Espere. O instalador:
   - baixa e instala o **Termux**, o **Termux:Boot** e o **droidVNC-NG** (do GitHub oficial de cada um);
   - deixa a tela remota **só por dentro do celular**, com senha e início automático;
   - libera as permissões;
   - envia o projeto e roda a instalação dentro do Termux. Dá para acompanhar na tela do celular.
6. No fim, ele mostra o endereço do painel, a **senha inicial** e a senha da tela remota. Guarda tudo também em
   `instalador\dados\credenciais-MODELO.txt` (fora do Git, mova para um lugar seguro).
7. Abra o painel, entre com `root` e a senha inicial e **crie a sua conta de administrador** (o painel pede isso no
   primeiro acesso e desativa o `root`). Depois vá em **Acesso** para escolher como acessar de fora.

**Opções:**
- `INSTALAR.bat -Simular` só mostra o que faria (detecta o aparelho, monta a lista de limpeza, confere os APKs).
  Não muda nada.
- `-Limpeza seguro|servidor|nenhuma` pula a pergunta da limpeza.
- `-SemApps` não instala os apps, para quando você já tem.

**Desfazer a limpeza:** a lista original fica em `instalador\dados\pacotes-original-*.txt` e a do que saiu em
`removidos-*.txt`. Para voltar um app: `adb shell cmd package install-existing NOME.DO.PACOTE`.

---

## Caminho 3 — só pelo celular

1. Instale o **Termux** e o **Termux:Boot**, os dois do mesmo lugar: GitHub ou F-Droid. **Não use o Termux da Play
   Store**, que está abandonado.
   - <https://github.com/termux/termux-app/releases> (pegue o `universal.apk`)
   - <https://github.com/termux/termux-boot/releases>
2. Abra o Termux:Boot uma vez e feche.
3. No Termux:
   ```bash
   pkg install -y git
   git clone https://github.com/<voce>/servidor-celular
   bash servidor-celular/celular/instalar.sh
   ```
   Se o repositório for privado, baixe o ZIP pelo navegador do celular e rode:
   `termux-setup-storage && cd ~ && unzip ~/storage/downloads/servidor-celular-main.zip && bash servidor-celular-main/celular/instalar.sh`.
4. No fim, ele mostra o endereço do painel. A senha inicial fica em `~/painel/data/senha-inicial.txt`; para ver, rode
   `cat ~/painel/data/senha-inicial.txt` no Termux depois do primeiro acesso.
5. **Ajustes que o PC faria por você** (opcionais, mas recomendados):
   - Configurações → Bateria → tire o **Termux** e o **Termux:Boot** da otimização de bateria;
   - Opções do desenvolvedor → **Permanecer ativo** (tela não apaga carregando), para o reinício remoto pelo painel;
   - **Tela remota (opcional):** instale o droidVNC-NG (<https://github.com/bk138/droidVNC-NG/releases>). No app,
     defina a interface de rede **lo**, uma senha e "iniciar no arranque", e dê as permissões de acessibilidade e
     captura de tela. Coloque a mesma senha em `VNC_SENHA` no `~/painel/config.env`.

---

## Depois de instalar (qualquer caminho)

| O quê | Onde |
|---|---|
| Painel | `http://IP-DO-CELULAR:8090` (usuário `root`) |
| Acesso de fora | painel → **Acesso** ([ACESSO.md](ACESSO.md)) |
| App do painel | no painel, menu do usuário → **app para o celular** (baixa o `ServidorCelular-Painel.apk` da última versão no GitHub, ou o `app.apk` que você deixar no servidor). Na primeira abertura ele pergunta o endereço do painel e avisa no celular quando o servidor cai e quando volta |
| Publicar sites | painel → Acoplar / Sites → publicar; endereço público fixo em Sites → gerenciar → compartilhar |
| Avisos no seu celular | o servidor já vem com um tópico do **ntfy** (aparece no fim da instalação e em painel → Sistema → avisos). Instale o app ntfy e assine o tópico — no celular, o botão **assinar com um toque** faz isso. Telegram também dá |
| Backups | todo dia às 3h, em `~/backups` (painel → Sistema → backups); o app do Windows copia para o PC |
| Testes | no PC: `testes/.env` + `bash testes/testar-servidor.sh` |

O que foi feito no projeto original (e os erros pelo caminho) está no [HISTORICO.md](HISTORICO.md).
