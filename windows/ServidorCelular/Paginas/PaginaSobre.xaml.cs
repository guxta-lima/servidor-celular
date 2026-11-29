using System.Windows;
using System.Windows.Controls;
using ServidorCelular.Servicos;

namespace ServidorCelular.Paginas;

public partial class PaginaSobre : Page
{
    public PaginaSobre()
    {
        InitializeComponent();
        var v = typeof(PaginaSobre).Assembly.GetName().Version;
        Versao.Text = $"versão {v?.Major}.{v?.Minor}.{v?.Build} · para Windows 10 e 11 · celulares Android 7+";
    }

    void Link_Click(object s, RoutedEventArgs e) => Processo.AbrirUrl((string)((FrameworkElement)s).Tag);
}
