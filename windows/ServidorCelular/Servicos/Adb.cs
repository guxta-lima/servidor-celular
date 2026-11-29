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
        => (await Rodar($"-s {serial} shell {Aspas(comando)}", timeoutMs, ct)).Texto;

    public static Task<Saida> Push(string serial, string local, string remoto, CancellationToken ct = default)
        => Rodar($"-s {serial} push \"{local}\" \"{remoto}\"", 10 * 60_000, ct);

    public static Task<Saida> Instalar(string serial, string apk, CancellationToken ct = default)
        => Rodar($"-s {serial} install -r -g \"{apk}\"", 10 * 60_000, ct);

    public static async Task<string> Prop(string serial, string nome) => (await Shell(serial, "getprop " + nome, 15_000)).Trim();

    /// <summary>Passa o comando inteiro como um argumento para o "adb shell".</summary>
    static string Aspas(string s) => "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
}
