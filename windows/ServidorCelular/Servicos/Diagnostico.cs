using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Authentication;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

public enum EstadoItem { Ok, Aviso, Falha }

/// <summary>Uma linha do diagnóstico: o que foi conferido, como está e (se der) como consertar sozinho.</summary>
public class ItemDiagnostico(string grupo, string nome, EstadoItem estado, string detalhe, string? conserto = null, Func<CancellationToken, Task<string>>? consertar = null)
{
    public string Grupo { get; } = grupo;
    public string Nome { get; } = nome;
    public EstadoItem Estado { get; } = estado;
    public string Detalhe { get; } = detalhe;
    /// <summary>O que o botão "Consertar" vai fazer, em poucas palavras (null = não tem conserto automático).</summary>
    public string? Conserto { get; } = conserto;
    public Func<CancellationToken, Task<string>>? Consertar { get; } = consertar;
    public bool Consertavel => Estado != EstadoItem.Ok && Consertar != null;
}

/// <summary>
/// "Diagnóstico do aparelho": passa pela lista dos problemas que já apareceram nos servidores (serviços parados,
/// bateria sem leitura no Android novo, login travado, tela remota faltando, servidor desatualizado, DNS…) e
/// conserta o que der, sem ninguém mexer no aparelho. Pelo SSH confere o servidor; pelo cabo (ADB), os apps e as
/// permissões do Android; pela internet, o domínio e o HTTPS.
/// </summary>
public static partial class Diagnostico
{
    const string Vnc = "net.christianbeier.droidvnc_ng";
    const string Repo = "guxta-lima/servidor-celular";

    static Diagnostico() { Adb.SshRodar = Ssh; }   // o ADB sem cabo manda os comandos pelo SSH do servidor

    // ------------------------------------------------------------------ ADB sem cabo (depuração sem fio)

    static readonly Dictionary<string, string> SemFio = [];   // Url do servidor → serial "wifi:IP:PORTA"
    public static bool ConectadoSemFio(Servidor sv) { lock (SemFio) return SemFio.ContainsKey(sv.Url); }

    /// <summary>
    /// Liga o ADB sem cabo: o Termux do aparelho pareia com a depuração sem fio do próprio Android (código de 6 dígitos
    /// que a pessoa vê na tela, só na primeira vez) e conecta. Daí em diante o diagnóstico confere e conserta os apps
    /// e as permissões como se o aparelho estivesse no cabo. Devolve null se conectou, ou o motivo de não ter conectado.
    /// </summary>
    public static async Task<string?> ConectarSemFio(Servidor sv, string codigo, CancellationToken ct = default)
    {
        codigo = new string(codigo.Where(char.IsDigit).ToArray());
        var script = $$"""
            CODIGO='{{codigo}}'
            [ "$(getprop ro.build.version.sdk)" -ge 30 ] 2>/dev/null || { echo "ERRO=android-antigo"; exit 0; }   # depuração sem fio: Android 11+
            if ! command -v adb >/dev/null; then
              pkg install -y android-tools >/dev/null 2>&1 || apt-get install -y -q android-tools >/dev/null 2>&1
              if ! command -v adb >/dev/null; then   # espelho de pacotes fora do ar (ex.: erro 429): usa o oficial do Termux
                cp $PREFIX/etc/apt/sources.list $PREFIX/etc/apt/sources.list.antes-adb 2>/dev/null
                echo "deb https://packages-cf.termux.dev/apt/termux-main stable main" > $PREFIX/etc/apt/sources.list
                apt-get update -q >/dev/null 2>&1; apt-get install -y -q android-tools >/dev/null 2>&1
              fi
            fi
            command -v adb >/dev/null || { echo "ERRO=sem-adb"; exit 0; }
            IP=$(ip-local 2>/dev/null); [ -n "$IP" ] || { echo "ERRO=sem-ip"; exit 0; }
            PORTAS=$(php -r '$ip=$argv[1]; for($p=30000;$p<=49999;$p++){ $s=@fsockopen($ip,$p,$e,$m,0.05); if($s){ echo "$p "; fclose($s);} }' "$IP")
            [ -n "$PORTAS" ] || { echo "ERRO=sem-depuracao"; exit 0; }
            adb start-server >/dev/null 2>&1
            conecta() { for p in $PORTAS; do [ "$p" = "${1:-}" ] && continue; r=$(timeout 10 adb connect $IP:$p 2>&1); case "$r" in *"connected to"*) echo "ALVO=$IP:$p"; exit 0;; esac; adb disconnect $IP:$p >/dev/null 2>&1; done; }
            conecta   # já pareado antes: conecta direto
            [ -n "$CODIGO" ] || { echo "ERRO=precisa-codigo"; exit 0; }
            PAR=""; for p in $PORTAS; do r=$(timeout 12 adb pair $IP:$p $CODIGO 2>&1); case "$r" in *Successfully*) PAR=$p; break;; esac; done
            [ -n "$PAR" ] || { echo "ERRO=pareamento"; exit 0; }
            conecta $PAR
            echo "ERRO=conectar"
            """;
        var s = await SshTexto(sv, script, 300_000, ct);
        var alvo = Valor(s, "ALVO");
        if (alvo != "")
        {
            lock (SemFio) SemFio[sv.Url] = Adb.RegistrarRemoto(sv, alvo);
            return null;
        }
        return Valor(s, "ERRO") switch
        {
            "android-antigo" => "Este aparelho tem Android 10 ou mais antigo, que não tem depuração sem fio: conecte no cabo USB para conferir e consertar.",
            "sem-adb" => "Não consegui instalar as ferramentas de ADB no Termux do aparelho (sem internet?).",
            "sem-ip" => "O aparelho não está num Wi-Fi: a depuração sem fio só funciona pelo Wi-Fi.",
            "sem-depuracao" => "A depuração sem fio está desligada no aparelho. Ligue em Opções do desenvolvedor → Depuração sem fio.",
            "precisa-codigo" => "Primeira vez neste aparelho: em Depuração sem fio, toque em \"Parear dispositivo com código de pareamento\" e digite aqui o código de 6 dígitos.",
            "pareamento" => "O código não foi aceito. Ele vale só enquanto a janela do código está aberta no aparelho: gere outro e tente de novo.",
            _ => "Pareou, mas não conectou. Confira se a depuração sem fio continua ligada e tente de novo.",
        };
    }

    /// <summary>Desliga o ADB sem cabo no aparelho (no Android 12+, processos a mais no Termux podem derrubar o servidor).</summary>
    public static async Task DesconectarSemFio(Servidor sv)
    {
        string? serial; lock (SemFio) { SemFio.Remove(sv.Url, out serial); }
        if (serial == null) return;
        Adb.EsquecerRemoto(serial);
        try { await Ssh(sv, "adb disconnect >/dev/null 2>&1; adb kill-server >/dev/null 2>&1; true", 30_000, default); } catch { }
    }

    // ------------------------------------------------------------------ SSH

    /// <summary>Roda um script bash no servidor (vai em base64: nada de aspas quebrando no caminho).</summary>
    static async Task<Saida> Ssh(Servidor s, string script, int timeoutMs, CancellationToken ct)
    {
        if (Backups.Conexao(s) is not { } c) throw new InvalidOperationException("Falta configurar o acesso SSH deste servidor (botão da chave no cartão).");
        var ssh = Ferramentas.Ssh ?? throw new InvalidOperationException("Falta o cliente SSH do Windows (veja Dependências).");
        var b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(script.Replace("\r\n", "\n")));
        return await Processo.Rodar(ssh, $"{c.ssh} {c.alvo} \"echo {b64} | base64 -d | bash\"", timeoutMs, ct: ct);
    }

    static async Task<string> SshTexto(Servidor s, string script, int timeoutMs, CancellationToken ct)
    {
        var r = await Ssh(s, script, timeoutMs, ct);
        if (r.Codigo == 255 || r.Codigo < 0) throw new InvalidOperationException("Não conectou pelo SSH. O servidor está ligado e na mesma rede (ou com o túnel)?");
        return r.Texto;
    }

    // tudo o que o servidor sabe sobre si mesmo, numa ida só (cada linha CHAVE=valor)
    const string ScriptConferir = """
        v=$(grep -o "VERSAO_SERVIDOR = '[0-9.]*" ~/painel/api/manutencao.php 2>/dev/null | grep -o "[0-9.]*$")
        echo "VERSAO=$v"
        servidor status 2>&1 | grep -E '^\s*\[' | sed 's/^ */SERV=/'
        echo "MB=$(modo-bateria status 2>/dev/null | head -1)"
        echo "METRICAS=$(php ~/painel/api/index.php metricas 2>/dev/null | head -1)"
        echo "PAINEL=$(curl -s -o /dev/null -w '%{http_code}' -m 8 http://127.0.0.1:8090/ 2>/dev/null)"
        echo "BLOQ=$(php -r '$f=getenv("HOME")."/painel/data/bloqueio.json"; $x=is_file($f)?json_decode((string)file_get_contents($f),true):[]; echo is_array($x["ips"]??null)?count($x["ips"]):0;' 2>/dev/null)"
        echo "VNCSENHA=$(grep -c '^VNC_SENHA=..*' ~/painel/config.env 2>/dev/null)"
        echo "VNC=$(php -r '$a=@fsockopen("127.0.0.1",5900,$e,$m,2); $b=@fsockopen("127.0.0.1",5800,$e,$m,2); echo ($a?1:0).($b?1:0);' 2>/dev/null)"
        echo "VNCCHAVE=$(grep -c '^VNC_CHAVE=..*' ~/painel/config.env 2>/dev/null)"
        echo "VNCAUTH=$(php ~/painel/api/index.php tela-senha 2>/dev/null | head -1)"
        echo "TAPI=$(command -v termux-battery-status >/dev/null 2>&1 && echo 1 || echo 0)"
        echo "DOMINIO=$(grep '^DOMINIO=' ~/painel/config.env 2>/dev/null | head -1 | cut -d= -f2- | tr -d '[:space:]')"
        echo "FIM=1"
        """;

    static string Valor(string saida, string chave) => Regex.Match(saida, $"^{chave}=(.*)$", RegexOptions.Multiline).Groups[1].Value.Trim();

    // ------------------------------------------------------------------ conferir

    /// <summary>Confere tudo e devolve a lista (na ordem: servidor, aparelho, internet). Nunca erra: o que falhar vira item.</summary>
    public static async Task<List<ItemDiagnostico>> Conferir(Servidor sv, IProgress<string>? progresso = null, CancellationToken ct = default)
    {
        var itens = new List<ItemDiagnostico>();
        progresso?.Report("Conferindo o servidor pelo SSH…");
        var extra = new Dictionary<string, string>();
        var vnc = await ConferirSsh(sv, itens, extra, ct);
        progresso?.Report("Conferindo os apps e as permissões pelo cabo…");
        await ConferirAdb(sv, itens, vnc, extra.ContainsKey("vnc_senha_errada"), extra.ContainsKey("vnc_sem_chave"), ct);
        progresso?.Report("Conferindo o domínio e o HTTPS…");
        await ConferirRede(sv, itens, extra.GetValueOrDefault("dominio"), ct);
        return itens;
    }

    /// <summary>Devolve se a tela remota está ligada (null = não deu para saber).</summary>
    static async Task<bool?> ConferirSsh(Servidor sv, List<ItemDiagnostico> itens, Dictionary<string, string> extra, CancellationToken ct)
    {
        const string G = "Servidor";
        if (!sv.TemAcessoSsh)
        {
            itens.Add(new(G, "Acesso SSH", EstadoItem.Aviso, "Falta configurar o acesso SSH deste servidor (botão da chave no cartão). Sem ele não dá para conferir nem consertar o servidor."));
            return null;
        }
        string s;
        try { s = await SshTexto(sv, ScriptConferir, 60_000, ct); }
        catch (Exception e) { itens.Add(new(G, "Acesso SSH", EstadoItem.Falha, e.Message)); return null; }
        if (Valor(s, "DOMINIO") is { Length: > 3 } dom && dom.Contains('.'))
        {
            extra["dominio"] = dom;   // o domínio público do servidor (config.env)
            // guarda no cartão: o app acha o servidor pela internet quando o endereço da rede local muda
            if (sv.UrlExterna != "https://" + dom) System.Windows.Application.Current?.Dispatcher.Invoke(() => { sv.UrlExterna = "https://" + dom; Servidores.Salvar(); });
        }
        if (Valor(s, "FIM") != "1") { itens.Add(new(G, "Acesso SSH", EstadoItem.Falha, "Conectou, mas o servidor não respondeu direito: " + Resumo(s))); return null; }
        itens.Add(new(G, "Acesso SSH", EstadoItem.Ok, "conectado"));

        // versão
        var versao = Valor(s, "VERSAO");
        var ultima = await UltimaVersao(ct);
        if (versao == "") itens.Add(new(G, "Versão do servidor", EstadoItem.Aviso, "Não achei o número da versão (servidor muito antigo?).", "atualizar o servidor", c => Atualizar(sv, c)));
        else if (ultima != null && Comparar(versao, ultima) < 0)
            itens.Add(new(G, "Versão do servidor", EstadoItem.Aviso, $"Está na {versao}; a mais nova é a {ultima}. Várias correções só chegam atualizando.", "atualizar o servidor", c => Atualizar(sv, c)));
        else itens.Add(new(G, "Versão do servidor", EstadoItem.Ok, ultima == null ? $"{versao} (não consegui ver a mais nova no GitHub)" : $"{versao} (a mais nova)"));

        // serviços
        var serv = Regex.Matches(s, @"^SERV=\[(ok|--)\]\s+(\S+)", RegexOptions.Multiline).Select(m => (ok: m.Groups[1].Value == "ok", nome: m.Groups[2].Value)).ToList();
        var parados = serv.Where(x => !x.ok).Select(x => x.nome).ToList();
        if (serv.Count == 0) itens.Add(new(G, "Serviços", EstadoItem.Aviso, "O comando \"servidor status\" não respondeu."));
        else if (parados.Count > 0)
            itens.Add(new(G, "Serviços", EstadoItem.Falha, "Parados: " + string.Join(", ", parados) + ".", "ligar o servidor", c => Comando(sv, "servidor start", "Servidor ligado", "Servidor ligado.", c)));
        else itens.Add(new(G, "Serviços", EstadoItem.Ok, string.Join(", ", serv.Select(x => x.nome)) + " rodando"));

        // painel
        var painel = Valor(s, "PAINEL");
        if (painel is "200" or "301" or "302" or "401" or "403") itens.Add(new(G, "Painel", EstadoItem.Ok, "responde dentro do aparelho"));
        else itens.Add(new(G, "Painel", EstadoItem.Falha, painel is "" or "000" ? "O painel não respondeu dentro do aparelho." : $"O painel respondeu com erro {painel}.",
            "religar o servidor", c => Comando(sv, "servidor restart", "Servidor ligado", "Servidor religado.", c)));

        // login travado por tentativas erradas
        if (int.TryParse(Valor(s, "BLOQ"), out var bloq) && bloq > 0)
            itens.Add(new(G, "Login", EstadoItem.Aviso, $"{bloq} endereço(s) estão bloqueados por errar a senha várias vezes (\"Muitas tentativas\").", "destravar o login", c => Destravar(sv, c)));
        else itens.Add(new(G, "Login", EstadoItem.Ok, "nenhum bloqueio por tentativas erradas"));

        // bateria (Android 10+ esconde do Termux; o modo-bateria lê pelo Termux:API)
        var mb = Valor(s, "MB");
        var nivel = (int?)null; string fonte = "";
        try
        {
            using var j = JsonDocument.Parse(Valor(s, "METRICAS") is { Length: > 0 } m ? m : "{}");
            if (j.RootElement.TryGetProperty("bateria", out var b))
            {
                if (b.TryGetProperty("nivel", out var n) && n.ValueKind == JsonValueKind.Number) nivel = n.GetInt32();
                if (b.TryGetProperty("fonte", out var f) && f.ValueKind == JsonValueKind.String) fonte = f.GetString() ?? "";
            }
        }
        catch { }
        if (!mb.Contains("ligado") || mb.Contains("desligado"))
            itens.Add(new(G, "Modo bateria", EstadoItem.Falha, "O vigia da bateria não está rodando: com a bateria fraca, nada desliga o servidor com cuidado.", "ligar o modo bateria", c => Comando(sv, "modo-bateria start; sleep 1; modo-bateria status", "modo-bateria: ligado", "Modo bateria ligado.", c)));
        else itens.Add(new(G, "Modo bateria", EstadoItem.Ok, "ligado"));
        if (nivel != null) itens.Add(new(G, "Leitura da bateria", EstadoItem.Ok, $"{nivel}%" + (fonte == "termux-api" ? " (pelo Termux:API)" : "")));
        else if (Valor(s, "METRICAS") == "")
            itens.Add(new(G, "Leitura da bateria", EstadoItem.Aviso, "Este servidor ainda não sabe ler a bateria nos Androids novos.", "atualizar o servidor", c => Atualizar(sv, c)));
        else if (Valor(s, "TAPI") != "1")
            itens.Add(new(G, "Leitura da bateria", EstadoItem.Falha, "O Android não deixa ler a bateria e falta o pacote termux-api dentro do Termux.", "instalar o termux-api no Termux",
                c => Comando(sv, "yes | pkg install -y termux-api >/dev/null 2>&1; modo-bateria stop >/dev/null 2>&1; modo-bateria start >/dev/null 2>&1; sleep 8; command -v termux-battery-status >/dev/null && echo instalado", "instalado", "termux-api instalado no Termux.", c, 10 * 60_000)));
        else
            itens.Add(new(G, "Leitura da bateria", EstadoItem.Aviso, "O Android não deixa ler a bateria. Precisa do app Termux:API no aparelho (veja o grupo \"Aparelho\") e do modo bateria religado.", "religar o modo bateria",
                c => Comando(sv, "modo-bateria stop >/dev/null 2>&1; modo-bateria start >/dev/null 2>&1; sleep 8; php ~/painel/api/index.php metricas", "\"nivel\":[0-9]", "Bateria lida pelo Termux:API.", c)));

        // tela remota
        var portas = Valor(s, "VNC");
        var vncOk = portas.Length == 2 && portas[0] == '1';
        if (Valor(s, "VNCSENHA") != "1")
            itens.Add(new(G, "Senha da tela remota", EstadoItem.Aviso, "O painel não tem a senha da tela remota (VNC_SENHA). O conserto da tela remota cria uma."));
        // a senha que o painel guarda precisa abrir o droidVNC (senão a tela no navegador pede senha e "reiniciar celular" falha)
        if (Valor(s, "VNCCHAVE") == "0") extra["vnc_sem_chave"] = "1";   // o servidor não consegue religar a tela sozinho
        if (vncOk && Valor(s, "VNCAUTH") == "recusada")
        {
            extra["vnc_senha_errada"] = "1";
            itens.Add(new(G, "Tela remota", EstadoItem.Falha, "O droidVNC-NG está ligado, mas com outra senha (sobra de uma instalação anterior): a tela no navegador e o \"reiniciar celular\" do painel não funcionam. Conecte o aparelho no cabo para o app consertar (veja \"Aparelho\")."));
            return false;
        }
        itens.Add(vncOk
            ? new(G, "Tela remota", EstadoItem.Ok, portas[1] == '1' ? "droidVNC-NG ligado (VNC e tela no navegador)" : "droidVNC-NG ligado (a tela no navegador ainda não abriu)")
            : new(G, "Tela remota", EstadoItem.Falha, "O droidVNC-NG não está ligado: \"abrir tela remota\" dá erro 502. Conecte o aparelho no cabo para o app consertar (veja \"Aparelho\")."));
        return vncOk;
    }

    // ------------------------------------------------------------------ ADB (cabo)

    /// <summary>O aparelho deste servidor no ADB, pelo modelo (ex.: "Samsung SM-X200" ↔ "SM X200").</summary>
    static async Task<AparelhoAdb?> AcharNoCabo(Servidor sv)
    {
        string? semFio; lock (SemFio) SemFio.TryGetValue(sv.Url, out semFio);
        if (!Adb.Disponivel) return semFio != null ? new AparelhoAdb(semFio, "device", "sem cabo (Wi-Fi)") : null;
        var lista = await Adb.Aparelhos();
        if (semFio != null && !lista.Any(a => a.Estado == "device" && a.Modelo != "" && Regex.Replace(sv.Aparelho.ToUpperInvariant(), "[^A-Z0-9]", "").Contains(Regex.Replace(a.Modelo.ToUpperInvariant(), "[^A-Z0-9]", ""))))
            return new AparelhoAdb(semFio, "device", "sem cabo (Wi-Fi)");   // conectado pela depuração sem fio
        static string N(string x) => Regex.Replace(x.ToUpperInvariant(), "[^A-Z0-9]", "");
        var alvo = N(sv.Aparelho);
        var achou = lista.Where(a => a.Modelo != "" && alvo != "" && alvo.Contains(N(a.Modelo))).ToList();
        if (achou.Count > 0) return achou.FirstOrDefault(a => a.Estado == "device") ?? achou[0];
        // sem modelo para comparar (servidor adicionado à mão): só se houver um aparelho, e ele tiver o Termux
        if (lista.Count(a => a.Estado == "device") == 1 && alvo == "")
        {
            var a = lista.First(x => x.Estado == "device");
            if ((await Adb.Shell(a.Serial, "pm list packages com.termux", 15_000)).Contains("package:com.termux")) return a;
        }
        return lista.Count == 1 && lista[0].Estado == "unauthorized" ? lista[0] : null;
    }

    static async Task ConferirAdb(Servidor sv, List<ItemDiagnostico> itens, bool? vncOk, bool vncSenhaErrada, bool vncSemChave, CancellationToken ct)
    {
        const string G = "Aparelho";
        AparelhoAdb? ap;
        try { ap = await AcharNoCabo(sv); }
        catch (Exception e) { itens.Add(new(G, "Cabo (ADB)", EstadoItem.Aviso, "Não consegui usar o ADB: " + e.Message)); return; }
        if (ap == null)
        {
            itens.Add(new(G, "Cabo (ADB)", EstadoItem.Aviso, $"Conecte {Aparelho(sv)} no cabo USB (com a depuração ligada) para conferir os apps e as permissões do Android, e consertar a tela remota. Longe do PC? Use \"Conectar sem cabo\", aqui embaixo."));
            return;
        }
        if (ap.Estado != "device")
        {
            itens.Add(new(G, "Cabo (ADB)", EstadoItem.Aviso, ap.Estado == "unauthorized"
                ? "O aparelho está no cabo, mas ainda não autorizou este PC: desbloqueie a tela dele e toque em \"Permitir\" (marque \"sempre permitir\"). Depois confira de novo."
                : $"O aparelho está no cabo, mas o ADB diz \"{ap.Estado}\". Tire e coloque o cabo e confira de novo."));
            return;
        }
        var serial = ap.Serial;
        itens.Add(new(G, Adb.EhRemoto(serial) ? "Sem cabo (depuração sem fio)" : "Cabo (ADB)", EstadoItem.Ok,
            Adb.EhRemoto(serial) ? "conectado pelo Wi-Fi do próprio aparelho" : $"{ap.Modelo} conectado"));

        var abi = await Adb.Prop(serial, "ro.product.cpu.abi");
        var pacotes = (await Adb.Shell(serial, "pm list packages", 30_000, ct)).Split('\n').Select(l => l.Trim().Replace("package:", "")).ToHashSet();
        var apps = Instalador.AppsDoServidor(abi);

        // apps
        foreach (var a in apps)
        {
            if (pacotes.Contains(a.Pacote)) { itens.Add(new(G, a.Nome, EstadoItem.Ok, "instalado")); continue; }
            if (a.Pacote == "com.termux")
            {
                itens.Add(new(G, a.Nome, EstadoItem.Falha, "O Termux não está instalado: o servidor não existe neste aparelho. Use \"Instalar num celular\"."));
                continue;
            }
            if (a.Pacote == Vnc) continue;   // a tela remota tem item próprio, logo abaixo (instala e configura junto)
            var por = a.Pacote switch
            {
                "com.termux.api" => "Sem ele, Android 10 ou mais novo não deixa o servidor ler a bateria.",
                "br.servidorcelular.painel" => "É o app do painel: abre o painel no próprio aparelho, como um app, e avisa se o servidor cair.",
                _ => "Sem ele, o servidor não liga sozinho quando o aparelho reinicia.",
            };
            var app = a;
            itens.Add(new(G, a.Nome, EstadoItem.Falha, "Não está instalado. " + por, $"instalar o {a.Nome}", async c =>
            {
                await Instalador.InstalarApp(serial, app, null, c);
                await Adb.Shell(serial, $"dumpsys deviceidle whitelist +{app.Pacote}", 15_000, c);
                return $"{app.Nome} instalado.";
            }));
        }

        // economia de bateria (o Android "dorme" os apps e derruba o servidor)
        var lista = await Adb.Shell(serial, "dumpsys deviceidle whitelist", 15_000, ct);
        var fora = apps.Where(a => (pacotes.Contains(a.Pacote)) && !lista.Contains("," + a.Pacote + ",")).Select(a => a.Pacote).ToList();
        if (fora.Count > 0)
            itens.Add(new(G, "Economia de bateria", EstadoItem.Falha, $"O Android pode pôr para dormir: {string.Join(", ", fora)}. Isso derruba o servidor com a tela apagada.", "tirar da economia de bateria", async c =>
            {
                foreach (var p in fora) await Adb.Shell(serial, $"dumpsys deviceidle whitelist +{p}", 15_000, c);
                return "Apps fora da economia de bateria.";
            }));
        else itens.Add(new(G, "Economia de bateria", EstadoItem.Ok, "os apps do servidor não dormem"));

        // tela acesa na tomada (o reinício pelo painel precisa dela)
        var acesa = (await Adb.Shell(serial, "settings get global stay_on_while_plugged_in", 15_000, ct)).Trim();
        if (acesa is "0" or "" or "null")
            itens.Add(new(G, "Tela acesa na tomada", EstadoItem.Aviso, "A tela apaga mesmo carregando: o reinício pelo painel não funciona assim.", "deixar a tela acesa na tomada",
                async c => { await Adb.Shell(serial, "settings put global stay_on_while_plugged_in 3", 15_000, c); return "Tela fica acesa na tomada."; }));
        else itens.Add(new(G, "Tela acesa na tomada", EstadoItem.Ok, "ligado"));

        // Android 12+: o "phantom process killer" mata processos do Termux (túnel, vigia...) quando eles passam de 32
        if (int.TryParse((await Adb.Prop(serial, "ro.build.version.sdk")), out var sdk) && sdk >= 31)
        {
            var monitor = (await Adb.Shell(serial, "settings get global settings_enable_monitor_phantom_procs", 15_000, ct)).Trim();
            var max = (await Adb.Shell(serial, "device_config get activity_manager max_phantom_processes", 15_000, ct)).Trim();
            if (monitor == "false" || max == "2147483647") itens.Add(new(G, "Limpeza de processos do Android", EstadoItem.Ok, "desligada para o Termux (o servidor não é derrubado)"));
            else itens.Add(new(G, "Limpeza de processos do Android", EstadoItem.Falha,
                "O Android 12 ou mais novo pode matar processos do servidor (túnel, vigia) sem aviso: o servidor some da internet até reiniciar o aparelho.",
                "desligar a limpeza de processos para o servidor",
                async c => { await Adb.Shell(serial, "device_config set_sync_disabled_for_tests persistent; device_config put activity_manager max_phantom_processes 2147483647; settings put global settings_enable_monitor_phantom_procs false", 15_000, c); return "O Android não derruba mais os processos do servidor."; }));
        }

        // tela remota: app + permissões + configuração + ligada
        var temVnc = pacotes.Contains(Vnc);
        var faltando = new List<string>();
        if (!temVnc) faltando.Add("o app droidVNC-NG não está instalado");
        else
        {
            if (!(await Adb.Shell(serial, $"appops get {Vnc} PROJECT_MEDIA", 15_000, ct)).Contains("allow")) faltando.Add("falta a permissão de captura de tela");
            if (!(await Adb.Shell(serial, "settings get secure enabled_accessibility_services", 15_000, ct)).Contains("droidvnc_ng")) faltando.Add("falta a permissão de acessibilidade (toques)");
        }
        if (vncSemChave && temVnc && faltando.Count == 0 && vncOk != false) faltando.Add("o servidor ainda não sabe religar a tela sozinho quando o Android a desliga");
        if (vncOk == false && faltando.Count == 0) faltando.Add(vncSenhaErrada ? "a senha do droidVNC-NG não é a do painel" : "o app está instalado mas não está ligado");
        var vncApp = apps.First(a => a.Pacote == Vnc);
        if (faltando.Count > 0)
            itens.Add(new(G, "Tela remota (droidVNC-NG)", EstadoItem.Falha, char.ToUpper(faltando[0][0]) + string.Join("; ", faltando)[1..] + ".",
                temVnc ? "reconfigurar e ligar a tela remota" : "instalar, configurar e ligar a tela remota",
                c => ConsertarTelaRemota(sv, serial, vncApp, !temVnc, c)));
        else itens.Add(new(G, "Tela remota (droidVNC-NG)", EstadoItem.Ok, vncOk == true ? "instalado, com permissões e ligado" : "instalado e com permissões"));
    }

    /// <summary>
    /// Instala (se falta) e configura o droidVNC-NG do zero: apaga a configuração antiga (a chave de acesso dela não é
    /// conhecida), dá as permissões, grava a configuração padrão (só por dentro do aparelho, com a senha que o painel
    /// já usa) e liga o servidor de tela pelo comando oficial do app (ACTION_START com a chave de acesso).
    /// </summary>
    static async Task<string> ConsertarTelaRemota(Servidor sv, string serial, Instalador.AppServidor app, bool instalar, CancellationToken ct)
    {
        if (instalar) await Instalador.InstalarApp(serial, app, null, ct);

        // a senha que o painel usa para abrir a tela (cria uma, se não houver)
        var senha = "";
        if (sv.TemAcessoSsh)
        {
            senha = Valor(await SshTexto(sv, "echo \"S=$(grep '^VNC_SENHA=' ~/painel/config.env | head -1 | cut -d= -f2-)\"", 30_000, ct), "S");
            if (senha == "")
            {
                senha = Senha(10);
                await SshTexto(sv, $"f=~/painel/config.env; touch $f; grep -q '^VNC_SENHA=' $f && sed -i 's/^VNC_SENHA=.*/VNC_SENHA={senha}/' $f || echo 'VNC_SENHA={senha}' >> $f", 30_000, ct);
            }
        }
        if (senha == "") senha = Senha(10);
        var chave = Senha(24);
        // guarda a chave no servidor: com ela o vigia religa a tela sozinho quando o Android derruba o droidVNC
        if (sv.TemAcessoSsh)
            await SshTexto(sv, $"f=~/painel/config.env; grep -q '^VNC_CHAVE=' $f && sed -i 's/^VNC_CHAVE=.*/VNC_CHAVE={chave}/' $f || echo 'VNC_CHAVE={chave}' >> $f", 30_000, ct);

        await Adb.Shell(serial, $"am force-stop {Vnc}; pm clear {Vnc}", 30_000, ct);
        await Adb.Shell(serial, $"appops set {Vnc} PROJECT_MEDIA allow; dumpsys deviceidle whitelist +{Vnc}", 15_000, ct);
        // Android 13+: o "pm clear" tira a permissão de notificação, e sem ela o droidVNC para numa tela pedindo a permissão
        await Adb.Shell(serial, $"pm grant {Vnc} android.permission.POST_NOTIFICATIONS 2>/dev/null; true", 15_000, ct);
        var acc = (await Adb.Shell(serial, "settings get secure enabled_accessibility_services", 15_000, ct)).Trim();
        if (!acc.Contains("droidvnc_ng"))
        {
            var novo = acc.Length > 0 && acc != "null" ? $"{Vnc}/.InputService:{acc}" : $"{Vnc}/.InputService";
            await Adb.Shell(serial, $"settings put secure enabled_accessibility_services {novo}; settings put secure accessibility_enabled 1", 15_000, ct);
        }
        var def = Path.Combine(Caminhos.Downloads, "defaults.json");
        await File.WriteAllTextAsync(def, JsonSerializer.Serialize(new
            { interfaceName = "lo", port = 5900, password = senha, accessKey = chave, startOnBoot = true, startOnBootDelay = 30 }), ct);
        await Adb.Shell(serial, $"mkdir -p /sdcard/Android/data/{Vnc}/files", 15_000, ct);
        var pr = await Adb.Push(serial, def, $"/sdcard/Android/data/{Vnc}/files/defaults.json", ct);
        File.Delete(def);

        const string X = "net.christianbeier.droidvnc_ng.EXTRA_";
        await Adb.Shell(serial, $"am start-foreground-service -n {Vnc}/.MainService -a net.christianbeier.droidvnc_ng.ACTION_START " +
            $"--es {X}ACCESS_KEY {chave} --es {X}PASSWORD {senha} --ei {X}PORT 5900 --es {X}INTERFACE lo --ez {X}FALLBACK_SCREEN_CAPTURE true", 20_000, ct);

        // confere pelo SSH se a porta abriu (até ~30 s)
        if (sv.TemAcessoSsh)
            for (int i = 0; i < 10; i++)
            {
                await Task.Delay(3000, ct);
                var r = await SshTexto(sv, "echo \"P=$(php -r '$a=@fsockopen(\"127.0.0.1\",5900,$e,$m,2); echo $a?1:0;')\"", 20_000, ct);
                if (Valor(r, "P") == "1") return "Tela remota ligada.";
            }
        // não abriu sozinha: abre o app na tela do aparelho para a pessoa tocar em "Iniciar"
        await Adb.Shell(serial, $"am start -n {Vnc}/.MainActivity", 15_000, ct);
        return (pr.Texto.Contains("pushed") ? "" : "Não consegui gravar a configuração da tela remota. ") +
               "Configurei a tela remota, mas ela não ligou sozinha: abri o droidVNC-NG no aparelho; toque em \"Iniciar\" (Start) e aceite o aviso de captura de tela.";
    }

    // ------------------------------------------------------------------ internet

    static async Task ConferirRede(Servidor sv, List<ItemDiagnostico> itens, string? dominio, CancellationToken ct)
    {
        const string G = "Internet";
        if (!Uri.TryCreate(sv.Url, UriKind.Absolute, out var u)) return;
        // servidor salvo pelo endereço de casa (192.168.x): confere o domínio público que o próprio servidor informa
        static bool Local(string h) => IPAddress.TryParse(h, out _) || !h.Contains('.') || h.EndsWith(".local");
        if (Local(u.Host) && dominio != null && !Local(dominio)) u = new Uri($"https://{dominio}/");
        var host = u.Host; var url = u.ToString();
        if (Local(host)) return;   // sem domínio conhecido: nada a conferir na internet

        IPAddress[] ips = [];
        try { ips = (await Dns.GetHostAddressesAsync(host, ct)).Where(i => i.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork).ToArray(); } catch { }
        if (ips.Length == 0)
        {
            // o IP certo é o mesmo dos outros servidores que passam pela mesma VPS
            string? ipVps = null;
            foreach (var o in Servidores.Lista.Where(o => o != sv && Uri.TryCreate(o.Url, UriKind.Absolute, out _)))
            {
                try
                {
                    var h = new Uri(o.Url).Host;
                    if (IPAddress.TryParse(h, out _)) continue;
                    var x = (await Dns.GetHostAddressesAsync(h, ct)).FirstOrDefault(i => i.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork);
                    if (x != null) { ipVps = x.ToString(); break; }
                }
                catch { }
            }
            // sem outro servidor com domínio salvo: o domínio "pai" (ex.: lab.exemplo.com.br) costuma apontar para a mesma VPS
            if (ipVps == null && host.Count(c => c == '.') >= 2)
                try { ipVps = (await Dns.GetHostAddressesAsync(host[(host.IndexOf('.') + 1)..], ct)).FirstOrDefault(i => i.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)?.ToString(); } catch { }
            var dom = host.Split('.');
            var raiz = dom.Length >= 3 && dom[^2].Length <= 3 ? string.Join('.', dom[^3..]) : string.Join('.', dom[^2..]);   // ex.: exemplo.com.br, exemplo.com
            var nome = host.EndsWith("." + raiz) ? host[..^(raiz.Length + 1)] : host;
            itens.Add(new(G, "Domínio (DNS)", EstadoItem.Falha,
                $"{host} ainda não existe na internet. No site onde o domínio {raiz} foi registrado (ex.: Registro.br), na zona de DNS, crie um registro do tipo A com o nome \"{nome}\" apontando para {(ipVps ?? "o IP da VPS")}" +
                (ipVps != null ? " (o mesmo dos outros servidores)" : "") + " e salve. Costuma valer em alguns minutos."));
            return;
        }
        itens.Add(new(G, "Domínio (DNS)", EstadoItem.Ok, $"{host} → {string.Join(", ", ips.Select(i => i.ToString()))}"));

        if (u.Scheme != "https") return;
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(TimeSpan.FromSeconds(20));
            using var r = await Rede.Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cts.Token);
            var cod = (int)r.StatusCode;
            itens.Add(cod < 500
                ? new(G, "HTTPS", EstadoItem.Ok, $"responde ({cod}) com certificado válido")
                : new(G, "HTTPS", EstadoItem.Falha, cod == 502
                    ? "A VPS respondeu, mas não chegou no aparelho (erro 502): o túnel do aparelho está desligado ou o painel parou."
                    : $"Respondeu com erro {cod}."));
        }
        catch (HttpRequestException e) when (e.InnerException is AuthenticationException || e.Message.Contains("SSL", StringComparison.OrdinalIgnoreCase))
        {
            itens.Add(new(G, "HTTPS", EstadoItem.Aviso, "O domínio já aponta certo, mas o certificado HTTPS ainda não saiu. Ele é emitido sozinho na VPS alguns minutos depois do DNS valer; confira de novo daqui a pouco."));
        }
        catch (Exception e)
        {
            itens.Add(new(G, "HTTPS", EstadoItem.Falha, "Não respondeu: " + (e is TaskCanceledException ? "tempo esgotado" : e.Message)));
        }
    }

    // ------------------------------------------------------------------ consertos pelo SSH

    /// <summary>Roda o comando pelo SSH e confere a saída (esperado é uma expressão regular). Devolve o texto de sucesso.</summary>
    static async Task<string> Comando(Servidor sv, string comando, string esperado, string feito, CancellationToken ct, int timeoutMs = 120_000)
    {
        var s = await SshTexto(sv, comando, timeoutMs, ct);
        if (!Regex.IsMatch(s, esperado)) throw new InvalidOperationException("Não deu certo: " + Resumo(s));
        return feito;
    }

    static Task<string> Atualizar(Servidor sv, CancellationToken ct)
        => Comando(sv, "atualizar-servidor 2>&1 | tail -3", "atualizado para", "Servidor atualizado.", ct, 15 * 60_000);

    static Task<string> Destravar(Servidor sv, CancellationToken ct) => Comando(sv, """
        php -r '$f=getenv("HOME")."/painel/data/bloqueio.json"; if (is_file($f)) { $x=json_decode((string)file_get_contents($f),true) ?: []; $x["ips"]=[]; file_put_contents($f, json_encode($x, JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE)); } echo "DESTRAVADO";'
        """, "DESTRAVADO", "Login destravado.", ct);

    // ------------------------------------------------------------------ apoio

    static async Task<string?> UltimaVersao(CancellationToken ct)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(TimeSpan.FromSeconds(15));
            using var j = JsonDocument.Parse(await Rede.Http.GetStringAsync($"https://api.github.com/repos/{Repo}/releases/latest", cts.Token));
            return (j.RootElement.GetProperty("tag_name").GetString() ?? "").TrimStart('v');
        }
        catch { return null; }
    }

    static int Comparar(string a, string b)
    {
        Version.TryParse(Regex.Replace(a, "[^0-9.]", ""), out var va); Version.TryParse(Regex.Replace(b, "[^0-9.]", ""), out var vb);
        return (va ?? new Version(0, 0)).CompareTo(vb ?? new Version(0, 0));
    }

    static string Resumo(string s)
    {
        var l = s.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(x => !x.StartsWith("Warning:")).TakeLast(2);
        var t = string.Join(" ", l);
        return t.Length > 200 ? t[..200] + "…" : t.Length == 0 ? "sem resposta" : t;
    }

    static string Aparelho(Servidor sv) => sv.Aparelho.Trim() != "" ? sv.Aparelho : "o aparelho";

    const string Letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    static string Senha(int n)
    {
        var s = new StringBuilder(n);
        for (int i = 0; i < n; i++) s.Append(Letras[System.Security.Cryptography.RandomNumberGenerator.GetInt32(Letras.Length)]);
        return s.ToString();
    }
}
