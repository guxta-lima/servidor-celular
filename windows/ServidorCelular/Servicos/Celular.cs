using System.IO;
using System.Management;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

public enum SituacaoCelular
{
    SemAdb,              // o PC ainda não tem o ADB
    Nenhum,              // nada plugado
    Iphone,              // iPhone/iPad: ainda não suportado
    SemDepuracao,        // aparelho no cabo, mas a depuração USB está desligada (ou falta driver)
    AguardandoPermissao, // apareceu a pergunta "Permitir depuração USB?" no aparelho
    Pronto,              // reconhecido
}

public enum NivelEspaco { Ok, Atencao, Cheio }

public class InfoCelular
{
    public string Serial = "", Marca = "", Modelo = "", Android = "", Abi = "", Ip = "";
    public int Sdk;
    public long DadosTotal, DadosUsado, DadosLivre;
    public long RamTotal;
    public int Bateria = -1;
    public bool Carregando, TemTermux, TemServidor;
    public int AppsInstalados;

    public double UsoPct => DadosTotal > 0 ? (double)DadosUsado / DadosTotal : 0;
    public bool AndroidCompativel => Sdk >= 24;

    // Regras do desenho: < 2 GB livres ou > 85% usado → cheio (recomenda formatar); < 4 GB livres → atenção.
    public NivelEspaco Espaco => DadosTotal == 0 ? NivelEspaco.Ok
        : DadosLivre < 2L * 1024 * 1024 * 1024 || UsoPct > 0.85 ? NivelEspaco.Cheio
        : DadosLivre < 4L * 1024 * 1024 * 1024 ? NivelEspaco.Atencao
        : NivelEspaco.Ok;

    public string Nome => $"{Primeira(Marca)} {Modelo}".Trim();
    static string Primeira(string s) => s.Length == 0 ? s : char.ToUpper(s[0]) + s[1..];
}

/// <summary>Um aparelho no cabo (ou no ADB pelo Wi-Fi), com a situação dele.</summary>
public class Aparelho
{
    public string Id = "";              // serial (o mesmo do ADB e do Windows)
    public SituacaoCelular Situacao;
    public string Nome = "";            // nome que o Windows mostra (ex.: "Galaxy A5 (2016)") ou o modelo
    public string Detalhe = "";         // fabricante, conexão…
    public bool DriverFaltando;
    public bool PeloWifi;
    public InfoCelular? Info;           // só quando Pronto

    public string Titulo => !string.IsNullOrWhiteSpace(Nome) && !Nome.StartsWith("Aparelho ") ? Nome : Info?.Nome is { Length: > 0 } n ? n : Nome;
}

public class EstadoCelular
{
    public List<Aparelho> Aparelhos = [];
    public Aparelho? Atual;             // o escolhido (por padrão, o último que foi plugado)
    public bool SemAdb;

    // atalhos para as telas: sempre falam do aparelho escolhido
    public SituacaoCelular Situacao => SemAdb && Aparelhos.Count == 0 ? SituacaoCelular.SemAdb : Atual?.Situacao ?? SituacaoCelular.Nenhum;
    public InfoCelular? Info => Atual?.Situacao == SituacaoCelular.Pronto ? Atual.Info : null;
    public string Detalhe => Atual?.Detalhe ?? "";
    public bool DriverFaltando => Atual?.DriverFaltando ?? false;

    /// <summary>Muda quando algo que aparece na tela muda (aparelhos, situação, dados lidos, escolha).</summary>
    public string Assinatura => string.Join("|", Aparelhos.Select(a => $"{a.Id}:{a.Situacao}:{a.DriverFaltando}:{a.Info?.GetHashCode()}")) + "#" + Atual?.Id + SemAdb;
}

/// <summary>
/// Vigia o cabo USB: junta o que o Windows vê (eventos de dispositivo) com o que o ADB vê, para TODOS os aparelhos.
/// Dispara <see cref="Mudou"/> sempre que algo muda e <see cref="Plugou"/> quando aparece um aparelho novo.
/// </summary>
public class MonitorCelular : IDisposable
{
    public static readonly MonitorCelular Atual = new();

    public event Action<EstadoCelular>? Mudou;
    public event Action<Aparelho>? Plugou;
    public EstadoCelular Estado { get; private set; } = new();

    // fabricantes de celular mais comuns (VID USB)
    static readonly Dictionary<string, string> Fabricantes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["04E8"] = "Samsung", ["18D1"] = "Google/Android", ["22B8"] = "Motorola", ["2717"] = "Xiaomi", ["1004"] = "LG",
        ["12D1"] = "Huawei", ["2A70"] = "OnePlus", ["0FCE"] = "Sony", ["0BB4"] = "HTC", ["19D2"] = "ZTE", ["2A45"] = "Meizu",
        ["17EF"] = "Lenovo", ["0B05"] = "Asus", ["22D9"] = "Oppo/Realme", ["2D95"] = "Vivo", ["1EBF"] = "Positivo", ["29A9"] = "Multilaser",
    };

    ManagementEventWatcher? _usb;
    readonly System.Timers.Timer _timer = new(4000);
    readonly SemaphoreSlim _ocupado = new(1, 1);
    readonly Dictionary<string, (InfoCelular info, DateTime quando)> _infos = new(StringComparer.OrdinalIgnoreCase);
    string? _escolhido;
    bool _primeiraLeitura = true;

    public void Iniciar()
    {
        try
        {
            _usb = new ManagementEventWatcher(new WqlEventQuery("SELECT * FROM Win32_DeviceChangeEvent"));
            _usb.EventArrived += (_, _) => _ = Verificar(true);
            _usb.Start();
        }
        catch { /* sem WMI: o timer cobre */ }
        _timer.Elapsed += (_, _) => _ = Verificar(false);
        _timer.Start();
        _ = Verificar(true);
    }

    /// <summary>Força ler de novo os dados dos aparelhos (depois de instalar, limpar…).</summary>
    public Task Atualizar() { lock (_infos) _infos.Clear(); return Verificar(true); }

    /// <summary>A pessoa escolheu outro aparelho na lista.</summary>
    public void Escolher(string id)
    {
        _escolhido = id;
        var e = Estado;
        var novo = new EstadoCelular { Aparelhos = e.Aparelhos, SemAdb = e.SemAdb, Atual = e.Aparelhos.FirstOrDefault(a => a.Id == id) ?? e.Atual };
        Estado = novo; Mudou?.Invoke(novo);
    }

    public async Task Verificar(bool rapido)
    {
        if (!await _ocupado.WaitAsync(rapido ? 3000 : 0)) return;
        try
        {
            if (rapido) await Task.Delay(700);   // dá tempo do Windows/ADB enxergarem o aparelho novo
            var antes = Estado;
            var novo = await Ler();
            // escolha: a da pessoa; se um aparelho acabou de ser plugado, ele; se o escolhido saiu, o primeiro pronto
            var novos = novo.Aparelhos.Where(a => antes.Aparelhos.All(b => !b.Id.Equals(a.Id, StringComparison.OrdinalIgnoreCase))).ToList();
            if (novos.Count > 0 && !_primeiraLeitura) _escolhido = novos[^1].Id;
            novo.Atual = novo.Aparelhos.FirstOrDefault(a => a.Id.Equals(_escolhido, StringComparison.OrdinalIgnoreCase))
                         ?? novo.Aparelhos.FirstOrDefault(a => a.Situacao == SituacaoCelular.Pronto) ?? novo.Aparelhos.FirstOrDefault();
            _escolhido = novo.Atual?.Id ?? _escolhido;
            var mudou = novo.Assinatura != antes.Assinatura;
            Estado = novo;
            if (mudou) Mudou?.Invoke(novo);
            if (!_primeiraLeitura) foreach (var a in novos) Plugou?.Invoke(a);
            _primeiraLeitura = false;
        }
        catch (Exception ex) { File.AppendAllText(Path.Combine(Caminhos.Logs, "erros.log"), $"{DateTime.Now:s} monitor: {ex}\n\n"); }
        finally { _ocupado.Release(); }
    }

    async Task<EstadoCelular> Ler()
    {
        var usb = LerUsb();
        var e = new EstadoCelular { SemAdb = !Adb.Disponivel };
        var vistos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        if (Adb.Disponivel)
        {
            foreach (var a in await Adb.Aparelhos())
            {
                var u = usb.FirstOrDefault(x => x.Id.Equals(a.Serial, StringComparison.OrdinalIgnoreCase));
                var wifi = a.Serial.Contains(':');
                var ap = new Aparelho
                {
                    Id = a.Serial, PeloWifi = wifi,
                    Nome = u?.Nome ?? (a.Modelo != "" ? a.Modelo : a.Serial),
                    Detalhe = wifi ? "pelo Wi-Fi" : u?.Detalhe ?? "no cabo",
                    Situacao = a.Estado == "device" ? SituacaoCelular.Pronto : SituacaoCelular.AguardandoPermissao,
                };
                if (ap.Situacao == SituacaoCelular.Pronto)
                {
                    // os dados (espaço, bateria) mudam devagar: relê a cada 30 s
                    (InfoCelular info, DateTime quando) c;
                    bool tem; lock (_infos) tem = _infos.TryGetValue(a.Serial, out c);
                    if (!tem || DateTime.Now - c.quando > TimeSpan.FromSeconds(30))
                    {
                        c = (await LerInfo(a.Serial), DateTime.Now);
                        lock (_infos) _infos[a.Serial] = c;
                    }
                    ap.Info = c.info;
                }
                e.Aparelhos.Add(ap); vistos.Add(a.Serial);
            }
        }
        // no cabo, mas o ADB não enxerga: depuração desligada ou falta driver — ou é um iPhone
        foreach (var u in usb.Where(x => !vistos.Contains(x.Id))) e.Aparelhos.Add(u);
        return e;
    }

    /// <summary>
    /// O que o Windows vê no USB: um item por aparelho (o "dispositivo composto", cujo ID termina no serial).
    /// O nome amigável ("Galaxy A5 (2016)", "Tab A8 de …") vem da interface MTP do mesmo aparelho.
    /// </summary>
    static List<Aparelho> LerUsb()
    {
        var lista = new List<Aparelho>();
        try
        {
            var todos = new List<(string id, string nome, int erro, string vid)>();
            using (var q = new ManagementObjectSearcher("SELECT DeviceID, Name, ConfigManagerErrorCode FROM Win32_PnPEntity WHERE DeviceID LIKE 'USB%'"))
                foreach (var o in q.Get())
                {
                    var id = o["DeviceID"]?.ToString() ?? "";
                    todos.Add((id, o["Name"]?.ToString() ?? "", Convert.ToInt32(o["ConfigManagerErrorCode"] ?? 0),
                               Regex.Match(id, @"VID_([0-9A-F]{4})", RegexOptions.IgnoreCase).Groups[1].Value.ToUpper()));
                }
            foreach (var (id, nome, erro, vid) in todos)
            {
                // o aparelho em si: USB\VID_xxxx&PID_yyyy\SERIAL (o último pedaço é o serial, sem "&")
                var m = Regex.Match(id, @"^USB\\VID_[0-9A-F]{4}&PID_[0-9A-F]{4}\\([^\\&]+)$", RegexOptions.IgnoreCase);
                if (!m.Success) continue;
                var serial = m.Groups[1].Value;
                var apple = vid == "05AC";
                if (!apple && !Fabricantes.ContainsKey(vid)) continue;
                // filhos (MTP, ADB, modem) deste aparelho: o Windows guarda o prefixo deles no registro
                var prefixo = PrefixoFilhos(id);
                var filhos = prefixo == null ? [] : todos.Where(t => t.id.Contains("\\" + prefixo + "&", StringComparison.OrdinalIgnoreCase)).ToList();
                if (apple && !Regex.IsMatch(nome + " " + string.Join(" ", filhos.Select(f => f.nome)), "iPhone|iPad|Apple Mobile", RegexOptions.IgnoreCase))
                    continue;   // teclado, mouse… da Apple
                var amigavel = filhos.FirstOrDefault(t => t.id.Contains("MTP", StringComparison.OrdinalIgnoreCase)).nome;
                if (apple) amigavel ??= filhos.Select(t => t.nome).FirstOrDefault(n => Regex.IsMatch(n, "iPhone|iPad"));
                lista.Add(new Aparelho
                {
                    Id = serial,
                    Nome = !string.IsNullOrWhiteSpace(amigavel) ? amigavel! : apple ? "iPhone / iPad" : $"Aparelho {Fabricantes[vid]}",
                    Detalhe = apple ? "Apple" : Fabricantes[vid],
                    Situacao = apple ? SituacaoCelular.Iphone : SituacaoCelular.SemDepuracao,
                    DriverFaltando = erro != 0 || filhos.Any(t => t.erro != 0),
                });
            }
        }
        catch { }
        return lista;
    }

    static string? PrefixoFilhos(string deviceId)
    {
        try
        {
            using var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Enum\" + deviceId);
            return k?.GetValue("ParentIdPrefix") as string;
        }
        catch { return null; }
    }

    static async Task<InfoCelular> LerInfo(string s)
    {
        var i = new InfoCelular { Serial = s };
        // um único "adb shell" com tudo, separado por marcadores (mais rápido que vários)
        var t = await Adb.Shell(s,
            "echo @marca; getprop ro.product.brand; echo @modelo; getprop ro.product.model; echo @android; getprop ro.build.version.release;" +
            "echo @sdk; getprop ro.build.version.sdk; echo @abi; getprop ro.product.cpu.abi; echo @df; df -k /data;" +
            "echo @mem; grep MemTotal /proc/meminfo; echo @bat; dumpsys battery | grep -E 'level|status|AC powered|USB powered';" +
            "echo @pac; pm list packages | grep -c .; echo @termux; pm list packages com.termux; echo @ip; ip -4 addr show wlan0 | grep inet;" +
            "echo @srv; cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | grep -ci ':1F9A [0-9A-F:]* 0A'", 30_000);
        var partes = Regex.Split(t, @"^@", RegexOptions.Multiline).Where(p => p.Length > 0)
            .Select(p => { var n = p.IndexOf('\n'); return n < 0 ? (p.Trim(), "") : (p[..n].Trim(), p[(n + 1)..].Trim()); })
            .GroupBy(x => x.Item1).ToDictionary(g => g.Key, g => g.First().Item2);
        string P(string k) => partes.TryGetValue(k, out var v) ? v : "";

        i.Marca = P("marca").ToLower(); i.Modelo = P("modelo"); i.Android = P("android"); i.Abi = P("abi");
        int.TryParse(P("sdk"), out i.Sdk);
        // df -k: "Filesystem 1K-blocks Used Available Use% Mounted on" (toybox) ou "Filesystem Size Used Free Blksize" (antigo)
        var linhaDf = P("df").Split('\n').Skip(1).FirstOrDefault(l => l.Trim().Length > 0) ?? "";
        var c = Regex.Split(linhaDf.Trim(), @"\s+");
        if (c.Length >= 4) { i.DadosTotal = Kb(c[1]); i.DadosUsado = Kb(c[2]); i.DadosLivre = Kb(c[3]); }
        var mem = Regex.Match(P("mem"), @"(\d+)\s*kB"); if (mem.Success) i.RamTotal = long.Parse(mem.Groups[1].Value) * 1024;
        var bat = P("bat");
        var lvl = Regex.Match(bat, @"level:\s*(\d+)"); if (lvl.Success) i.Bateria = int.Parse(lvl.Groups[1].Value);
        i.Carregando = Regex.IsMatch(bat, @"status:\s*2") || Regex.IsMatch(bat, @"(AC|USB) powered:\s*true");
        int.TryParse(P("pac"), out i.AppsInstalados);
        i.TemTermux = Regex.IsMatch(P("termux"), @"package:com\.termux\s*$", RegexOptions.Multiline);
        i.TemServidor = int.TryParse(P("srv"), out var nSrv) && nSrv > 0;   // alguém escutando na porta 8090 (o painel)
        var ip = Regex.Match(P("ip"), @"inet (\d+\.\d+\.\d+\.\d+)"); if (ip.Success) i.Ip = ip.Groups[1].Value;
        return i;
    }

    /// <summary>"1234" (KB) ou "24.6G" / "512M" (formato antigo) → bytes.</summary>
    static long Kb(string v)
    {
        var m = Regex.Match(v, @"^([\d.]+)([KMGT]?)$", RegexOptions.IgnoreCase);
        if (!m.Success) return 0;
        var n = double.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
        return m.Groups[2].Value.ToUpper() switch
        {
            "" or "K" => (long)(n * 1024), "M" => (long)(n * 1024 * 1024), "G" => (long)(n * 1024 * 1024 * 1024), "T" => (long)(n * 1024L * 1024 * 1024 * 1024), _ => 0,
        };
    }

    public void Dispose() { _usb?.Stop(); _usb?.Dispose(); _timer.Dispose(); }
}
