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
            Nav.Navigate(typeof(PaginaInicio));
            Mostrar(MonitorCelular.Atual.Estado);
            // faltou algo essencial no PC? vai direto para Dependências
            if (Ferramentas.Adb == null || Ferramentas.WebView2Versao() == null) Nav.Navigate(typeof(PaginaDependencias));
        };
        MonitorCelular.Atual.Mudou += e => Dispatcher.Invoke(() => Mostrar(e));
    }

    static SituacaoCelular _ultima = SituacaoCelular.Nenhum;

    void Mostrar(EstadoCelular e)
    {
        var (cor, titulo, texto) = e.Situacao switch
        {
            SituacaoCelular.Pronto => ("Verde", e.Info!.Nome, e.Info.TemServidor ? "servidor rodando" : $"Android {e.Info.Android} · pronto"),
            SituacaoCelular.AguardandoPermissao => ("Amarelo", "Toque em Permitir", "no celular"),
            SituacaoCelular.SemDepuracao => ("Amarelo", "Celular no cabo", "ligue a depuração USB"),
            SituacaoCelular.Iphone => ("Vermelho", "iPhone detectado", "ainda não suportado"),
            SituacaoCelular.Varios => ("Amarelo", "Vários aparelhos", "deixe só um no cabo"),
            SituacaoCelular.SemAdb => ("Apagado", "Falta o ADB", "veja Dependências"),
            _ => ("Apagado", "Nenhum celular", "plugue pelo cabo USB"),
        };
        PilulaPonto.Fill = (Brush)FindResource(cor);
        PilulaTitulo.Text = titulo; PilulaTexto.Text = texto;

        // plugou um celular agora: leva para a tela Celular (só quando a situação muda)
        if (e.Situacao != _ultima && e.Situacao is SituacaoCelular.Pronto or SituacaoCelular.SemDepuracao or SituacaoCelular.AguardandoPermissao or SituacaoCelular.Iphone)
        {
            if (!IsVisible || WindowState == WindowState.Minimized)
                App.Avisar(titulo, e.Situacao == SituacaoCelular.Pronto ? "Celular reconhecido. Clique para ver." : texto);
            else if (!PaginaInstalar.Rodando) Nav.Navigate(typeof(PaginaCelular));
        }
        _ultima = e.Situacao;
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
