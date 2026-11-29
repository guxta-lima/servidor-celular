using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

/// <summary>
/// Avisos do vigia do servidor no celular do dia a dia, pelo app ntfy (grátis, sem cadastro).
/// O servidor manda POST em https://ntfy.sh/&lt;tópico&gt;; a configuração fica nele, em ~/painel/data/avisos.json.
/// Aqui: ler/criar o tópico pelo SSH, mandar um aviso de teste e conversar com o app ntfy pelo ADB.
/// </summary>
public static partial class Avisos
{
    public const string PacoteNtfy = "io.heckel.ntfy";
    public const string ServidorPadrao = "https://ntfy.sh";
    public const string LojaApp = "market://details?id=" + PacoteNtfy;
    public const string LojaWeb = "https://play.google.com/store/apps/details?id=" + PacoteNtfy;
    const string Arquivo = "painel/data/avisos.json";   // relativo à pasta do usuário no Termux

    /// <summary>Mesma regra do painel: letras, números, - e _ (6 a 64).</summary>
    [GeneratedRegex(@"^[A-Za-z0-9_-]{6,64}$")]
    public static partial Regex TopicoValido();

    public static string NovoTopico() => "servidor-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(6)).ToLowerInvariant();

    // ------------------------------------------------------------------ no servidor (SSH)

    public record Leitura(bool Conectou, string Topico, string ServidorNtfy, string Erro);

    /// <summary>Lê o tópico do ntfy no avisos.json do servidor. Sem o arquivo (ou sem tópico) = conectou, tópico vazio.</summary>
    public static async Task<Leitura> LerDoServidor(Servidor s, CancellationToken ct = default)
    {
        if (Backups.Conexao(s) is not { } c) return new(false, "", ServidorPadrao, "falta configurar o acesso SSH");
        if (Ferramentas.Ssh is not { } ssh) return new(false, "", ServidorPadrao, "falta o cliente SSH do Windows (veja Dependências)");
        var r = await Processo.Rodar(ssh, $"{c.ssh} {c.alvo} \"cat {Arquivo} 2>/dev/null; true\"", 40_000, ct: ct);
        if (!r.Ok) { Registro.Erro($"avisos {s.Nome}: ler tópico", r.Texto); return new(false, "", ServidorPadrao, "não conectou pelo SSH"); }
        var (topico, servidor) = Ler(r.Texto);
        return new(true, topico, servidor, "");
    }

    static (string topico, string servidor) Ler(string json)
    {
        var i = json.IndexOf('{');
        if (i < 0) return ("", ServidorPadrao);
        try
        {
            using var d = JsonDocument.Parse(json[i..]);
            string Campo(string n) => d.RootElement.TryGetProperty(n, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()!.Trim() : "";
            var t = Campo("ntfy_topico"); var sv = Campo("ntfy_servidor").TrimEnd('/');
            return (TopicoValido().IsMatch(t) ? t : "", sv.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? sv : ServidorPadrao);
        }
        catch (JsonException) { return ("", ServidorPadrao); }
    }

    /// <summary>
    /// Grava o tópico no avisos.json do servidor, sem perder as outras chaves (Telegram, nível…), com chmod 600.
    /// Se o servidor já tiver um tópico, mantém o dele e devolve esse.
    /// </summary>
    public static async Task<string> GravarNoServidor(Servidor s, string topico, CancellationToken ct = default)
    {
        if (!TopicoValido().IsMatch(topico)) throw new ArgumentException("Tópico inválido: use letras, números, - e _ (6 a 64).");
        if (Backups.Conexao(s) is not { } c) throw new InvalidOperationException("Falta configurar o acesso SSH.");
        var ssh = Ferramentas.Ssh ?? throw new InvalidOperationException("Falta o cliente SSH do Windows (veja Dependências).");
        // o script vai em base64: nada de aspas passando por Windows → ssh → bash
        var php = $$"""
            <?php
            $f = getenv('HOME') . '/{{Arquivo}}';
            $c = is_file($f) ? json_decode((string)file_get_contents($f), true) : [];
            if (!is_array($c)) $c = [];
            if (!empty($c['ntfy_topico'])) { echo 'TOPICO=' . $c['ntfy_topico']; exit(0); }
            $c['ntfy_topico'] = '{{topico}}';
            if (empty($c['ntfy_servidor'])) $c['ntfy_servidor'] = '{{ServidorPadrao}}';
            if (!is_dir(dirname($f))) mkdir(dirname($f), 0700, true);
            $tmp = $f . '.tmp';
            if (file_put_contents($tmp, json_encode($c, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) === false) exit(3);
            chmod($tmp, 0600);
            if (!rename($tmp, $f)) exit(4);
            echo 'TOPICO=' . $c['ntfy_topico'];
            """;
        var b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(php));
        var r = await Processo.Rodar(ssh, $"{c.ssh} {c.alvo} \"echo {b64} | base64 -d | php\"", 40_000, ct: ct);
        var m = Regex.Match(r.Texto, @"TOPICO=([A-Za-z0-9_-]{6,64})");
        if (!r.Ok || !m.Success)
        {
            Registro.Erro($"avisos {s.Nome}: gravar tópico", r.Texto);
            throw new InvalidOperationException(r.Codigo == 255 || r.Codigo < 0 ? "Não conectou pelo SSH." : "Não consegui gravar o tópico no servidor.");
        }
        return m.Groups[1].Value;
    }

    // ------------------------------------------------------------------ aviso de teste (direto do PC)

    public static async Task EnviarTeste(string servidorNtfy, string topico, string nomeServidor, CancellationToken ct = default)
    {
        using var msg = new HttpRequestMessage(HttpMethod.Post, $"{servidorNtfy.TrimEnd('/')}/{topico}")
        {
            Content = new StringContent("Se você está lendo isto, os avisos do servidor chegam aqui.", Encoding.UTF8, "text/plain"),
        };
        msg.Headers.TryAddWithoutValidation("Title", Cabecalho($"Teste de aviso ({nomeServidor})"));
        msg.Headers.TryAddWithoutValidation("Tags", "white_check_mark");
        using var r = await Rede.Http.SendAsync(msg, ct);
        if (!r.IsSuccessStatusCode) throw new InvalidOperationException($"O ntfy recusou o aviso de teste (HTTP {(int)r.StatusCode}).");
    }

    /// <summary>Cabeçalho HTTP só aceita ASCII: com acento, vai no formato RFC 2047 (o ntfy entende).</summary>
    static string Cabecalho(string t) => t.All(ch => ch < 128) ? t : $"=?UTF-8?B?{Convert.ToBase64String(Encoding.UTF8.GetBytes(t))}?=";

    // ------------------------------------------------------------------ no celular (ADB)
    // Só o necessário: saber se o ntfy está instalado, abrir a Play Store / o ntfy e ler as notificações DO NTFY.

    public static async Task<bool> NtfyInstalado(string serial, CancellationToken ct = default)
        => Regex.IsMatch(await Adb.Shell(serial, $"pm list packages {PacoteNtfy}", 15_000, ct), $@"^package:{Regex.Escape(PacoteNtfy)}\s*$", RegexOptions.Multiline);

    /// <summary>Acende a tela e abre a página do ntfy na Play Store (ou no navegador, se não houver Play Store).</summary>
    public static async Task AbrirLoja(string serial, CancellationToken ct = default)
    {
        var temLoja = (await Adb.Shell(serial, "pm list packages com.android.vending", 15_000, ct)).Contains("package:com.android.vending");
        await Adb.Shell(serial, $"input keyevent KEYCODE_WAKEUP; am start -a android.intent.action.VIEW -d '{(temLoja ? LojaApp : LojaWeb)}'", 15_000, ct);
    }

    /// <summary>Abre o tópico no ntfy pelo link ntfy://… (o app abre o tópico e se inscreve nele).</summary>
    public static async Task AbrirTopico(string serial, string servidorNtfy, string topico, CancellationToken ct = default)
    {
        var host = Uri.TryCreate(servidorNtfy, UriKind.Absolute, out var u) ? u.Authority : "ntfy.sh";
        var r = await Adb.Shell(serial, $"input keyevent KEYCODE_WAKEUP; am start -a android.intent.action.VIEW -d 'ntfy://{host}/{topico}' {PacoteNtfy}", 15_000, ct);
        if (r.Contains("Error", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("O ntfy não abriu o link do tópico: " + r.Trim());
    }

    /// <summary>
    /// Sai da tela do tópico indo para a tela inicial: com a tela do tópico aberta, o ntfy mostra o aviso
    /// na lista e não solta notificação — e é a notificação que o teste confere.
    /// </summary>
    public static Task IrParaInicio(string serial, CancellationToken ct = default)
        => Adb.Shell(serial, "am start -a android.intent.action.MAIN -c android.intent.category.HOME", 15_000, ct);

    /// <summary>Acende a tela (sem desbloquear).</summary>
    public static Task AcenderTela(string serial, CancellationToken ct = default) => Adb.Shell(serial, "input keyevent KEYCODE_WAKEUP", 15_000, ct);

    /// <summary>
    /// A tela de bloqueio está na frente? Importa: aberto por trás do bloqueio, o ntfy dá a tela do tópico
    /// como "aberta" e para de soltar notificação dele até o app ser reaberto.
    /// </summary>
    public static async Task<bool> Bloqueado(string serial, CancellationToken ct = default)
    {
        var t = await Adb.Shell(serial, "dumpsys window | grep -E 'isKeyguardShowing=|mShowingLockscreen='", 15_000, ct);
        return Regex.IsMatch(t, @"(isKeyguardShowing|mShowingLockscreen)=true");
    }

    /// <summary>Android 13+: o ntfy tem a permissão de mostrar notificações? (null = não se aplica/não deu para saber)</summary>
    public static async Task<bool?> PodeNotificar(string serial, CancellationToken ct = default)
    {
        var t = await Adb.Shell(serial, $"dumpsys package {PacoteNtfy} | grep 'POST_NOTIFICATIONS: granted='", 15_000, ct);
        var m = Regex.Match(t, @"POST_NOTIFICATIONS: granted=(true|false)");
        return m.Success ? m.Groups[1].Value == "true" : null;
    }

    /// <summary>
    /// Notificações do ntfy que estão na barra do celular: chave → texto do bloco.
    /// O filtro roda NO celular (awk): só os blocos com pkg=io.heckel.ntfy saem do aparelho; as notificações
    /// de outros apps nunca chegam ao PC. Nada disto vai para os registros.
    /// </summary>
    public static async Task<Dictionary<string, string>> NotificacoesDoNtfy(string serial, CancellationToken ct = default)
    {
        // sem barra invertida no comando (o Adb.Shell não a passa intacta): [(] em vez de \(
        var awk = $"/NotificationRecord[(]/ {{ p = index($0, \"pkg={PacoteNtfy} \") > 0; ind = match($0, /[^ ]/) }} " +
                  "!/NotificationRecord[(]/ { if (p && match($0, /[^ ]/) <= ind) p = 0 } p";
        var t = await Adb.Shell(serial, $"dumpsys notification --noredact | awk '{awk}'", 30_000, ct);
        var r = new Dictionary<string, string>();
        string? chave = null; var bloco = new StringBuilder();
        void Fechar() { if (chave != null) r[chave] = bloco.ToString(); bloco.Clear(); }
        foreach (var l in t.Split('\n'))
        {
            if (l.Contains("NotificationRecord("))
            {
                Fechar();
                var m = Regex.Match(l, @"key=([^\s:]+)");
                chave = m.Success ? m.Groups[1].Value : l.Trim();
            }
            if (chave != null) bloco.AppendLine(l);
        }
        Fechar();
        return r;
    }
}
