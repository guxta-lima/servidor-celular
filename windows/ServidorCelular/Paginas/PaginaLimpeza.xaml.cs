using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using CheckBox = System.Windows.Controls.CheckBox;
using ComboBox = System.Windows.Controls.ComboBox;
using TextBlock = System.Windows.Controls.TextBlock;
using TextBox = Wpf.Ui.Controls.TextBox;

namespace ServidorCelular.Paginas;

/// <summary>
/// Limpeza app por app: escaneia o aparelho, mostra todos os apps em grupos (recomendado, servidor dedicado,
/// instalados pela pessoa, outros do sistema, protegidos), deixa marcar e remove. Também devolve os removidos antes.
/// </summary>
public partial class PaginaLimpeza : Page
{
    Inventario? _inv;
    string _serialInv = "";
    bool _ocupado;
    readonly HashSet<string> _marcados = [];
    readonly HashSet<string> _devolver = [];
    string _busca = "";
    GrupoApp? _filtro;

    // peças que mudam sem redesenhar a tela toda
    readonly StackPanel _lista = new();
    TextBlock _resumo = new(), _medMarcados = new(), _medLibera = new();
    Wpf.Ui.Controls.Button? _btnRemover;
    StackPanel _progresso = new();

    static readonly Dictionary<GrupoApp, (string titulo, string texto)> Grupos = new()
    {
        [GrupoApp.Recomendado] = ("Recomendado tirar", "Propaganda, telemetria e serviços de fundo. Seguro em qualquer celular."),
        [GrupoApp.Dedicado] = ("Para celular só de servidor", "Câmera, galeria, música, loja da marca… Um servidor não usa; o dia a dia sente falta."),
        [GrupoApp.Usuario] = ("Instalados por você", "Saem de verdade: para voltar, só baixando de novo na loja."),
        [GrupoApp.Sistema] = ("Outros do sistema", "Sem recomendação. Alguns podem fazer falta; todos voltam depois, se precisar."),
        [GrupoApp.Protegido] = ("Protegidos", "Sem estes o celular trava, perde o cabo ou o servidor para. Não dá para marcar."),
    };

    public PaginaLimpeza()
    {
        InitializeComponent();
        MonitorCelular.Atual.Mudou += e => Dispatcher.Invoke(() => { if (IsLoaded && !_ocupado && Chave(e) != _chave) Seguro(Desenhar); });
        Loaded += (_, _) => { if (!_ocupado && Chave(MonitorCelular.Atual.Estado) != _chave) Seguro(Desenhar); };
    }

    /// <summary>Se a tela falhar ao montar, mostra o erro em vez de ficar pela metade.</summary>
    void Seguro(Action a)
    {
        try { a(); }
        catch (Exception ex) { Corpo.Children.Add(B.Info("A tela não montou direito", ex.Message, InfoBarSeverity.Error)); }
    }

    string _chave = "";
    static string Chave(EstadoCelular e) => $"{e.Situacao}|{e.Atual?.Id}|{string.Join(",", e.Aparelhos.Select(a => a.Id + a.Situacao))}";

    static Brush Pri => (Brush)Application.Current.FindResource("TextFillColorPrimaryBrush");

    // ------------------------------------------------------------------ tela

    void Desenhar()
    {
        var e = MonitorCelular.Atual.Estado;
        _chave = Chave(e);
        Corpo.Children.Clear();
        if (B.Seletor(e, "Qual aparelho limpar") is { } sel) Corpo.Children.Add(sel);
        // modo de teste (SERVIDOR_CELULAR_TESTE=1): mostra um inventário gravado num arquivo, sem aparelho
        if (e.Situacao != SituacaoCelular.Pronto && Environment.GetEnvironmentVariable("SERVIDOR_CELULAR_TESTE") == "1"
            && Environment.GetEnvironmentVariable("SERVIDOR_CELULAR_INVENTARIO") is { } falso && System.IO.File.Exists(falso))
        {
            if (_inv == null)
            {
                _inv = InventarioApps.Analisar("teste", System.IO.File.ReadAllText(falso), "samsung", false); _serialInv = "teste";
                if (!_inv.PareceDoDiaADia) foreach (var a in _inv.Apps.Where(a => a.Grupo == GrupoApp.Recomendado)) _marcados.Add(a.Pacote);
            }
            Montar(new InfoCelular { Serial = "teste", Marca = "samsung", Modelo = "Teste" }, _inv);
            return;
        }
        if (e.Situacao != SituacaoCelular.Pronto)
        {
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.PlugDisconnected24, B.Apagado, e.Aparelhos.Count == 0 ? "Plugue o celular" : "Este aparelho ainda não está pronto",
                    "A limpeza funciona pelo cabo USB, com a depuração USB autorizada. A tela Celular mostra o passo a passo."),
                B.Botoes(B.Botao("Ir para Celular", SymbolRegular.Phone24, () => Ui.Navegar(typeof(PaginaCelular)), ControlAppearance.Primary)))));
            return;
        }
        var i = e.Info!;
        if (_inv == null || _serialInv != i.Serial) { _ = Escanear(i); return; }
        Montar(i, _inv);
    }

    async Task Escanear(InfoCelular i)
    {
        _ocupado = true;
        Corpo.Children.Clear();
        if (B.Seletor(MonitorCelular.Atual.Estado, "Qual aparelho limpar") is { } sel) Corpo.Children.Add(sel);
        Corpo.Children.Add(B.Cartao(B.Pilha(
            B.Cabecalho(SymbolRegular.ScanType24, B.Verde, "Escaneando os apps…", $"{MonitorCelular.Atual.Estado.Atual?.Titulo}: lendo a lista de apps, tamanhos e o que já foi removido antes."),
            new ProgressRing { IsIndeterminate = true, Width = 28, Height = 28, Margin = new Thickness(0, 12, 0, 0), HorizontalAlignment = HorizontalAlignment.Left })));
        try
        {
            _inv = await InventarioApps.Escanear(i.Serial, i.Marca, i.TemServidor);
            _serialInv = i.Serial;
            _marcados.Clear(); _devolver.Clear();
            if (!_inv.PareceDoDiaADia)
                foreach (var a in _inv.Apps.Where(a => a.Grupo == GrupoApp.Recomendado)) _marcados.Add(a.Pacote);
            _ocupado = false;
            Montar(i, _inv);
        }
        catch (Exception ex)
        {
            _ocupado = false;
            Corpo.Children.Add(B.Info("Não consegui escanear", ex.Message, InfoBarSeverity.Error));
            Corpo.Children.Add(B.Botoes(B.Botao("Tentar de novo", SymbolRegular.ArrowClockwise24, () => Escanear(i))));
        }
    }

    void Montar(InfoCelular i, Inventario inv)
    {
        _chave = Chave(MonitorCelular.Atual.Estado);
        Corpo.Children.Clear();
        if (B.Seletor(MonitorCelular.Atual.Estado, "Qual aparelho limpar") is { } sel) Corpo.Children.Add(sel);

        if (inv.PareceDoDiaADia)
            Corpo.Children.Add(B.Info("Este parece o seu celular do dia a dia",
                $"Ele {inv.PorQueDoDiaADia}. A limpeza foi feita para o celular que vai virar servidor, então aqui nada vem marcado. " +
                "Se for mesmo o seu, marque só o que tiver certeza.", InfoBarSeverity.Error));
        if (i.TemServidor)
            Corpo.Children.Add(B.Info("Este aparelho já é um servidor", "Os apps do servidor (Termux, tela remota, avisos) estão protegidos.", InfoBarSeverity.Informational));

        // números
        var g = new UniformGrid { Columns = 4 };
        g.Children.Add(B.Medida(SymbolRegular.Apps24, "APPS NO APARELHO", inv.Apps.Count.ToString(), inv.Apps.Count(a => a.Grupo == GrupoApp.Usuario) is var nu && nu == 1 ? "1 instalado por você" : $"{nu} instalados por você"));
        g.Children.Add(B.Medida(SymbolRegular.Sparkle24, "RECOMENDADO TIRAR", inv.Apps.Count(a => a.Grupo == GrupoApp.Recomendado).ToString(), "propaganda e telemetria"));
        var mm = B.Medida(SymbolRegular.CheckboxChecked24, "MARCADOS", "0", ""); g.Children.Add(mm);
        var ml = B.Medida(SymbolRegular.Storage24, "LIBERA", "—", inv.TemTamanhos ? "app + dados + cache" : "este Android não informa tamanhos"); g.Children.Add(ml);
        _medMarcados = AchaValor(mm); _medLibera = AchaValor(ml);
        Corpo.Children.Add(g);

        // barra de ferramentas
        var busca = new TextBox { PlaceholderText = "Buscar por nome ou pacote", Text = _busca, Width = 300, Margin = new Thickness(0, 0, 8, 8),
            Icon = new SymbolIcon(SymbolRegular.Search24) };
        busca.TextChanged += (_, _) => { _busca = busca.Text.Trim(); Lista(); };
        var filtro = new ComboBox { Width = 230, Margin = new Thickness(0, 0, 8, 8), VerticalContentAlignment = VerticalAlignment.Center };
        filtro.Items.Add("Todos os grupos");
        foreach (var gr in Grupos) filtro.Items.Add($"{gr.Value.titulo} ({inv.Apps.Count(a => a.Grupo == gr.Key)})");
        filtro.SelectedIndex = _filtro == null ? 0 : (int)_filtro + 1;
        filtro.SelectionChanged += (_, _) => { _filtro = filtro.SelectedIndex <= 0 ? null : (GrupoApp)(filtro.SelectedIndex - 1); Lista(); };
        var linha1 = new WrapPanel(); linha1.Children.Add(busca); linha1.Children.Add(filtro);
        var linha2 = new WrapPanel();
        linha2.Children.Add(B.Botao("Marcar recomendados", SymbolRegular.Sparkle24, () => Marcar(a => a.Grupo == GrupoApp.Recomendado, true)));
        linha2.Children.Add(B.Botao("Marcar tudo que dá para tirar", SymbolRegular.SelectAllOn24, MarcarTudo));
        linha2.Children.Add(B.Botao("Desmarcar tudo", SymbolRegular.SelectAllOff24, () => { _marcados.Clear(); Lista(); }));
        linha2.Children.Add(B.Botao("Escanear de novo", SymbolRegular.ArrowClockwise24, () => Escanear(i)));
        Corpo.Children.Add(B.Cartao(B.Pilha(linha1, linha2)));

        // ação (fica antes da lista comprida, para não precisar rolar até o fim)
        _resumo = B.T("", "Texto"); _resumo.TextWrapping = TextWrapping.Wrap;
        _btnRemover = B.Botao("Remover marcados", SymbolRegular.Delete24, () => Remover(i), ControlAppearance.Primary);
        _progresso = new StackPanel();   // novo a cada montagem: um controle não pode ter dois pais
        Corpo.Children.Add(B.Cartao(B.Pilha(_resumo, B.Botoes(_btnRemover), _progresso)));

        (_lista.Parent as Panel)?.Children.Remove(_lista);
        Corpo.Children.Add(_lista);
        Lista();

        // removidos antes
        Corpo.Children.Add(B.T("Apps removidos antes", "Secao"));
        if (inv.Removidos.Count == 0)
            Corpo.Children.Add(B.Cartao(B.T("Nenhum. Quando um app do sistema sai, ele fica guardado aqui para voltar se precisar.", "Rotulo")));
        else
        {
            var p = new StackPanel();
            foreach (var a in inv.Removidos)
            {
                var c = new CheckBox { IsChecked = _devolver.Contains(a.Pacote), Margin = new Thickness(0, 2, 0, 2), Content = Rotulo(a.Nome, a.Pacote) };
                c.Checked += (_, _) => _devolver.Add(a.Pacote); c.Unchecked += (_, _) => _devolver.Remove(a.Pacote);
                p.Children.Add(c);
            }
            var bt = B.Botoes(
                B.Botao("Marcar todos", SymbolRegular.SelectAllOn24, () => { foreach (CheckBox c in p.Children) c.IsChecked = true; }),
                B.Botao("Devolver marcados", SymbolRegular.ArrowReset24, () => Devolver(i)));
            Corpo.Children.Add(B.Cartao(new Expander
            {
                Header = $"{N(inv.Removidos.Count, "app guardado", "apps guardados")} no aparelho: clique para ver e escolher o que volta",
                Content = B.Pilha(p, bt),
            }));
        }
        Atualizar();
    }

    /// <summary>"1 app" / "3 apps".</summary>
    static string N(int n, string um, string varios) => n == 1 ? $"1 {um}" : $"{n} {varios}";

    static TextBlock AchaValor(Border medida) => (TextBlock)((StackPanel)medida.Child).Children[1];

    static TextBlock Rotulo(string nome, string pacote, string extra = "")
    {
        var t = new TextBlock { TextWrapping = TextWrapping.Wrap };
        t.Inlines.Add(new System.Windows.Documents.Run(nome) { Foreground = Pri });
        t.Inlines.Add(new System.Windows.Documents.Run("   " + pacote) { Foreground = B.Apagado, FontSize = 11 });
        if (extra != "") { t.Inlines.Add(new System.Windows.Documents.LineBreak()); t.Inlines.Add(new System.Windows.Documents.Run(extra) { Foreground = B.Apagado, FontSize = 12 }); }
        return t;
    }

    /// <summary>Redesenha só a lista (busca, filtro e marcações).</summary>
    void Lista()
    {
        if (_inv == null) return;
        _lista.Children.Clear();
        var visiveis = _inv.Apps.Where(a => (_filtro == null || a.Grupo == _filtro) &&
            (_busca == "" || a.Nome.Contains(_busca, StringComparison.CurrentCultureIgnoreCase) || a.Pacote.Contains(_busca, StringComparison.OrdinalIgnoreCase))).ToList();
        if (visiveis.Count == 0) _lista.Children.Add(B.Cartao(B.T("Nenhum app com esse filtro.", "Rotulo")));
        foreach (var grupo in visiveis.GroupBy(a => a.Grupo))
        {
            var (titulo, texto) = Grupos[grupo.Key];
            var cab = new DockPanel { Margin = new Thickness(0, 14, 0, 2) };
            if (grupo.Key != GrupoApp.Protegido)
            {
                var acoes = new StackPanel { Orientation = Orientation.Horizontal };
                var todosMarcados = grupo.All(a => _marcados.Contains(a.Pacote));
                var g = grupo.Key;
                acoes.Children.Add(B.Botao(todosMarcados ? "Desmarcar o grupo" : "Marcar o grupo", todosMarcados ? SymbolRegular.SelectAllOff24 : SymbolRegular.SelectAllOn24,
                    async () =>
                    {
                        if (!todosMarcados && g == GrupoApp.Sistema && !await Ui.Confirmar("Marcar todos os outros do sistema?",
                            "Nenhum deles tem recomendação. Muitos são serviços que outros apps usam por baixo (contas, backup, conexão com o PC, sensores). " +
                            "Tirar todos de uma vez pode deixar funções sem funcionar. Eles voltam depois, mas prefira marcar só os que você conhece.",
                            "Marcar mesmo assim", true)) return;
                        Marcar(a => a.Grupo == g && Visivel(a), !todosMarcados);
                    }));
                DockPanel.SetDock(acoes, Dock.Right); cab.Children.Add(acoes);
            }
            cab.Children.Add(B.Pilha(B.T($"{titulo} ({grupo.Count()})", "Secao"), B.T(texto, "Rotulo")));
            _lista.Children.Add(cab);

            var p = new StackPanel();
            foreach (var a in grupo) p.Children.Add(Linha(a));
            _lista.Children.Add(B.Cartao(p));
        }
        Atualizar();
    }

    bool Visivel(AppInfo a) => _busca == "" || a.Nome.Contains(_busca, StringComparison.CurrentCultureIgnoreCase) || a.Pacote.Contains(_busca, StringComparison.OrdinalIgnoreCase);

    UIElement Linha(AppInfo a)
    {
        var g = new Grid { Margin = new Thickness(0, 3, 0, 3) };
        g.ColumnDefinitions.Add(new ColumnDefinition());
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(90) });
        var extra = a.Descricao != "" && a.Descricao != a.Nome ? a.Descricao : "";
        if (a.Grupo is GrupoApp.Usuario or GrupoApp.Protegido) extra = a.Motivo;
        if (a.PodeRemover)
        {
            var c = new CheckBox { IsChecked = _marcados.Contains(a.Pacote), Content = Rotulo(a.Nome, a.Pacote, extra), VerticalContentAlignment = VerticalAlignment.Top };
            c.Checked += (_, _) => { _marcados.Add(a.Pacote); Atualizar(); };
            c.Unchecked += (_, _) => { _marcados.Remove(a.Pacote); Atualizar(); };
            g.Children.Add(c);
        }
        else
        {
            var s = new StackPanel { Orientation = Orientation.Horizontal };
            s.Children.Add(new SymbolIcon(SymbolRegular.LockClosed16) { Foreground = B.Apagado, Margin = new Thickness(4, 2, 12, 0), VerticalAlignment = VerticalAlignment.Top });
            s.Children.Add(Rotulo(a.Nome, a.Pacote, extra));
            g.Children.Add(s);
        }
        if (a.Tamanho > 0)
        {
            var t = B.T(Formatar.Bytes(a.Tamanho), "Rotulo"); t.HorizontalAlignment = HorizontalAlignment.Right; t.VerticalAlignment = VerticalAlignment.Top; t.Margin = new Thickness(0, 2, 0, 0);
            Grid.SetColumn(t, 1); g.Children.Add(t);
        }
        return g;
    }

    void Marcar(Func<AppInfo, bool> qual, bool marcar)
    {
        if (_inv == null) return;
        foreach (var a in _inv.Apps.Where(a => a.PodeRemover && qual(a))) { if (marcar) _marcados.Add(a.Pacote); else _marcados.Remove(a.Pacote); }
        Lista();
    }

    async Task MarcarTudo()
    {
        if (_inv == null) return;
        // "tudo" = recomendados + só para servidor + os seus. "Outros do sistema" fica de fora: marca-se pelo grupo, com aviso próprio.
        static bool Entra(AppInfo a) => a.Grupo is GrupoApp.Recomendado or GrupoApp.Dedicado or GrupoApp.Usuario;
        var podem = _inv.Apps.Where(a => a.PodeRemover && Entra(a)).ToList();
        int seus = podem.Count(a => a.Grupo == GrupoApp.Usuario), sis = _inv.Apps.Count(a => a.Grupo == GrupoApp.Sistema);
        if (!await Ui.Confirmar("Marcar tudo que dá para tirar?",
            $"Marca {N(podem.Count, "app", "apps")}: os recomendados, os de servidor dedicado e {N(seus, "instalado por você", "instalados por você")} (estes saem de verdade). " +
            $"Os {sis} de \"outros do sistema\" ficam de fora por segurança; se quiser, marque pelo grupo deles. " +
            "Serve para um celular que vai ser só servidor. Você ainda revisa antes de remover.", "Marcar tudo")) return;
        Marcar(Entra, true);
    }

    void Atualizar()
    {
        if (_inv == null) return;
        var sel = _inv.Apps.Where(a => a.PodeRemover && _marcados.Contains(a.Pacote)).ToList();
        _medMarcados.Text = sel.Count.ToString();
        var bytes = sel.Sum(a => a.Tamanho);
        _medLibera.Text = _inv.TemTamanhos && bytes > 0 ? "~" + Formatar.Bytes(bytes) : "—";
        int seus = sel.Count(a => a.Grupo == GrupoApp.Usuario);
        _resumo.Text = sel.Count == 0 ? "Nada marcado. Marque na lista abaixo o que deve sair."
            : $"{N(sel.Count, "app marcado", "apps marcados")}: {sel.Count - seus} do sistema (ficam guardados e voltam quando quiser)" +
              (seus > 0 ? $" e {N(seus, "instalado por você (sai de verdade)", "instalados por você (saem de verdade)")}." : ".");
        if (_btnRemover != null)
        {
            _btnRemover.Content = sel.Count == 0 ? "Remover marcados" : $"Remover {N(sel.Count, "app", "apps")}";
            _btnRemover.IsEnabled = sel.Count > 0 && !_ocupado;
        }
    }

    // ------------------------------------------------------------------ remover e devolver

    async Task Remover(InfoCelular i)
    {
        if (_inv == null) return;
        var sel = _inv.Apps.Where(a => a.PodeRemover && _marcados.Contains(a.Pacote)).ToList();
        if (sel.Count == 0) return;
        var seus = sel.Where(a => a.Grupo == GrupoApp.Usuario).ToList();
        // o aparelho no cabo ainda é o que foi escaneado?
        if (MonitorCelular.Atual.Estado.Info?.Serial != i.Serial)
        {
            Ui.Aviso("O aparelho mudou", "O celular no cabo não é o que foi escaneado. Escaneie de novo antes de remover.", ControlAppearance.Caution);
            return;
        }
        var corpo = B.Pilha(B.T($"{(sel.Count == 1 ? "Vai sair 1 app" : $"Vão sair {sel.Count} apps")} de {MonitorCelular.Atual.Estado.Atual?.Titulo}. A lista fica guardada no PC.", "Texto"));
        ((TextBlock)corpo.Children[0]).TextWrapping = TextWrapping.Wrap;
        CheckBox? entendi = null;
        if (seus.Count > 0 || _inv.PareceDoDiaADia)
        {
            var aviso = B.T((seus.Count > 0 ? $"{(seus.Count == 1 ? "1 foi instalado" : $"{seus.Count} foram instalados")} por você ({string.Join(", ", seus.Take(5).Select(a => a.Nome))}{(seus.Count > 5 ? "…" : "")}): " +
                (seus.Count == 1 ? "ele e os dados dele são apagados de verdade. " : "eles e os dados deles são apagados de verdade. ") : "") + (_inv.PareceDoDiaADia ? "Este parece o seu celular do dia a dia." : ""), "Texto", null, B.Vermelho);
            aviso.TextWrapping = TextWrapping.Wrap; aviso.Margin = new Thickness(0, 10, 0, 6);
            entendi = new CheckBox { Content = "Entendi, pode remover" };
            corpo.Children.Add(aviso); corpo.Children.Add(entendi);
        }
        corpo.Width = 440;
        if (!await Ui.Dialogo("Remover apps?", corpo, "Remover", true)) return;
        if (entendi != null && entendi.IsChecked != true) { Ui.Aviso("Nada removido", "Marque \"Entendi, pode remover\" para confirmar.", ControlAppearance.Caution); return; }

        _ocupado = true; Atualizar();
        var barra = new System.Windows.Controls.ProgressBar { Height = 6, Maximum = sel.Count, Margin = new Thickness(0, 8, 0, 4) };
        var txt = B.T("", "Rotulo");
        _progresso.Children.Clear(); _progresso.Children.Add(barra); _progresso.Children.Add(txt);
        try
        {
            var (ok, falhas, lista) = await InventarioApps.Remover(i.Serial, i.Modelo, sel,
                new Progress<(int feito, int total, string nome)>(p => { barra.Value = p.feito; txt.Text = p.nome == "" ? "" : $"{p.feito + 1} de {p.total}: {p.nome}"; }));
            _ocupado = false;
            _ = MonitorCelular.Atual.Atualizar();
            Ui.Aviso("Limpeza feita", $"{ok} de {N(sel.Count, "app saiu", "apps saíram")}." + (falhas.Count > 0 ? $" {falhas.Count} não deixaram." : ""),
                falhas.Count > 0 ? ControlAppearance.Caution : ControlAppearance.Success, 8);
            await Escanear(i);
            if (falhas.Count > 0)
                Corpo.Children.Insert(Math.Min(1, Corpo.Children.Count), B.Info(falhas.Count == 1 ? "1 app não saiu" : $"{falhas.Count} apps não saíram", string.Join("\n", falhas.Take(8)), InfoBarSeverity.Warning, true));
        }
        catch (Exception ex) { _ocupado = false; Atualizar(); Ui.Erro("Limpeza interrompida", ex); }
    }

    async Task Devolver(InfoCelular i)
    {
        var lista = _devolver.ToList();
        if (lista.Count == 0) { Ui.Aviso("Marque o que volta", "Escolha na lista os apps que devem voltar.", ControlAppearance.Caution); return; }
        _ocupado = true;
        try
        {
            var (ok, falhas) = await InventarioApps.Devolver(i.Serial, lista);
            _ocupado = false;
            _ = MonitorCelular.Atual.Atualizar();
            Ui.Aviso("Apps devolvidos", $"{ok} de {lista.Count} voltaram." + (falhas.Count > 0 ? $" Não voltaram: {string.Join(", ", falhas.Take(5))}." : ""),
                falhas.Count > 0 ? ControlAppearance.Caution : ControlAppearance.Success, 8);
            await Escanear(i);
        }
        catch (Exception ex) { _ocupado = false; Ui.Erro("Devolver apps", ex); }
    }

    /// <summary>Abre a tela (de Ferramentas ou do assistente de instalação).</summary>
    public static void Abrir() => Ui.Navegar(typeof(PaginaLimpeza));
}
