using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;

namespace ServidorCelular.Servicos;

/// <summary>Onde o app guarda e procura as coisas.</summary>
public static class Caminhos
{
    /// <summary>%LOCALAPPDATA%\ServidorCelular — downloads, backups, logs, lista de servidores, credenciais.</summary>
    public static readonly string Dados = Criar(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ServidorCelular"));
    public static readonly string Logs = Criar(Path.Combine(Dados, "logs"));
    public static readonly string Backups = Criar(Path.Combine(Dados, "backups"));
    public static readonly string Downloads = Criar(Path.Combine(Dados, "downloads"));
    /// <summary>Ferramentas baixadas pelo app (quando o Setup não trouxe).</summary>
    public static readonly string FerramentasBaixadas = Criar(Path.Combine(Dados, "ferramentas"));
    /// <summary>Ferramentas que vêm junto no Setup (ADB, scrcpy).</summary>
    public static readonly string FerramentasDoSetup = Path.Combine(AppContext.BaseDirectory, "ferramentas");
    /// <summary>Arquivos do servidor que vão para o celular (pacote do projeto, listas de limpeza).</summary>
    public static readonly string Projeto = Path.Combine(AppContext.BaseDirectory, "projeto");

    static string Criar(string p) { Directory.CreateDirectory(p); return p; }

    /// <summary>Rodando de dentro do repositório (desenvolvimento): a raiz do projeto servidor-celular.</summary>
    public static string? RaizDoRepositorio()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d != null)
        {
            if (File.Exists(Path.Combine(d.FullName, "celular", "iniciar-do-pc.sh"))) return d.FullName;
            d = d.Parent;
        }
        return null;
    }
}

public record Saida(int Codigo, string Texto)
{
    public bool Ok => Codigo == 0;
}

public static class Processo
{
    /// <summary>Roda um programa sem janela e devolve código + saída (stdout e stderr juntos).</summary>
    public static async Task<Saida> Rodar(string exe, string args, int timeoutMs = 60_000, string? pasta = null, CancellationToken ct = default)
    {
        var psi = new ProcessStartInfo(exe, args)
        {
            RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
        };
        if (pasta != null) psi.WorkingDirectory = pasta;
        using var p = new Process { StartInfo = psi };
        var sb = new StringBuilder();
        p.OutputDataReceived += (_, e) => { if (e.Data != null) lock (sb) sb.AppendLine(e.Data); };
        p.ErrorDataReceived += (_, e) => { if (e.Data != null) lock (sb) sb.AppendLine(e.Data); };
        try { p.Start(); } catch (Exception ex) { return new Saida(-1, ex.Message); }
        p.BeginOutputReadLine(); p.BeginErrorReadLine();
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(timeoutMs);
        try { await p.WaitForExitAsync(cts.Token); }
        catch (OperationCanceledException) { try { p.Kill(true); } catch { } return new Saida(-2, "tempo esgotado: " + sb); }
        p.WaitForExit();
        lock (sb) return new Saida(p.ExitCode, sb.ToString().TrimEnd());
    }

    /// <summary>Abre um programa numa janela própria (terminal, scrcpy, pasta…).</summary>
    public static void Abrir(string exe, string args = "", string? pasta = null)
    {
        var psi = new ProcessStartInfo(exe, args) { UseShellExecute = true };
        if (pasta != null) psi.WorkingDirectory = pasta;
        Process.Start(psi);
    }

    public static void AbrirUrl(string url) => Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
}

public static class Rede
{
    public static readonly HttpClient Http = Criar();

    static HttpClient Criar()
    {
        var h = new HttpClient(new HttpClientHandler { AllowAutoRedirect = true }) { Timeout = TimeSpan.FromMinutes(10) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("servidor-celular-windows/2.1");
        return h;
    }

    /// <summary>Baixa um arquivo mostrando o progresso (0..1).</summary>
    public static async Task Baixar(string url, string destino, IProgress<double>? progresso = null, CancellationToken ct = default)
    {
        using var r = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
        r.EnsureSuccessStatusCode();
        var total = r.Content.Headers.ContentLength ?? 0;
        var tmp = destino + ".parcial";
        await using (var src = await r.Content.ReadAsStreamAsync(ct))
        await using (var dst = File.Create(tmp))
        {
            var buf = new byte[81920]; long lido = 0; int n;
            while ((n = await src.ReadAsync(buf, ct)) > 0)
            {
                await dst.WriteAsync(buf.AsMemory(0, n), ct); lido += n;
                if (total > 0) progresso?.Report((double)lido / total);
            }
        }
        File.Move(tmp, destino, true);
    }

    /// <summary>URL do primeiro arquivo da última versão de um repositório do GitHub que passa no filtro.</summary>
    public static async Task<(string nome, string url)> UltimaVersaoGitHub(string repo, Func<string, bool> filtro, CancellationToken ct = default)
    {
        var json = await Http.GetStringAsync($"https://api.github.com/repos/{repo}/releases/latest", ct);
        using var doc = System.Text.Json.JsonDocument.Parse(json);
        foreach (var a in doc.RootElement.GetProperty("assets").EnumerateArray())
        {
            var nome = a.GetProperty("name").GetString() ?? "";
            if (filtro(nome)) return (nome, a.GetProperty("browser_download_url").GetString()!);
        }
        throw new InvalidOperationException($"Não achei o arquivo certo na última versão de {repo}.");
    }
}

public static class Formatar
{
    public static string Bytes(double b)
    {
        string[] u = ["B", "KB", "MB", "GB", "TB"]; int i = 0;
        while (b >= 1024 && i < u.Length - 1) { b /= 1024; i++; }
        return $"{b:0.#} {u[i]}";
    }
}
