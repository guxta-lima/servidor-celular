using System.IO;
using System.IO.Compression;
using Microsoft.Win32;

namespace ServidorCelular.Servicos;

/// <summary>Acha as ferramentas no PC: primeiro as que vieram no Setup, depois as baixadas pelo app, depois o PATH.</summary>
public static class Ferramentas
{
    public static string? Adb => Achar("platform-tools", "adb.exe") ?? NoPath("adb.exe");
    public static string? Scrcpy => Achar("scrcpy", "scrcpy.exe") ?? NoPath("scrcpy.exe");
    public static string? Ssh
    {
        get
        {
            var sys = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "OpenSSH", "ssh.exe");
            return File.Exists(sys) ? sys : NoPath("ssh.exe");
        }
    }

    public static string? WebView2Versao()
    {
        try { return Microsoft.Web.WebView2.Core.CoreWebView2Environment.GetAvailableBrowserVersionString(); }
        catch { return null; }
    }

    static string? Achar(string pasta, string exe)
    {
        foreach (var raiz in new[] { Caminhos.FerramentasDoSetup, Caminhos.FerramentasBaixadas })
        {
            var direto = Path.Combine(raiz, pasta, exe);
            if (File.Exists(direto)) return direto;
            if (!Directory.Exists(raiz)) continue;
            // zips do scrcpy vêm como "scrcpy-win64-v3.x/scrcpy.exe"
            foreach (var d in Directory.GetDirectories(raiz, pasta + "*"))
            {
                var f = Directory.GetFiles(d, exe, SearchOption.AllDirectories).FirstOrDefault();
                if (f != null) return f;
            }
        }
        return null;
    }

    static string? NoPath(string exe)
    {
        foreach (var d in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries))
        {
            try { var f = Path.Combine(d.Trim(), exe); if (File.Exists(f)) return f; } catch { }
        }
        return null;
    }

    // ------------------------------------------------------------------ instalar o que falta

    public static async Task InstalarAdb(IProgress<double>? p = null, CancellationToken ct = default)
    {
        var zip = Path.Combine(Caminhos.Downloads, "platform-tools.zip");
        await Rede.Baixar("https://dl.google.com/android/repository/platform-tools-latest-windows.zip", zip, p, ct);
        ZipFile.ExtractToDirectory(zip, Caminhos.FerramentasBaixadas, true);
        File.Delete(zip);
    }

    public static async Task InstalarScrcpy(IProgress<double>? p = null, CancellationToken ct = default)
    {
        var (nome, url) = await Rede.UltimaVersaoGitHub("Genymobile/scrcpy", n => n.StartsWith("scrcpy-win64") && n.EndsWith(".zip"), ct);
        var zip = Path.Combine(Caminhos.Downloads, nome);
        await Rede.Baixar(url, zip, p, ct);
        var destino = Path.Combine(Caminhos.FerramentasBaixadas, "scrcpy");
        if (Directory.Exists(destino)) Directory.Delete(destino, true);
        ZipFile.ExtractToDirectory(zip, destino, true);
        File.Delete(zip);
    }

    /// <summary>Instalador oficial do WebView2 (Evergreen). Roda sozinho, sem perguntas.</summary>
    public static async Task InstalarWebView2(IProgress<double>? p = null, CancellationToken ct = default)
    {
        var exe = Path.Combine(Caminhos.Downloads, "MicrosoftEdgeWebview2Setup.exe");
        await Rede.Baixar("https://go.microsoft.com/fwlink/p/?LinkId=2124703", exe, p, ct);
        var r = await Processo.Rodar(exe, "/silent /install", 10 * 60_000, ct: ct);
        if (!r.Ok && Ferramentas.WebView2Versao() == null) throw new InvalidOperationException("O instalador do WebView2 não terminou: " + r.Texto);
    }

    /// <summary>Cliente SSH do Windows (recurso opcional do sistema). Pede permissão de administrador.</summary>
    public static async Task InstalarSsh()
    {
        var psi = new System.Diagnostics.ProcessStartInfo("powershell.exe",
            "-NoProfile -ExecutionPolicy Bypass -Command \"Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0\"")
        { UseShellExecute = true, Verb = "runas", WindowStyle = System.Diagnostics.ProcessWindowStyle.Hidden };
        using var pr = System.Diagnostics.Process.Start(psi)!;
        await pr.WaitForExitAsync();
    }

    public static bool WindowsAntigo => Environment.OSVersion.Version.Build < 17763;

    /// <summary>Samsung precisa do driver USB da própria Samsung para o ADB enxergar o aparelho.</summary>
    public static bool DriverSamsungInstalado()
    {
        // o driver pode ter vindo pelo Windows Update (não aparece em "programas instalados"): confere os serviços dele
        foreach (var svc in new[] { "dg_ssudbus", "ssudmdm", "ssudqcfilter" })
            try { using var sk = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\" + svc); if (sk != null) return true; } catch { }
        try
        {
            using var k = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall")
                       ?? Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall");
            if (k == null) return false;
            foreach (var n in k.GetSubKeyNames())
            {
                using var s = k.OpenSubKey(n);
                var nome = s?.GetValue("DisplayName") as string ?? "";
                if (nome.Contains("SAMSUNG", StringComparison.OrdinalIgnoreCase) && nome.Contains("USB", StringComparison.OrdinalIgnoreCase)) return true;
            }
        }
        catch { }
        return false;
    }

    public const string UrlDriverSamsung = "https://developer.samsung.com/android-usb-driver";
}
