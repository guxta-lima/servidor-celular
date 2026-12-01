# Plano: dar push no GitHub e o site sobe sozinho nos servidores

Situação em 01/12/2026, versão 2.6.9.

## O que já existe

No painel, aba do site, o usuário pode:

- **importar** um repositório do GitHub ou GitLab por HTTPS (com token, se for privado);
- usar o botão **atualizar**, que faz `git fetch --depth 1`, depois `reset --hard`, e copia a pasta para o site com `rsync --delete`;
- gerar um **link de webhook** por site (`/api?a=hook&site=X&token=...`); o GitHub chama esse link a cada push.

Para apps Java, o processo copia o `.jar` do repositório e reinicia o app.

## Falhas do que existe

| Falha | Consequência |
|---|---|
| Celular offline, túnel caído ou rede bloqueando na hora do push | O GitHub **não tenta de novo**; aquele push nunca chega. |
| O webhook não olha a branch | Push em qualquer branch publica a branch configurada. |
| Proteção só por token na URL | O token aparece em logs (Caddy, Cloudflare, histórico do GitHub). O GitHub recomenda a assinatura `X-Hub-Signature-256`. |
| `rsync --delete` direto no site no ar | Apaga arquivos que o próprio site criou (uploads, `.env` fora do git); durante a cópia o site fica meio velho, meio novo. |
| Sem build | Node não roda `npm ci`/build nem reinicia. Java só funciona se o `.jar` estiver commitado. |
| Sem rollback | Se a versão nova quebrar, não há como voltar. |
| Um link de webhook por celular | Com vários celulares, é preciso cadastrar um webhook por aparelho no GitHub. |

## Como deve ficar (modelo híbrido)

```
git push ──webhook assinado──> VPS (hub, sempre online)
                                 guarda "último commit" por repo/branch
                                        │
           celular abre conexão de SAÍDA│ (passa por NAT e rede bloqueada)
                                        ▼
                     celular baixa o commit (ou o pacote pronto do Actions)
                     → monta em releases/<commit> → testa → troca o link "current"
                     → avisa o hub: "estou no commit abc123"

reserva: o celular confere o GitHub sozinho a cada ~10 min (git ls-remote)
```

- O **hub** recebe o webhook; com um único link por repositório ele atende todos os celulares. Se um celular estiver desligado, ao voltar ele pega o último commit.
- A **conferência periódica** garante que todos acabem na versão certa mesmo se o hub e o webhook falharem. Custa poucos KB por checagem.
- O **GitHub Actions** faz o build de Node e Java; o celular só baixa o pacote pronto. Exceção: dependência nativa de Node, que precisa de `npm ci` no próprio celular, porque o Termux não roda binários glibc.

Descartados:

- **smee.io**: feito para desenvolvimento, sem fila.
- **Runner do Actions dentro do Termux**: não é oficial, roda via proot (pesado), executa qualquer workflow e é mais um processo para o Android matar.
- **Piku/Dokku**: feitos para Debian com systemd.
- **Actions fazendo SSH em cada celular**: falha se o celular estiver offline e deixa as chaves de todos os aparelhos no GitHub.

## Etapas (cada uma já melhora sozinha)

1. **Webhook seguro e rápido**
   - Validar `X-Hub-Signature-256` (HMAC com segredo por site; o token antigo continua aceito).
   - Ignorar push de outra branch.
   - Descartar entregas repetidas (`X-GitHub-Delivery`).
   - Responder na hora e fazer o deploy numa fila com trava por site.
2. **Publicação atômica com volta**
   - Estrutura: `sites/X/releases/<data>-<commit>/`, `sites/X/shared/` (`.env`, uploads) e o link `current`.
   - Testar antes de trocar: `php -l` ou subir o app e chamar `/health`.
   - Trocar o link de uma vez; se o teste depois da troca falhar, volta sozinho.
   - Guardar as últimas 5 versões e oferecer o botão **voltar versão**.
   - Hoje o nginx aponta para `sites/X`, então a mudança exige regenerar a configuração e cuidar do opcache.
3. **Conferência periódica no celular**
   - O `vigia` roda `git ls-remote` a cada 10 min (com variação aleatória) para cada site com repositório.
   - Se o commit mudou, publica.
4. **Central no hub**
   - Um link de webhook por repositório.
   - Guarda o último commit em SQLite.
   - Os celulares buscam seus trabalhos por conexão de saída.
   - Tela da frota: qual commit cada celular está rodando.
5. **Credenciais**
   - Agora: chave de deploy (SSH, só leitura) por site, que também funciona pela porta 443 (`ssh.github.com`).
   - Depois: um GitHub App no VPS emite para os celulares tokens de 1 h, só leitura, e nenhum segredo longo fica no aparelho.
6. **Build no Actions**
   - Workflow modelo para Node e Java que publica um Release por commit, com checksum.
   - O celular baixa só o pacote.
7. **Vários celulares**
   - Branch `staging` para os celulares de teste e `main` para produção.
   - Opcional: atualizar primeiro um celular "canário" e os outros só se ele passar.

## Não verificado

- Se `git ls-remote` conta no limite de uso da API do GitHub. Usar com token, ou com intervalo de 10 min, evita o problema.
- Se o binário `webhook` (adnanh) existe no Termux. Não é necessário no plano.

Fontes principais:

- https://docs.github.com/en/webhooks/using-webhooks/handling-failed-webhook-deliveries
- https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries
- https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks
- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys
- https://argo-cd.readthedocs.io/en/release-3.2/operator-manual/high_availability/
- https://github.com/probot/smee.io
- https://github.com/piku/piku

## Feito na 2.8.0: conectar a conta do GitHub

Em vez de token colado à mão, o painel conecta a conta do GitHub pelo **GitHub App "Servidor Celular"** (`servidor-celular-guxta`, client ID `Iv23liy0A7TH3T9nF5Dc`, configurável com `GITHUB_APP_CLIENT_ID` / `GITHUB_APP_SLUG` no `config.env`):

1. **Conectar**: o painel pede um código (device flow). A pessoa abre `github.com/login/device`, digita e autoriza. Não há segredo do app no celular: o device flow só usa o client ID.
2. **Escolher o repositório**: a lista vem dos repositórios liberados na instalação do app (botão *liberar repositórios*).
3. **Publicar e sincronizar**: cria o site (se não existir), clona, acha a pasta do site (`dist/`, `public/`…), publica e cadastra o webhook com o próprio token.

O token vale 8 h e é renovado sozinho (com trava, porque o refresh token só vale uma vez). Ele fica em `data/github.json` (0600). As permissões do app são Contents leitura, Metadata leitura e Webhooks escrita.

Teste real em 01/12/2026: push → A5 e tablet com a versão nova em ~5 s, inclusive com o token renovado no meio do deploy.
