# Acesso de fora: só rede local, rápido sem domínio, Cloudflare Tunnel ou VPS própria

Tudo isto também aparece **dentro do painel**, no menu **Acesso**. Lá os arquivos da VPS já vêm preenchidos com a
chave do seu celular e o seu domínio. Este documento é a versão para ler com calma.

| | Só rede local | Rápido, sem domínio | Cloudflare Tunnel | VPS própria |
|---|---|---|---|---|
| Custo | grátis | grátis, sem conta | grátis + domínio (~R$ 40/ano) | VPS (~R$ 25+/mês) + domínio |
| Quem acessa | só quem está no mesmo Wi-Fi | qualquer lugar | qualquer lugar | qualquer lugar |
| Velocidade (Brasil) | a melhor (~30 ms) | igual à do Cloudflare Tunnel | muito boa (servidor do Cloudflare em São Paulo) | depende de onde fica a VPS |
| Precisa mexer em | nada | nada | DNS do domínio vai para o Cloudflare | um registro A no DNS |
| Proteção contra ataques | — | ✔ (Cloudflare) | ✔ (Cloudflare) | a sua (firewall da VPS) |
| Endereço | IP de casa | sorteado, muda ao reiniciar | fixo | fixo |
| Bom para | testar, uso em casa | começar agora, demonstrar | a maioria das pessoas | quem já tem VPS / quer controle total |

O celular **sempre** faz uma conexão de saída (túnel). Não precisa abrir porta no roteador nem ter IP fixo, e
funciona em qualquer Wi-Fi ou no 4G.

---

## Domínio, subdomínio e DNS em 1 minuto

- **Domínio:** o seu nome na internet (`meusite.com.br`). Aluga-se por ano num **registrador**: Registro.br para
  `.com.br`, cerca de R$ 40/ano, ou Hostinger, GoDaddy, Namecheap…
- **Subdomínio:** um "pedaço" grátis do domínio (`painel.meusite.com.br`). Use um para o servidor do celular.
- **DNS:** a lista que diz para onde cada nome aponta.
  - **Registro A:** nome → IP. Usado no caminho VPS (`painel` → IP da VPS).
  - **Nameservers:** quem cuida dessa lista. No caminho Cloudflare você troca os nameservers no registrador pelos do
    Cloudflare.
- Mudança de DNS leva de minutos a algumas horas para valer.
- Se o domínio já é usado por outros sistemas (de uma empresa, por exemplo), **prefira um domínio só seu**, porque o
  Cloudflare passa a controlar todo o DNS dele.

---

## Caminho: rápido, sem domínio

No painel: **Acesso** → **Rápido, sem domínio** → **criar endereço**. Em até 1 minuto aparece um endereço
`https://….trycloudflare.com`, que abre de qualquer lugar. Usa o
[Quick Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
do Cloudflare:

- o endereço **muda** quando o túnel ou o celular reinicia; o vigia manda o novo pelo Telegram ou ntfy;
- é oferecido para testes: sem garantia de ficar no ar, até 200 pedidos ao mesmo tempo e sem *Server-Sent Events*;
- quem tiver o endereço chega na tela de login: use senha forte e o login em duas etapas.

---

## Caminho: Cloudflare Tunnel

1. **Domínio:** tenha um domínio seu.
2. **Conta e domínio no Cloudflare:** em <https://dash.cloudflare.com>, crie a conta grátis → **Add a domain** →
   plano **Free**. Ele mostra **2 nameservers**. No registrador (Registro.br → domínio → **DNS** → alterar servidores
   DNS), troque pelos 2 do Cloudflare. Espere o domínio ficar **Active**.
3. **Túnel:** **Zero Trust** → **Networks** → **Tunnels** → **Create a tunnel** → **Cloudflared** → nome (ex.:
   `celular`) → na tela **Install and run a connector**, copie o comando. O **token** é a parte longa que começa com
   `eyJ`.
4. **Rota:** no túnel, aba **Public Hostname** → **Add a public hostname**:
   - Subdomain `painel`, Domain = o seu;
   - Service **HTTP** `localhost:8090`.
   - Sites em subdomínio próprio (opcional): outro hostname → `localhost:PORTA-DO-SITE` (ex.: 8081). Sem isso, cada
     site fica em `painel.seudominio/palavra` (endereço público do site).
5. **No painel:** **Acesso** → **Cloudflare Tunnel** → cole o endereço (`painel.seudominio.com.br`) e o token (ou o
   comando inteiro) → **salvar e conectar**.

No celular, isso grava `MODO_ACESSO=cloudflare` e `CF_TOKEN` em `~/.config/servidor-celular.env` e liga o `tunel-cf`.
O `cloudflared` reconecta sozinho, liga no boot e o vigia avisa se cair. Comandos: `tunel-cf status | start | stop`.

---

## Caminho: VPS própria

1. **VPS:** Ubuntu 24.04, datacenter **perto de quem acessa** (ex.: São Paulo). O plano mais simples sobra. Anote o
   IP.
2. **DNS:** registro **A** `painel` → IP da VPS.
3. **Na VPS:** o painel (**Acesso** → **VPS própria**) gera os comandos, o `compose.yml` e o `Caddyfile`, já com a chave
   do celular e o domínio. O resumo:
   - instalar Docker;
   - liberar as portas 22, 80, 443 e 2222 no UFW;
   - subir o **hub de túneis** (`tunel-hub`, SSH só para túnel — um container para todos os seus celulares) + **Caddy**
     (HTTPS automático) + **tunel-ws** (rota reserva pela 443);
   - `tunel-hub adicionar`: **trava a chave** do celular na faixa de portas dele e cria o HTTPS do domínio.
   - Mais celulares na mesma VPS: só outro `tunel-hub adicionar`.
   - Modelos também em `vps/` e explicação em [VPS.md](VPS.md).
4. **No painel:** **Acesso** → **VPS própria** → endereço, IP da VPS e porta 2222 → **testar** (confere o DNS e se a VPS
   responde) → **salvar e conectar**.

Comandos no celular: `tunel-vps status | start | stop`. O túnel tenta a porta 2222 e, se a rede bloquear, passa para a
rota reserva pela 443.

---

## Caminho: só rede local

Painel → **Acesso** → **Só rede local** → salvar. Os túneis desligam. O painel fica em `http://IP-DO-CELULAR:8090`, só
para quem está no mesmo Wi-Fi. O firewall da rede local (Segurança) continua valendo.

---

## Trocar de caminho

A qualquer momento, pelo menu **Acesso**. Se você estiver acessando **de fora**, a conexão cai por alguns segundos
durante a troca. Se o novo caminho não funcionar, entre pela rede local para corrigir. No terminal: `acesso status` e
`acesso aplicar`.

## Endereço próprio para cada site (Cloudflare com chave de API)

Sem a chave, os sites abrem **dentro** do endereço do painel (`painel.dominio/nome/`). Apps que usam caminhos fixos
(`/login`, `/api`, `/static`: Spring Boot, Next, React com rotas) redirecionam para fora dessa subpasta e o nginx responde
**"404 Not Found"**. Com a chave, cada site ganha um endereço **na raiz** (`nome.dominio`), que serve qualquer tipo de projeto.

1. No Cloudflare: **perfil → API Tokens → Create Token → Create Custom Token**.
2. Permissões: **Account · Cloudflare Tunnel · Edit** e **Zone · DNS · Edit**. Zone Resources: *Include · Specific zone · seu domínio*.
3. Cole a chave no painel: **Acesso → Cloudflare → passo 6**. O painel confere antes de guardar.

A partir daí, ao publicar um site (do GitHub, do envio inteligente ou criando), o painel cria sozinho a **rota no túnel** deste aparelho e o
**registro de DNS** (CNAME para o túnel). Nunca toma um nome que já aponta para outra coisa: se `loja.dominio` já é de outro aparelho ou site, usa
`loja-aparelho.dominio`. Ao excluir o site, tira a rota e o DNS. A chave fica em `~/.config/servidor-celular.env` (0600).

Depois de publicar, o painel **abre o site como um visitante** antes de dizer "está no ar" (`site_verificar`) e mostra o motivo quando não abre
(página inicial 404, app redirecionando para fora do endereço, app Java ainda iniciando, erro 500).

