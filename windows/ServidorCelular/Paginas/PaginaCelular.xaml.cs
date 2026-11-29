using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;

namespace ServidorCelular.Paginas;

public partial class PaginaCelular : Page
{
    public PaginaCelular()
    {
        InitializeComponent();
        MonitorCelular.Atual.Mudou += e => Dispatcher.Invoke(() => Montar(e));
        Loaded += (_, _) => Montar(MonitorCelular.Atual.Estado);
    }

    static readonly string[] PassosDepuracao =
    [
        "No celular, abra Configurações → Sobre o telefone (em alguns: Sobre o telefone → Informações do software).",
        "Toque 7 vezes em \"Número de compilação\" até aparecer \"Você agora é um desenvolvedor\".",
        "Volte em Configurações → Opções do desenvolvedor e ligue \"Depuração USB\".",
        "Plugue o cabo (de dados, não só de carga) e toque em \"Permitir\" — marque \"Sempre permitir deste computador\".",
    ];

    void Montar(EstadoCelular e)
    {
        Corpo.Children.Clear();
        if (B.Seletor(e) is { } sel) Corpo.Children.Add(sel);
        var nome = e.Atual?.Titulo ?? "";
        switch (e.Situacao)
        {
            case SituacaoCelular.SemAdb:
                Corpo.Children.Add(B.Cartao(B.Pilha(
                    B.Cabecalho(SymbolRegular.BoxCheckmark24, B.Amarelo, "Falta uma ferramenta no PC", "O ADB é o programa que conversa com o celular pelo cabo. Ele é instalado em um clique."),
                    B.Botoes(B.Botao("Instalar o que falta", SymbolRegular.ArrowDownload24, () => Ui.Navegar(typeof(PaginaDependencias)), ControlAppearance.Primary)))));
                break;

            case SituacaoCelular.Nenhum:
                Corpo.Children.Add(B.Cartao(B.Pilha(
                    B.Cabecalho(SymbolRegular.PlugDisconnected24, B.Apagado, "Nenhum celular conectado", "Prepare o celular uma vez (leva 1 minuto) e plugue o cabo:"),
                    B.Passos(PassosDepuracao))));
                break;

            case SituacaoCelular.SemDepuracao:
            {
                var p = B.Pilha(
                    B.Cabecalho(SymbolRegular.UsbStick24, B.Amarelo, $"{nome}: no cabo, mas ainda sem acesso",
                        "O Windows está vendo o aparelho, mas o ADB não. Falta ligar a depuração USB:"),
                    B.Passos(PassosDepuracao));
                if (e.DriverFaltando || (e.Detalhe.StartsWith("Samsung") && !Ferramentas.DriverSamsungInstalado()))
                    p.Children.Add(B.Info("Pode faltar o driver USB",
                        e.Detalhe.StartsWith("Samsung")
                            ? "Celulares Samsung precisam do driver USB da Samsung para o PC conversar com eles. É gratuito e oficial."
                            : "O Windows não achou o driver deste aparelho. Procure \"driver USB\" + o modelo no site do fabricante.",
                        InfoBarSeverity.Warning));
                if (e.Detalhe.StartsWith("Samsung"))
                    p.Children.Add(B.Botoes(B.Botao("Baixar driver Samsung", SymbolRegular.ArrowDownload24, () => Processo.AbrirUrl(Ferramentas.UrlDriverSamsung))));
                Corpo.Children.Add(B.Cartao(p));
                break;
            }

            case SituacaoCelular.AguardandoPermissao:
                Corpo.Children.Add(B.Cartao(B.Pilha(
                    B.Cabecalho(SymbolRegular.PhoneLock24, B.Amarelo, $"Toque em \"Permitir\" no {nome}",
                        "Apareceu a pergunta \"Permitir depuração USB?\" na tela do aparelho. Marque \"Sempre permitir deste computador\" e toque em Permitir."),
                    B.T("Não apareceu? Desbloqueie a tela do celular, ou desplugue e plugue o cabo de novo.", "Rotulo"))));
                break;

            case SituacaoCelular.Iphone:
                Corpo.Children.Add(B.Cartao(B.Pilha(
                    B.Cabecalho(SymbolRegular.ErrorCircle24, B.Vermelho, "iPhone ainda não é suportado",
                        $"Detectei: {nome}. Este projeto roda o servidor dentro do Termux, que só existe no Android. " +
                        "No iPhone (iOS) a Apple não permite instalar um servidor assim. Use um celular ou tablet Android 7+ — até um bem antigo serve."),
                    B.Botoes(B.Botao("Ver por que (Sobre)", SymbolRegular.Info24, () => Ui.Navegar(typeof(PaginaSobre))))),
                    (System.Windows.Media.Brush)FindResource("VermelhoFundo")));
                break;

            case SituacaoCelular.Pronto:
                Detalhes(e.Info!, nome);
                break;
        }
    }

    void Detalhes(InfoCelular i, string nome)
    {
        var titulo = i.TemServidor ? $"{nome}: servidor rodando" : $"{nome}: reconhecido";
        var sub = $"{i.Nome} · Android {i.Android} · {i.Abi}" + (i.Ip != "" ? $" · Wi-Fi {i.Ip}" : " · sem Wi-Fi");
        Corpo.Children.Add(B.Cartao(B.Cabecalho(i.TemServidor ? SymbolRegular.Server24 : SymbolRegular.PhoneCheckmark20, B.Verde, titulo, sub)));

        // alertas
        if (!i.AndroidCompativel)
            Corpo.Children.Add(B.Info("Android antigo demais", $"Este aparelho tem Android {i.Android}. O servidor precisa de Android 7 ou mais novo.", InfoBarSeverity.Error));
        if (i.Ip == "")
            Corpo.Children.Add(B.Info("Celular sem Wi-Fi", "Ligue o Wi-Fi do celular: a instalação baixa os programas pela internet.", InfoBarSeverity.Warning));
        if (i.Espaco == NivelEspaco.Cheio)
        {
            var info = B.Info("Armazenamento quase cheio",
                $"Só {Formatar.Bytes(i.DadosLivre)} livres ({i.UsoPct:P0} usado). O servidor precisa de uns 2 GB, e um celular cheio fica lento e trava. " +
                "Para um celular que vai ser só servidor, o recomendado é formatar (restaurar de fábrica) antes de instalar.", InfoBarSeverity.Error);
            Corpo.Children.Add(info);
            Corpo.Children.Add(B.Botoes(
                B.Botao("Como formatar o celular", SymbolRegular.ArrowReset24, ComoFormatar, ControlAppearance.Danger),
                B.Botao("Prefiro só limpar apps", SymbolRegular.Broom24, () => Ui.Navegar(typeof(PaginaInstalar)))));
        }
        else if (i.Espaco == NivelEspaco.Atencao)
            Corpo.Children.Add(B.Info("Pouco espaço sobrando",
                $"{Formatar.Bytes(i.DadosLivre)} livres. Dá para instalar, mas sobra pouco para os seus sites. A limpeza de apps na instalação ajuda.", InfoBarSeverity.Warning));
        if (i.Bateria is >= 0 and < 30 && !i.Carregando)
            Corpo.Children.Add(B.Info("Bateria baixa", $"{i.Bateria}% e fora da tomada. Deixe carregando durante a instalação.", InfoBarSeverity.Warning));

        // medidas
        Corpo.Children.Add(B.T("Este aparelho", "Secao"));
        var g = new UniformGrid { Columns = 3 };
        var corEsp = i.Espaco switch { NivelEspaco.Cheio => B.Vermelho, NivelEspaco.Atencao => B.Amarelo, _ => B.Verde };
        g.Children.Add(B.Medida(SymbolRegular.HardDrive20, "ARMAZENAMENTO LIVRE", Formatar.Bytes(i.DadosLivre),
            $"de {Formatar.Bytes(i.DadosTotal)} · {i.UsoPct:P0} usado", i.UsoPct, corEsp));
        g.Children.Add(B.Medida(SymbolRegular.Ram20, "MEMÓRIA (RAM)", Formatar.Bytes(i.RamTotal),
            i.RamTotal < 1.5 * 1024 * 1024 * 1024 ? "pouca: só sites leves" : i.RamTotal < 3L * 1024 * 1024 * 1024 ? "dá para sites e 1 app Java" : "folga para vários sites"));
        g.Children.Add(B.Medida(i.Carregando ? SymbolRegular.BatteryCharge24 : SymbolRegular.Battery524, "BATERIA",
            i.Bateria >= 0 ? $"{i.Bateria}%" : "—", i.Carregando ? "carregando" : "fora da tomada", i.Bateria >= 0 ? i.Bateria / 100.0 : null,
            i.Bateria < 30 ? B.Vermelho : B.Verde));
        g.Children.Add(B.Medida(SymbolRegular.Apps24, "APPS INSTALADOS", i.AppsInstalados.ToString(), "a limpeza tira propaganda e serviços inúteis"));
        g.Children.Add(B.Medida(SymbolRegular.DeveloperBoard24, "ANDROID", i.Android, $"API {i.Sdk} · {i.Abi}"));
        g.Children.Add(B.Medida(SymbolRegular.Server24, "SERVIDOR", i.TemServidor ? "instalado" : i.TemTermux ? "incompleto" : "não instalado",
            i.TemServidor ? $"painel em http://{i.Ip}:8090" : i.TemTermux ? "o Termux está lá, mas o painel não responde" : "pronto para instalar"));
        Corpo.Children.Add(g);

        // ações
        var acoes = new List<UIElement>();
        if (i.TemServidor)
        {
            acoes.Add(B.Botao("Abrir o painel", SymbolRegular.Globe24, () =>
            {
                var s = Servidores.Adicionar(i.Nome, $"http://{i.Ip}:8090", i.Nome, i.Ip);
                Provedor.Pagina<PaginaPainel>().Abrir(s);
            }, ControlAppearance.Primary));
            acoes.Add(B.Botao("Espelhar a tela", SymbolRegular.ShareScreenStart24, () => Ui.Navegar(typeof(PaginaTela))));
            acoes.Add(B.Botao("Reinstalar", SymbolRegular.ArrowReset24, () => Ui.Navegar(typeof(PaginaInstalar))));
        }
        else if (i.AndroidCompativel)
            acoes.Add(B.Botao("Instalar o servidor neste celular", SymbolRegular.Rocket24, () => Ui.Navegar(typeof(PaginaInstalar)), ControlAppearance.Primary));
        acoes.Add(B.Botao("Atualizar", SymbolRegular.ArrowClockwise24, () => MonitorCelular.Atual.Atualizar()));
        Corpo.Children.Add(B.Botoes(acoes.ToArray()));

        // não é servidor: pode ser o celular do dia a dia, que recebe os avisos do servidor
        if (!i.TemServidor)
        {
            var topo = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
            topo.Children.Add(new SymbolIcon(SymbolRegular.Alert24) { FontSize = 22, Foreground = B.Verde, Margin = new Thickness(0, 0, 10, 0) });
            topo.Children.Add(B.T("É o seu celular do dia a dia?", "Texto", 15, (System.Windows.Media.Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold));
            Corpo.Children.Add(B.Cartao(B.Pilha(topo,
                B.T("Receba nele os avisos do servidor (site fora do ar, disco cheio, backup que falhou) pelo app ntfy, grátis. O app só abre a Play Store e o ntfy neste celular: não muda mais nada nele.", "Rotulo"),
                B.Botoes(B.Botao("Receber os avisos do servidor neste celular", SymbolRegular.Alert24, () => PaginaAvisos.Abrir()))),
                margem: new Thickness(0, 12, 0, 12)));
        }
    }

    static async Task ComoFormatar()
    {
        var p = B.Pilha(
            B.T("Formatar apaga TUDO do celular (fotos, conversas, contas) e deixa ele como saiu da loja — limpo, rápido e com o máximo de espaço para o servidor.", "Texto"),
            B.T("Antes:", "Secao"),
            B.Passos("Salve o que importa (fotos no Google Fotos ou no PC, conversas do WhatsApp em Configurações → Conversas → Backup).",
                     "Remova a conta Google se o celular vai ficar com outra pessoa (evita o bloqueio FRP)."),
            B.T("Para formatar:", "Secao"),
            B.Passos("Configurações → Gerenciamento geral (ou Sistema) → Redefinir → Restaurar padrão de fábrica.",
                     "Confirme e espere reiniciar (5 a 15 minutos).",
                     "Configure o mínimo: Wi-Fi e pule o resto. Depois ligue a depuração USB e plugue no PC de novo."),
            B.T("O app não formata sozinho de propósito: é uma decisão sua, feita no próprio celular.", "Rotulo"));
        p.MaxWidth = 520;
        await Ui.Dialogo("Como formatar o celular", new ScrollViewer { Content = p, MaxHeight = 460 }, "Entendi");
    }
}
