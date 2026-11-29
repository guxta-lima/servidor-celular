# Instalar o servidor num celular

Dois caminhos. Os dois terminam com o painel no ar em `http://IP-DO-CELULAR:8090`. Depois, o acesso de fora é
configurado pelo próprio painel, no menu **Acesso** (ver [ACESSO.md](ACESSO.md)).

| | Pelo PC (recomendado) | Só pelo celular |
|---|---|---|
| Precisa de | PC Windows + cabo USB | só o celular |
| Limpa os apps inúteis | ✔ lista segura por marca (com backup) | — |
| Instala Termux, Termux:Boot e a tela remota | ✔ automático | você instala |
| Ajusta tela, energia e permissões | ✔ automático | você ajusta |
| Gera as senhas | ✔ automático | o painel gera no primeiro acesso |
| Tempo | ~20–40 min (quase tudo sozinho) | ~40–60 min |

**Requisitos do celular:** Android 7 ou mais novo, de preferência com 2 GB de RAM ou mais e 4 GB livres. Não precisa
de root. Ideal é usar um aparelho dedicado a ser servidor.

---

## Caminho 1 — pelo PC (Windows)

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
7. Abra o painel, **troque a senha** e vá em **Acesso** para escolher como acessar de fora.

**Opções:**
- `INSTALAR.bat -Simular` só mostra o que faria (detecta o aparelho, monta a lista de limpeza, confere os APKs).
  Não muda nada.
- `-Limpeza seguro|servidor|nenhuma` pula a pergunta da limpeza.
- `-SemApps` não instala os apps, para quando você já tem.

**Desfazer a limpeza:** a lista original fica em `instalador\dados\pacotes-original-*.txt` e a do que saiu em
`removidos-*.txt`. Para voltar um app: `adb shell cmd package install-existing NOME.DO.PACOTE`.

---

## Caminho 2 — só pelo celular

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
| App do painel | gere o APK (`app-android/compilar.sh`) ou baixe em `http://IP-DO-CELULAR:8090/app.apk`, se publicado. Na primeira abertura ele pergunta o endereço |
| Publicar sites | painel → Acoplar / Sites → publicar; endereço público fixo em Sites → gerenciar → compartilhar |
| Testes | no PC: `testes/.env` + `bash testes/testar-servidor.sh` |

O que foi feito no projeto original (e os erros pelo caminho) está no [HISTORICO.md](HISTORICO.md).
