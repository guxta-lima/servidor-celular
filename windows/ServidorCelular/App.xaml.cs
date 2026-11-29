using System.Windows;
using System.Windows.Media;
using ServidorCelular.Servicos;
using Wpf.Ui.Appearance;
using Forms = System.Windows.Forms;

namespace ServidorCelular;

public partial class App : Application
{
    static Mutex? _unica;
    public static Forms.NotifyIcon? Bandeja { get; private set; }
    public static bool Saindo { get; private set; }

    protected override void OnStartup(StartupEventArgs e)
    {
        // uma instância só: a segunda só traz a janela da primeira para frente
        // em modo de teste (SERVIDOR_CELULAR_TESTE=1) roda ao lado do app instalado
        var sufixo = Atualizacao.Teste ? ".Teste" : "";
        _unica = new Mutex(true, "ServidorCelular.App.Unica" + sufixo, out var primeira);
        if (!primeira)
        {
            using var ev = EventWaitHandle.OpenExisting("ServidorCelular.App.Mostrar" + sufixo);
            ev.Set(); Shutdown(); return;
        }
        var mostrar = new EventWaitHandle(false, EventResetMode.AutoReset, "ServidorCelular.App.Mostrar" + sufixo);
        new Thread(() => { while (true) { mostrar.WaitOne(); Dispatcher.Invoke(MostrarJanela); } }) { IsBackground = true }.Start();

        DispatcherUnhandledException += (_, a) =>
        {
            System.IO.File.AppendAllText(System.IO.Path.Combine(Caminhos.Logs, "erros.log"), $"{DateTime.Now:s} {a.Exception}\n\n");
            MessageBox.Show("Algo deu errado: " + a.Exception.Message, "Servidor no celular", MessageBoxButton.OK, MessageBoxImage.Warning);
            a.Handled = true;
        };

        base.OnStartup(e);
        ApplicationThemeManager.Apply(ApplicationTheme.Dark, Wpf.Ui.Controls.WindowBackdropType.Mica, false);
        ApplicationAccentColorManager.Apply(Color.FromRgb(0x3F, 0xB9, 0x50), ApplicationTheme.Dark, false, false);

        CriarBandeja();
        Servidores.MudouStatus += (s, online) => Avisar(online ? $"{s.Nome} voltou" : $"{s.Nome} caiu",
            online ? $"O servidor está respondendo de novo ({s.Ms} ms)." : "O servidor não respondeu. O vigia do celular costuma religar sozinho em alguns minutos.",
            online ? Forms.ToolTipIcon.Info : Forms.ToolTipIcon.Warning);
        Servidores.IniciarVigia();
        MonitorCelular.Atual.Iniciar();
        Atualizacao.Iniciar();
        Backups.Iniciar();

        var janela = new MainWindow();
        MainWindow = janela;
        if (!e.Args.Contains("--bandeja")) janela.Show();
        // primeira abertura sem Setup: baixa ADB e scrcpy em silêncio (não pedem permissão de administrador)
        _ = Task.Run(async () => { await Paginas.PaginaDependencias.InstalarSilencioso(); await MonitorCelular.Atual.Atualizar(); });
    }

    void CriarBandeja()
    {
        var info = GetResourceStream(new Uri("pack://application:,,,/Recursos/icone.ico"));
        Bandeja = new Forms.NotifyIcon { Icon = new System.Drawing.Icon(info.Stream), Text = "Servidor no celular", Visible = true };
        var menu = new Forms.ContextMenuStrip();
        menu.Items.Add("Abrir", null, (_, _) => MostrarJanela());
        menu.Items.Add("Conferir servidores agora", null, async (_, _) => await Servidores.ConferirTodos());
        menu.Items.Add("Procurar atualização", null, async (_, _) => await ProcurarAtualizacao());
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add("Sair", null, (_, _) => Sair());
        Bandeja.ContextMenuStrip = menu;
        Bandeja.DoubleClick += (_, _) => MostrarJanela();
        Bandeja.BalloonTipClicked += (_, _) => MostrarJanela();
    }

    /// <summary>Pelo menu da bandeja: procura versão nova e diz o resultado.</summary>
    static async Task ProcurarAtualizacao()
    {
        switch (await Atualizacao.Consultar(false))
        {
            case ResultadoConsulta.Disponivel:
                MostrarJanela(); Ui.Navegar(typeof(Paginas.PaginaInicio));
                Avisar($"Versão {Atualizacao.Disponivel!.Texto} disponível", "Clique em Atualizar agora, no topo da tela Início.");
                break;
            case ResultadoConsulta.MaisNova:
                Avisar("Você está na versão mais nova", $"Versão {Atualizacao.AtualTexto}.");
                break;
            default:
                Avisar("Não deu para procurar agora", "Sem resposta do GitHub. O app tenta de novo sozinho mais tarde.");
                break;
        }
    }

    public static void Avisar(string titulo, string texto, Forms.ToolTipIcon icone = Forms.ToolTipIcon.Info)
        => Bandeja?.ShowBalloonTip(6000, titulo, texto, icone);

    public static void MostrarJanela()
    {
        var j = Current.MainWindow; if (j == null) return;
        j.Show(); if (j.WindowState == WindowState.Minimized) j.WindowState = WindowState.Normal;
        j.Activate(); j.Topmost = true; j.Topmost = false;
    }

    public static void Sair()
    {
        Saindo = true;
        if (Bandeja != null) { Bandeja.Visible = false; Bandeja.Dispose(); }
        MonitorCelular.Atual.Dispose();
        Current.Shutdown();
    }
}
