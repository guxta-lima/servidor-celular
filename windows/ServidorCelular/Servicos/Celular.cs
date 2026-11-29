using System.IO;
using System.Management;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

public enum SituacaoCelular
{
    SemAdb,              // o PC ainda não tem o ADB
    Nenhum,              // nada plugado
    Iphone,              // iPhone/iPad: ainda não suportado
    SemDepuracao,        // um celular está no cabo, mas a depuração USB está desligada (ou falta driver)
    AguardandoPermissao, // apareceu a pergunta "Permitir depuração USB?" no celular
    Varios,              // mais de um aparelho pronto
    Pronto,              // celular reconhecido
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

public class EstadoCelular
{
    public SituacaoCelular Situacao;
    public InfoCelular? Info;
    public string Detalhe = "";       // ex.: nome do aparelho USB visto pelo Windows
    public bool DriverFaltando;       // o Windows viu o aparelho com erro de driver
}

/// <summary>
/// Vigia o cabo USB: junta o que o Windows vê (eventos de dispositivo) com o que o ADB vê.
/// Dispara <see cref="Mudou"/> sempre que a situação muda.
/// </summary>
public class MonitorCelular : IDisposable
{
    public static readonly MonitorCelular Atual = new();

    public event Action<EstadoCelular>? Mudou;
    public EstadoCelular Estado { get; private set; } = new() { Situacao = SituacaoCelular.Nenhum };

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
    string _serialInfo = "";
    DateTime _infoQuando;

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

    /// <summary>Força ler de novo os dados do celular (depois de instalar, limpar…).</summary>
    public Task Atualizar() { _serialInfo = ""; return Verificar(true); }

    public async Task Verificar(bool rapido)
    {
        if (!await _ocupado.WaitAsync(rapido ? 3000 : 0)) return;
        try
        {
            if (rapido) await Task.Delay(700);   // dá tempo do Windows/ADB enxergarem o aparelho novo
            var novo = await Ler();
            var mudou = novo.Situacao != Estado.Situacao || novo.Info?.Serial != Estado.Info?.Serial
                        || novo.Info != Estado.Info || novo.DriverFaltando != Estado.DriverFaltando || novo.Detalhe != Estado.Detalhe;
            Estado = novo;
            if (mudou) Mudou?.Invoke(novo);
        }
        catch (Exception ex) { File.AppendAllText(Path.Combine(Caminhos.Logs, "erros.log"), $"{DateTime.Now:s} monitor: {ex}\n\n"); }
        finally { _ocupado.Release(); }
    }

    async Task<EstadoCelular> Ler()
    {
        var (usb, iphone, driverRuim) = LerUsb();
        if (!Adb.Disponivel) return new() { Situacao = SituacaoCelular.SemAdb, Detalhe = usb ?? "" };

        var aps = await Adb.Aparelhos();
        var prontos = aps.Where(a => a.Estado == "device").ToList();
        if (prontos.Count > 1) return new() { Situacao = SituacaoCelular.Varios, Detalhe = string.Join(", ", prontos.Select(p => p.Modelo)) };
        if (prontos.Count == 1)
        {
            var s = prontos[0].Serial;
            // os dados (espaço, bateria) mudam devagar: relê a cada 30 s
            if (s != _serialInfo || DateTime.Now - _infoQuando > TimeSpan.FromSeconds(30) || Estado.Info == null)
            {
                var info = await LerInfo(s);
                _serialInfo = s; _infoQuando = DateTime.Now;
                return new() { Situacao = SituacaoCelular.Pronto, Info = info };
            }
            return new() { Situacao = SituacaoCelular.Pronto, Info = Estado.Info };
        }
        if (aps.Any(a => a.Estado is "unauthorized" or "authorizing")) return new() { Situacao = SituacaoCelular.AguardandoPermissao, Detalhe = usb ?? "" };
        if (iphone != null) return new() { Situacao = SituacaoCelular.Iphone, Detalhe = iphone };
        if (usb != null) return new() { Situacao = SituacaoCelular.SemDepuracao, Detalhe = usb, DriverFaltando = driverRuim };
        return new() { Situacao = SituacaoCelular.Nenhum };
    }

    /// <summary>O que o Windows vê no USB: celular Android (por fabricante), iPhone, e se falta driver.</summary>
    static (string? android, string? iphone, bool driverRuim) LerUsb()
    {
        string? android = null, iphone = null; bool ruim = false;
        try
        {
            using var q = new ManagementObjectSearcher("SELECT DeviceID, Name, ConfigManagerErrorCode FROM Win32_PnPEntity WHERE DeviceID LIKE 'USB%'");
            foreach (var o in q.Get())
            {
                var id = o["DeviceID"]?.ToString() ?? ""; var nome = o["Name"]?.ToString() ?? "";
                var vid = Regex.Match(id, @"VID_([0-9A-F]{4})", RegexOptions.IgnoreCase).Groups[1].Value;
                if (vid.Equals("05AC", StringComparison.OrdinalIgnoreCase) && Regex.IsMatch(nome, "iPhone|iPad|Apple Mobile|Apple iPhone", RegexOptions.IgnoreCase))
                    iphone ??= nome;
                else if (Fabricantes.TryGetValue(vid, out var fab) && !Regex.IsMatch(nome, "hub|keyboard|teclado|mouse|bluetooth|webcam|camera", RegexOptions.IgnoreCase))
                {
                    android ??= $"{fab} — {nome}";
                    if (Convert.ToInt32(o["ConfigManagerErrorCode"] ?? 0) != 0) ruim = true;
                }
            }
        }
        catch { }
        return (android, iphone, ruim);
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
