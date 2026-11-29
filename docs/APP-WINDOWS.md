# App para Windows — "Servidor no celular"

Um programa de Windows que faz tudo o que antes pedia scripts: reconhece o celular no cabo, instala o servidor nele,
lista seus servidores, abre o painel, espelha a tela e avisa quando algo cai. **Feito para Android 7+. iPhone (iOS)
ainda não funciona** — o app reconhece um iPhone conectado e avisa.

## Por quê

O caminho antigo (`INSTALAR.bat` + PowerShell) funciona, mas é texto no terminal, com perguntas no meio. O objetivo é
que qualquer pessoa consiga: baixar um `Setup.exe`, clicar em avançar, plugar o celular e seguir o que a tela mostra.

- **Metas:** interface moderna, limpa e óbvia; instala sozinho o que falta no PC; reconhece o celular ao plugar;
  avisa quando o celular está cheio demais (e sugere formatar); deixa claro que é só Android.
- **Fora do escopo:** reescrever o painel (ele é web e aparece dentro do app); suporte a iOS; macOS/Linux.
- **Seria um fracasso se:** o app duplicasse o painel (toda melhoria feita duas vezes), apagasse dados sem a pessoa
  confirmar, ou exigisse instalar coisas à mão antes de abrir.

## Abordagens consideradas

| | Como | Troca |
|---|---|---|
| **WPF + WPF-UI (escolhida)** | .NET 10, visual Fluent do Windows 11 (Mica, menu lateral), um `.exe` autossuficiente | maduro, roda no Windows 10 e 11, empacota fácil |
| WinUI 3 | Windows App SDK | visual nativo do 11, mas empacotamento e distribuição mais chatos |
| Chamar o PowerShell atual | o app só mostra a saída do script | o script tem perguntas no meio (`Read-Host`); a interface ficaria presa ao texto |

## Telas

| Tela | O que faz |
|---|---|
| **Início** | seus servidores em cartões (online/offline, tempo de resposta), atalhos para painel e sites |
| **Celular** | todos os aparelhos plugados (escolha um) e os dados do escolhido: modelo, Android, armazenamento, RAM, bateria, se já tem o servidor. Avisa: depuração USB desligada, "toque em Permitir", iPhone não suportado, **armazenamento cheio → recomenda formatar** |
| **Instalar** | assistente em etapas: verificação → limpeza (seguro/servidor/nenhuma, com a lista) → apps → ajustes → instalação dentro do Termux (progresso ao vivo) → pronto (endereço e senha) |
| **Painel** | o painel web do servidor escolhido, dentro da janela (WebView2) |
| **Tela** | espelhar e controlar o celular pelo cabo ou Wi-Fi (scrcpy) |
| **Ferramentas** | SSH, reiniciar o celular, pasta de backups e logs |
| **Dependências** | o que o PC tem e o que falta (ADB, scrcpy, WebView2, cliente SSH, driver USB Samsung) com botão "instalar o que falta" |

Ícone na bandeja: continua vigiando os servidores e mostra notificação do Windows quando um cai e quando volta.

**Versão nova do app:** confere o GitHub ao abrir e a cada 6 h. Tendo versão nova, aparece um aviso no Início (e uma
notificação na bandeja, uma vez por versão) com **Atualizar agora**: baixa o Setup, instala por cima e reabre o app.
Também em Sobre → Procurar atualização e no menu da bandeja.

**Avisos no seu celular (ntfy):** com o **seu celular do dia a dia** no cabo (um aparelho que não é servidor), a tela
Celular mostra **Receber os avisos do servidor neste celular** (também em Ferramentas). O app pega o tópico do servidor
(pelo resultado da instalação ou pelo SSH), abre a Play Store no ntfy e espera você instalar, assina o tópico pelo link
`ntfy://ntfy.sh/<tópico>`, manda um teste e confere se a notificação chegou. No celular pessoal ele **não mexe em mais
nada**. O resultado da instalação também mostra o tópico com esse botão.

**Backup no PC:** o servidor faz backup todo dia; o app copia o último de cada servidor para
`%LOCALAPPDATA%\ServidorCelular\backups\<servidor>\` (guarda 7), ao abrir e a cada 6 h, pelo SSH. No cartão do servidor:
"último backup no PC", **Copiar backup agora** e, sem acesso SSH configurado, **Configurar acesso SSH** (apelido do
`.ssh\config`, ou IP + usuário com a chave `id_ed25519_celular`). Ferramentas → Backups no PC abre a pasta.

**Para testar o app sem mexer no instalado:** `SERVIDOR_CELULAR_TESTE=1` (roda ao lado do instalado e não executa o Setup
baixado) e, junto, `SERVIDOR_CELULAR_VERSAO=2.1.0` (finge ser uma versão velha para ver o aviso de atualização).

## Regras do reconhecimento

- **Vários aparelhos ao mesmo tempo:** o app lista todos os que estão no cabo (ou no ADB pelo Wi-Fi), cada um com a sua
  situação e o nome que o Windows mostra ("Galaxy A5 (2016)", "Tab A8 de …"). Clique num para escolher; o último plugado
  já vem escolhido. Celular, Instalar, Tela e Ferramentas trabalham sempre com o escolhido.
- Celular aparece pelo ADB (`adb devices -l`) e pelo Windows (eventos de dispositivo USB), para avisar também quando o
  cabo está plugado mas a depuração USB está desligada.
- Apple (VID `05AC`) → aviso "iPhone ainda não é suportado".
- Android < 7 → não dá (o Termux exige 7+).
- Armazenamento interno: livre < 2 GB **ou** uso > 85% → "cheio": recomenda formatar (restaurar de fábrica), explicando
  que apaga tudo e como fazer backup; alternativa: a limpeza de apps. Entre 2 e 4 GB livres → atenção.

## Instalação no PC

`Setup.exe` (Inno Setup) instala o app e já leva o ADB (platform-tools) e o scrcpy; baixa o WebView2 se faltar. O app,
ao abrir, confere tudo de novo e oferece instalar o que faltar (cliente OpenSSH, driver Samsung).

## Decisões do construtor

- O instalador do celular foi portado do PowerShell para C# (mesmas etapas, listas de limpeza e arquivos).
- Dados do app em `%LOCALAPPDATA%\ServidorCelular` (downloads, backups, logs, lista de servidores). Senhas geradas
  ficam só ali e no celular, nunca no repositório.
- O caminho antigo (`INSTALAR.bat`) continua funcionando.
