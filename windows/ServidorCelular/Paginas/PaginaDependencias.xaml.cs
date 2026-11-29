using System.Windows;
using System.Windows.Controls;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using TextBlock = System.Windows.Controls.TextBlock;

namespace ServidorCelular.Paginas;

public partial class PaginaDependencias : Page
{
    record Dep(string Nome, string Para, Func<string?> Versao, Func<IProgress<double>, Task>? Instalar, bool Essencial, string? Link = null, string? Dica = null);

    readonly List<Dep> _deps;
    bool _instalando;

    public PaginaDependencias()
    {
        InitializeComponent();
        _deps =
        [
            new("ADB (Android Platform Tools)", "conversar com o celular pelo cabo: reconhecer, instalar, configurar",
                () => Ferramentas.Adb is { } a ? Caminho(a) : null, p => Ferramentas.InstalarAdb(p), true),
            new("WebView2", "mostrar o painel dentro do app", Ferramentas.WebView2Versao, p => Ferramentas.InstalarWebView2(p), true),
            new("scrcpy", "espelhar e controlar a tela do celular no PC",
                () => Ferramentas.Scrcpy is { } s ? Caminho(s) : null, p => Ferramentas.InstalarScrcpy(p), false),
            new("Cliente SSH do Windows", "abrir o terminal do servidor e criar a chave de acesso",
                () => Ferramentas.Ssh, _ => Ferramentas.InstalarSsh(), false, Dica: "pede permissão de administrador"),
            new("Driver USB Samsung", "só para celulares Samsung: sem ele o PC não enxerga o aparelho",
                () => Ferramentas.DriverSamsungInstalado() ? "instalado" : null, null, false, Ferramentas.UrlDriverSamsung, "baixe no site da Samsung e instale (avançar, avançar)"),
        ];
        Loaded += (_, _) => Montar();
    }

    static string Caminho(string exe) => exe.StartsWith(AppContext.BaseDirectory, StringComparison.OrdinalIgnoreCase) ? "veio com o app"
        : exe.StartsWith(Caminhos.Dados, StringComparison.OrdinalIgnoreCase) ? "instalado pelo app" : exe;

    void Montar()
    {
        if (_instalando) return;
        Lista.Children.Clear(); Topo.Children.Clear();
        var faltam = _deps.Where(d => d.Versao() == null && d.Instalar != null).ToList();
        if (Ferramentas.WindowsAntigo)
            Topo.Children.Add(B.Info("Windows antigo", "O app é feito para Windows 10 (versão 1809 ou mais nova) e Windows 11.", InfoBarSeverity.Warning));
        if (faltam.Count == 0)
            Topo.Children.Add(B.Info("Tudo pronto", "Este PC tem tudo o que precisa.", InfoBarSeverity.Success));
        else
        {
            Topo.Children.Add(B.Info(faltam.Any(d => d.Essencial) ? "Falta o essencial" : "Faltam opcionais",
                $"Falta: {string.Join(", ", faltam.Select(d => d.Nome))}.", faltam.Any(d => d.Essencial) ? InfoBarSeverity.Warning : InfoBarSeverity.Informational));
            Topo.Children.Add(B.Botoes(B.Botao("Instalar tudo o que falta", SymbolRegular.ArrowDownload24, () => InstalarTodos(faltam), ControlAppearance.Primary)));
        }
        foreach (var d in _deps) Lista.Children.Add(Linha(d));
    }

    Border Linha(Dep d)
    {
        var v = d.Versao();
        var g = new Grid();
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        g.ColumnDefinitions.Add(new ColumnDefinition());
        g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        var ic = new SymbolIcon(v != null ? SymbolRegular.CheckmarkCircle24 : d.Essencial ? SymbolRegular.ErrorCircle24 : SymbolRegular.Circle24)
        { FontSize = 24, Filled = v != null, Foreground = v != null ? B.Verde : d.Essencial ? B.Amarelo : B.Apagado, Margin = new Thickness(0, 0, 14, 0), VerticalAlignment = VerticalAlignment.Center };
        g.Children.Add(ic);
        var txt = B.Pilha(
            B.T(d.Nome + (d.Essencial ? "" : "  (opcional)"), "Texto", 15, (System.Windows.Media.Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold),
            B.T("Para " + d.Para, "Rotulo"),
            B.T(v != null ? "✔ " + v : d.Dica != null ? "não encontrado — " + d.Dica : "não encontrado", "Rotulo", cor: v != null ? B.Verde : B.Apagado));
        Grid.SetColumn(txt, 1); g.Children.Add(txt);
        if (v == null)
        {
            UIElement bt = d.Instalar != null
                ? B.Botao("Instalar", SymbolRegular.ArrowDownload24, () => InstalarTodos([d]))
                : B.Botao("Abrir site", SymbolRegular.Open24, () => Processo.AbrirUrl(d.Link!));
            Grid.SetColumn(bt, 2); g.Children.Add(bt);
        }
        return B.Cartao(g);
    }

    async Task InstalarTodos(List<Dep> lista)
    {
        _instalando = true;
        var barra = new System.Windows.Controls.ProgressBar { Height = 6, Maximum = 1, Margin = new Thickness(0, 8, 0, 0) };
        var txt = B.T("Preparando…", "Texto");
        Topo.Children.Clear();
        Topo.Children.Add(B.Cartao(B.Pilha(txt, barra)));
        var erros = new List<string>();
        foreach (var d in lista.Where(x => x.Instalar != null))
        {
            txt.Text = $"Instalando {d.Nome}…";
            try { await d.Instalar!(new Progress<double>(f => { barra.Value = f; txt.Text = $"Baixando {d.Nome}… {f:P0}"; })); }
            catch (Exception e) { erros.Add($"{d.Nome}: {e.Message}"); }
        }
        _instalando = false;
        Montar();
        if (erros.Count == 0) Ui.Aviso("Instalado", "Tudo pronto.");
        else Ui.Aviso("Algumas não instalaram", string.Join("\n", erros), ControlAppearance.Danger, 10);
        await MonitorCelular.Atual.Atualizar();
    }

    /// <summary>Na primeira abertura: instala em silêncio o que dá (ADB e scrcpy, sem perguntar nada ao sistema).</summary>
    public static async Task InstalarSilencioso()
    {
        try { if (Ferramentas.Adb == null) await Ferramentas.InstalarAdb(); } catch { }
        try { if (Ferramentas.Scrcpy == null) await Ferramentas.InstalarScrcpy(); } catch { }
    }
}
