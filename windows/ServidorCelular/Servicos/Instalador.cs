using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

public enum NivelLimpeza { Nenhuma, Seguro, Servidor }

public record AppLimpeza(string Pacote, string Nivel, string Descricao);

public class OpcoesInstalacao
{
    public NivelLimpeza Limpeza = NivelLimpeza.Seguro;
    public List<string> RemoverPacotes = [];      // o que a pessoa confirmou na lista
    public bool BrilhoMinimo = true;
    public bool ChaveSsh = true;
}

public class ResultadoInstalacao
{
    public bool Ok;
    public string Painel = "", Ip = "", UsuarioSsh = "", SenhaInicial = "", VncSenha = "", ArquivoCredenciais = "", Erro = "";
    /// <summary>Tópico do ntfy criado na instalação ("servidor-&lt;nome&gt;-&lt;12 hex&gt;"); vazio em servidores antigos.</summary>
    public string TopicoNtfy = "";
}

/// <summary>
/// As 6 etapas do instalador (as mesmas do instalador/instalar-no-celular.ps1), sem perguntas no meio:
/// as escolhas chegam prontas em <see cref="OpcoesInstalacao"/>.
/// </summary>
public class Instalador(string serial, InfoCelular info)
{
    public const int Etapas = 6;
    public static readonly string[] NomesEtapas =
        ["Conferir o celular", "Limpar apps", "Instalar Termux e tela remota", "Ajustar para servidor", "Instalar o servidor no celular", "Pronto"];

    const string D = "/sdcard/Download/servidor-celular";

    /// <summary>(etapa 0..5, fração 0..1 dentro da etapa, texto curto)</summary>
    public event Action<int, double, string>? Progresso;
    public event Action<string>? Log;

    StreamWriter? _log;

    void L(string t)
    {
        var linha = $"{DateTime.Now:HH:mm:ss} {t}";
        _log?.WriteLine(linha); _log?.Flush();
        Log?.Invoke(t);
    }
    void P(int etapa, double f, string t) { Progresso?.Invoke(etapa, f, t); L(t); }

    // ------------------------------------------------------------------ limpeza (calculada antes, para a pessoa ver a lista)

    public static async Task<List<AppLimpeza>> CalcularLimpeza(string serial, string marca, NivelLimpeza nivel)
    {
        if (nivel == NivelLimpeza.Nenhuma) return [];
        var instalados = (await Adb.Shell(serial, "pm list packages", 30_000)).Split('\n')
            .Select(l => l.Trim().Replace("package:", "")).Where(l => l.Length > 0).ToHashSet();
        var pasta = PastaLimpeza();
        var listas = new List<string> { Path.Combine(pasta, "generica.txt") };
        var daMarca = Path.Combine(pasta, marca.ToLower() + ".txt");
        if (File.Exists(daMarca)) listas.Add(daMarca);
        string[] niveis = nivel == NivelLimpeza.Servidor ? ["seguro", "servidor"] : ["seguro"];
        var r = new Dictionary<string, AppLimpeza>();
        foreach (var arq in listas.Where(File.Exists))
            foreach (var l in File.ReadAllLines(arq, Encoding.UTF8))
            {
                if (!Regex.IsMatch(l, @"^\s*[a-z]")) continue;
                var p = l.Split('|').Select(x => x.Trim()).ToArray();
                if (p.Length >= 3 && niveis.Contains(p[1]) && instalados.Contains(p[0])) r[p[0]] = new AppLimpeza(p[0], p[1], p[2]);
            }
        return r.Values.OrderBy(a => a.Nivel).ThenBy(a => a.Descricao).ToList();
    }

    // ------------------------------------------------------------------ apps do servidor (instalador e diagnóstico)

    public record AppServidor(string Pacote, string Nome, string Repo, Func<string, bool> Filtro);

    /// <summary>
    /// Os apps que o servidor usa, todos do GitHub oficial de cada um. O Termux:API tem de vir da MESMA origem do
    /// Termux (mesma assinatura): o Termux daqui é o do GitHub, então o Termux:API também (o arquivo "+github").
    /// Sem ele, Android 10 ou mais novo não deixa o servidor ler a bateria.
    /// </summary>
    public static AppServidor[] AppsDoServidor(string abi) =>
    [
        new("com.termux", "Termux", "termux/termux-app", n => n.EndsWith(".apk") && (n.Contains(abi) || n.Contains("universal"))),
        new("com.termux.boot", "Termux:Boot", "termux/termux-boot", n => n.EndsWith(".apk")),
        new("com.termux.api", "Termux:API", "termux/termux-api", n => n.EndsWith(".apk") && n.Contains("github")),
        new("net.christianbeier.droidvnc_ng", "droidVNC-NG", "bk138/droidVNC-NG", n => n.EndsWith(".apk")),
        // o app do painel deste projeto: abre o painel no próprio aparelho, como um app, e avisa se o servidor cair
        new("br.servidorcelular.painel", "App do painel", "guxta-lima/servidor-celular", n => n == "ServidorCelular-Painel.apk"),
    ];

    /// <summary>Baixa a última versão do app (se ainda não está no PC) e instala pelo ADB. Erra com uma dica clara.</summary>
    public static async Task InstalarApp(string serial, AppServidor a, IProgress<(double f, string t)>? progresso, CancellationToken ct)
    {
        progresso?.Report((0, $"Baixando {a.Nome}…"));
        var (arq, url) = await Rede.UltimaVersaoGitHub(a.Repo, a.Filtro, ct);
        Saida r;
        if (Adb.EhRemoto(serial))   // sem cabo: o próprio aparelho baixa e instala
        {
            progresso?.Report((0.3, $"Baixando e instalando {a.Nome} no celular…"));
            r = await Adb.InstalarDaInternet(serial, url, arq, ct);
        }
        else
        {
            var apk = Path.Combine(Caminhos.Downloads, arq);
            if (!File.Exists(apk)) await Rede.Baixar(url, apk, new Progress<double>(f => progresso?.Report((f * 0.7, $"Baixando {a.Nome}… {f:P0}"))), ct);
            progresso?.Report((0.8, $"Instalando {a.Nome} no celular…"));
            r = await Adb.Instalar(serial, apk, ct);
        }
        if (r.Texto.Contains("Success")) { progresso?.Report((1, $"{a.Nome}: instalado")); return; }
        var dica = Regex.IsMatch(r.Texto, "SHARED_USER_INCOMPATIBLE")
                ? " O Termux deste aparelho veio de outra origem (Play Store ou F-Droid): os apps do Termux precisam vir todos da mesma origem. Desinstale o Termux (com \"Começar do zero\") e instale de novo."
            : Regex.IsMatch(r.Texto, "SIGNATURE|signatures")
                ? " Já existe uma versão de outra origem (Play Store/F-Droid): desinstale-a e tente de novo."
            : "";
        throw new InvalidOperationException($"{a.Nome} não instalou: {r.Texto.Trim()}{dica}");
    }

    internal static string PastaLimpeza()
    {
        var empacotada = Path.Combine(Caminhos.Projeto, "limpeza");
        if (Directory.Exists(empacotada)) return empacotada;
        var raiz = Caminhos.RaizDoRepositorio();
        return raiz != null ? Path.Combine(raiz, "instalador", "limpeza") : empacotada;
    }

    // ------------------------------------------------------------------ servidor já instalado?

    /// <summary>
    /// Pergunta ao próprio aparelho se o painel já está rodando: pelo cabo, encaminha uma porta do PC até a 8090 do
    /// celular (o nginx vê a conexão como 127.0.0.1, então a proteção de rede local não atrapalha) e chama
    /// api?a=identidade. Devolve uma descrição ("versão 2.8.1 · tablet.lab…") ou null se não há servidor.
    /// Necessário porque o Android 10+ esconde /proc/net/tcp e a detecção antiga (TemServidor) falhava.
    /// </summary>
    public static async Task<string?> ServidorExistente(string serial, CancellationToken ct = default)
    {
        if (Adb.EhRemoto(serial)) return "servidor já rodando (conectado sem cabo pelo Termux dele)";
        var f = await Adb.Rodar($"-s {serial} forward tcp:0 tcp:8090", 15_000, ct);
        if (!int.TryParse(f.Texto.Trim(), out var porta)) return null;
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(6) };
            try
            {
                using var r = await http.GetAsync($"http://127.0.0.1:{porta}/api?a=identidade", ct);
                if (r.IsSuccessStatusCode)
                {
                    using var j = System.Text.Json.JsonDocument.Parse(await r.Content.ReadAsStringAsync(ct));
                    string Campo(string n) => j.RootElement.TryGetProperty(n, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.String ? v.GetString() ?? "" : "";
                    var ver = Campo("versao"); var dom = Campo("dominio");
                    return "versão " + (ver != "" ? ver : "?") + (dom != "" ? " · " + dom : "");
                }
            }
            catch (System.Text.Json.JsonException) { }
            using var raiz = await http.GetAsync($"http://127.0.0.1:{porta}/", ct);   // painel antigo, sem identidade
            return "versão antiga do servidor";
        }
        catch (HttpRequestException) { return null; }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { return null; }
        finally { await Adb.Rodar($"-s {serial} forward --remove tcp:{porta}", 10_000); }
    }

    // ------------------------------------------------------------------ instalação

    public async Task<ResultadoInstalacao> Rodar(OpcoesInstalacao op, CancellationToken ct)
    {
        var res = new ResultadoInstalacao();
        var nomeLog = Path.Combine(Caminhos.Logs, $"instalacao-{Seguro(info.Modelo)}-{DateTime.Now:yyyyMMdd-HHmm}.log");
        _log = new StreamWriter(nomeLog, true, Encoding.UTF8);
        try
        {
            // 1. conferir
            P(0, 0, $"Celular: {info.Nome} · Android {info.Android} · {info.Abi}");
            if (info.Sdk < 24) throw new InvalidOperationException("O Termux precisa de Android 7 ou mais novo.");
            var pacotes = (await Adb.Shell(serial, "pm list packages", 30_000, ct)).Split('\n')
                .Select(l => l.Trim().Replace("package:", "")).Where(l => l.Length > 0).ToList();
            var bkp = Path.Combine(Caminhos.Backups, $"pacotes-original-{Seguro(info.Modelo)}-{DateTime.Now:yyyyMMdd-HHmm}.txt");
            await File.WriteAllLinesAsync(bkp, pacotes, ct);
            P(0, 1, $"Backup da lista de apps ({pacotes.Count}) guardado.");
            // já é um servidor: instala por cima SEM mexer na tela remota (senha e chave do droidVNC continuam as de
            // antes). Antes gerava senhas novas e, se a instalação parasse no meio, o droidVNC ficava com a senha nova
            // e o painel com a velha (tela remota quebrada).
            var existente = await ServidorExistente(serial, ct);
            if (existente != null) L($"Este aparelho já é um servidor ({existente}): atualizo os arquivos e mantenho as senhas da tela remota.");

            // 2. limpeza
            if (op.RemoverPacotes.Count > 0)
            {
                var rem = Path.Combine(Caminhos.Backups, $"removidos-{Seguro(info.Modelo)}-{DateTime.Now:yyyyMMdd-HHmm}.txt");
                int i = 0;
                foreach (var p in op.RemoverPacotes)
                {
                    ct.ThrowIfCancellationRequested();
                    var r = (await Adb.Shell(serial, $"pm uninstall -k --user 0 {p}", 30_000, ct)).Trim();
                    if (r.Contains("Success")) { await File.AppendAllTextAsync(rem, p + Environment.NewLine, ct); L("  removido " + p); }
                    else L($"  {p}: {r}");
                    P(1, (double)++i / op.RemoverPacotes.Count, $"Limpando apps ({i}/{op.RemoverPacotes.Count})");
                }
            }
            else P(1, 1, "Limpeza: nada a remover.");

            // 3. apps
            var apps = AppsDoServidor(info.Abi);
            for (int k = 0; k < apps.Length; k++)
            {
                var a = apps[k]; var n = (double)apps.Length; var i = k;   // i: cópia para o progresso (chega depois)
                if (pacotes.Contains(a.Pacote)) { P(2, (k + 1) / n, $"{a.Nome}: já instalado"); continue; }
                P(2, k / n, $"Baixando {a.Nome}…");
                await InstalarApp(serial, a, new Progress<(double f, string t)>(x => Progresso?.Invoke(2, (i + x.f) / n, x.t)), ct);
                L($"  {a.Nome}: instalado");
            }
            P(2, 1, "Apps prontos.");

            // 4. ajustes
            res.VncSenha = existente != null ? "" : Senha(10); var vncChave = existente != null ? "" : Senha(24); res.SenhaInicial = Senha(12);
            P(3, 0.1, "Ajustando tela, energia e permissões…");
            await Adb.Shell(serial, "settings put global stay_on_while_plugged_in 3; settings put global auto_time 1", 15_000, ct);
            // Android 12+: sem isto o "phantom process killer" derruba túnel e vigia do Termux sem aviso
            if (info.Sdk >= 31) await Adb.Shell(serial, "device_config set_sync_disabled_for_tests persistent; device_config put activity_manager max_phantom_processes 2147483647; settings put global settings_enable_monitor_phantom_procs false", 15_000, ct);
            if (op.BrilhoMinimo) await Adb.Shell(serial, "settings put system screen_brightness_mode 0; settings put system screen_brightness 0", 15_000, ct);
            foreach (var p in apps.Select(a => a.Pacote))
                await Adb.Shell(serial, $"dumpsys deviceidle whitelist +{p}", 15_000, ct);
            await Adb.Shell(serial, "appops set net.christianbeier.droidvnc_ng PROJECT_MEDIA allow", 15_000, ct);
            var acc = (await Adb.Shell(serial, "settings get secure enabled_accessibility_services", 15_000, ct)).Trim();
            if (!acc.Contains("droidvnc_ng"))
            {
                var novo = acc.Length > 0 && acc != "null" ? $"net.christianbeier.droidvnc_ng/.InputService:{acc}" : "net.christianbeier.droidvnc_ng/.InputService";
                await Adb.Shell(serial, $"settings put secure enabled_accessibility_services {novo}; settings put secure accessibility_enabled 1", 15_000, ct);
            }
            await Adb.Shell(serial, info.Sdk >= 30 ? "appops set com.termux MANAGE_EXTERNAL_STORAGE allow"
                : "pm grant com.termux android.permission.READ_EXTERNAL_STORAGE; pm grant com.termux android.permission.WRITE_EXTERNAL_STORAGE", 15_000, ct);
            if (existente != null) P(3, 0.7, "Tela remota: mantida como estava.");
            else
            {
            P(3, 0.7, "Configurando a tela remota (só por dentro do celular)…");
            var def = Path.Combine(Caminhos.Downloads, "defaults.json");
            await File.WriteAllTextAsync(def, System.Text.Json.JsonSerializer.Serialize(new
            { interfaceName = "lo", port = 5900, password = res.VncSenha, accessKey = vncChave, startOnBoot = true, startOnBootDelay = 30 }), ct);
            await Adb.Shell(serial, "mkdir -p /sdcard/Android/data/net.christianbeier.droidvnc_ng/files", 15_000, ct);
            var pr = await Adb.Push(serial, def, "/sdcard/Android/data/net.christianbeier.droidvnc_ng/files/defaults.json", ct);
            File.Delete(def);
            if (!pr.Texto.Contains("pushed")) L("  Não consegui pré-configurar a tela remota. Configure no app droidVNC-NG: interface lo, senha e iniciar no arranque.");
            }
            P(3, 1, "Ajustes prontos.");

            // 5. projeto → Termux
            P(4, 0.02, "Preparando os arquivos do servidor…");
            var (pacote, iniciar) = await ArquivosDoServidor(ct);
            await Adb.Shell(serial, $"mkdir -p {D}; rm -f {D}/pronto.txt {D}/instalacao.log", 15_000, ct);
            P(4, 0.05, "Enviando o servidor para o celular…");
            await Adb.Push(serial, pacote, $"{D}/servidor-celular.tar.gz", ct);
            await Adb.Push(serial, iniciar, $"{D}/iniciar.sh", ct);
            var val = Path.Combine(Caminhos.Downloads, "valores.env");
            await File.WriteAllTextAsync(val, $"SENHA_INICIAL={res.SenhaInicial}\nVNC_SENHA={res.VncSenha}\nVNC_CHAVE={vncChave}\n", ct);
            await Adb.Push(serial, val, $"{D}/valores.env", ct); File.Delete(val);
            if (op.ChaveSsh)
            {
                var pub = await ChaveSsh();
                if (pub != null) await Adb.Push(serial, pub, $"{D}/chave-pc.pub", ct);
            }
            P(4, 0.08, "Abrindo o Termux no celular (a primeira abertura demora)…");
            await Adb.Shell(serial, "am start -n com.termux.boot/.BootActivity", 15_000, ct);
            await Task.Delay(3000, ct);
            await Adb.Shell(serial, "input keyevent 3; am start -n com.termux/.app.TermuxActivity", 15_000, ct);
            for (int s = 0; s < 35; s++) { await Task.Delay(1000, ct); Progresso?.Invoke(4, 0.08 + s / 35.0 * 0.04, "Esperando o Termux preparar o ambiente…"); }
            await Adb.Shell(serial, "input text \"bash%s/sdcard/Download/servidor-celular/iniciar.sh\"; input keyevent 66", 15_000, ct);
            P(4, 0.12, "Instalando dentro do celular (10 a 30 min). Dá para acompanhar na tela do celular.");

            var fim = DateTime.Now.AddMinutes(45); var ultima = ""; var pronto = ""; var inicio = DateTime.Now; var avisou = false;
            while (DateTime.Now < fim)
            {
                await Task.Delay(10_000, ct);
                pronto = await Adb.Shell(serial, $"cat {D}/pronto.txt 2>/dev/null", 15_000, ct);
                if (pronto.Contains("resultado=")) break;
                var l = (await Adb.Shell(serial, $"tail -n 1 {D}/instalacao.log 2>/dev/null", 15_000, ct)).Trim();
                var passou = (DateTime.Now - inicio).TotalMinutes;
                if (l.Length > 0 && l != ultima) { ultima = l; L("  … " + l); }
                // a barra anda pelo tempo (estimativa de ~20 min), sem nunca chegar ao fim antes do "pronto"
                Progresso?.Invoke(4, Math.Min(0.95, 0.12 + passou / 20 * 0.83), l.Length > 0 ? l : "Instalando dentro do celular…");
                if (l.Length == 0 && passou > 3 && !avisou)
                {
                    avisou = true;
                    L("O instalador ainda não começou. Se o Termux pedir algo, toque na tela dele; se não abriu, abra o Termux e digite: bash /sdcard/Download/servidor-celular/iniciar.sh");
                }
            }

            // 6. resultado
            var dados = pronto.Split('\n').Select(x => x.Trim()).Where(x => x.Contains('='))
                .ToDictionary(x => x[..x.IndexOf('=')], x => x[(x.IndexOf('=') + 1)..]);
            dados.TryGetValue("resultado", out var cod);
            if (cod != "0") throw new InvalidOperationException(cod == null
                ? "A instalação não terminou em 45 minutos. Veja a tela do Termux no celular."
                : $"A instalação parou com erro (código {cod}). O log está no celular em {D}/instalacao.log.");
            res.Ok = true;
            res.Painel = dados.GetValueOrDefault("painel", ""); res.Ip = dados.GetValueOrDefault("ip", "");
            res.UsuarioSsh = dados.GetValueOrDefault("usuario_ssh", "");
            res.SenhaInicial = dados.GetValueOrDefault("senha_inicial", res.SenhaInicial);
            var topico = dados.GetValueOrDefault("ntfy_topico", "").Trim();
            res.TopicoNtfy = Avisos.TopicoValido().IsMatch(topico) ? topico : "";
            res.ArquivoCredenciais = Path.Combine(Caminhos.Dados, $"credenciais-{Seguro(info.Modelo)}.txt");
            if (existente != null)
            {
                // tela remota não mudou: mantém no arquivo as senhas que já estavam lá
                var antigos = File.Exists(res.ArquivoCredenciais) ? File.ReadAllLines(res.ArquivoCredenciais) : [];
                string Antigo(string k) => antigos.FirstOrDefault(l => l.StartsWith(k + "="))?[(k.Length + 1)..] ?? "";
                res.VncSenha = Antigo("vnc_senha") is { Length: > 0 } vs ? vs : "(a mesma de antes)"; vncChave = Antigo("vnc_chave_api");
            }
            await File.WriteAllTextAsync(res.ArquivoCredenciais,
                $"painel={res.Painel}\nusuario=root\nsenha_inicial={res.SenhaInicial}\nvnc_senha={res.VncSenha}\nvnc_chave_api={vncChave}\nssh=ssh -p 8022 {res.UsuarioSsh}@{res.Ip}\n" +
                (res.TopicoNtfy != "" ? $"ntfy_topico={res.TopicoNtfy}\n" : ""), ct);
            P(5, 1, "Servidor instalado!");
        }
        catch (OperationCanceledException) { res.Erro = "Instalação cancelada."; L(res.Erro); }
        catch (Exception e) { res.Erro = e.Message; L("ERRO: " + e.Message); }
        finally
        {
            // parou no meio: não deixa as senhas (valores.env) no armazenamento compartilhado do celular, onde outros
            // apps com permissão de arquivos conseguem ler (o Termux apaga ao usar; se não chegou a usar, apaga aqui)
            if (!res.Ok) try { await Adb.Shell(serial, $"rm -f {D}/valores.env", 15_000); } catch { }
            _log?.Dispose(); _log = null;
        }
        return res;
    }

    /// <summary>O pacote do servidor: o que veio no Setup ou, rodando do repositório, um "git archive" na hora.</summary>
    static async Task<(string pacote, string iniciar)> ArquivosDoServidor(CancellationToken ct)
    {
        var pac = Path.Combine(Caminhos.Projeto, "servidor-celular.tar.gz");
        var ini = Path.Combine(Caminhos.Projeto, "iniciar-do-pc.sh");
        if (File.Exists(pac) && File.Exists(ini)) return (pac, ini);
        var raiz = Caminhos.RaizDoRepositorio() ?? throw new InvalidOperationException("Os arquivos do servidor não vieram com o app. Reinstale pelo Setup.");
        var destino = Path.Combine(Caminhos.Downloads, "servidor-celular.tar.gz");
        var r = await Processo.Rodar("git", $"archive --format=tar.gz -o \"{destino}\" HEAD", 120_000, raiz, ct);
        if (!r.Ok) throw new InvalidOperationException("Não consegui empacotar o projeto: " + r.Texto);
        return (destino, Path.Combine(raiz, "celular", "iniciar-do-pc.sh"));
    }

    /// <summary>Chave SSH do PC para entrar no celular sem senha (cria se não houver).</summary>
    static async Task<string?> ChaveSsh()
    {
        var ssh = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".ssh");
        foreach (var n in new[] { "id_ed25519_celular.pub", "id_ed25519.pub" })
            if (File.Exists(Path.Combine(ssh, n))) return Path.Combine(ssh, n);
        var keygen = Path.Combine(Path.GetDirectoryName(Ferramentas.Ssh ?? "") ?? "", "ssh-keygen.exe");
        if (!File.Exists(keygen)) return null;
        Directory.CreateDirectory(ssh);
        var chave = Path.Combine(ssh, "id_ed25519_celular");
        await Processo.Rodar(keygen, $"-q -t ed25519 -N \"\" -C servidor-celular -f \"{chave}\"", 30_000);
        return File.Exists(chave + ".pub") ? chave + ".pub" : null;
    }

    static string Senha(int n)
    {
        const string c = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        return new string(Enumerable.Range(0, n).Select(_ => c[RandomNumberGenerator.GetInt32(c.Length)]).ToArray());
    }

    internal static string Seguro(string s) => Regex.Replace(s, @"\W", "_");
}
