using System.Windows;
using System.Windows.Controls;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using CheckBox = System.Windows.Controls.CheckBox;
using TextBox = Wpf.Ui.Controls.TextBox;

namespace ServidorCelular.Paginas;

/// <summary>Janela "Começar do zero neste aparelho" (Ferramentas e o fim de uma instalação que não terminou).</summary>
public static class ComecarDoZeroUi
{
    public static async Task Abrir(Action? depois = null)
    {
        var est = MonitorCelular.Atual.Estado;
        if (est.Situacao != SituacaoCelular.Pronto || est.Info == null)
        {
            Ui.Aviso("Plugue o aparelho", "Esta ferramenta usa o cabo USB (veja a tela Celular).", ControlAppearance.Caution);
            return;
        }
        var i = est.Info;
        CheckBox Op(string titulo, string texto, bool marcado) => new()
        {
            IsChecked = marcado, Margin = new Thickness(0, 6, 0, 6),
            Content = B.Pilha(B.T(titulo, "Texto", 14, (System.Windows.Media.Brush)Application.Current.FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold),
                              B.T(texto, "Rotulo")),
        };
        var arquivos = Op("Arquivos de instalação no aparelho", $"A pasta {ComecarDoZero.PastaInstalacao}. Não mexe no servidor. Use quando uma instalação parou no meio.", true);
        var cache = Op("Arquivos baixados neste PC", "As cópias do Termux, da tela remota e do pacote do servidor: a próxima instalação baixa tudo de novo.", true);
        var servidor = Op("Apagar o servidor do aparelho", "Sites, bancos de dados, painel e chaves (os dados do Termux). Não dá para desfazer: copie o backup antes, se precisar.", false);
        var apps = Op("Desinstalar também os apps do servidor", "Termux, Termux:Boot, Termux:API, droidVNC-NG e o app do painel. O aparelho volta a ficar como antes da instalação.", false);
        var confirma = new TextBox { PlaceholderText = "digite APAGAR para confirmar", Margin = new Thickness(0, 4, 0, 0), Visibility = Visibility.Collapsed };
        void Mostrar(object? _, RoutedEventArgs __) => confirma.Visibility = servidor.IsChecked == true || apps.IsChecked == true ? Visibility.Visible : Visibility.Collapsed;
        foreach (var c in new[] { servidor, apps }) { c.Checked += Mostrar; c.Unchecked += Mostrar; }

        var corpo = B.Pilha(B.T($"Aparelho: {est.Atual?.Titulo} ({i.Nome})", "Texto"));
        if (i.TemServidor)
            corpo.Children.Add(B.Info("Este aparelho tem um servidor funcionando",
                "Só marque \"apagar o servidor\" se for mesmo começar de novo: os sites e bancos dele somem.", InfoBarSeverity.Warning));
        foreach (var c in new UIElement[] { arquivos, cache, servidor, apps, confirma }) corpo.Children.Add(c);
        corpo.Width = 480;

        if (!await Ui.Dialogo("Começar do zero neste aparelho", corpo, "Limpar", true)) return;
        var apagar = servidor.IsChecked == true || apps.IsChecked == true;
        if (apagar && !string.Equals(confirma.Text.Trim(), "APAGAR", StringComparison.OrdinalIgnoreCase))
        {
            Ui.Aviso("Nada foi apagado", "Para apagar o servidor ou os apps, digite APAGAR no campo de confirmação.", ControlAppearance.Caution);
            return;
        }
        var escolha = new ComecarDoZero.Escolha(arquivos.IsChecked == true, cache.IsChecked == true, servidor.IsChecked == true, apps.IsChecked == true);
        if (!escolha.Arquivos && !escolha.CachePc && !apagar) return;
        Ui.Aviso("Limpando…", "Isso leva alguns segundos.", ControlAppearance.Info, 3);
        try
        {
            var r = await ComecarDoZero.Rodar(i, escolha);
            await MonitorCelular.Atual.Atualizar();
            Ui.Aviso(r.Falhas.Count == 0 ? "Pronto para começar do zero" : "Limpeza feita, com avisos",
                string.Join("\n", r.Feito.Concat(r.Falhas.Select(f => "não deu: " + f))),
                r.Falhas.Count == 0 ? ControlAppearance.Success : ControlAppearance.Caution, 10);
            depois?.Invoke();
        }
        catch (Exception x) { Ui.Erro("Começar do zero", x); }
    }
}
