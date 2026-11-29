using System.Windows;
using Wpf.Ui.Controls;

namespace ServidorCelular;

/// <summary>Atalhos de interface usados pelas páginas: avisos, confirmações e navegação.</summary>
public static class Ui
{
    static MainWindow? _j;
    public static void Iniciar(MainWindow j) => _j = j;

    public static void Navegar(Type pagina) => _j?.Nav.Navigate(pagina);

    public static void Aviso(string titulo, string texto = "", ControlAppearance tipo = ControlAppearance.Success, int segundos = 5)
    {
        if (_j == null) return;
        _j.Dispatcher.Invoke(() =>
        {
            var icone = tipo switch
            {
                ControlAppearance.Danger => SymbolRegular.ErrorCircle24,
                ControlAppearance.Caution => SymbolRegular.Warning24,
                ControlAppearance.Info or ControlAppearance.Secondary => SymbolRegular.Info24,
                _ => SymbolRegular.CheckmarkCircle24,
            };
            new Snackbar(_j.Avisos) { Title = titulo, Content = texto, Appearance = tipo, Icon = new SymbolIcon(icone), Timeout = TimeSpan.FromSeconds(segundos) }.Show();
        });
    }

    public static void Erro(string titulo, Exception e) => Aviso(titulo, e.Message, ControlAppearance.Danger, 8);

    /// <summary>Pergunta com dois botões. Devolve true se a pessoa confirmou.</summary>
    public static async Task<bool> Confirmar(string titulo, string texto, string botao = "Continuar", bool perigoso = false)
    {
        var t = new System.Windows.Controls.TextBlock { Text = texto, TextWrapping = TextWrapping.Wrap, MaxWidth = 460 };
        return await Dialogo(titulo, t, botao, perigoso);
    }

    /// <summary>Diálogo com conteúdo próprio (formulário). Devolve true no botão principal.</summary>
    public static async Task<bool> Dialogo(string titulo, UIElement conteudo, string botao = "Salvar", bool perigoso = false)
    {
        if (_j == null) return false;
        var d = new ContentDialog(_j.Dialogos)
        {
            Title = titulo, Content = conteudo, PrimaryButtonText = botao, CloseButtonText = "Cancelar",
            PrimaryButtonAppearance = perigoso ? ControlAppearance.Danger : ControlAppearance.Primary,
            DefaultButton = ContentDialogButton.Primary,
        };
        return await d.ShowAsync() == ContentDialogResult.Primary;
    }
}
