using System.IO;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Core;
using ServidorCelular.Servicos;

namespace ServidorCelular.Paginas;

/// <summary>O painel web do servidor, dentro do app (WebView2). Nada é reescrito: é o mesmo painel do navegador.</summary>
public partial class PaginaPainel : Page
{
    bool _pronto;
    string? _pendente;

    public PaginaPainel()
    {
        InitializeComponent();
        Escolha.ItemsSource = Servidores.Lista;
        Loaded += async (_, _) => await Preparar();
    }

    async Task Preparar()
    {
        if (_pronto) return;
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Caminhos.Dados, "webview"));
            await Web.EnsureCoreWebView2Async(env);
            Web.CoreWebView2.Settings.IsStatusBarEnabled = false;
            Web.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
            // links que abrem nova aba (abrir site ↗) vão para o navegador padrão
            Web.CoreWebView2.NewWindowRequested += (_, a) => { a.Handled = true; Processo.AbrirUrl(a.Uri); };
            Web.CoreWebView2.SourceChanged += (_, _) => Endereco.Text = Web.Source?.ToString();
            _pronto = true;
            if (_pendente != null) { Web.CoreWebView2.Navigate(_pendente); _pendente = null; }
            else if (Escolha.SelectedItem == null && Servidores.Lista.Count > 0) Escolha.SelectedIndex = 0;
        }
        catch (Exception e)
        {
            Ui.Aviso("O painel precisa do WebView2", "Instale em Dependências. " + e.Message, Wpf.Ui.Controls.ControlAppearance.Caution, 8);
            Ui.Navegar(typeof(PaginaDependencias));
        }
        Mostrar();
    }

    /// <summary>Abre o painel deste servidor (opcional: uma seção, ex. "#acesso").</summary>
    public void Abrir(Servidor s, string ancora = "")
    {
        Ui.Navegar(typeof(PaginaPainel));
        _ancora = ancora;
        if (Escolha.SelectedItem == s) Ir(s); else Escolha.SelectedItem = s;
    }

    string _ancora = "";

    void Ir(Servidor s)
    {
        var url = s.UrlAtiva + "/" + _ancora; _ancora = "";
        if (_pronto) Web.CoreWebView2.Navigate(url); else _pendente = url;
        Mostrar();
    }

    void Mostrar()
    {
        var tem = Escolha.SelectedItem != null;
        Web.Visibility = tem ? Visibility.Visible : Visibility.Hidden;
        SemServidor.Visibility = tem ? Visibility.Collapsed : Visibility.Visible;
    }

    void Escolha_Changed(object sender, SelectionChangedEventArgs e) { if (Escolha.SelectedItem is Servidor s) Ir(s); else Mostrar(); }
    void Voltar_Click(object s, RoutedEventArgs e) { if (_pronto && Web.CanGoBack) Web.GoBack(); }
    void Recarregar_Click(object s, RoutedEventArgs e) { if (_pronto) Web.Reload(); }
    void Navegador_Click(object s, RoutedEventArgs e) { if (Web.Source != null) Processo.AbrirUrl(Web.Source.ToString()); }
}
