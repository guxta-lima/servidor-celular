# Envio inteligente de sites

Desenho do novo jeito de publicar um site pelo painel (versão 2.5). Substitui o antigo "enviar arquivos"
(um arquivo só, até 64 MB, e pasta inteira travada em 5 arquivos).

## O problema (como era)

- O PHP do celular aceitava no máximo **5 arquivos por envio** (`max_file_uploads = 5`). Uma pasta com 200
  arquivos chegava com 5 e o resto sumia sem aviso.
- Cada envio tinha **66 MB no total**.
- "Enviar arquivos" aceitava **um arquivo só** (.zip, .html, .php ou .jar).
- O `.jar` só entrava num site criado antes como "Java"; num site comum era recusado.
- Nada era detectado: na pasta de um projeto Spring o painel não achava o `.jar` dentro de `target/`, num React
  não usava a `dist/`.

## O que a pessoa faz agora

1. Abre **Publicar** (na página do site, em Sites ou em Acoplar).
2. Solta **o que tiver**: uma pasta inteira, vários arquivos, um `.zip`, um `.jar`/`.war`, um `.html` ou `.php`.
3. O painel mostra, antes de enviar, o que entendeu: *"Projeto Spring Boot — vou publicar `target/loja-1.0.jar`
   (48 MB). Ignorados: `src/`, `.git/`, 2.130 arquivos."*
4. Escolhe o destino: um site que já existe **ou** um site novo (nome), criado no mesmo passo e já do tipo certo.
5. Envia (barra de progresso real, pode ser de centenas de arquivos e de vários GB) e confirma **Publicar**.
6. Se precisar montar (código-fonte de React/Vue/Vite ou Spring com `mvnw`), o celular monta em segundo plano e
   mostra o registro ao vivo. Não deu certo: o site continua como estava.
7. Publicou errado: **Voltar à versão anterior** (um clique).

## Decisões (minhas, como combinado)

**Envio em partes.** Em vez de mandar tudo num pedido só, o navegador manda cada arquivo em pedaços de 8 MB
(3 arquivos ao mesmo tempo, cada pedaço tenta de novo até 3 vezes). Isso acaba com os limites de quantidade e de
tamanho, aguenta internet ruim (só o pedaço que falhou é reenviado) e passa pelo túnel/VPS sem mexer no nginx.
O limite passa a ser o espaço livre do celular (o painel deixa sempre 500 MB de folga). Mesmo assim o
`max_file_uploads` sobe de 5 para 200 (para o gerenciador de arquivos antigo e quem usar a API direto).

**Tudo chega numa área de espera** (`painel/data/envios/<id>/`), não no site. O site só muda quando a pessoa
confirma "Publicar" e a cópia termina. A área de espera some sozinha depois de 24 h.

**Duas análises.** O navegador faz uma análise rápida pelos nomes dos arquivos, para **não enviar o que não serve**
(`node_modules`, `.git`, `target/classes`…; de um projeto Java com `.jar` pronto, só o `.jar`). O servidor faz a
análise de verdade depois de receber (confere o `.jar` por dentro, acha a pasta certa) e é ela que vale.

**Como o tipo é decidido** (nesta ordem):

| O que tem no envio | Tipo | O que vai para o site |
|---|---|---|
| `.jar`/`.war` executável (com `Main-Class`), na raiz, em `target/` ou `build/libs/` | Java | o `.jar` (ignora `*-plain.jar`, `original-*`, `*-sources`, `*-javadoc`) |
| `pom.xml`/`build.gradle` sem `.jar` pronto | Java, **precisa montar** | monta com `./mvnw` ou `./gradlew` se vierem no projeto; senão explica como gerar no PC |
| `index.html`/`index.php` na raiz | Web | tudo |
| `package.json` + pasta pronta (`dist`, `build`, `out`, `public`, `.output/public`, `_site`) com `index.html` | Web | só a pasta pronta |
| `package.json` com script `build` e sem pasta pronta | Web, **precisa montar** | `npm ci`/`npm install` + `npm run build`, depois a pasta pronta |
| `public/index.php` (Laravel e parecidos) | Web (PHP) | o projeto todo, com a raiz do site em `public/` |
| uma pasta só por fora | — | olha dentro dela (como antes com o zip) |
| senão: a pasta mais rasa (até 3 níveis) com `index.html`/`index.php` | Web | essa pasta |

Estático e PHP usam a mesma configuração do nginx, então "Web" cobre os dois.

**Avisos que o painel mostra** (não bloqueiam): arquivos `.env` e chaves (`*.pem`, `id_rsa`) dentro da pasta
pública (são **deixados de fora**; num site estático ficariam abertos para qualquer um); site sem `index`;
arquivos acima de 100 MB; projeto PHP com `composer.json` e sem `vendor/` (o celular não tem composer).

**Trocar o tipo do site.** Mandou um `.jar` para um site comum (ou uma pasta web para um site Java): o painel
pergunta e converte o site (configuração do nginx, `java.env`, para/inicia o app). Num site novo o tipo já nasce
certo.

**Publicar sem derrubar.** A versão nova é montada numa pasta ao lado e trocada de uma vez (renomear é
instantâneo). A versão anterior fica guardada em `painel/data/versoes/<site>/` (só a última), e é dela que vem o
"Voltar à versão anterior". Java: o `.jar` anterior vira `app.jar.anterior`.

**Montar no celular** é possível mas pesado (o A5 tem 1,8 GB de RAM): roda em segundo plano, com prioridade
baixa, tempo máximo de 20 min (npm) ou 45 min (Java: a primeira vez baixa o Maven/Gradle e as dependências) e
registro ao vivo. Os scripts `mvnw`/`gradlew` rodam com o `sh` do Termux (o `#!/bin/sh` deles não existe no Android)
e sem o fim de linha do Windows; o painel avisa que o recomendado é mandar pronto.

**O gerenciador de arquivos** (aba Arquivos do site) passa a usar o mesmo envio em partes, no modo "juntar"
(acrescenta/substitui só os arquivos enviados, não apaga o resto).

## Fora do escopo

- Sites Node.js rodando como servidor (`node server.js`): o painel só publica a saída estática de projetos Node.
- Python, Go, .NET: não há suporte no servidor.
- Composer no celular.
- O import por GitHub/link continua como está (pode passar a usar a mesma detecção numa versão futura).

## Peças

- `painel/api/envio.php`: `envio_iniciar`, `envio_parte`, `envio_analisar`, `envio_publicar`, `envio_estado`,
  `envio_cancelar`, `envio_voltar`; detecção, publicação com troca e montagem em segundo plano.
- `painel/bin/montar-site`: o script que monta (npm / mvnw / gradlew) com limite de tempo e registro.
- `painel/public/extras7.js`: coleta de pastas (inclusive arrastando pasta), análise rápida, envio em partes e a
  gaveta **Publicar**.
- `celular/config/php-painel.ini`: `max_file_uploads = 200`.
- `testes/testar-servidor.sh`: seção nova com envio em partes, detecção (estático, dist, jar, zip, PHP com
  `public/`), troca de tipo, voltar versão e montagem npm.
