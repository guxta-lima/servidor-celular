using System.IO;
using System.Windows;
using System.Windows.Controls;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using TextBox = Wpf.Ui.Controls.TextBox;

namespace ServidorCelular.Paginas;

public partial class PaginaFerramentas : Page
{
    public PaginaFerramentas()
    {
        InitializeComponent();
        Item(SymbolRegular.WindowConsole20, "Terminal SSH do servidor", "Entra no Linux do celular (Termux) pela rede, com a chave criada na instalação.", "Abrir SSH", Ssh);
        Item(SymbolRegular.Phone24, "Terminal do celular (ADB)", "Linha de comando do Android pelo cabo. Para quem sabe o que está fazendo.", "Abrir", AdbShell);
        Item(SymbolRegular.Power24, "Reiniciar o celular", "Reinicia o aparelho pelo cabo. O servidor volta sozinho em 1 a 2 minutos.", "Reiniciar", Reiniciar);
        Item(SymbolRegular.Alert24, "Avisos no seu celular", "Recebe no celular do dia a dia (não no servidor) os avisos do servidor, pelo app ntfy. Plugue o celular e siga os passos.", "Configurar",
            () => { PaginaAvisos.Abrir(); return Task.CompletedTask; });
        Item(SymbolRegular.ArrowReset24, "Restaurar apps removidos", "Devolve os apps tirados pela limpeza (a lista foi guardada na instalação).", "Restaurar", Restaurar);
        _backups = Item(SymbolRegular.Archive24, "Backups no PC", "", "Abrir pasta", () => { Processo.Abrir(Caminhos.Backups); return Task.CompletedTask; });
        Loaded += (_, _) => MostrarBackups();
        Item(SymbolRegular.FolderOpen24, "Pasta do app", "Credenciais geradas, backups das listas de apps e downloads.", "Abrir pasta", () => { Processo.Abrir(Caminhos.Dados); return Task.CompletedTask; });
        Item(SymbolRegular.DocumentText24, "Registros", "O passo a passo de cada instalação e os erros do app.", "Abrir pasta", () => { Processo.Abrir(Caminhos.Logs); return Task.CompletedTask; });
    }

    readonly System.Windows.Controls.TextBlock _backups;

    /// <summary>Data do último backup copiado de cada servidor (atualiza a cada vez que a tela aparece).</summary>
    void MostrarBackups()
    {
        var linhas = Servidores.Lista.Select(s => $"{s.Nome}: " + (Backups.UltimoTexto(s) ?? (s.TemAcessoSsh ? "nenhum ainda" : "falta configurar o acesso SSH (no cartão, em Início)"))).ToList();
        _backups.Text = "Cópias do backup de cada servidor, as 7 mais recentes. Copiadas sozinhas a cada 6 horas.\n" +
            (linhas.Count == 0 ? "Nenhum servidor na lista." : string.Join("\n", linhas));
    }

    System.Windows.Controls.TextBlock Item(SymbolRegular icone, string titulo, string texto, string botao, Func<Task> acao)
    {
        var topo = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
        topo.Children.Add(new SymbolIcon(icone) { FontSize = 22, Foreground = B.Verde, Margin = new Thickness(0, 0, 10, 0) });
        topo.Children.Add(B.T(titulo, "Texto", 15, (System.Windows.Media.Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold));
        var t = B.T(texto, "Rotulo");
        Grade.Children.Add(B.Cartao(B.Pilha(topo, t, B.Botoes(B.Botao(botao, SymbolRegular.ArrowRight24, acao))), margem: new Thickness(0, 0, 12, 12)));
        return t;
    }

    static string? Serial() => MonitorCelular.Atual.Estado.Situacao == SituacaoCelular.Pronto ? MonitorCelular.Atual.Estado.Info!.Serial : null;

    static bool PrecisaCabo(out string serial)
    {
        serial = Serial() ?? "";
        if (serial == "") Ui.Aviso("Plugue o celular", "Esta ferramenta usa o cabo USB (veja a tela Celular).", ControlAppearance.Caution);
        return serial == "";
    }

    static string Terminal(string comando) => File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps", "wt.exe"))
        ? "wt.exe" : "cmd.exe";

    async Task Ssh()
    {
        if (Ferramentas.Ssh == null) { Ui.Aviso("Falta o cliente SSH", "Instale em Dependências.", ControlAppearance.Caution); Ui.Navegar(typeof(PaginaDependencias)); return; }
        var sv = Servidores.Lista.FirstOrDefault(s => s.IpLocal != "" && s.UsuarioSsh != "");
        var ip = new TextBox { Text = sv?.IpLocal ?? MonitorCelular.Atual.Estado.Info?.Ip ?? "", PlaceholderText = "IP do celular, ex.: 192.168.0.50", Margin = new Thickness(0, 6, 0, 12) };
        var us = new TextBox { Text = sv?.UsuarioSsh ?? "", PlaceholderText = "usuário do Termux, ex.: u0_a123", Margin = new Thickness(0, 6, 0, 0) };
        var p = B.Pilha(B.T("IP do celular", "Rotulo"), ip, B.T("Usuário (aparece no fim da instalação)", "Rotulo"), us); p.Width = 400;
        if (!await Ui.Dialogo("Terminal SSH", p, "Conectar")) return;
        var cmd = $"\"{Ferramentas.Ssh}\" -p 8022 {us.Text.Trim()}@{ip.Text.Trim()}";
        var t = Terminal(cmd);
        Processo.Abrir(t, t == "wt.exe" ? cmd : $"/k {cmd}");
    }

    Task AdbShell()
    {
        if (PrecisaCabo(out var s)) return Task.CompletedTask;
        var cmd = $"\"{Ferramentas.Adb}\" -s {s} shell";
        var t = Terminal(cmd);
        Processo.Abrir(t, t == "wt.exe" ? cmd : $"/k {cmd}");
        return Task.CompletedTask;
    }

    async Task Reiniciar()
    {
        if (PrecisaCabo(out var s)) return;
        if (!await Ui.Confirmar("Reiniciar o celular?", "Os sites ficam fora do ar por 1 a 2 minutos, até o servidor voltar sozinho.", "Reiniciar", true)) return;
        await Adb.Rodar($"-s {s} reboot", 20_000);
        Ui.Aviso("Reiniciando", "O servidor volta sozinho em 1 a 2 minutos.");
    }

    async Task Restaurar()
    {
        if (PrecisaCabo(out var s)) return;
        var listas = Directory.GetFiles(Caminhos.Backups, "removidos-*.txt").OrderByDescending(File.GetLastWriteTime).ToList();
        var raiz = Caminhos.RaizDoRepositorio();
        if (raiz != null && Directory.Exists(Path.Combine(raiz, "instalador", "dados")))
            listas.AddRange(Directory.GetFiles(Path.Combine(raiz, "instalador", "dados"), "removidos-*.txt"));   // instalações pelo INSTALAR.bat
        if (listas.Count == 0) { Ui.Aviso("Nada para restaurar", "Não achei listas de apps removidos neste PC.", ControlAppearance.Info); return; }
        var arq = listas[0];
        var pacotes = File.ReadAllLines(arq).Select(l => l.Trim()).Where(l => l.Length > 0).ToList();
        if (!await Ui.Confirmar("Restaurar apps?", $"Volta {pacotes.Count} apps da lista {Path.GetFileName(arq)}.", "Restaurar")) return;
        int ok = 0;
        foreach (var p in pacotes)
            if ((await Adb.Shell(s, $"cmd package install-existing {p}", 30_000)).Contains("installed")) ok++;
        Ui.Aviso("Apps restaurados", $"{ok} de {pacotes.Count} voltaram.");
    }
}
