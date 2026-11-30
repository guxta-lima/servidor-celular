# Melhorias pendentes

Lista viva. Cada erro que aparece num aparelho vira um item aqui, e só sai quando a ferramenta resolve sozinha
(sem alguém mexer no aparelho com as mãos).

## Princípio

O A5 funciona porque foi configurado à mão, passo a passo. A ferramenta (app do Windows + instalador) tem de
fazer **tudo** o que foi feito à mão, em qualquer Android, principalmente nos novos (10 a 14), que bloqueiam mais coisas.

Meta: a ferramenta ser a mais completa, eficiente e funcional possível. Para cada erro da tabela abaixo, duas coisas:
1. **Prevenir:** instalações novas já saem sem esse problema (o instalador faz, confere e avisa).
2. **Consertar:** num aparelho que já está com o problema, o app do Windows (ou o painel) detecta e resolve com
   um clique, sem acesso manual ao aparelho. Um "diagnóstico do aparelho" que passa por toda a lista e conserta o que achar.

## Feito em 30/11/2026 (2.6.0)

- **Diagnóstico do aparelho** no app do Windows (cartão do servidor → Diagnóstico): confere e conserta tela remota, Termux:API, permissões, login travado, versão, DNS e HTTPS.
- Instalador põe também o **Termux:API**.
- **Ligar, desligar e reiniciar o servidor** sem desligar o celular: no painel (Servidor) e na notificação fixa do próprio aparelho.
- Notificações mais precisas (vigia e app Android) e `status` do painel mais leve.

## Lista original de 30/11/2026

### 1. Testes gerais em todos os aparelhos
- Rodar `testes/testar-servidor.sh --completo` no A5 e no tablet (Tab A8, Android 14).
- Passar por todas as telas do painel, do app do Windows e do app Android em cada aparelho.
- Cada falha vira um item na lista "Erros já vistos" abaixo, com a causa e o que a ferramenta deve fazer.

### 2. Instalação completa feita pela ferramenta (o que foi feito à mão no A5)
- **Tela remota:** instalar o droidVNC-NG pelo ADB e dar as permissões dele (acessibilidade, captura de tela,
  iniciar com o aparelho). Hoje o tablet dá *502 Bad Gateway* em "abrir tela remota" porque o app não existe lá.
- **Termux:API:** instalar sempre, da mesma fonte do Termux (GitHub). Sem ele, Android 10+ não informa bateria.
- **Termux:Boot**, trava de energia, otimização de bateria desligada, "manter tela" — conferir que tudo isso
  é feito e verificado pelo instalador, e não só no A5.
- No fim da instalação, uma lista de conferência que testa cada item e diz o que faltou.

### 3. Ligar, desligar e reiniciar o servidor pelo próprio aparelho
- No app Android (e no painel): botões para parar, ligar e reiniciar o servidor (nginx, PHP, banco, apps Java,
  túnel) sem desligar o celular.
- Mostrar o estado de cada parte e quanto tempo levou para voltar.

### 4. Notificações mais precisas
- Revisar os alertas do vigia e do app: menos alarme falso, mensagem dizendo a causa provável e o que fazer.
- Não avisar de bateria/CPU quando o Android não deixa ler (Android 10+ sem Termux:API).

### 5. Desempenho em geral
- Painel: tempo de resposta do `status` (é chamado a cada 3 s), tamanho dos arquivos JS/CSS, cache.
- Aparelho: uso de CPU e memória dos serviços em repouso; vigia e modo-bateria leves.
- App do Windows: tempo de abertura e de leitura dos cartões.

## Erros já vistos (causa → o que a ferramenta deve fazer)

| Erro | Causa | Situação |
|---|---|---|
| Instalação cortada deixava lixo e falhava de novo | estado da instalação anterior ficava no aparelho | resolvido: "Começar do zero" (2.5.3) |
| Script de instalação com erro de sintaxe no Android 14 | `sh` do Termux não é bash | resolvido (2.5.3) |
| IP e rede da casa errados no Android 14 | `ifconfig`/`ip` negados | resolvido: `ip-local` (2.5.3) |
| Senha inicial não valia depois de "Tentar de novo" | instalar de novo gerava outra senha | resolvido: `senha-inicial` (2.5.3) |
| "Muitas tentativas" travando o login | bloqueio por tentativas erradas | resolvido: "Novo login" destrava (2.5.4) |
| Painel do tablet "offline" | Android 14 esconde /proc e a bateria | resolvido (2.5.4) |
| Bateria sem leitura; modo-bateria achava 100% e fora da tomada | idem | resolvido: Termux:API (2.5.4); o instalador e o Diagnóstico instalam o app (2.6.0) |
| Tela remota 502 no tablet | droidVNC-NG não instalado | 2.6.0: o Diagnóstico do app do Windows instala e configura. **Falta rodar no tablet** (precisa do cabo e de autorizar o ADB na tela) |
| `tablet.lab.savix.ia.br` sem DNS | registro não salvo no Registro.br | resolvido em 30/11. O Diagnóstico confere DNS e HTTPS e explica o passo |
| HTTPS do tablet sem certificado mesmo com o DNS certo | a VPS tentou o certificado antes de o DNS existir e entrou em espera | resolvido em 30/11 com `caddy reload --force`. **Melhoria:** o `tunel-hub` forçar nova tentativa quando o DNS aparecer |
| Alarme falso de bateria em Android 10+ | vigia lia /sys direto (dava 0%) | resolvido (2.6.0): só alerta com leitura de verdade |
| Notificações de coisas que se resolvem sozinhas em segundos | vigia avisava na primeira conferida | resolvido (2.6.0): só avisa o que se confirma na conferida seguinte |
| App Android dizia "servidor fora do ar" quando o problema era a internet do próprio celular | não conferia a própria conexão | resolvido (app 2.6.0) |
| Termux:API instalado à mão ficou fora da economia de bateria (tablet) | instalação manual pulou o passo | resolvido em 30/11 pelo "Consertar o que faltar" do Diagnóstico (testado) |
| Diagnóstico não confere DNS/HTTPS dos servidores salvos pelo IP de casa | o app só olha o endereço salvo no cartão | resolvido (2.6.1): o Diagnóstico lê o `DOMINIO` do servidor pelo SSH e confere DNS e HTTPS |
| Diagnóstico leu uma vez "Termux:API não instalado" no A5 com ele instalado | não reproduziu em 3 conferidas seguidas | **observar**; o conserto só reinstala por cima (`install -r`), sem dano |
| Tela remota no painel do tablet mostrava o código da página | a cópia do noVNC (`~/painel/tela`) só tinha sido feita à mão no A5 | resolvido (2.6.2): o vigia faz a cópia sozinho quando falta |
| Senha da tela remota do painel não abria o droidVNC do tablet | sobra da instalação cortada (o droidVNC ficou com a senha antiga) | resolvido em 30/11; o Diagnóstico (2.6.2) confere a senha e o conserto ajusta |
| Conserto da tela remota parava no Android 14 | depois do `pm clear`, o droidVNC perde a permissão de notificação e fica pedindo na tela | resolvido (2.6.2): o conserto devolve a permissão |
| Aba Servidor no Android 14: núcleos em "…%", bateria com 0 V / 0 mA | dados escondidos pelo Android | resolvido (2.6.2): mostra "–" com explicação; saúde, tensão e corrente vêm do Termux:API |
| Aba Aparelho do tablet mostrava "Galaxy A5 2016 · Android 7.0" | o modelo estava escrito no código | resolvido (2.6.3): lê o aparelho de verdade |
| Tela remota "Falha ao conectar" fora de casa | o Android desligou o servidor do droidVNC (ficou só a acessibilidade) | resolvido (2.6.4): o servidor guarda a chave e o vigia religa sozinho em ~1 min (testado no tablet: parei a tela e ela voltou sozinha). O `am` precisa rodar no laço bash do vigia, não no PHP |
| Rede que bloqueia a porta 2222 | — | já funcionava: o túnel passa pela rota reserva (443), painel e tela inclusive |
| Tablet sumiu do túnel depois de abrir o ADB no Termux | "phantom process killer" do Android 12+ matou processos do Termux | 2.6.4: o instalador e o Diagnóstico desligam essa limpeza para o servidor. Aplicado no tablet em 30/11 (sem cabo) |
| Consertar aparelho longe do PC (sem cabo) | — | 2.6.5: botão "Conectar sem cabo" no Diagnóstico (Android 11+): o Termux do aparelho pareia com a depuração sem fio e o app confere e conserta como no cabo; desliga o ADB no fim. Testado no tablet |
| Atualização do app falhava (código 5) com um celular no cabo | o ADB que o app deixa rodando segura o adb.exe da pasta | 2.6.6: o instalador desliga os ADBs do próprio app (kill-server) antes de copiar |
| Tablet sem o app do painel | o instalador não instalava o app do painel (no A5 foi à mão) | 2.6.8: o instalador instala e o Diagnóstico confere/instala; no tablet instalado em 30/11 sem cabo |
| ADB "unauthorized" depois de reiniciar o servidor do ADB no PC | o aparelho pede autorização de novo na tela | aviso claro no app; sem como resolver sem tocar no aparelho |
| App Java em loop de reinício | banco e credenciais do PC | resolvido: banco automático + diagnóstico (2.5.2) |
