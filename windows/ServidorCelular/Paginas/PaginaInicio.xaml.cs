using System.Windows;
using System.Windows.Controls;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using TextBox = Wpf.Ui.Controls.TextBox;

namespace ServidorCelular.Paginas;

public partial class PaginaInicio : Page
{
    public PaginaInicio()
    {
        InitializeComponent();
        Lista.ItemsSource = Servidores.Lista;
        Servidores.Lista.CollectionChanged += (_, _) => Atualizar();
        Atualizar();
        ComoFunciona.Children.Add(B.Medida(SymbolRegular.UsbStick24, "1 · PLUGUE", "Android no cabo", "o app reconhece o celular, confere espaço e bateria"));
        ComoFunciona.Children.Add(B.Medida(SymbolRegular.Rocket24, "2 · INSTALE", "Assistente", "limpa, instala o Termux e o servidor sozinho (20–40 min)"));
        ComoFunciona.Children.Add(B.Medida(SymbolRegular.Globe24, "3 · PUBLIQUE", "Painel", "seus sites no ar, com acesso de qualquer lugar"));
    }

    void Atualizar() => Vazio.Visibility = Servidores.Lista.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

    void Instalar_Click(object s, RoutedEventArgs e) => Ui.Navegar(MonitorCelular.Atual.Estado.Situacao == SituacaoCelular.Pronto ? typeof(PaginaInstalar) : typeof(PaginaCelular));

    async void Adicionar_Click(object s, RoutedEventArgs e)
    {
        var nome = new TextBox { PlaceholderText = "ex.: Celular da sala", Margin = new Thickness(0, 6, 0, 12) };
        var url = new TextBox { PlaceholderText = "ex.: painel.meudominio.com.br ou 192.168.0.50:8090", Margin = new Thickness(0, 6, 0, 0) };
        var p = B.Pilha(B.T("Nome", "Rotulo"), nome, B.T("Endereço do painel", "Rotulo"), url);
        p.Width = 420;
        if (!await Ui.Dialogo("Adicionar servidor", p, "Adicionar")) return;
        if (string.IsNullOrWhiteSpace(url.Text)) { Ui.Aviso("Faltou o endereço", "", ControlAppearance.Caution); return; }
        var sv = Servidores.Adicionar(nome.Text, url.Text);
        Ui.Aviso("Servidor adicionado", sv.Url);
    }

    async void Conferir_Click(object s, RoutedEventArgs e) { await Servidores.ConferirTodos(); Ui.Aviso("Conferido", $"{Servidores.Lista.Count(x => x.Online == true)} de {Servidores.Lista.Count} no ar."); }

    void AbrirPainel_Click(object s, RoutedEventArgs e) => Provedor.Pagina<PaginaPainel>().Abrir((Servidor)((FrameworkElement)s).Tag);

    void Navegador_Click(object s, RoutedEventArgs e) => Processo.AbrirUrl(((Servidor)((FrameworkElement)s).Tag).Url);

    async void Remover_Click(object s, RoutedEventArgs e)
    {
        var sv = (Servidor)((FrameworkElement)s).Tag;
        if (await Ui.Confirmar("Tirar da lista?", $"\"{sv.Nome}\" sai só da lista deste app. O servidor no celular continua funcionando.", "Tirar da lista"))
            Servidores.Remover(sv);
    }
}
