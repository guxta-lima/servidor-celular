using System.Windows.Controls;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;

namespace ServidorCelular.Paginas;

/// <summary>Espelhamento com o scrcpy (pelo cabo ou pelo Wi-Fi).</summary>
public partial class PaginaTela : Page
{
    public PaginaTela()
    {
        InitializeComponent();
        MonitorCelular.Atual.Mudou += e => Dispatcher.Invoke(() => Montar(e));
        Loaded += (_, _) => Montar(MonitorCelular.Atual.Estado);
    }

    void Montar(EstadoCelular e)
    {
        Corpo.Children.Clear();
        if (B.Seletor(e, "Qual aparelho espelhar") is { } sel && Ferramentas.Scrcpy != null) Corpo.Children.Add(sel);
        if (Ferramentas.Scrcpy == null)
        {
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.BoxCheckmark24, B.Amarelo, "Falta o espelhador (scrcpy)", "É gratuito, de código aberto, e instala em um clique."),
                B.Botoes(B.Botao("Instalar agora", SymbolRegular.ArrowDownload24, () => Ui.Navegar(typeof(PaginaDependencias)), ControlAppearance.Primary)))));
            return;
        }
        if (e.Situacao != SituacaoCelular.Pronto)
        {
            Corpo.Children.Add(B.Cartao(B.Cabecalho(SymbolRegular.PlugDisconnected24, B.Apagado, e.Aparelhos.Count == 0 ? "Plugue o celular" : "Este aparelho ainda não está pronto",
                "Para espelhar, o celular precisa estar no cabo com a depuração USB ligada (veja a tela Celular). Depois de ligar pelo cabo uma vez, dá para usar o Wi-Fi.")));
            return;
        }
        var i = e.Info!;
        Corpo.Children.Add(B.Cartao(B.Pilha(
            B.Cabecalho(SymbolRegular.ShareScreenStart24, B.Verde, e.Atual!.Titulo, "Pronto para espelhar. Abre numa janela própria; feche a janela para parar."),
            B.Botoes(
                B.Botao("Espelhar pelo cabo", SymbolRegular.UsbStick24, () => Espelhar(i.Serial), ControlAppearance.Primary),
                B.Botao("Espelhar pelo Wi-Fi", SymbolRegular.Wifi124, () => PeloWifi(i))))));
    }

    string Opcoes()
    {
        var o = "--window-title \"Tela do celular\" --stay-awake";
        if (TelaApagada.IsChecked == true) o += " --turn-screen-off";
        if (Acordado.IsChecked != true) o = o.Replace(" --stay-awake", "");
        if (SemSom.IsChecked == true) o += " --no-audio";
        var q = (Qualidade.SelectedItem as ComboBoxItem)?.Tag?.ToString() ?? "1024";
        if (q != "0") o += " --max-size " + q;
        return o;
    }

    void Espelhar(string serial)
    {
        var exe = Ferramentas.Scrcpy!;
        Processo.Abrir(exe, $"-s {serial} {Opcoes()}", System.IO.Path.GetDirectoryName(exe));
    }

    /// <summary>Liga o ADB pelo Wi-Fi (porta 5555) e espelha sem cabo — o cabo pode sair depois.</summary>
    async Task PeloWifi(InfoCelular i)
    {
        if (i.Ip == "") { Ui.Aviso("Celular sem Wi-Fi", "Ligue o Wi-Fi do celular e tente de novo.", ControlAppearance.Caution); return; }
        await Adb.Rodar($"-s {i.Serial} tcpip 5555", 20_000);
        await Task.Delay(2500);
        var r = await Adb.Rodar($"connect {i.Ip}:5555", 20_000);
        if (!r.Texto.Contains("connected")) { Ui.Aviso("Não conectou pelo Wi-Fi", r.Texto, ControlAppearance.Danger); return; }
        Espelhar($"{i.Ip}:5555");
        Ui.Aviso("Espelhando pelo Wi-Fi", "Pode tirar o cabo. Ao reiniciar o celular, precisa do cabo de novo para ligar o modo Wi-Fi.", ControlAppearance.Info, 8);
    }
}
