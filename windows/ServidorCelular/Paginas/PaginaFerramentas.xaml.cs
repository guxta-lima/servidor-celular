using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using TextBox = Wpf.Ui.Controls.TextBox;

namespace ServidorCelular.Paginas;

public partial class PaginaFerramentas : Page
{
    public PaginaFerramentas()
    {
        InitializeComponent();

        // destaque: a limpeza de apps tem tela própria
        var ic = new SymbolIcon(SymbolRegular.Broom24) { FontSize = 30, Foreground = B.Verde, Margin = new Thickness(0, 0, 16, 0), VerticalAlignment = VerticalAlignment.Top };
        var dest = new DockPanel();
        DockPanel.SetDock(ic, Dock.Left); dest.Children.Add(ic);
        dest.Children.Add(B.Pilha(
            B.T("Limpeza de apps", "Texto", 17, (System.Windows.Media.Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold),
            B.T("Escaneia o aparelho, lista todos os apps e você marca o que sai: recomendados, só para servidor, tudo que dá para tirar… " +
                "Também devolve os que saíram antes.", "Rotulo"),
            B.Botoes(B.Botao("Abrir a limpeza", SymbolRegular.ArrowRight24, PaginaLimpeza.Abrir, ControlAppearance.Primary))));
        Corpo.Children.Add(B.Cartao(dest, (System.Windows.Media.Brush)FindResource("VerdeFundo")));

        var cabo = Secao("Celular no cabo");
        Item(cabo, SymbolRegular.Phone24, "Terminal do celular (ADB)", "Linha de comando do Android pelo cabo. Para quem sabe o que está fazendo.", "Abrir", AdbShell);
        Item(cabo, SymbolRegular.Power24, "Reiniciar o celular", "Reinicia o aparelho pelo cabo. O servidor volta sozinho em 1 a 2 minutos.", "Reiniciar", Reiniciar);
        Item(cabo, SymbolRegular.ArrowReset24, "Começar do zero neste aparelho", "Limpa o que o app criou no aparelho: arquivos de uma instalação que parou no meio, os downloads no PC e, se quiser, o servidor e os apps dele.", "Limpar…", () => ComecarDoZeroUi.Abrir());

        var srv = Secao("Servidor");
        Item(srv, SymbolRegular.WindowConsole20, "Terminal SSH do servidor", "Entra no Linux do celular (Termux) pela rede, com a chave criada na instalação.", "Abrir SSH", Ssh);
        Item(srv, SymbolRegular.Alert24, "Avisos no seu celular", "Recebe no celular do dia a dia (não no servidor) os avisos do servidor, pelo app ntfy.", "Configurar",
            () => { PaginaAvisos.Abrir(); return Task.CompletedTask; });

        var pc = Secao("Arquivos neste PC");
        _backups = Item(pc, SymbolRegular.Archive24, "Backups no PC", "", "Abrir pasta", () => { Processo.Abrir(Caminhos.Backups); return Task.CompletedTask; });
        Loaded += (_, _) => MostrarBackups();
        Item(pc, SymbolRegular.FolderOpen24, "Pasta do app", "Credenciais geradas, listas de apps removidos e downloads.", "Abrir pasta", () => { Processo.Abrir(Caminhos.Dados); return Task.CompletedTask; });
        Item(pc, SymbolRegular.DocumentText24, "Registros", "O passo a passo de cada instalação e os erros do app.", "Abrir pasta", () => { Processo.Abrir(Caminhos.Logs); return Task.CompletedTask; });
    }

    UniformGrid Secao(string titulo)
    {
        var t = B.T(titulo, "Secao"); Corpo.Children.Add(t);
        var g = new UniformGrid { Columns = 2 }; Corpo.Children.Add(g);
        return g;
    }

    readonly System.Windows.Controls.TextBlock _backups;

    /// <summary>Data do último backup copiado de cada servidor (atualiza a cada vez que a tela aparece).</summary>
    void MostrarBackups()
    {
        var linhas = Servidores.Lista.Select(s => $"{s.Nome}: " + (Backups.UltimoTexto(s) ?? (s.TemAcessoSsh ? "nenhum ainda" : "falta configurar o acesso SSH (no cartão, em Início)"))).ToList();
        _backups.Text = "Cópias do backup de cada servidor, as 7 mais recentes. Copiadas sozinhas a cada 6 horas.\n" +
            (linhas.Count == 0 ? "Nenhum servidor na lista." : string.Join("\n", linhas));
    }

    System.Windows.Controls.TextBlock Item(UniformGrid grade, SymbolRegular icone, string titulo, string texto, string botao, Func<Task> acao)
    {
        var topo = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
        topo.Children.Add(new SymbolIcon(icone) { FontSize = 22, Foreground = B.Verde, Margin = new Thickness(0, 0, 10, 0) });
        topo.Children.Add(B.T(titulo, "Texto", 15, (System.Windows.Media.Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold));
        var t = B.T(texto, "Rotulo");
        grade.Children.Add(B.Cartao(B.Pilha(topo, t, B.Botoes(B.Botao(botao, SymbolRegular.ArrowRight24, acao))), margem: new Thickness(0, 0, 12, 12)));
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
        // servidores da lista que já têm acesso SSH (apelido do ~/.ssh/config ou IP + usuário)
        var comAcesso = Servidores.Lista.Where(s => s.TemAcessoSsh).ToList();
        Servidor? sv = comAcesso.Count == 1 ? comAcesso[0] : null;
        if (comAcesso.Count > 1)
        {
            var lista = new System.Windows.Controls.ComboBox { Margin = new Thickness(0, 6, 0, 0), MinWidth = 360 };
            foreach (var x in comAcesso) lista.Items.Add($"{x.Nome}  ({(x.ApelidoSsh != "" ? x.ApelidoSsh : x.IpLocal)})");
            lista.SelectedIndex = 0;
            if (!await Ui.Dialogo("Terminal SSH", B.Pilha(B.T("Qual servidor?", "Rotulo"), lista), "Conectar")) return;
            sv = comAcesso[Math.Max(0, lista.SelectedIndex)];
        }
        string destino;
        if (sv != null)
            destino = sv.ApelidoSsh.Trim() != "" ? sv.ApelidoSsh.Trim() : $"-p 8022 {sv.UsuarioSsh.Trim()}@{sv.IpLocal.Trim()}";
        else
        {
            // nenhum servidor com acesso salvo: pergunta. Só sugere o IP do aparelho no cabo se ele tiver o servidor.
            var info = MonitorCelular.Atual.Estado.Info;
            var ip = new TextBox { Text = info?.TemServidor == true ? info.Ip : "", PlaceholderText = "IP do celular, ex.: 192.168.0.50", Margin = new Thickness(0, 6, 0, 12) };
            var us = new TextBox { Text = "", PlaceholderText = "usuário do Termux, ex.: u0_a123", Margin = new Thickness(0, 6, 0, 0) };
            var p = B.Pilha(B.T("IP do celular", "Rotulo"), ip, B.T("Usuário (aparece no fim da instalação)", "Rotulo"), us); p.Width = 400;
            if (!await Ui.Dialogo("Terminal SSH", p, "Conectar")) return;
            if (ip.Text.Trim() == "" || us.Text.Trim() == "") { Ui.Aviso("Faltou o IP ou o usuário", "", ControlAppearance.Caution); return; }
            destino = $"-p 8022 {us.Text.Trim()}@{ip.Text.Trim()}";
        }
        var cmd = $"\"{Ferramentas.Ssh}\" {destino}";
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
}
