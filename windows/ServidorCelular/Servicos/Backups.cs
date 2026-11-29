using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Windows;

namespace ServidorCelular.Servicos;

/// <summary>
/// Copia o último backup de cada servidor (~/backups/ultimo.tar.gz no celular) para
/// %LOCALAPPDATA%\ServidorCelular\backups\&lt;servidor&gt;\, pelo scp do OpenSSH do Windows. Guarda os 7 mais recentes.
/// </summary>
public static partial class Backups
{
    const int Manter = 7;
    const string ChaveDoCelular = "id_ed25519_celular";
    static System.Threading.Timer? _timer;

    [GeneratedRegex(@"^backup-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.tar\.gz$")]
    private static partial Regex NomeBackup();

    /// <summary>Uma vez pouco depois de abrir (o vigia já sabe quem está online) e depois a cada 6 h.</summary>
    public static void Iniciar()
    {
        foreach (var s in Servidores.Lista) MostrarUltimo(s);
        _timer ??= new System.Threading.Timer(_ => _ = CopiarTodos(), null, TimeSpan.FromSeconds(45), TimeSpan.FromHours(6));
    }

    /// <summary>Automático: só servidores online e com acesso SSH configurado.</summary>
    public static async Task CopiarTodos()
    {
        foreach (var s in Servidores.Lista.ToList())
        {
            if (!s.TemAcessoSsh) continue;
            if (s.Online == null) await Servidores.Conferir(s);
            if (s.Online != true) continue;
            await Copiar(s);
        }
    }

    public static string Pasta(Servidor s)
    {
        var nome = string.Concat((s.Nome.Trim() == "" ? s.Host : s.Nome.Trim()).Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c)).Trim('.', ' ');
        return Path.Combine(Caminhos.Backups, nome == "" ? "servidor" : nome);
    }

    /// <summary>Backups já copiados para o PC, do mais novo para o mais velho.</summary>
    public static List<FileInfo> NoPc(Servidor s)
    {
        var d = new DirectoryInfo(Pasta(s));
        if (!d.Exists) return [];
        return d.GetFiles("backup-*.tar.gz").OrderByDescending(f => f.Name, StringComparer.Ordinal).ToList();
    }

    /// <summary>Data do backup: a do nome (backup-AAAA-MM-DD-HHMM) ou, se não der, a do arquivo.</summary>
    public static DateTime Data(FileInfo f)
    {
        var m = NomeBackup().Match(f.Name);
        if (m.Success && DateTime.TryParseExact($"{m.Groups[1]}-{m.Groups[2]}-{m.Groups[3]} {m.Groups[4]}:{m.Groups[5]}", "yyyy-MM-dd HH:mm",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return d;
        return f.LastWriteTime;
    }

    public static string? UltimoTexto(Servidor s)
    {
        var f = NoPc(s).FirstOrDefault();
        return f == null ? null : $"{Data(f):dd/MM/yyyy HH:mm} · {Formatar.Bytes(f.Length)}";
    }

    static void MostrarUltimo(Servidor s)
    {
        var f = NoPc(s).FirstOrDefault();
        var d = f == null ? DateTime.MinValue : Data(f);
        Na(() => s.BackupTexto = f == null ? "" : $"último backup no PC: {d.ToString(d.Year == DateTime.Now.Year ? "dd/MM HH:mm" : "dd/MM/yyyy HH:mm")}");
    }

    static void Na(Action a)
    {
        var d = Application.Current?.Dispatcher;
        if (d == null || d.CheckAccess()) a(); else d.Invoke(a);
    }

    /// <summary>Opções de conexão comuns ao ssh e ao scp (o scp usa -P para a porta).</summary>
    internal static (string ssh, string scp, string alvo)? Conexao(Servidor s)
    {
        const string comum = "-o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new";
        if (s.ApelidoSsh.Trim() != "") return (comum, comum, s.ApelidoSsh.Trim());
        if (s.IpLocal.Trim() == "" || s.UsuarioSsh.Trim() == "") return null;
        var chave = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".ssh", ChaveDoCelular);
        var i = File.Exists(chave) ? $" -i \"{chave}\"" : "";
        return ($"{comum} -p 8022{i}", $"{comum} -P 8022{i}", $"{s.UsuarioSsh.Trim()}@{s.IpLocal.Trim()}");
    }

    static string? Scp => Ferramentas.Ssh is { } ssh && File.Exists(Path.Combine(Path.GetDirectoryName(ssh)!, "scp.exe"))
        ? Path.Combine(Path.GetDirectoryName(ssh)!, "scp.exe") : null;

    /// <summary>
    /// Copia o último backup do servidor. Devolve uma frase curta do que aconteceu.
    /// Erros não estouram: ficam no cartão (BackupErro) e em logs\erros.log.
    /// </summary>
    public static async Task<string> Copiar(Servidor s)
    {
        if (s.Copiando) return "já está copiando";
        Na(() => { s.Copiando = true; s.BackupErro = ""; });
        try
        {
            var r = await CopiarSemTravar(s);
            MostrarUltimo(s);
            return r;
        }
        catch (Exception e)
        {
            Registro.Erro($"backup {s.Nome}", e);
            Na(() => s.BackupErro = $"backup: {e.Message} ({DateTime.Now:HH:mm})");
            return e.Message;
        }
        finally { Na(() => s.Copiando = false); }
    }

    static async Task<string> CopiarSemTravar(Servidor s)
    {
        if (Conexao(s) is not { } c) return Falhou(s, "falta configurar o acesso SSH", null);
        var ssh = Ferramentas.Ssh;
        var scp = Scp;
        if (ssh == null || scp == null) return Falhou(s, "falta o cliente SSH do Windows (veja Dependências)", null);

        // 1) qual é o backup mais recente de verdade (ultimo.tar.gz é um link para ele), a data e o tamanho
        var info = await Processo.Rodar(ssh,
            $"{c.ssh} {c.alvo} \"f=$(readlink -e backups/ultimo.tar.gz) && echo $f && date -r $f +%Y-%m-%d-%H%M && stat -c %s $f\"", 40_000);
        if (info.Codigo == 255 || info.Codigo < 0)
            return Falhou(s, "não conectou pelo SSH", info.Texto);
        var linhas = info.Texto.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Where(l => !l.StartsWith("Warning:", StringComparison.OrdinalIgnoreCase)).ToArray();
        if (!info.Ok || linhas.Length < 3 || !linhas[0].StartsWith('/'))
        {
            // conectou, mas o celular ainda não tem backup: não é erro
            Na(() => s.BackupErro = NoPc(s).Count == 0 ? "o servidor ainda não tem backup para copiar" : "");
            return "o servidor ainda não tem backup";
        }
        var remoto = linhas[0];
        long.TryParse(linhas[2], out var tamanho);
        var nome = Path.GetFileName(remoto);
        if (!NomeBackup().IsMatch(nome)) nome = $"backup-{linhas[1]}.tar.gz";

        var pasta = Pasta(s);
        Directory.CreateDirectory(pasta);
        var destino = Path.Combine(pasta, nome);
        if (File.Exists(destino) && (tamanho == 0 || new FileInfo(destino).Length == tamanho))
            return "o último backup já estava no PC";

        // 2) copia para um arquivo parcial e só depois dá o nome certo (nada de backup pela metade)
        var parcial = destino + ".parcial";
        try { File.Delete(parcial); } catch { }
        var copia = await Processo.Rodar(scp, $"{c.scp} \"{c.alvo}:{remoto}\" \"{parcial}\"", 30 * 60_000);
        if (!copia.Ok || !File.Exists(parcial))
        {
            try { File.Delete(parcial); } catch { }
            return Falhou(s, copia.Codigo == 255 ? "não conectou pelo SSH" : "a cópia não terminou", copia.Texto);
        }
        if (tamanho > 0 && new FileInfo(parcial).Length != tamanho)
        {
            try { File.Delete(parcial); } catch { }
            return Falhou(s, "a cópia veio incompleta", $"esperado {tamanho} bytes");
        }
        File.Move(parcial, destino, true);

        // 3) guarda só os 7 mais recentes
        foreach (var velho in NoPc(s).Skip(Manter))
            try { velho.Delete(); } catch (Exception e) { Registro.Erro($"backup {s.Nome}: apagar {velho.Name}", e); }
        return $"backup copiado: {nome}";
    }

    static string Falhou(Servidor s, string curto, string? detalhe)
    {
        Registro.Erro($"backup {s.Nome}", detalhe == null ? curto : $"{curto} — {detalhe}");
        Na(() => s.BackupErro = $"backup: {curto} ({DateTime.Now:HH:mm})");
        return curto;
    }
}
