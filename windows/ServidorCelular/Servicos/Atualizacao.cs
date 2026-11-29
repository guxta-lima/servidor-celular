using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;

namespace ServidorCelular.Servicos;

/// <summary>Uma versão do app publicada no GitHub que é mais nova que a instalada.</summary>
public record VersaoNova(Version Versao, string Tag, string Pagina, string? SetupNome, string? SetupUrl, long Tamanho)
{
    public string Texto => $"{Versao.Major}.{Versao.Minor}.{Versao.Build}";
}

public enum ResultadoConsulta { MaisNova, Disponivel, SemResposta }

/// <summary>Procura versão nova do app no GitHub (ao abrir e a cada 6 h) e instala pelo Setup, em silêncio.</summary>
public static class Atualizacao
{
    const string Repo = "guxta-lima/servidor-celular";
    static readonly string ArquivoAvisada = Path.Combine(Caminhos.Dados, "versao-avisada.txt");
    static System.Threading.Timer? _timer;

    /// <summary>Modo de teste (variável SERVIDOR_CELULAR_TESTE=1): roda ao lado do app instalado e não executa o Setup baixado.</summary>
    public static bool Teste => Environment.GetEnvironmentVariable("SERVIDOR_CELULAR_TESTE") == "1";

    /// <summary>Versão deste app (major.minor.build). Em teste, SERVIDOR_CELULAR_VERSAO=2.0.0 finge uma versão mais velha.</summary>
    public static Version Atual
    {
        get
        {
            if (Teste && Version.TryParse(Environment.GetEnvironmentVariable("SERVIDOR_CELULAR_VERSAO"), out var f)) return Tres(f);
            return Tres(typeof(Atualizacao).Assembly.GetName().Version ?? new Version(0, 0, 0));
        }
    }

    public static string AtualTexto => $"{Atual.Major}.{Atual.Minor}.{Atual.Build}";

    /// <summary>Versão nova encontrada na última consulta (null = nenhuma ou ainda não consultou).</summary>
    public static VersaoNova? Disponivel { get; private set; }
    /// <summary>Dispara (fora da thread da tela) quando a consulta termina.</summary>
    public static event Action? Mudou;
    public static bool Baixando { get; private set; }

    static Version Tres(Version v) => new(v.Major, v.Minor, Math.Max(v.Build, 0));

    public static void Iniciar() => _timer ??= new System.Threading.Timer(_ => _ = Consultar(true), null, TimeSpan.FromSeconds(5), TimeSpan.FromHours(6));

    /// <summary>Consulta a última versão. Falha de rede não mostra erro: devolve SemResposta e fica registrada no log.</summary>
    public static async Task<ResultadoConsulta> Consultar(bool avisarNaBandeja)
    {
        try
        {
            var json = await Rede.Http.GetStringAsync($"https://api.github.com/repos/{Repo}/releases/latest");
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            var tag = r.GetProperty("tag_name").GetString() ?? "";
            if (!Version.TryParse(tag.TrimStart('v', 'V'), out var v)) return ResultadoConsulta.SemResposta;
            v = Tres(v);
            if (v <= Atual)
            {
                Disponivel = null; Mudou?.Invoke();
                return ResultadoConsulta.MaisNova;
            }
            string? nome = null, url = null; long tam = 0;
            foreach (var a in r.GetProperty("assets").EnumerateArray())
            {
                var n = a.GetProperty("name").GetString() ?? "";
                if (n.StartsWith("ServidorCelular-Setup-", StringComparison.OrdinalIgnoreCase) && n.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                {
                    nome = n; url = a.GetProperty("browser_download_url").GetString();
                    tam = a.TryGetProperty("size", out var s) ? s.GetInt64() : 0;
                    break;
                }
            }
            var pagina = r.TryGetProperty("html_url", out var h) ? h.GetString() ?? "" : $"https://github.com/{Repo}/releases/latest";
            Disponivel = new VersaoNova(v, tag, pagina, nome, url, tam);
            Mudou?.Invoke();
            if (avisarNaBandeja) AvisarUmaVez(Disponivel);
            return ResultadoConsulta.Disponivel;
        }
        catch (Exception e)
        {
            Registro.Erro("atualização: consulta", e);
            return ResultadoConsulta.SemResposta;
        }
    }

    static void AvisarUmaVez(VersaoNova n)
    {
        try
        {
            if (File.Exists(ArquivoAvisada) && File.ReadAllText(ArquivoAvisada).Trim() == n.Tag) return;
            File.WriteAllText(ArquivoAvisada, n.Tag);
        }
        catch { }
        Application.Current?.Dispatcher.Invoke(() =>
            App.Avisar($"Versão {n.Texto} disponível", "Abra o app e clique em Atualizar agora. Leva um minuto."));
    }

    /// <summary>Baixa o Setup da versão nova (progresso 0..1), roda em silêncio e fecha o app. O Setup reabre o app no fim.</summary>
    public static async Task Instalar(IProgress<double>? progresso = null)
    {
        var n = Disponivel ?? throw new InvalidOperationException("Nenhuma versão nova encontrada.");
        if (n.SetupUrl == null || n.SetupNome == null) throw new InvalidOperationException("Esta versão não trouxe o instalador. Baixe pela página da versão.");
        if (Baixando) return;
        Baixando = true;
        try
        {
            var destino = Path.Combine(Caminhos.Downloads, n.SetupNome);
            // já baixado inteiro antes? reaproveita
            if (!(File.Exists(destino) && n.Tamanho > 0 && new FileInfo(destino).Length == n.Tamanho))
                await Rede.Baixar(n.SetupUrl, destino, progresso);
            progresso?.Report(1);
            if (Teste)
            {
                Registro.Info($"atualização (teste): {destino} baixado ({Formatar.Bytes(new FileInfo(destino).Length)}); Setup não executado");
                Ui.Aviso("Modo de teste", $"Setup baixado em {destino}. Não foi executado.", Wpf.Ui.Controls.ControlAppearance.Info, 10);
                return;
            }
            // o Setup fecha o app (taskkill) e o reabre ao terminar
            Process.Start(new ProcessStartInfo(destino, "/SILENT /SUPPRESSMSGBOXES /NORESTART") { UseShellExecute = true });
            Application.Current?.Dispatcher.Invoke(App.Sair);
        }
        finally { Baixando = false; }
    }
}

/// <summary>Registro de erros do app (logs\erros.log), sem incomodar a pessoa.</summary>
public static class Registro
{
    static readonly object Trava = new();

    public static void Erro(string onde, Exception e) => Escrever($"{onde}: {e.Message}");
    public static void Erro(string onde, string texto) => Escrever($"{onde}: {texto}");
    public static void Info(string texto) => Escrever(texto);

    static void Escrever(string linha)
    {
        try { lock (Trava) File.AppendAllText(Path.Combine(Caminhos.Logs, "erros.log"), $"{DateTime.Now:s} {linha}\n\n"); }
        catch { }
    }
}
