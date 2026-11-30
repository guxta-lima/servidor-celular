using System.IO;

namespace ServidorCelular.Servicos;

/// <summary>
/// "Começar do zero neste aparelho": desfaz o que o próprio app criou, para uma instalação que deu errado no meio
/// (ou para devolver o aparelho). Só mexe no que é do servidor: os arquivos de instalação, o Termux e os apps que o
/// instalador colocou. Nunca toca em fotos, contas ou outros apps da pessoa.
/// </summary>
public static class ComecarDoZero
{
    public const string PastaInstalacao = "/sdcard/Download/servidor-celular";
    /// <summary>Apps que o instalador coloca (e o app do painel, nas duas versões do pacote).</summary>
    public static readonly (string pacote, string nome)[] AppsDoServidor =
    [
        ("com.termux", "Termux"), ("com.termux.boot", "Termux:Boot"), ("com.termux.api", "Termux:API"), ("net.christianbeier.droidvnc_ng", "droidVNC-NG (tela remota)"),
        ("br.servidorcelular.painel", "app do painel"), ("br.savix.a5painel", "app do painel (antigo)"),
    ];

    public record Escolha(bool Arquivos, bool CachePc, bool Servidor, bool Apps);
    public record Resultado(List<string> Feito, List<string> Falhas);

    public static async Task<Resultado> Rodar(InfoCelular info, Escolha e, CancellationToken ct = default)
    {
        var feito = new List<string>(); var falhas = new List<string>();
        var serial = info.Serial;
        var instalados = (await Adb.Shell(serial, "pm list packages", 30_000, ct)).Split('\n')
            .Select(l => l.Trim().Replace("package:", "")).ToHashSet();

        if (e.Arquivos)
        {
            await Adb.Shell(serial, $"rm -rf {PastaInstalacao}", 30_000, ct);
            var sobrou = (await Adb.Shell(serial, $"ls {PastaInstalacao} 2>/dev/null", 15_000, ct)).Trim();
            if (sobrou == "") feito.Add("arquivos de instalação apagados do aparelho"); else falhas.Add("não consegui apagar " + PastaInstalacao);
        }
        if (e.Apps)
        {
            // desinstalar já apaga os dados (o servidor inteiro vai junto)
            foreach (var (p, nome) in AppsDoServidor.Where(a => instalados.Contains(a.pacote)))
            {
                var r = (await Adb.Shell(serial, $"pm uninstall {p}", 60_000, ct)).Trim();
                if (r.Contains("Success")) feito.Add($"{nome} desinstalado"); else falhas.Add($"{nome}: {r.Split('\n')[0]}");
            }
            await Adb.Shell(serial, "rm -rf /sdcard/Android/data/net.christianbeier.droidvnc_ng", 15_000, ct);
        }
        else if (e.Servidor)
        {
            // apaga os dados do Termux: sites, bancos, painel, chaves… O app Termux continua instalado, vazio
            if (instalados.Contains("com.termux"))
            {
                var r = (await Adb.Shell(serial, "pm clear com.termux", 60_000, ct)).Trim();
                if (r.Contains("Success")) feito.Add("servidor apagado (o Termux voltou a ficar vazio)"); else falhas.Add("Termux: " + r.Split('\n')[0]);
            }
            else feito.Add("não havia servidor (Termux não está instalado)");
        }
        if (e.Servidor || e.Apps)
        {
            // o aparelho deixa de ser servidor: sai da lista do app (pelo IP ou pelo nome do aparelho)
            var meus = Servidores.Lista.Where(s => (info.Ip != "" && s.IpLocal == info.Ip) || s.Aparelho == info.Nome).ToList();
            foreach (var s in meus) { Servidores.Remover(s); feito.Add($"{s.Nome} saiu da lista de servidores"); }
        }
        if (e.CachePc)
        {
            int n = 0;
            foreach (var f in Directory.Exists(Caminhos.Downloads) ? Directory.GetFiles(Caminhos.Downloads) : [])
                try { File.Delete(f); n++; } catch (Exception x) { falhas.Add($"{Path.GetFileName(f)}: {x.Message}"); }
            feito.Add(n == 0 ? "não havia downloads guardados no PC" : $"{n} arquivo(s) baixados apagados do PC (a próxima instalação baixa de novo)");
        }
        try { File.AppendAllText(Path.Combine(Caminhos.Logs, "comecar-do-zero.log"),
                  $"{DateTime.Now:s} {info.Nome}: {string.Join("; ", feito)}" + (falhas.Count > 0 ? " | falhas: " + string.Join("; ", falhas) : "") + Environment.NewLine); } catch { }
        return new Resultado(feito, falhas);
    }
}
