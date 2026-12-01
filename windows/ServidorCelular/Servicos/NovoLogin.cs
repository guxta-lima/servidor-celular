using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace ServidorCelular.Servicos;

/// <summary>
/// "Novo login": gera uma senha forte para um usuário do painel e grava direto no servidor (pelo SSH que o app já
/// usa no backup), destravando o login se ele estava bloqueado por tentativas erradas. Funciona com qualquer versão
/// do servidor: o script vai em base64 e roda no PHP do celular, gravando no mesmo formato do painel.
/// </summary>
public static partial class NovoLogin
{
    public record Usuario(string Nome, string Papel, bool Ativo);

    [GeneratedRegex("^[a-z][a-z0-9._-]{1,23}$")] private static partial Regex NomeValido();
    const string Letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // sem 0/O, 1/l/I

    // ---------- validação: não gerar várias senhas seguidas para o mesmo login ----------
    static string Registro_ => Path.Combine(Caminhos.Dados, "novo-login.json");   // só a data de cada geração, nunca a senha
    static string Chave(Servidor s, string usuario) => $"{s.Url.TrimEnd('/')}|{usuario}";

    /// <summary>Quando foi gerada a última senha para este servidor e usuário (null = nunca, ou faz tempo).</summary>
    public static DateTime? UltimaGeracao(Servidor s, string usuario)
    {
        try
        {
            var d = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, DateTime>>(File.ReadAllText(Registro_)) ?? [];
            return d.TryGetValue(Chave(s, usuario), out var t) ? t : null;
        }
        catch { return null; }
    }
    static void Anotar(Servidor s, string usuario)
    {
        Dictionary<string, DateTime> d;
        try { d = System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, DateTime>>(File.ReadAllText(Registro_)) ?? []; } catch { d = []; }
        d[Chave(s, usuario)] = DateTime.Now;
        try { File.WriteAllText(Registro_, System.Text.Json.JsonSerializer.Serialize(d)); } catch { }
    }

    public enum Teste { Funciona, PedeCodigo, NaoEntrou, SemResposta }

    /// <summary>Entra no painel com o login novo, como a pessoa faria: confirma que a senha gravada vale.</summary>
    public static async Task<Teste> Testar(Servidor s, string usuario, string senha, CancellationToken ct = default)
    {
        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct); cts.CancelAfter(TimeSpan.FromSeconds(20));
            var r = await Rede.Http.PostAsJsonAsync(s.UrlAtiva.TrimEnd('/') + "/api?a=login", new { user = usuario, pass = senha }, cts.Token);
            var corpo = await r.Content.ReadAsStringAsync(cts.Token);
            if (corpo.Contains("\"precisa_codigo\":true")) return Teste.PedeCodigo;   // senha certa; falta o código do app autenticador
            return r.IsSuccessStatusCode && corpo.Contains("\"ok\":true") ? Teste.Funciona : Teste.NaoEntrou;
        }
        catch { return Teste.SemResposta; }
    }

    public static string GerarSenha(int tamanho = 14)
    {
        var s = new StringBuilder(tamanho);
        for (int i = 0; i < tamanho; i++) s.Append(Letras[RandomNumberGenerator.GetInt32(Letras.Length)]);
        return s.ToString();
    }

    static async Task<string> RodarPhp(Servidor s, string php, CancellationToken ct)
    {
        if (Backups.Conexao(s) is not { } c) throw new InvalidOperationException("Falta configurar o acesso SSH deste servidor (botão da chave no cartão).");
        var ssh = Ferramentas.Ssh ?? throw new InvalidOperationException("Falta o cliente SSH do Windows (veja Dependências).");
        var b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(php));
        var r = await Processo.Rodar(ssh, $"{c.ssh} {c.alvo} \"echo {b64} | base64 -d | php\"", 40_000, ct: ct);
        if (r.Codigo == 255 || r.Codigo < 0) throw new InvalidOperationException("Não conectou pelo SSH. O servidor está ligado e na mesma rede (ou com o túnel)?");
        return r.Texto;
    }

    /// <summary>Usuários do painel (administradores primeiro).</summary>
    public static async Task<List<Usuario>> Listar(Servidor s, CancellationToken ct = default)
    {
        const string php = """
            <?php
            $f = getenv('HOME') . '/painel/data/usuarios.json';
            $u = is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
            if (!is_array($u)) { echo "ERRO=sem usuarios"; exit(3); }
            foreach ($u as $n => $x) echo 'U=' . $n . '|' . ($x['papel'] ?? '') . '|' . (empty($x['ativo']) ? '0' : '1') . "\n";
            """;
        var saida = await RodarPhp(s, php, ct);
        var l = Regex.Matches(saida, @"^U=([a-z][a-z0-9._-]{1,23})\|([a-z]*)\|([01])", RegexOptions.Multiline)
            .Select(m => new Usuario(m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Value == "1")).ToList();
        if (l.Count == 0) throw new InvalidOperationException(saida.Contains("ERRO=") ? "O painel deste servidor ainda não tem usuários (abra o painel uma vez)." : "Não consegui ler os usuários do painel.");
        return l.OrderByDescending(x => x.Papel == "admin").ThenByDescending(x => x.Ativo).ThenBy(x => x.Nome).ToList();
    }

    /// <summary>Gera a senha nova, grava no servidor e devolve a senha. O usuário fica ativo e o login é destravado.</summary>
    public static async Task<string> Gerar(Servidor s, string usuario, CancellationToken ct = default)
    {
        if (!NomeValido().IsMatch(usuario)) throw new ArgumentException("Usuário inválido.");
        var senha = GerarSenha();
        var php = $$"""
            <?php
            $d = getenv('HOME') . '/painel/data'; $f = "$d/usuarios.json";
            $u = is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
            if (!is_array($u) || !isset($u['{{usuario}}'])) { echo "ERRO=usuario"; exit(4); }
            $u['{{usuario}}']['hash'] = password_hash('{{senha}}', PASSWORD_DEFAULT);
            $u['{{usuario}}']['ativo'] = true;
            $tmp = "$f.tmp";
            if (file_put_contents($tmp, json_encode($u, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)) === false) { echo "ERRO=gravar"; exit(5); }
            chmod($tmp, 0600); rename($tmp, $f);
            // destrava o login: quem errou a senha várias vezes estava bloqueado por alguns minutos
            $b = "$d/bloqueio.json";
            if (is_file($b)) { $x = json_decode((string)file_get_contents($b), true) ?: []; $x['ips'] = []; file_put_contents($b, json_encode($x, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)); }
            $u2 = json_decode((string)file_get_contents($f), true);
            echo password_verify('{{senha}}', $u2['{{usuario}}']['hash'] ?? '') ? 'OK={{usuario}}' : 'ERRO=conferir';
            """;
        var saida = await RodarPhp(s, php, ct);
        if (!saida.Contains($"OK={usuario}"))
        {
            Registro.Erro($"novo login {s.Nome}", Regex.Replace(saida, "[A-Za-z0-9]{14}", "***"));
            throw new InvalidOperationException(saida.Contains("ERRO=usuario") ? $"O usuário {usuario} não existe no painel." : "Não consegui gravar a senha nova no servidor.");
        }
        Anotar(s, usuario);
        return senha;
    }
}
