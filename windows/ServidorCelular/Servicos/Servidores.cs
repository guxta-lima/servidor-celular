using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Windows;

namespace ServidorCelular.Servicos;

public class Servidor : INotifyPropertyChanged
{
    public string Nome { get; set; } = "";
    public string Url { get; set; } = "";
    public string Aparelho { get; set; } = "";     // ex.: "Samsung SM-A510M"
    public string IpLocal { get; set; } = "";
    public string UsuarioSsh { get; set; } = "";
    /// <summary>Apelido do ~/.ssh/config (ex.: "a5"). Se preenchido, vale mais que IP + usuário.</summary>
    public string ApelidoSsh { get; set; } = "";
    /// <summary>Endereço público do painel (https://domínio). O app aprende sozinho e usa quando o endereço da rede
    /// local não responde (aparelho mudou de rede/IP, ou o PC está fora de casa).</summary>
    public string UrlExterna { get; set; } = "";
    string _ativa = "";
    /// <summary>O endereço que respondeu na última conferida (o da rede local ou o público). Use este para abrir o painel.</summary>
    [System.Text.Json.Serialization.JsonIgnore] public string UrlAtiva { get => _ativa != "" ? _ativa : Url; set { _ativa = value ?? ""; Av(); Av(nameof(StatusTexto)); } }

    string _topico = "";
    /// <summary>Tópico do ntfy em que o servidor manda os avisos do vigia (vazio = ainda não sabemos).</summary>
    public string TopicoNtfy { get => _topico; set { _topico = value ?? ""; Av(); Av(nameof(AvisosTexto)); } }
    /// <summary>"avisos: ntfy ✔" no cartão do Início (vazio se não há tópico).</summary>
    [System.Text.Json.Serialization.JsonIgnore] public string AvisosTexto => TopicoNtfy.Trim() != "" ? "avisos: ntfy ✔" : "";

    [System.Text.Json.Serialization.JsonIgnore]
    public bool TemAcessoSsh =>ApelidoSsh.Trim() != "" || (IpLocal.Trim() != "" && UsuarioSsh.Trim() != "");

    string _backupTexto = "", _backupErro = ""; bool _copiando;
    /// <summary>"último backup no PC: …" (vazio se ainda não há nenhum).</summary>
    [System.Text.Json.Serialization.JsonIgnore] public string BackupTexto { get => _backupTexto; set { _backupTexto = value; Av(); } }
    /// <summary>Último problema ao copiar o backup, em poucas palavras (vazio = tudo certo).</summary>
    [System.Text.Json.Serialization.JsonIgnore] public string BackupErro { get => _backupErro; set { _backupErro = value; Av(); } }
    [System.Text.Json.Serialization.JsonIgnore] public bool Copiando { get => _copiando; set { _copiando = value; Av(); } }

    /// <summary>Avisa a tela que o acesso SSH mudou (depois de editar ApelidoSsh/IpLocal/UsuarioSsh).</summary>
    public void MudouAcesso() => Av(nameof(TemAcessoSsh));

    bool? _online; long _ms;
    [System.Text.Json.Serialization.JsonIgnore] public bool? Online { get => _online; set { _online = value; Av(); Av(nameof(StatusTexto)); } }
    [System.Text.Json.Serialization.JsonIgnore] public long Ms { get => _ms; set { _ms = value; Av(); Av(nameof(StatusTexto)); } }
    [System.Text.Json.Serialization.JsonIgnore]
    public string StatusTexto => Online switch { null => "verificando…", true => $"online · {Ms} ms" + (UrlAtiva != Url ? " (pela internet)" : ""), false => "fora do ar" };
    [System.Text.Json.Serialization.JsonIgnore] public string Host => Uri.TryCreate(Url, UriKind.Absolute, out var u) ? u.Host : Url;

    public event PropertyChangedEventHandler? PropertyChanged;
    void Av([CallerMemberName] string? n = null) => PropertyChanged?.Invoke(this, new(n));
}

/// <summary>Lista de servidores (gravada em servidores.json) e o vigia que confere se cada um está no ar.</summary>
public static class Servidores
{
    static readonly string Arquivo = Path.Combine(Caminhos.Dados, "servidores.json");
    public static ObservableCollection<Servidor> Lista { get; } = Carregar();
    /// <summary>(servidor, ficou online?) — para a notificação da bandeja.</summary>
    public static event Action<Servidor, bool>? MudouStatus;

    static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(12) };
    static System.Threading.Timer? _vigia;

    static ObservableCollection<Servidor> Carregar()
    {
        try { return JsonSerializer.Deserialize<ObservableCollection<Servidor>>(File.ReadAllText(Arquivo)) ?? []; }
        catch { return []; }
    }

    public static void Salvar() =>
        File.WriteAllText(Arquivo, JsonSerializer.Serialize(Lista, new JsonSerializerOptions { WriteIndented = true }));

    public static Servidor Adicionar(string nome, string url, string aparelho = "", string ip = "", string ssh = "", string topicoNtfy = "")
    {
        url = Normalizar(url);
        var s = Lista.FirstOrDefault(x => x.Url.Equals(url, StringComparison.OrdinalIgnoreCase));
        if (s == null) { s = new Servidor { Url = url }; Lista.Add(s); }
        s.Nome = string.IsNullOrWhiteSpace(nome) ? s.Host : nome.Trim();
        if (aparelho != "") s.Aparelho = aparelho;
        if (ip != "") s.IpLocal = ip;
        if (ssh != "") s.UsuarioSsh = ssh;
        if (topicoNtfy != "") s.TopicoNtfy = topicoNtfy;
        Salvar(); _ = Conferir(s);
        return s;
    }

    public static void Remover(Servidor s) { Lista.Remove(s); Salvar(); }

    public static string Normalizar(string url)
    {
        url = url.Trim().TrimEnd('/');
        if (!url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            url = (System.Text.RegularExpressions.Regex.IsMatch(url, @"^\d+\.\d+\.\d+\.\d+") ? "http://" : "https://") + url;
        return url;
    }

    public static void IniciarVigia() => _vigia ??= new System.Threading.Timer(_ => _ = ConferirTodos(), null, 0, 60_000);

    public static Task ConferirTodos() => Task.WhenAll(Lista.ToList().Select(Conferir));

    public static async Task Conferir(Servidor s)
    {
        var antes = s.Online;
        string? ativa = null; long ms = 0;
        // primeiro o endereço da rede local (mais rápido); se não responder, o público (o aparelho pode ter mudado de rede)
        foreach (var url in new[] { s.Url, s.UrlExterna }.Where(u => !string.IsNullOrWhiteSpace(u)).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var sw = Stopwatch.StartNew();
            try
            {
                using var r = await Http.GetAsync(url.TrimEnd('/') + "/", HttpCompletionOption.ResponseHeadersRead);
                if ((int)r.StatusCode < 500) { ativa = url.TrimEnd('/'); ms = sw.ElapsedMilliseconds; break; }   // 200, 302, 401… = respondeu
            }
            catch { }
            ms = sw.ElapsedMilliseconds;
        }
        var ok = ativa != null;
        Application.Current?.Dispatcher.Invoke(() => { s.Online = ok; s.Ms = ms; if (ok) s.UrlAtiva = ativa!; });
        if (ok) await Aprender(s, ativa!);
        if (antes != null && antes != ok) MudouStatus?.Invoke(s, ok);
    }

    /// <summary>Pergunta ao painel o domínio público e o IP atual (api?a=identidade, sem login) e guarda o que mudou.</summary>
    static async Task Aprender(Servidor s, string url)
    {
        try
        {
            using var r = await Http.GetAsync(url + "/api?a=identidade");
            if (!r.IsSuccessStatusCode) return;   // painel antigo, sem a identidade
            using var j = JsonDocument.Parse(await r.Content.ReadAsStringAsync());
            var dom = j.RootElement.TryGetProperty("dominio", out var d) && d.ValueKind == JsonValueKind.String ? d.GetString() : null;
            var ip = j.RootElement.TryGetProperty("ip", out var i) && i.ValueKind == JsonValueKind.String ? i.GetString() : null;
            Application.Current?.Dispatcher.Invoke(() =>
            {
                var mudou = false;
                if (dom is { Length: > 3 } && dom.Contains('.') && s.UrlExterna != "https://" + dom) { s.UrlExterna = "https://" + dom; mudou = true; }
                if (ip is { Length: > 6 } && ip != s.IpLocal) { s.IpLocal = ip; s.MudouAcesso(); mudou = true; }
                if (mudou) Salvar();
            });
        }
        catch { }
    }
}
