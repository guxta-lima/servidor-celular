# Segurança

O celular roda um Android sem atualizações e controla tudo (arquivos, bancos, tela). A regra do projeto é:
**nada do celular fica exposto direto**. Tudo passa pelo HTTPS da VPS e pelo nginx, com login.

## Camadas

| Camada | Proteção |
|---|---|
| Caminho | HTTPS com certificado automático (Caddy) + HSTS. O túnel é SSH com chave; a rota reserva vai dentro de HTTPS. Quem está no mesmo Wi-Fi não lê nada. |
| VPS | UFW nega tudo menos 22/80/443 (+2222 do túnel), fail2ban, SSH só com chave. Atenção: portas publicadas pelo Docker passam por fora do UFW. |
| Chave do túnel | `restrict,port-forwarding,permitopen="127.0.0.1:9",command="/bin/false"`: só publica portas. Não abre terminal nem consegue alcançar outros containers (Portainer, APIs, bancos). Testado: o Portainer pelo túnel fica bloqueado. |
| Painel | Senhas com `password_hash`. Bloqueio de força bruta: 5 erros bloqueiam o IP por 15 min, e o tempo dobra a cada novo bloqueio; há também bloqueio global. Política de senhas (mínimo + lista proibida). Sessões encerráveis, cookie `HttpOnly; Secure; SameSite=Strict`, token CSRF em toda escrita, papéis e bloqueio manual de IP. |
| Rede local | O "firewall" é feito no nginx, porque o Android sem root não tem iptables. Painel e sites respondem só ao próprio celular e às **redes confiáveis**; em outra rede, a conexão é fechada sem resposta (444). |
| Tela remota | droidVNC só na interface `lo`. Pelo painel, só admin, e ainda pede a senha do VNC. |
| SSH do celular | Só chave (`PasswordAuthentication no`). |
| Banco | Só 127.0.0.1, sem usuário anônimo, `root` só pelo socket local, um usuário por sistema. |
| PHP | `display_errors=Off`, `expose_php=Off`, `allow_url_include=Off`. |
| Links públicos | Token aleatório de 128 bits, validade, senha opcional (10 erros travam o link por 15 min). O download público não leva `java.env`, `.env` nem logs. |
| Segredos | Nenhum no Git: `config.env`, `~/.config/servidor-celular.env`, `~/db.env` e `.jks` ficam fora (ver `.gitignore`). |

## Checklist ao vivo

Painel → Segurança → **proteções do servidor** mostra ✔ / ⚠ / ✘ de cada item acima, recalculado na hora. O vigia
também avisa no 🔔 quando:
- o admin ainda usa a senha inicial;
- a rede local está aberta para qualquer Wi-Fi;
- o VNC está exposto numa rede não confiável;
- há 5 ou mais logins errados em 10 min.

## Auditoria feita no projeto original

**Corrigido:**
1. A chave do túnel conseguia abrir conexões para outros containers da VPS. Ganhou `permitopen`.
2. O MariaDB tinha um usuário anônimo e `root` sem senha por TCP. Ambos foram removidos.
3. O PHP mostrava os erros na página. Agora vão só para o log.
4. Painel e sites estavam abertos a qualquer aparelho do mesmo Wi-Fi. Entrou o firewall por redes confiáveis.
5. O droidVNC aceitava conexões da rede com senha fraca. Passou para a interface `lo`.
6. A senha do painel estava fixa no código. Agora vem do `config.env`, ou é gerada no primeiro acesso.

**Corrigido na 2.8.4 (auditoria de 02/12/2026):**
7. **"Importar por link" (SSRF):** o endereço era conferido numa consulta de DNS e o `curl` consultava de novo, então um DNS
   que trocasse para um endereço interno (rebinding) passava, e a checagem do IP final vinha depois do pedido já feito. Agora cada
   salto (o link e cada redirecionamento) é resolvido uma vez, conferido e **fixado no curl** (`--resolve`) antes de conectar.
   Bloqueia também CGNAT/Tailscale (100.64.0.0/10), IPv4 dentro de IPv6, link com usuário e senha e redirecionamento sem HTTPS.
   O download tem teto real de 64 MB (`ulimit -f`), pois `--max-filesize` não vale quando o servidor não informa o tamanho.
8. **ZIP que explode ao abrir:** um `.zip` de ~700 KB podia virar 700 MB e encher o armazenamento. Agora há teto de 512 MB
   descompactados e 20.000 arquivos, checados antes e durante a extração (o tamanho declarado no zip pode mentir).
9. **Perda de alterações nos JSON:** dois processos gravando ao mesmo tempo perdiam atualizações (medido: 8 processos somavam
   113 de 200). `gravar_json` usava sempre o mesmo `.tmp`, e o `deploy.json` era lido-alterado-gravado sem trava. Agora existe
   `atualizar_json()` (com `flock`) e o `deploy.json` passa por ele; o teste `testes/testar-json.sh` fecha 200 de 200.
10. **Aparelho fora do ar sem ninguém saber:** ver "Alerta externo" em [VPS.md](VPS.md).

**Corrigido na 2.8.5 (segunda rodada da mesma auditoria):**
   **Sobre a gravidade (medida, não suposta):** a janela entre ler e gravar é de microssegundos e o painel atende no máximo 4 pedidos ao mesmo
   tempo. Num teste de estresse com 8 processos gravando em laço, 25–40 % das alterações se perdiam (113 e 142 de 200); **pela rede, com 12 palpites de
   senha simultâneos, o código antigo ainda bloqueou o IP** (não consegui reproduzir a perda por HTTP). Ou seja: é um risco de perder contagens
   ocasionalmente, não uma brecha comprovadamente explorável. Mesmo assim, as correções abaixo tornam as operações exatas.
11. **Contadores de senha errada:** o contador do login (`bloqueio.json`) e o dos **links públicos de compartilhamento** (o único ponto atacável
    sem login) eram lidos-alterados-gravados sem trava e podiam perder contagens. Agora são atômicos.
12. **Código de duas etapas:** "este código já foi usado?" e "marcar como usado" eram dois passos; dois pedidos simultâneos com o mesmo código
    poderiam entrar os dois. Agora é um passo só, com trava. A deduplicação de webhooks (`X-GitHub-Delivery`) também.
13. **Sessões e usuários:** a atualização do "visto" (a cada minuto) regravava o `sessoes.json` inteiro com uma cópia velha, o que podia desfazer um
    "encerrar sessão" feito ao mesmo tempo (ou perder um login novo). Agora toda alteração de sessões e de usuários passa pela trava, e a
    atualização do "visto" nunca recria uma sessão encerrada (um login também não desfaz mais uma troca de senha simultânea).
14. **Segundo extrator de ZIP sem limite:** o upload clássico de `.zip` e o "importar por link" (um ZIP baixado da internet) usavam um extrator
    à parte, sem o teto da 2.8.4. Agora os dois usam os mesmos limites (`zip_limites`/`zip_copiar`, em `util.php`).
15. **Injeção de opção do git por nome de branch:** uma branch começando com `-` (ex.: `--upload-pack=...`) virava opção do `git fetch`;
    escapar para o shell não impede isso. Agora `branch_valida()` recusa e o `git` roda com `--`.
16. **Comandos sem shell:** as chamadas com argumentos variáveis (git, rsync, rm, curl, mariadb, java-app, novo-site…) passam por `rodar_args()`,
    que usa o `proc_open` em forma de lista: espaço, aspas, `$()`, `;` e crase não significam nada. `MYSQL_PWD` vai por variável de ambiente.
    Sobraram em `rodar()` (com `escapeshellarg`) só os pipelines e redirecionamentos de valor fixo.
17. **Ruído de log nos scripts do celular:** `tr < /proc/PID/cmdline 2>/dev/null` mostrava erro quando o processo não existia (a redireção de erro vinha
    depois da entrada). Corrigido nos 5 scripts.

Testes: `php testes/unidade/executar.php` (CI e PC, 69 verificações com as funções reais), `testes/testar-json.sh` (no celular, PHP de 32 bits),
`testes/testar-vigia-externo.sh` (alerta externo) e a seção 11/12 de `testes/testar-envio.sh` (SSRF, ZIP bomba e rajada de palpites no painel de verdade).

**Ainda é risco, e é por isso que nada fica exposto direto:**
- Android 7 sem atualização desde 2019.
- Depuração USB ligada, usada para manutenção. Só é perigo se o celular for plugado num computador estranho.
- A rede confiável é reconhecida pela faixa de IP. Uma rede estranha com a mesma faixa também passaria.

## Recomendações

- **Login em duas etapas (opcional):** com ele ligado, a senha sozinha não entra; o código de 6 dígitos (TOTP, 30 s)
  é conferido no servidor, não pode ser reusado, e código errado conta como tentativa para o bloqueio de força bruta.
- **Avisos (ntfy):** o ntfy.sh é público — quem souber o nome do tópico lê os avisos. Por isso o tópico é aleatório
  (`servidor-` + 12 caracteres hex) e os avisos não levam senhas, só o tipo de problema e o nome do aparelho. Quer
  privacidade total? Rode um servidor ntfy próprio e troque o endereço em Sistema → avisos.
- **Backups têm segredos:** `~/backups` (no celular, pasta 700, arquivos 600) e a cópia no PC levam `config.env`,
  `db.env`, chaves SSH e os bancos. Baixar pelo painel é só para administrador e fica no histórico de acessos.
- **Atualização:** só baixa do GitHub do projeto, confere a sintaxe de tudo antes, nunca volta para versão mais velha
  e restaura a cópia se o painel não responder depois.
- **Primeiro acesso obrigatório:** quem entra com a senha inicial do servidor só consegue criar a própria conta de
  administrador (nome e senha de 8+ caracteres, diferente da inicial). Até isso, a API recusa tudo (HTTP 428), os sites
  privados `/s/` e a tela remota ficam fechados. Ao criar, o `root` é desativado. Com `AVISO_SENHA_INICIAL=0` no
  `config.env` (quem decidiu manter a senha inicial), essa etapa não aparece.
- Use uma senha forte no droidVNC (`VNC_SENHA`).
- Remova os links compartilhados que não usar mais.
- Não marque "incluir banco" em links para terceiros: o dump inclui os usuários do sistema (com hash de senha).
- O login mestre é um admin de verdade em cada sistema. Troque a senha mestre se ela vazar (Segurança → login mestre →
  salvar e reaplicar).
