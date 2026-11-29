using System.ComponentModel;
using System.Windows;
using System.Windows.Media;
using ServidorCelular.Paginas;
using ServidorCelular.Servicos;

namespace ServidorCelular;

public partial class MainWindow
{
    public MainWindow()
    {
        InitializeComponent();
        Ui.Iniciar(this);
        Nav.SetPageProviderService(new Provedor());
        Loaded += (_, _) =>
        {
            // Cada tela NÃO tem rolagem própria: quem rola é a área de rolagem do menu lateral (WPF-UI), que envolve a
            // página. Uma rolagem dentro da outra travava a rodinha do mouse (a de dentro crescia e nunca rolava).
            // decide a tela de abertura uma vez só (duas navegações seguidas disputam a transição)
            Type alvo = typeof(PaginaInicio);
            // faltou algo essencial no PC? vai direto para Dependências
            if (Ferramentas.Adb == null || Ferramentas.WebView2Versao() == null) alvo = typeof(PaginaDependencias);
            // atalho: ServidorCelular.exe --pagina celular|instalar|painel|tela|ferramentas|dependencias|sobre
            var args = Environment.GetCommandLineArgs();
            var n = Array.IndexOf(args, "--pagina");
            if (n >= 0 && n + 1 < args.Length && Type.GetType($"ServidorCelular.Paginas.Pagina{char.ToUpper(args[n + 1][0])}{args[n + 1][1..].ToLower()}") is { } t)
                alvo = t;
            Nav.Navigate(alvo);
            Mostrar(MonitorCelular.Atual.Estado);
        };
        MonitorCelular.Atual.Mudou += e => Dispatcher.Invoke(() => Mostrar(e));
        MonitorCelular.Atual.Plugou += a => Dispatcher.Invoke(() => Plugou(a));
    }

    void Mostrar(EstadoCelular e)
    {
        var (cor, titulo, texto) = e.Situacao switch
        {
            SituacaoCelular.Pronto => ("Verde", e.Atual!.Titulo, e.Info!.TemServidor ? "servidor rodando" : $"Android {e.Info.Android} · pronto"),
            SituacaoCelular.AguardandoPermissao => ("Amarelo", e.Atual!.Titulo, "toque em Permitir nele"),
            SituacaoCelular.SemDepuracao => ("Amarelo", e.Atual!.Titulo, "ligue a depuração USB"),
            SituacaoCelular.Iphone => ("Vermelho", e.Atual!.Titulo, "iPhone: ainda não suportado"),
            SituacaoCelular.SemAdb => ("Apagado", "Falta o ADB", "veja Dependências"),
            _ => ("Apagado", "Nenhum celular", "plugue pelo cabo USB"),
        };
        if (e.Aparelhos.Count > 1) texto = $"+{e.Aparelhos.Count - 1} aparelho(s) · {texto}";
        PilulaPonto.Fill = (Brush)FindResource(cor);
        PilulaTitulo.Text = titulo; PilulaTexto.Text = texto;
    }

    /// <summary>Plugou um aparelho novo: ele vira o escolhido; leva para a tela Celular (ou avisa, se o app estiver escondido).</summary>
    void Plugou(Aparelho a)
    {
        if (!IsVisible || WindowState == WindowState.Minimized)
            App.Avisar(a.Titulo, a.Situacao switch
            {
                SituacaoCelular.Pronto => "Aparelho reconhecido. Clique para ver.",
                SituacaoCelular.AguardandoPermissao => "Toque em Permitir na tela do aparelho.",
                SituacaoCelular.Iphone => "iPhone ainda não é suportado.",
                _ => "Ligue a depuração USB no aparelho.",
            });
        else if (!PaginaInstalar.Rodando) Nav.Navigate(typeof(PaginaCelular));
    }

    void Pilula_Click(object sender, System.Windows.Input.MouseButtonEventArgs e) => Nav.Navigate(typeof(PaginaCelular));

    static bool _avisouBandeja;
    protected override void OnClosing(CancelEventArgs e)
    {
        // fechar a janela só esconde: o app continua na bandeja vigiando os servidores
        if (!App.Saindo)
        {
            e.Cancel = true; Hide();
            if (!_avisouBandeja) { _avisouBandeja = true; App.Avisar("Continuo aqui", "O app segue vigiando seus servidores. Para sair de vez: botão direito no ícone, Sair."); }
        }
        base.OnClosing(e);
    }
}
