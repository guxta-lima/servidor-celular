using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using TextBlock = System.Windows.Controls.TextBlock;

namespace ServidorCelular.Paginas;

/// <summary>Tela do "Diagnóstico do aparelho": a lista do que foi conferido e um botão que conserta o que faltar.</summary>
public static class DiagnosticoUi
{
    public static async Task Abrir(Servidor sv)
    {
        using var cts = new CancellationTokenSource();
        var estado = B.T("Conferindo…", "Texto");
        var lista = new StackPanel { Margin = new Thickness(0, 10, 0, 0) };
        var botoes = new WrapPanel { Margin = new Thickness(0, 8, 0, 0) };
        var rolar = new ScrollViewer { Content = lista, MaxHeight = 430, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        var corpo = B.Pilha(
            B.T("Confere os problemas que já apareceram nos servidores e conserta o que der, sem mexer no aparelho. Com o aparelho no cabo, confere também os apps e as permissões do Android.", "Rotulo"),
            estado, rolar, botoes);
        ((TextBlock)corpo.Children[0]).TextWrapping = TextWrapping.Wrap;
        ((TextBlock)corpo.Children[0]).Margin = new Thickness(0, 0, 0, 10);
        estado.TextWrapping = TextWrapping.Wrap;
        corpo.Width = 560;

        async Task Conferir()
        {
            botoes.Children.Clear(); lista.Children.Clear();
            var itens = await Diagnostico.Conferir(sv, new Progress<string>(t => estado.Text = t), cts.Token);
            Mostrar(itens);
            var consertaveis = itens.Where(i => i.Consertavel).ToList();
            var falhas = itens.Count(i => i.Estado == EstadoItem.Falha); var avisos = itens.Count(i => i.Estado == EstadoItem.Aviso);
            estado.Text = falhas + avisos == 0 ? $"✔ Tudo certo em {sv.Nome}."
                : $"{(falhas > 0 ? $"{falhas} problema(s)" : "")}{(falhas > 0 && avisos > 0 ? " e " : "")}{(avisos > 0 ? $"{avisos} aviso(s)" : "")}" +
                  (consertaveis.Count > 0 ? $". O app conserta {consertaveis.Count} sozinho." : ".");
            if (consertaveis.Count > 0)
                botoes.Children.Add(B.Botao("Consertar o que faltar", SymbolRegular.Wrench24, () => Consertar(consertaveis), ControlAppearance.Primary));
            botoes.Children.Add(B.Botao("Conferir de novo", SymbolRegular.ArrowClockwise24, Conferir));
        }

        async Task Consertar(List<ItemDiagnostico> itens)
        {
            var resultado = new List<string>();
            int n = 0;
            foreach (var i in itens)
            {
                estado.Text = $"Consertando ({++n}/{itens.Count}): {i.Conserto}…";
                try { resultado.Add("✔ " + await i.Consertar!(cts.Token)); }
                catch (OperationCanceledException) { return; }
                catch (Exception e) { resultado.Add($"✗ {i.Nome}: {e.Message}"); Registro.Erro($"diagnóstico {sv.Nome} · {i.Nome}", e); }
            }
            await Conferir();
            lista.Children.Insert(0, B.Info("O que foi feito", string.Join("\n", resultado),
                resultado.Any(r => r.StartsWith('✗')) ? InfoBarSeverity.Warning : InfoBarSeverity.Success));
        }

        void Mostrar(List<ItemDiagnostico> itens)
        {
            foreach (var g in itens.GroupBy(i => i.Grupo))
            {
                var t = B.T(g.Key, "Secao"); t.Margin = new Thickness(0, 8, 0, 4);
                lista.Children.Add(t);
                foreach (var i in g) lista.Children.Add(Linha(i));
            }
        }

        async Task Comecar()
        {
            await Task.Delay(150);   // deixa o diálogo abrir antes
            try { await Conferir(); }
            catch (OperationCanceledException) { }
            catch (Exception e) { estado.Text = "Não consegui conferir: " + e.Message; }
        }
        _ = Comecar();
        await Ui.Dialogo($"Diagnóstico · {sv.Nome}", corpo, "Fechar");
        cts.Cancel();
    }

    static UIElement Linha(ItemDiagnostico i)
    {
        var (icone, cor) = i.Estado switch
        {
            EstadoItem.Ok => (SymbolRegular.CheckmarkCircle24, B.Verde),
            EstadoItem.Aviso => (SymbolRegular.Warning24, B.Amarelo),
            _ => (SymbolRegular.ErrorCircle24, B.Vermelho),
        };
        var g = new Grid { Margin = new Thickness(0, 0, 0, 8) };
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(28) });
        g.ColumnDefinitions.Add(new ColumnDefinition());
        g.Children.Add(new SymbolIcon(icone) { FontSize = 18, Foreground = cor, Filled = true, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(0, 1, 0, 0) });
        var nome = B.T(i.Nome, "Texto", 14, (Brush)Application.Current.FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold);
        var det = B.T(i.Detalhe, "Rotulo"); det.TextWrapping = TextWrapping.Wrap;
        var s = B.Pilha(nome, det);
        if (i.Consertavel) { var c = B.T("o app conserta: " + i.Conserto, "Rotulo", cor: B.Verde); c.TextWrapping = TextWrapping.Wrap; s.Children.Add(c); }
        Grid.SetColumn(s, 1); g.Children.Add(s);
        return g;
    }
}
