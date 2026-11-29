using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Wpf.Ui.Controls;
using TextBlock = System.Windows.Controls.TextBlock;
using Button = Wpf.Ui.Controls.Button;

namespace ServidorCelular.Paginas;

/// <summary>Peças de interface montadas no código (cartões, textos, botões), no mesmo estilo em todas as telas.</summary>
public static class B
{
    static Brush Cor(string chave) => (Brush)Application.Current.FindResource(chave);

    public static TextBlock T(string texto, string estilo = "Texto", double? tamanho = null, Brush? cor = null, FontWeight? peso = null)
    {
        var t = new TextBlock { Text = texto, Style = (Style)Application.Current.FindResource(estilo) };
        if (tamanho != null) t.FontSize = tamanho.Value;
        if (cor != null) t.Foreground = cor;
        if (peso != null) t.FontWeight = peso.Value;
        return t;
    }

    public static Brush Verde => Cor("Verde");
    public static Brush Amarelo => Cor("Amarelo");
    public static Brush Vermelho => Cor("Vermelho");
    public static Brush Apagado => Cor("Apagado");

    public static Button Botao(string texto, SymbolRegular icone, Action clique, ControlAppearance tipo = ControlAppearance.Secondary)
    {
        var b = new Button { Content = texto, Icon = new SymbolIcon(icone), Appearance = tipo, Margin = new Thickness(0, 0, 8, 8), Padding = new Thickness(14, 7, 14, 7) };
        b.Click += (_, _) => clique();
        return b;
    }

    public static Button Botao(string texto, SymbolRegular icone, Func<Task> clique, ControlAppearance tipo = ControlAppearance.Secondary)
    {
        var b = new Button { Content = texto, Icon = new SymbolIcon(icone), Appearance = tipo, Margin = new Thickness(0, 0, 8, 8), Padding = new Thickness(14, 7, 14, 7) };
        b.Click += async (_, _) =>
        {
            b.IsEnabled = false;
            try { await clique(); }
            catch (Exception e) { Ui.Erro(texto, e); }
            finally { b.IsEnabled = true; }
        };
        return b;
    }

    public static WrapPanel Botoes(params UIElement[] itens)
    {
        var w = new WrapPanel { Margin = new Thickness(0, 12, 0, 0) };
        foreach (var i in itens) w.Children.Add(i);
        return w;
    }

    /// <summary>Cartão com borda suave, como os do Windows 11.</summary>
    public static Border Cartao(UIElement conteudo, Brush? destaque = null, Thickness? margem = null) => new()
    {
        Child = conteudo,
        Padding = new Thickness(20, 16, 20, 16),
        Margin = margem ?? new Thickness(0, 0, 0, 12),
        CornerRadius = new CornerRadius(8),
        Background = destaque ?? (Brush)Application.Current.FindResource("CardBackgroundFillColorDefaultBrush"),
        BorderBrush = (Brush)Application.Current.FindResource("CardStrokeColorDefaultBrush"),
        BorderThickness = new Thickness(1),
    };

    public static StackPanel Pilha(params UIElement[] itens)
    {
        var s = new StackPanel();
        foreach (var i in itens) s.Children.Add(i);
        return s;
    }

    /// <summary>Ícone grande + título + texto, lado a lado (cabeçalho de estado).</summary>
    public static Grid Cabecalho(SymbolRegular icone, Brush cor, string titulo, string texto)
    {
        var g = new Grid();
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        g.ColumnDefinitions.Add(new ColumnDefinition());
        var ic = new SymbolIcon(icone) { FontSize = 40, Foreground = cor, Margin = new Thickness(0, 0, 18, 0), VerticalAlignment = VerticalAlignment.Top, Filled = true };
        g.Children.Add(ic);
        var s = Pilha(T(titulo, "Titulo", 22), T(texto));
        Grid.SetColumn(s, 1); g.Children.Add(s);
        return g;
    }

    /// <summary>Lista numerada de passos.</summary>
    public static StackPanel Passos(params string[] passos)
    {
        var s = new StackPanel { Margin = new Thickness(0, 10, 0, 0) };
        for (int i = 0; i < passos.Length; i++)
        {
            var g = new Grid { Margin = new Thickness(0, 0, 0, 8) };
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(34) });
            g.ColumnDefinitions.Add(new ColumnDefinition());
            var n = new Border
            {
                Width = 24, Height = 24, CornerRadius = new CornerRadius(12), Background = Cor("VerdeFundo"), VerticalAlignment = VerticalAlignment.Top,
                Child = new TextBlock { Text = (i + 1).ToString(), Foreground = Verde, FontWeight = FontWeights.Bold, FontSize = 12, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center },
            };
            g.Children.Add(n);
            var t = T(passos[i]); t.Foreground = (Brush)Application.Current.FindResource("TextFillColorPrimaryBrush"); t.VerticalAlignment = VerticalAlignment.Center;
            Grid.SetColumn(t, 1); g.Children.Add(t);
            s.Children.Add(g);
        }
        return s;
    }

    /// <summary>Cartão pequeno de número: rótulo, valor e detalhe (com barra opcional).</summary>
    public static Border Medida(SymbolRegular icone, string rotulo, string valor, string detalhe, double? barra = null, Brush? corBarra = null)
    {
        var topo = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
        topo.Children.Add(new SymbolIcon(icone) { FontSize = 16, Foreground = Apagado, Margin = new Thickness(0, 0, 6, 0) });
        topo.Children.Add(T(rotulo, "Rotulo"));
        var s = Pilha(topo, T(valor, "Valor"));
        if (barra != null)
            s.Children.Add(new System.Windows.Controls.ProgressBar { Value = barra.Value * 100, Height = 6, Margin = new Thickness(0, 8, 0, 4), Foreground = corBarra ?? Verde });
        var d = T(detalhe, "Rotulo"); d.TextWrapping = TextWrapping.Wrap; d.Margin = new Thickness(0, 4, 0, 0);
        s.Children.Add(d);
        return Cartao(s, margem: new Thickness(0, 0, 12, 12));
    }

    /// <summary>Lista de todos os aparelhos plugados, para escolher com qual trabalhar. Vazio se não houver nenhum.</summary>
    public static UIElement? Seletor(ServidorCelular.Servicos.EstadoCelular e, string titulo = "Aparelhos conectados")
    {
        if (e.Aparelhos.Count == 0) return null;
        var w = new WrapPanel();
        foreach (var a in e.Aparelhos)
        {
            var (cor, txt) = a.Situacao switch
            {
                ServidorCelular.Servicos.SituacaoCelular.Pronto => (Verde, a.Info?.TemServidor == true ? "servidor rodando" : $"pronto · Android {a.Info?.Android}"),
                ServidorCelular.Servicos.SituacaoCelular.AguardandoPermissao => (Amarelo, "toque em Permitir"),
                ServidorCelular.Servicos.SituacaoCelular.SemDepuracao => (Amarelo, a.DriverFaltando ? "falta driver ou depuração" : "ligue a depuração USB"),
                ServidorCelular.Servicos.SituacaoCelular.Iphone => (Vermelho, "iPhone: não suportado"),
                _ => (Apagado, ""),
            };
            var escolhido = a.Id == e.Atual?.Id;
            var linha = new StackPanel { Orientation = Orientation.Horizontal };
            linha.Children.Add(new System.Windows.Shapes.Ellipse { Width = 9, Height = 9, Fill = cor, Margin = new Thickness(0, 0, 10, 0), VerticalAlignment = VerticalAlignment.Center });
            linha.Children.Add(Pilha(
                T(a.Titulo, "Texto", 13, (Brush)Application.Current.FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold),
                T(txt + (a.PeloWifi ? " · Wi-Fi" : ""), "Rotulo")));
            // botão de verdade: funciona com teclado (Tab/Enter), leitor de tela e automação
            var b = new Button
            {
                Content = linha, Padding = new Thickness(14, 9, 16, 9), Margin = new Thickness(0, 0, 8, 8), Cursor = System.Windows.Input.Cursors.Hand,
                Appearance = ControlAppearance.Secondary, HorizontalContentAlignment = HorizontalAlignment.Left,
                Background = (Brush)Application.Current.FindResource(escolhido ? "VerdeFundo" : "CardBackgroundFillColorDefaultBrush"),
                BorderBrush = escolhido ? Verde : (Brush)Application.Current.FindResource("CardStrokeColorDefaultBrush"),
                BorderThickness = new Thickness(escolhido ? 1.5 : 1), ToolTip = $"{a.Detalhe} · {a.Id}",
            };
            System.Windows.Automation.AutomationProperties.SetName(b, $"{a.Titulo}: {txt}" + (escolhido ? " (escolhido)" : ""));
            var id = a.Id;
            b.Click += (_, _) => ServidorCelular.Servicos.MonitorCelular.Atual.Escolher(id);
            w.Children.Add(b);
        }
        var s = Pilha(T(e.Aparelhos.Count > 1 ? $"{titulo} ({e.Aparelhos.Count}) — clique para escolher" : titulo, "Rotulo"), w);
        s.Margin = new Thickness(0, 0, 0, 8);
        ((FrameworkElement)s.Children[0]).Margin = new Thickness(0, 0, 0, 6);
        return s;
    }

    /// <summary>Volta ao topo da tela. Quem rola é a área do menu lateral (WPF-UI) que envolve cada página.</summary>
    public static void ParaOTopo(DependencyObject pagina)
    {
        var d = pagina;
        while (d != null && d is not ScrollViewer) d = VisualTreeHelper.GetParent(d);
        (d as ScrollViewer)?.ScrollToTop();
    }

    public static InfoBar Info(string titulo, string texto, InfoBarSeverity tipo, bool fechavel = false) => new()
    {
        Title = titulo, Message = texto, Severity = tipo, IsOpen = true, IsClosable = fechavel, Margin = new Thickness(0, 0, 0, 12),
    };
}
