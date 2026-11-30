using System.IO;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

public record AparelhoAdb(string Serial, string Estado, string Modelo);

/// <summary>Conversa com o celular pelo ADB.</summary>
public static class Adb
{
    static readonly SemaphoreSlim Trava = new(1, 1);   // o adb.exe não gosta de muitas chamadas ao mesmo tempo

    public static bool Disponivel => Ferramentas.Adb != null;

    public static async Task<Saida> Rodar(string args, int timeoutMs = 60_000, CancellationToken ct = default)
    {
        var adb = Ferramentas.Adb ?? throw new InvalidOperationException("O ADB não está instalado. Vá em Dependências.");
        await Trava.WaitAsync(ct);
        try { return await Processo.Rodar(adb, args, timeoutMs, ct: ct); }
        finally { Trava.Release(); }
    }

    public static async Task<List<AparelhoAdb>> Aparelhos()
    {
        var r = await Rodar("devices -l", 15_000);
        var lista = new List<AparelhoAdb>();
        foreach (var l in r.Texto.Split('\n'))
        {
            var m = Regex.Match(l.Trim(), @"^(\S+)\s+(device|unauthorized|offline|authorizing|no permissions)\b(.*)$");
            if (!m.Success) continue;
            var modelo = Regex.Match(m.Groups[3].Value, @"model:(\S+)").Groups[1].Value.Replace('_', ' ');
            lista.Add(new AparelhoAdb(m.Groups[1].Value, m.Groups[2].Value, modelo));
        }
        return lista;
    }

    public static async Task<string> Shell(string serial, string comando, int timeoutMs = 60_000, CancellationToken ct = default)
        => EhRemoto(serial) ? (await Remota(serial, $"adb -s {{ALVO}} shell {Sq(comando)}", timeoutMs, ct)).Texto
                            : (await Rodar($"-s {serial} shell {Aspas(comando)}", timeoutMs, ct)).Texto;

    public static Task<Saida> Push(string serial, string local, string remoto, CancellationToken ct = default)
    {
        if (!EhRemoto(serial)) return Rodar($"-s {serial} push \"{local}\" \"{remoto}\"", 10 * 60_000, ct);
        // sem cabo: o arquivo (pequeno: configurações) vai junto do comando, em base64
        var b64 = Convert.ToBase64String(File.ReadAllBytes(local));
        return Remota(serial, $"t=$TMPDIR/push.$$; echo {b64} | base64 -d > $t; adb -s {{ALVO}} push $t {Sq(remoto)}; rm -f $t", 2 * 60_000, ct);
    }

    public static Task<Saida> Instalar(string serial, string apk, CancellationToken ct = default)
        => Rodar($"-s {serial} install -r -g \"{apk}\"", 10 * 60_000, ct);

    /// <summary>Sem cabo: o próprio aparelho baixa o APK (do GitHub oficial) e instala.</summary>
    public static Task<Saida> InstalarDaInternet(string serial, string url, string arquivo, CancellationToken ct = default)
        => Remota(serial, $"t=$TMPDIR/{Regex.Replace(arquivo, "[^A-Za-z0-9._+-]", "_")}; curl -fsL -o $t {Sq(url)} && adb -s {{ALVO}} install -r -g $t; rm -f $t", 10 * 60_000, ct);

    // ---------- ADB sem cabo ----------
    // Quando o aparelho não está no cabo, o "adb" roda no Termux do próprio aparelho, ligado à depuração sem fio do
    // Android, e o PC conversa com ele pelo SSH do servidor. O serial fica "wifi:IP:PORTA".
    public record Remoto(Servidor Servidor, string Alvo);
    static readonly Dictionary<string, Remoto> Remotos = [];
    /// <summary>Roda um script no servidor pelo SSH (o Diagnóstico liga isto).</summary>
    public static Func<Servidor, string, int, CancellationToken, Task<Saida>>? SshRodar;
    public static string RegistrarRemoto(Servidor sv, string alvo) { var s = "wifi:" + alvo; lock (Remotos) Remotos[s] = new(sv, alvo); return s; }
    public static bool EhRemoto(string serial) { lock (Remotos) return Remotos.ContainsKey(serial); }
    public static void EsquecerRemoto(string serial) { lock (Remotos) Remotos.Remove(serial); }
    static async Task<Saida> Remota(string serial, string script, int timeoutMs, CancellationToken ct)
    {
        Remoto r; lock (Remotos) r = Remotos[serial];
        if (SshRodar == null) throw new InvalidOperationException("O ADB sem cabo não está disponível.");
        return await SshRodar(r.Servidor, script.Replace("{ALVO}", r.Alvo), timeoutMs, ct);
    }
    /// <summary>Aspas simples do bash (o comando vai inteiro para o "adb shell" no aparelho).</summary>
    static string Sq(string s) => "'" + s.Replace("'", "'\\''") + "'";

    public static async Task<string> Prop(string serial, string nome) => (await Shell(serial, "getprop " + nome, 15_000)).Trim();

    /// <summary>Passa o comando inteiro como um argumento para o "adb shell".</summary>
    static string Aspas(string s) => "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
}
