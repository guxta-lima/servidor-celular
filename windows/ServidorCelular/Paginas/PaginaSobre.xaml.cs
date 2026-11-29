using System.Windows;
using System.Windows.Controls;
using ServidorCelular.Servicos;

namespace ServidorCelular.Paginas;

public partial class PaginaSobre : Page
{
    public PaginaSobre()
    {
        InitializeComponent();
        Versao.Text = $"versão {Atualizacao.AtualTexto} · para Windows 10 e 11 · celulares Android 7+";
        Atualizacao.Mudou += () => Dispatcher.Invoke(Mostrar);
        Mostrar();
    }

    void Mostrar()
    {
        if (Atualizacao.Baixando) return;
        var n = Atualizacao.Disponivel;
        BotaoAtualizar.Visibility = n != null ? Visibility.Visible : Visibility.Collapsed;
        if (n != null)
        {
            AtualizacaoTitulo.Text = $"Versão {n.Texto} disponível";
            AtualizacaoTexto.Text = $"Você está na {Atualizacao.AtualTexto}. O app baixa o instalador" + (n.Tamanho > 0 ? $" ({Formatar.Bytes(n.Tamanho)})" : "") + ", atualiza e abre de novo.";
        }
    }

    async void Procurar_Click(object s, RoutedEventArgs e)
    {
        BotaoProcurar.IsEnabled = false;
        AtualizacaoTexto.Text = "Procurando…";
        var r = await Atualizacao.Consultar(false);
        BotaoProcurar.IsEnabled = true;
        switch (r)
        {
            case ResultadoConsulta.MaisNova:
                AtualizacaoTitulo.Text = "Você está na versão mais nova";
                AtualizacaoTexto.Text = $"Versão {Atualizacao.AtualTexto}. Conferido agora há pouco.";
                break;
            case ResultadoConsulta.SemResposta:
                AtualizacaoTitulo.Text = "Atualização";
                AtualizacaoTexto.Text = "Não deu para conferir agora (sem internet?). O app tenta de novo sozinho mais tarde.";
                break;
            default: Mostrar(); break;
        }
    }

    async void Atualizar_Click(object s, RoutedEventArgs e)
    {
        BotaoAtualizar.IsEnabled = BotaoProcurar.IsEnabled = false;
        AtualizacaoBarra.Visibility = Visibility.Visible; AtualizacaoBarra.Value = 0;
        var total = Atualizacao.Disponivel?.Tamanho ?? 0;
        var prog = new Progress<double>(p =>
        {
            AtualizacaoBarra.Value = p;
            AtualizacaoTexto.Text = p >= 1 ? "Instalando… o app fecha e abre de novo em instantes."
                : total > 0 ? $"Baixando o instalador… {Formatar.Bytes(total * p)} de {Formatar.Bytes(total)}" : $"Baixando o instalador… {p:P0}";
        });
        try { await Atualizacao.Instalar(prog); }
        catch (Exception ex)
        {
            Registro.Erro("atualização: baixar", ex);
            AtualizacaoTexto.Text = "Não deu para baixar agora. Tente de novo em instantes ou baixe pela página da versão.";
        }
        finally { BotaoAtualizar.IsEnabled = BotaoProcurar.IsEnabled = true; }
    }

    void Link_Click(object s, RoutedEventArgs e) => Processo.AbrirUrl((string)((FrameworkElement)s).Tag);
}
