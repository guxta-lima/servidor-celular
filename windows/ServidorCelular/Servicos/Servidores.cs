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
    public string StatusTexto => Online switch { null => "verificando…", true => $"online · {Ms} ms", false => "fora do ar" };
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
        bool ok; long ms;
        var sw = Stopwatch.StartNew();
        try
        {
            using var r = await Http.GetAsync(s.Url + "/", HttpCompletionOption.ResponseHeadersRead);
            ok = (int)r.StatusCode < 500;   // 200, 302 (login), 401… = o servidor respondeu
        }
        catch { ok = false; }
        ms = sw.ElapsedMilliseconds;
        Application.Current?.Dispatcher.Invoke(() => { s.Online = ok; s.Ms = ms; });
        if (antes != null && antes != ok) MudouStatus?.Invoke(s, ok);
    }
}
