using System.IO;
using System.Text;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

/// <summary>Em que grupo da limpeza o app cai. A ordem é a ordem em que aparecem na tela.</summary>
public enum GrupoApp { Recomendado, Dedicado, Usuario, Sistema, Protegido }

/// <summary>Um app do aparelho, como a tela de limpeza mostra.</summary>
public record AppInfo(string Pacote, string Nome, string Descricao, GrupoApp Grupo, bool DoSistema, long Tamanho, string Motivo = "")
{
    public bool PodeRemover => Grupo != GrupoApp.Protegido;
}

/// <summary>Resultado do escaneamento: todos os apps, os que já foram removidos antes e se o aparelho parece o do dia a dia.</summary>
public record Inventario(string Serial, List<AppInfo> Apps, List<AppInfo> Removidos, bool PareceDoDiaADia, string PorQueDoDiaADia, bool TemTamanhos);

/// <summary>
/// Inventário dos apps pelo cabo (ADB) e a limpeza app por app.
/// Tudo sai com "pm uninstall -k --user 0": app do sistema fica guardado no aparelho e volta com
/// "cmd package install-existing"; app instalado pela pessoa é apagado de verdade (volta só baixando de novo).
/// </summary>
public static class InventarioApps
{
    // ------------------------------------------------------------------ o que nunca sai

    /// <summary>Sem estes o celular trava, perde o USB ou o servidor para. Pacote exato ou prefixo terminado em ".".</summary>
    static readonly (string pacote, string motivo)[] Protegidos =
    [
        ("android", "o próprio Android"),
        ("com.android.systemui", "barra de status e navegação"),
        ("com.android.settings", "Configurações"),
        ("com.android.phone", "telefone e rede móvel"),
        ("com.android.server.telecom", "chamadas"),
        ("com.android.shell", "usado pelo cabo (ADB)"),
        ("com.android.providers.", "guarda dados do sistema (contatos, configurações, mídia)"),
        ("com.android.networkstack", "rede"),
        ("com.android.wifi", "Wi-Fi"),
        ("com.android.externalstorage", "armazenamento"),
        ("com.android.keychain", "certificados"),
        ("com.android.location", "localização do sistema"),
        ("com.android.se", "segurança do sistema"),
        ("com.android.packageinstaller", "instalar e remover apps"),
        ("com.google.android.packageinstaller", "instalar e remover apps"),
        ("com.android.permissioncontroller", "permissões"),
        ("com.google.android.permissioncontroller", "permissões"),
        ("com.android.inputmethod", "teclado"),
        ("com.android.vending", "Play Store: atualiza o WebView, que o painel usa"),
        ("com.google.android.gms", "serviços do Google"),
        ("com.google.android.gsf", "serviços do Google"),
        ("com.google.android.webview", "WebView: mostra páginas dentro dos apps"),
        ("com.android.webview", "WebView: mostra páginas dentro dos apps"),
        ("com.google.android.ext.services", "serviços básicos do Android"),
        ("com.google.android.ext.shared", "biblioteca do Android"),
        ("com.samsung.android.spayfw", "no Galaxy A5 removê-lo derrubou o USB"),
        ("com.sec.android.app.launcher", "tela inicial"),
        ("com.samsung.android.honeyboard", "teclado"),
        ("com.sec.android.inputmethod", "teclado"),
        ("com.miui.home", "tela inicial"),
        ("com.termux", "o servidor roda dentro dele"),
        ("com.termux.", "o servidor usa"),
        ("net.christianbeier.droidvnc_ng", "tela remota do servidor"),
        ("io.heckel.ntfy", "avisos do servidor"),
        ("br.servidorcelular.", "app do servidor"),
        ("br.savix.a5painel", "app do servidor"),
    ];

    /// <summary>
    /// Peças internas do Android que não aparecem como app: drivers, sobreposições de tema, módulos do sistema,
    /// rede móvel e chamadas. Tirar alguma pode deixar o celular preso na inicialização (aí só formatando).
    /// </summary>
    static readonly Regex Internos = new(
        @"overlay|auto_generated_rro|\.rro\b|gpudriver|^com\.google\.mainline\.|modulemetadata|" +
        @"^com\.(google\.)?android\.(bluetooth|nfc|ons|ims|mms\.service|cellbroadcast|emergency|tethering|connectivity|captiveportal|" +
        @"resolv|wifi|uwb|ondevicepersonalization|adservices|sdkext|media\.module|mediaprovider|permission|os\.statsd|neuralnetworks|" +
        @"appsearch|virtualization|rkpd|healthconnect|devicelock|configinfrastructure|scheduling|federatedcompute|networkstack|ext\.)|" +
        @"^com\.sec\.(imsservice|ims|epdg)|^com\.samsung\.(ims|android\.ims|android\.knox\.containercore|android\.telephony)|" +
        @"^com\.(qti|qualcomm)\..*(ril|telephony|ims|uim|qms|qcril)|^vendor\.|^android\.",
        RegexOptions.IgnoreCase);

    static string? MotivoProtegido(string p, string? inicio, string? teclado)
    {
        if (p == inicio) return "tela inicial (launcher) em uso";
        if (p == teclado) return "teclado em uso";
        foreach (var (pac, motivo) in Protegidos)
            if (pac.EndsWith('.') ? p.StartsWith(pac) || p == pac.TrimEnd('.') : p == pac) return motivo;
        if (Internos.IsMatch(p)) return "peça interna do Android (driver, tema, módulo, rede ou chamadas)";
        return null;
    }

    // ------------------------------------------------------------------ nomes amigáveis

    /// <summary>O ADB não dá o nome que aparece na tela; estes são os mais comuns. O resto usa a descrição das listas ou o pacote.</summary>
    static readonly Dictionary<string, string> Nomes = new()
    {
        ["com.whatsapp"] = "WhatsApp", ["com.whatsapp.w4b"] = "WhatsApp Business", ["com.instagram.android"] = "Instagram",
        ["com.facebook.katana"] = "Facebook", ["com.facebook.orca"] = "Messenger", ["org.telegram.messenger"] = "Telegram",
        ["com.zhiliaoapp.musically"] = "TikTok", ["com.twitter.android"] = "X (Twitter)", ["com.spotify.music"] = "Spotify",
        ["com.netflix.mediaclient"] = "Netflix", ["com.google.android.youtube"] = "YouTube", ["com.android.chrome"] = "Chrome",
        ["com.google.android.gm"] = "Gmail", ["com.google.android.apps.maps"] = "Google Maps", ["com.google.android.apps.photos"] = "Google Fotos",
        ["com.google.android.apps.docs"] = "Google Drive", ["com.google.android.googlequicksearchbox"] = "Google (app)",
        ["com.google.android.apps.youtube.music"] = "YouTube Music", ["com.google.android.videos"] = "Google TV",
        ["com.google.android.calendar"] = "Google Agenda", ["com.google.android.keep"] = "Google Keep", ["com.google.android.apps.messaging"] = "Mensagens (Google)",
        ["com.google.android.dialer"] = "Telefone (Google)", ["com.google.android.contacts"] = "Contatos (Google)",
        ["com.nu.production"] = "Nubank", ["com.itau"] = "Itaú", ["br.com.bb.android"] = "Banco do Brasil", ["com.bradesco"] = "Bradesco",
        ["br.com.intermedium"] = "Inter", ["com.picpay"] = "PicPay", ["com.mercadopago.wallet"] = "Mercado Pago", ["com.mercadolibre"] = "Mercado Livre",
        ["br.gov.caixa.tem"] = "Caixa Tem", ["com.ubercab"] = "Uber", ["com.ifood.ifood"] = "iFood", ["com.microsoft.teams"] = "Teams",
        ["com.sec.android.app.camera"] = "Câmera", ["com.sec.android.gallery3d"] = "Galeria", ["com.samsung.android.dialer"] = "Telefone",
        ["com.samsung.android.messaging"] = "Mensagens", ["com.samsung.android.contacts"] = "Contatos", ["com.sec.android.app.sbrowser"] = "Samsung Internet",
        ["com.sec.android.app.myfiles"] = "Meus Arquivos", ["com.sec.android.app.clockpackage"] = "Relógio", ["com.samsung.android.calendar"] = "Calendário",
        ["com.sec.android.app.popupcalculator"] = "Calculadora", ["com.samsung.android.app.notes"] = "Samsung Notes",
        ["com.sec.android.app.samsungapps"] = "Galaxy Store", ["com.samsung.android.bixby.agent"] = "Bixby",
        // protegidos, para não aparecerem como "Gms", "Vending"…
        ["android"] = "Sistema Android", ["com.android.systemui"] = "Interface do sistema", ["com.android.settings"] = "Configurações",
        ["com.android.providers.settings"] = "Armazenamento das configurações", ["com.android.phone"] = "Serviço de telefone",
        ["com.android.server.telecom"] = "Chamadas", ["com.android.shell"] = "Shell (usado pelo cabo)", ["com.android.vending"] = "Play Store",
        ["com.google.android.gms"] = "Serviços do Google Play", ["com.google.android.gsf"] = "Google Services Framework",
        ["com.google.android.webview"] = "Android System WebView", ["com.android.webview"] = "Android System WebView",
        ["com.sec.android.app.launcher"] = "Tela inicial (One UI)", ["com.samsung.android.honeyboard"] = "Teclado Samsung",
        ["com.sec.android.inputmethod"] = "Teclado Samsung", ["com.samsung.android.spayfw"] = "Samsung Pay (base)",
        ["com.android.providers.media"] = "Armazenamento de mídia", ["com.android.providers.downloads"] = "Gerenciador de downloads",
        ["com.android.providers.contacts"] = "Armazenamento de contatos", ["com.android.providers.telephony"] = "Armazenamento de SMS e rede",
        ["com.android.externalstorage"] = "Armazenamento externo", ["com.google.android.packageinstaller"] = "Instalador de apps",
        ["com.android.packageinstaller"] = "Instalador de apps", ["com.google.android.permissioncontroller"] = "Controle de permissões",
        ["com.android.permissioncontroller"] = "Controle de permissões", ["com.termux"] = "Termux", ["com.termux.boot"] = "Termux:Boot",
        ["com.termux.api"] = "Termux:API", ["net.christianbeier.droidvnc_ng"] = "droidVNC-NG (tela remota)", ["io.heckel.ntfy"] = "ntfy",
        ["br.servidorcelular.painel"] = "Painel do servidor", ["br.savix.a5painel"] = "Painel do servidor (antigo)",
        ["com.discord"] = "Discord", ["com.disney.disneyplus"] = "Disney+", ["com.sec.android.easyMover"] = "Smart Switch",
        ["com.google.android.apps.bard"] = "Gemini", ["br.com.timbrasil.meutim"] = "Meu TIM", ["com.valvesoftware.android.steam.community"] = "Steam",
    };

    /// <summary>Apps que quase só existem num celular pessoal: se aparecem, a tela avisa antes de qualquer limpeza.</summary>
    static readonly string[] DoDiaADia =
    [
        "com.whatsapp", "com.whatsapp.w4b", "com.instagram.android", "org.telegram.messenger", "com.zhiliaoapp.musically",
        "com.nu.production", "com.itau", "br.com.bb.android", "com.bradesco", "br.com.intermedium", "com.picpay",
        "com.mercadopago.wallet", "br.gov.caixa.tem", "com.ubercab", "com.ifood.ifood", "com.santander.app",
    ];

    static string NomeDe(string pacote, string? descricao)
    {
        if (Nomes.TryGetValue(pacote, out var n)) return n;
        if (pacote.StartsWith("org.chromium.webapk.")) return "Site salvo como app (Chrome)";
        if (!string.IsNullOrEmpty(descricao)) return descricao;
        // "com.samsung.android.app.spage" → "spage"; ignora pedaços genéricos
        var partes = pacote.Split('.').Where(x => x is not ("com" or "android" or "app" or "apps" or "google" or "samsung" or "sec" or "br" or "org" or "net")).ToList();
        if (partes.Count == 0) partes = [pacote];
        string[] genericos = ["agent", "service", "services", "provider", "providers", "ui", "client", "core", "plugin", "manager", "lite", "common", "base", "system", "server", "framework"];
        var nome = partes.Count >= 2 && (genericos.Contains(partes[^1].ToLower()) || partes[^1].Length <= 3) ? $"{partes[^2]} {partes[^1]}" : partes[^1];
        return char.ToUpper(nome[0]) + nome[1..];
    }

    // ------------------------------------------------------------------ listas prontas (instalador/limpeza/*.txt)

    record ItemLista(string Nivel, string Descricao);

    static Dictionary<string, ItemLista> LerListas(string marca)
    {
        var pasta = Instalador.PastaLimpeza();
        var r = new Dictionary<string, ItemLista>();
        foreach (var arq in new[] { Path.Combine(pasta, "generica.txt"), Path.Combine(pasta, marca.ToLower() + ".txt") }.Where(File.Exists))
            foreach (var l in File.ReadAllLines(arq, Encoding.UTF8))
            {
                if (!Regex.IsMatch(l, @"^\s*[a-z]")) continue;
                var p = l.Split('|').Select(x => x.Trim()).ToArray();
                if (p.Length >= 3) r[p[0]] = new ItemLista(p[1], p[2]);
            }
        return r;
    }

    // ------------------------------------------------------------------ escanear

    static List<string> Pacotes(string bloco) => bloco.Split('\n').Select(l => l.Trim())
        .Where(l => l.StartsWith("package:")).Select(l => l[8..].Trim()).Where(l => l.Length > 0).ToList();

    static Dictionary<string, string> Blocos(string saida)
    {
        var r = new Dictionary<string, string>(); string? atual = null; var sb = new StringBuilder();
        foreach (var linha in saida.Replace("\r", "").Split('\n'))
        {
            if (linha.StartsWith("@@"))
            {
                if (atual != null) r[atual] = sb.ToString();
                atual = linha[2..].Trim(); sb.Clear();
            }
            else sb.AppendLine(linha);
        }
        if (atual != null) r[atual] = sb.ToString();
        return r;
    }

    public static async Task<Inventario> Escanear(string serial, string marca, bool temServidor, CancellationToken ct = default)
    {
        const string cmd =
            "echo @@todos; pm list packages; echo @@sistema; pm list packages -s; echo @@terceiros; pm list packages -3; " +
            "echo @@u; pm list packages -u; " +
            "echo @@inicio; cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME 2>/dev/null; " +
            "echo @@teclado; settings get secure default_input_method 2>/dev/null; " +
            "echo @@tam; dumpsys diskstats 2>/dev/null | grep -E '^(Package Names|App Sizes|App Data Sizes|Cache Sizes):'; echo @@fim";
        return Analisar(serial, await Adb.Shell(serial, cmd, 90_000, ct), marca, temServidor);
    }

    /// <summary>Monta o inventário a partir da saída do comando acima (separado para dar para testar sem aparelho).</summary>
    public static Inventario Analisar(string serial, string saida, string marca, bool temServidor)
    {
        var b = Blocos(saida);
        string B(string k) => b.TryGetValue(k, out var v) ? v : "";

        var todos = Pacotes(B("todos"));
        if (todos.Count == 0) throw new InvalidOperationException("O aparelho não devolveu a lista de apps. Ele está desbloqueado e com a depuração USB autorizada?");
        var sistema = Pacotes(B("sistema")).ToHashSet();
        var terceiros = Pacotes(B("terceiros")).ToHashSet();
        var instalados = todos.ToHashSet();

        // tela inicial: a última linha com "pacote/atividade"
        var inicio = B("inicio").Split('\n').Select(l => l.Trim()).LastOrDefault(l => Regex.IsMatch(l, @"^[\w.]+/"))?.Split('/')[0];
        if (inicio == "android") inicio = null;   // sem padrão escolhido: mostra o seletor do sistema
        var teclado = B("teclado").Trim().Split('/')[0];

        // tamanhos (Android 8+): listas paralelas de nomes e números
        var tamanhos = new Dictionary<string, long>();
        var tam = B("tam");
        string? Linha(string k) => tam.Split('\n').FirstOrDefault(l => l.StartsWith(k + ":"));
        var nomesT = Linha("Package Names") is { } ln ? Regex.Matches(ln, "\"([^\"]+)\"").Select(m => m.Groups[1].Value).ToList() : [];
        long[] Numeros(string k) => Linha(k) is { } l ? Regex.Matches(l, @"-?\d+").Select(m => long.Parse(m.Value)).ToArray() : [];
        var app = Numeros("App Sizes"); var dados = Numeros("App Data Sizes"); var cache = Numeros("Cache Sizes");
        for (int i = 0; i < nomesT.Count; i++)
        {
            long t = (i < app.Length ? app[i] : 0) + (i < dados.Length ? dados[i] : 0) + (i < cache.Length ? cache[i] : 0);
            tamanhos[nomesT[i]] = tamanhos.GetValueOrDefault(nomesT[i]) + Math.Max(0, t);
        }

        var listas = LerListas(marca);
        var apps = new List<AppInfo>();
        foreach (var p in todos.Distinct())
        {
            var doSistema = sistema.Contains(p) || !terceiros.Contains(p);
            listas.TryGetValue(p, out var item);
            var nome = NomeDe(p, item?.Descricao);
            var t = tamanhos.GetValueOrDefault(p);
            if (MotivoProtegido(p, inicio, teclado) is { } motivo)
                apps.Add(new AppInfo(p, nome, "", GrupoApp.Protegido, doSistema, t, motivo));
            else if (!doSistema)
                apps.Add(new AppInfo(p, nome, item?.Descricao ?? "", GrupoApp.Usuario, false, t,
                    "instalado por você: sai de verdade (para voltar, baixe de novo)"));
            else if (item?.Nivel == "seguro")
                apps.Add(new AppInfo(p, nome, item.Descricao, GrupoApp.Recomendado, true, t));
            else if (item?.Nivel == "servidor")
                apps.Add(new AppInfo(p, nome, item.Descricao, GrupoApp.Dedicado, true, t));
            else
                apps.Add(new AppInfo(p, nome, "", GrupoApp.Sistema, true, t, "do sistema: pode fazer falta; dá para devolver depois"));
        }

        // removidos antes: o aparelho ainda guarda (aparecem com -u, mas não na lista normal)
        var removidos = Pacotes(B("u")).Where(p => !instalados.Contains(p)).Distinct()
            .Select(p => { listas.TryGetValue(p, out var it); return new AppInfo(p, NomeDe(p, it?.Descricao), it?.Descricao ?? "", GrupoApp.Sistema, true, 0); })
            .OrderBy(a => a.Nome, StringComparer.CurrentCultureIgnoreCase).ToList();

        // parece o celular do dia a dia?
        var pessoais = DoDiaADia.Where(instalados.Contains).Select(p => Nomes.GetValueOrDefault(p, p)).ToList();
        var nTerceiros = apps.Count(a => a.Grupo == GrupoApp.Usuario);
        bool diaADia = !temServidor && (pessoais.Count > 0 || nTerceiros >= 25);
        var porque = pessoais.Count > 0 ? $"tem {string.Join(", ", pessoais.Take(4))}{(pessoais.Count > 4 ? "…" : "")}"
            : $"tem {nTerceiros} apps instalados por você";

        return new Inventario(serial,
            apps.OrderBy(a => a.Grupo).ThenBy(a => a.Nome, StringComparer.CurrentCultureIgnoreCase).ToList(),
            removidos, diaADia, porque, tamanhos.Count > 0);
    }

    /// <summary>Checagem rápida (só a lista de apps de terceiros): o aparelho parece o celular do dia a dia?</summary>
    public static async Task<(bool sim, string porque)> PareceDoDiaADia(string serial, CancellationToken ct = default)
    {
        var terceiros = Pacotes(await Adb.Shell(serial, "pm list packages -3", 30_000, ct)).ToHashSet();
        var pessoais = DoDiaADia.Where(terceiros.Contains).Select(p => Nomes.GetValueOrDefault(p, p)).ToList();
        if (pessoais.Count > 0) return (true, $"tem {string.Join(", ", pessoais.Take(4))}{(pessoais.Count > 4 ? "…" : "")}");
        return terceiros.Count >= 25 ? (true, $"tem {terceiros.Count} apps instalados por você") : (false, "");
    }

    // ------------------------------------------------------------------ remover e devolver

    /// <summary>Guarda a lista completa e a dos removidos (mesmo formato do instalador) e tira um por um.</summary>
    public static async Task<(int ok, List<string> falhas, string lista)> Remover(string serial, string modelo, IReadOnlyList<AppInfo> apps,
        IProgress<(int feito, int total, string nome)>? progresso = null, CancellationToken ct = default)
    {
        if (apps.Any(a => !a.PodeRemover)) throw new InvalidOperationException("A lista tem app protegido.");
        var quando = DateTime.Now.ToString("yyyyMMdd-HHmmss");
        var todos = await Adb.Shell(serial, "pm list packages", 30_000, ct);
        await File.WriteAllTextAsync(Path.Combine(Caminhos.Backups, $"pacotes-original-{Instalador.Seguro(modelo)}-{quando}.txt"), todos, ct);
        var lista = Path.Combine(Caminhos.Backups, $"removidos-{Instalador.Seguro(modelo)}-{quando}.txt");
        int ok = 0; var falhas = new List<string>();
        for (int i = 0; i < apps.Count; i++)
        {
            ct.ThrowIfCancellationRequested();
            var a = apps[i];
            progresso?.Report((i, apps.Count, a.Nome));
            var r = (await Adb.Shell(serial, $"pm uninstall -k --user 0 {a.Pacote}", 30_000, ct)).Trim();
            if (r.Contains("Success")) { ok++; if (a.DoSistema) await File.AppendAllTextAsync(lista, a.Pacote + "\n", ct); }
            else falhas.Add($"{a.Nome}: {r.Split('\n')[0]}");
        }
        progresso?.Report((apps.Count, apps.Count, ""));
        return (ok, falhas, lista);
    }

    public static async Task<(int ok, List<string> falhas)> Devolver(string serial, IReadOnlyList<string> pacotes,
        IProgress<(int feito, int total, string nome)>? progresso = null, CancellationToken ct = default)
    {
        int ok = 0; var falhas = new List<string>();
        for (int i = 0; i < pacotes.Count; i++)
        {
            ct.ThrowIfCancellationRequested();
            progresso?.Report((i, pacotes.Count, pacotes[i]));
            var r = await Adb.Shell(serial, $"cmd package install-existing {pacotes[i]}", 30_000, ct);
            if (r.Contains("installed", StringComparison.OrdinalIgnoreCase) && !r.Contains("Failure")) ok++; else falhas.Add(pacotes[i]);
        }
        progresso?.Report((pacotes.Count, pacotes.Count, ""));
        return (ok, falhas);
    }
}
