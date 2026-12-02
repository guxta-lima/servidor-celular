using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using CheckBox = System.Windows.Controls.CheckBox;
using RadioButton = System.Windows.Controls.RadioButton;
using TextBlock = System.Windows.Controls.TextBlock;

namespace ServidorCelular.Paginas;

public partial class PaginaInstalar : Page
{
    public static bool Rodando { get; private set; }

    NivelLimpeza _nivel = NivelLimpeza.Seguro;
    List<AppLimpeza> _limpeza = [];
    readonly HashSet<string> _desmarcados = [];
    readonly CheckBox _brilho = new() { Content = "Deixar o brilho no mínimo (o servidor fica com a tela preta, ligada)", IsChecked = true, Margin = new Thickness(0, 4, 0, 4) };
    readonly CheckBox _ssh = new() { Content = "Criar acesso SSH deste PC para o celular (recomendado)", IsChecked = true, Margin = new Thickness(0, 4, 0, 4) };
    CancellationTokenSource? _cancelar;
    ResultadoInstalacao? _resultado;
    string _serialEscolhas = "";
    // celular do dia a dia: conferido uma vez por aparelho; nesse caso a limpeza começa em "Nenhuma"
    readonly Dictionary<string, (bool sim, string porque)> _pessoal = [];

    public PaginaInstalar()
    {
        InitializeComponent();
        // redesenha só quando o celular muda (outro aparelho, plugou/desplugou), não a cada leitura de bateria
        MonitorCelular.Atual.Mudou += e => Dispatcher.Invoke(() => { if (!Rodando && _resultado == null && Chave(e) != _chave) Escolhas(); });
        Loaded += (_, _) => { if (!Rodando && _resultado == null && Chave(MonitorCelular.Atual.Estado) != _chave) Escolhas(); };
    }

    string _chave = "";
    static string Chave(EstadoCelular e) => $"{e.Situacao}|{e.Atual?.Id}|{e.Info?.TemServidor}|{e.Info?.Espaco}|{string.Join(",", e.Aparelhos.Select(a => a.Id + a.Situacao))}";

    static T Solto<T>(T el) where T : FrameworkElement
    {
        (el.Parent as Panel)?.Children.Remove(el);   // reaproveita o mesmo controle numa tela redesenhada
        return el;
    }

    // ------------------------------------------------------------------ 1. escolhas

    void Escolhas()
    {
        var e = MonitorCelular.Atual.Estado;
        _chave = Chave(e);
        Corpo.Children.Clear();
        if (B.Seletor(e, "Em qual aparelho instalar") is { } sel) Corpo.Children.Add(sel);
        if (e.Situacao != SituacaoCelular.Pronto)
        {
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.PlugDisconnected24, B.Apagado, e.Aparelhos.Count == 0 ? "Plugue o celular primeiro" : "Este aparelho ainda não está pronto",
                    e.Aparelhos.Count == 0 ? "O assistente começa quando um celular Android estiver conectado e autorizado. A tela Celular mostra o passo a passo."
                        : "Escolha um aparelho pronto acima, ou veja na tela Celular o que falta neste."),
                B.Botoes(B.Botao("Ir para Celular", SymbolRegular.Phone24, () => Ui.Navegar(typeof(PaginaCelular)), ControlAppearance.Primary)))));
            return;
        }
        var i = e.Info!;
        if (!i.AndroidCompativel)
        {
            Corpo.Children.Add(B.Info("Este celular não dá", $"Android {i.Android}: o servidor precisa de Android 7 ou mais novo.", InfoBarSeverity.Error));
            return;
        }
        Corpo.Children.Add(B.Cartao(B.Cabecalho(SymbolRegular.PhoneCheckmark20, B.Verde, e.Atual!.Titulo,
            $"Android {i.Android} · {Formatar.Bytes(i.DadosLivre)} livres · bateria {i.Bateria}%{(i.Carregando ? " (carregando)" : "")}")));
        if (i.Espaco == NivelEspaco.Cheio)
            Corpo.Children.Add(B.Info("Armazenamento quase cheio", "Recomendo formatar o celular antes (veja a tela Celular) ou escolher a limpeza \"Servidor dedicado\".", InfoBarSeverity.Error));
        if (!i.TemServidor && !_pessoal.ContainsKey(i.Serial)) { _ = ConferirPessoal(i); return; }
        var pessoal = !i.TemServidor && _pessoal.TryGetValue(i.Serial, out var pp) && pp.sim;
        if (pessoal)
            Corpo.Children.Add(B.Info("Este parece o seu celular do dia a dia",
                $"Ele {_pessoal[i.Serial].porque}. O servidor é feito para um celular sobrando: ele fica ligado na tomada, com o Termux rodando o tempo todo. " +
                "A limpeza de apps começa em \"Nenhuma\" aqui. Se for mesmo este, siga sabendo disso.", InfoBarSeverity.Error));
        if (i.TemServidor)
            Corpo.Children.Add(B.Info("Já tem um servidor aqui", "Instalar de novo atualiza os arquivos e mantém seus sites, bancos e configurações.", InfoBarSeverity.Informational));

        // limpeza
        Corpo.Children.Add(B.T("1. Limpeza de apps", "Secao"));
        Corpo.Children.Add(B.T("Tira propaganda e serviços que gastam memória à toa. Os apps do sistema ficam guardados e voltam pela tela Limpeza de apps.", "Rotulo"));
        Corpo.Children.Add(B.Botoes(B.Botao("Ver todos os apps e escolher um por um", SymbolRegular.Broom24, PaginaLimpeza.Abrir)));
        var op = new StackPanel { Margin = new Thickness(0, 10, 0, 0) };
        op.Children.Add(Opcao(NivelLimpeza.Seguro, "Segura (recomendada)", "Só propaganda, telemetria e serviços de fundo. Serve para qualquer celular."));
        op.Children.Add(Opcao(NivelLimpeza.Servidor, "Servidor dedicado", "A segura + câmera, galeria, música, loja… Para um celular que vai ser só servidor."));
        op.Children.Add(Opcao(NivelLimpeza.Nenhuma, "Nenhuma", "Não remove nada."));
        Corpo.Children.Add(B.Cartao(op));
        var lista = new StackPanel();
        Corpo.Children.Add(lista);
        _ = CarregarLimpeza(i, lista);

        // outras opções
        Corpo.Children.Add(B.T("2. Ajustes", "Secao"));
        Corpo.Children.Add(B.Cartao(B.Pilha(Solto(_brilho), Solto(_ssh),
            B.T("Sempre feito: tela não apaga na tomada, relógio automático, sem economia de bateria para o servidor, tela remota só por dentro do celular, senhas novas e aleatórias.", "Rotulo"))));

        // o que vai acontecer
        Corpo.Children.Add(B.T("3. O que vai acontecer", "Secao"));
        Corpo.Children.Add(B.Cartao(B.Passos(
            "Guarda a lista de apps do celular (backup) e faz a limpeza escolhida.",
            "Baixa do GitHub oficial e instala Termux, Termux:Boot, Termux:API (bateria nos Androids novos), droidVNC-NG (tela remota) e o app do painel.",
            "Ajusta o celular para ficar ligado como servidor.",
            "Envia o servidor e instala dentro do Termux: nginx, PHP, MariaDB, Java e o painel (10 a 30 min).",
            "Mostra o endereço do painel e a senha inicial, e adiciona o servidor na sua lista.")));
        Corpo.Children.Add(B.Info("Durante a instalação", "Deixe o celular no cabo, desbloqueado, no Wi-Fi e carregando. Não mexa no Termux enquanto ele trabalha.", InfoBarSeverity.Warning));
        Corpo.Children.Add(B.Botoes(B.Botao("Começar instalação", SymbolRegular.Rocket24, () => Comecar(i), ControlAppearance.Primary)));
    }

    RadioButton Opcao(NivelLimpeza n, string titulo, string texto)
    {
        var r = new RadioButton { GroupName = "limpeza", IsChecked = _nivel == n, Margin = new Thickness(0, 4, 0, 8), Content = B.Pilha(B.T(titulo, "Texto", 14, (Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold), B.T(texto, "Rotulo")) };
        r.Checked += (_, _) => { if (_nivel != n) { _nivel = n; _desmarcados.Clear(); Escolhas(); } };
        return r;
    }

    async Task ConferirPessoal(InfoCelular i)
    {
        Corpo.Children.Add(B.T("Conferindo o aparelho…", "Rotulo"));
        try { _pessoal[i.Serial] = await InventarioApps.PareceDoDiaADia(i.Serial); }
        catch { _pessoal[i.Serial] = (false, ""); }
        if (_pessoal[i.Serial].sim) { _nivel = NivelLimpeza.Nenhuma; _serialEscolhas = ""; }
        if (!Rodando && _resultado == null) Escolhas();
    }

    async Task CarregarLimpeza(InfoCelular i, StackPanel destino)
    {
        destino.Children.Clear();
        if (_nivel == NivelLimpeza.Nenhuma) { _limpeza = []; return; }
        destino.Children.Add(B.T("Procurando o que dá para remover…", "Rotulo"));
        try
        {
            if (_serialEscolhas != i.Serial + _nivel) { _limpeza = await Instalador.CalcularLimpeza(i.Serial, i.Marca, _nivel); _serialEscolhas = i.Serial + _nivel; }
            destino.Children.Clear();
            if (_limpeza.Count == 0) { destino.Children.Add(B.T("Nada da lista está instalado neste celular.", "Rotulo")); return; }
            var p = new StackPanel();
            foreach (var a in _limpeza)
            {
                var c = new CheckBox { IsChecked = !_desmarcados.Contains(a.Pacote), Margin = new Thickness(0, 2, 0, 2),
                    Content = new TextBlock { Text = $"{a.Descricao}   ", Inlines = { new System.Windows.Documents.Run(a.Pacote) { Foreground = B.Apagado, FontSize = 11 } } } };
                c.Checked += (_, _) => _desmarcados.Remove(a.Pacote);
                c.Unchecked += (_, _) => _desmarcados.Add(a.Pacote);
                p.Children.Add(c);
            }
            destino.Children.Add(new Expander
            {
                Header = (_limpeza.Count == 1 ? "1 app será removido" : $"{_limpeza.Count} apps serão removidos") + " (clique para ver e desmarcar)", Content = p, Margin = new Thickness(0, 0, 0, 12),
            });
        }
        catch (Exception e) { destino.Children.Clear(); destino.Children.Add(B.Info("Não consegui ler os apps", e.Message, InfoBarSeverity.Warning)); }
    }

    // ------------------------------------------------------------------ 2. progresso

    readonly List<(SymbolIcon icone, TextBlock texto, System.Windows.Controls.ProgressBar barra)> _etapas = [];
    System.Windows.Controls.ProgressBar _total = new();
    TextBlock _agora = new();
    System.Windows.Controls.TextBox _log = new();

    async Task Comecar(InfoCelular i)
    {
        // o Android 10+ esconde as portas abertas (TemServidor pode dizer "não" com o servidor rodando): pergunta ao painel
        var existente = await Instalador.ServidorExistente(i.Serial);
        if (existente != null && !await Ui.Confirmar("Este aparelho já é um servidor",
                $"Encontrei o servidor rodando nele ({existente}).\n\n" +
                "• Para só atualizar: no painel, Aparelho → atualizar o servidor (mais rápido, não precisa de cabo).\n" +
                "• Se algo está com defeito: Ferramentas → Diagnóstico confere e conserta.\n\n" +
                "Instalar por cima reinstala os arquivos e mantém sites, bancos, configurações e as senhas da tela remota. " +
                "Se for interromper no meio, prefira não começar agora.", "Instalar por cima", true))
            return;
        if (existente == null && !i.TemServidor && _pessoal.TryGetValue(i.Serial, out var pp) && pp.sim && !await Ui.Confirmar("Instalar no seu celular do dia a dia?",
                $"Este aparelho {pp.porque}. O servidor deixa o celular ligado e ocupado o tempo todo e muda ajustes de energia e tela. " +
                "O normal é usar um celular sobrando.", "Instalar mesmo assim", true))
            return;
        if (i.Espaco == NivelEspaco.Cheio && !await Ui.Confirmar("Instalar mesmo com pouco espaço?",
                $"Só {Formatar.Bytes(i.DadosLivre)} livres. A instalação pode falhar no meio. O recomendado é formatar o celular antes.", "Instalar mesmo assim", true))
            return;
        var op = new OpcoesInstalacao
        {
            Limpeza = _nivel, BrilhoMinimo = _brilho.IsChecked == true, ChaveSsh = _ssh.IsChecked == true,
            RemoverPacotes = _limpeza.Select(a => a.Pacote).Where(p => !_desmarcados.Contains(p)).ToList(),
        };

        Rodando = true; _resultado = null;
        Sub.Text = $"Instalando em {i.Nome}. Pode usar outras telas do app enquanto isso — esta continua trabalhando.";
        Corpo.Children.Clear(); _etapas.Clear();
        _total = new System.Windows.Controls.ProgressBar { Height = 8, Maximum = 1, Margin = new Thickness(0, 4, 0, 8) };
        _agora = B.T("Começando…", "Texto", 14);
        Corpo.Children.Add(B.Cartao(B.Pilha(_agora, _total)));
        var lista = new StackPanel();
        for (int k = 0; k < Instalador.Etapas; k++)
        {
            var g = new Grid { Margin = new Thickness(0, 6, 0, 6) };
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(36) });
            g.ColumnDefinitions.Add(new ColumnDefinition());
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(160) });
            var ic = new SymbolIcon(SymbolRegular.Circle24) { FontSize = 20, Foreground = B.Apagado };
            var t = B.T(Instalador.NomesEtapas[k], "Texto", 14);
            var b = new System.Windows.Controls.ProgressBar { Height = 4, Maximum = 1, VerticalAlignment = VerticalAlignment.Center, Visibility = Visibility.Hidden };
            Grid.SetColumn(t, 1); Grid.SetColumn(b, 2);
            g.Children.Add(ic); g.Children.Add(t); g.Children.Add(b);
            lista.Children.Add(g);
            _etapas.Add((ic, t, b));
        }
        Corpo.Children.Add(B.Cartao(lista));
        _log = new System.Windows.Controls.TextBox { IsReadOnly = true, TextWrapping = TextWrapping.Wrap, MinHeight = 160, MaxHeight = 260, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, FontFamily = new FontFamily("Cascadia Mono, Consolas"), FontSize = 12 };
        Corpo.Children.Add(new Expander { Header = "Detalhes (registro)", Content = _log, Margin = new Thickness(0, 0, 0, 12) });
        _cancelar = new CancellationTokenSource();
        Corpo.Children.Add(B.Botoes(B.Botao("Cancelar", SymbolRegular.Dismiss24, async () =>
        {
            if (await Ui.Confirmar("Cancelar a instalação?", "O que já foi feito fica no celular. Dá para rodar de novo depois.", "Cancelar instalação", true)) _cancelar?.Cancel();
        })));

        var inst = new Instalador(i.Serial, i);
        int atual = -1;
        inst.Progresso += (et, f, txt) => Dispatcher.Invoke(() =>
        {
            for (int k = 0; k < _etapas.Count; k++)
            {
                var (ic, t, b) = _etapas[k];
                if (k < et) { ic.Symbol = SymbolRegular.CheckmarkCircle24; ic.Foreground = B.Verde; ic.Filled = true; b.Visibility = Visibility.Hidden; }
                else if (k == et) { ic.Symbol = f >= 1 && et == Instalador.Etapas - 1 ? SymbolRegular.CheckmarkCircle24 : SymbolRegular.ArrowCircleRight24; ic.Foreground = B.Verde; ic.Filled = true; b.Visibility = Visibility.Visible; b.Value = f; t.FontWeight = FontWeights.SemiBold; }
            }
            if (et != atual) { atual = et; }
            _total.Value = (et + f) / Instalador.Etapas;
            _agora.Text = txt;
            App.Bandeja!.Text = $"Instalando: {(int)(_total.Value * 100)}%";
        });
        inst.Log += l => Dispatcher.Invoke(() => { _log.AppendText(l + Environment.NewLine); _log.ScrollToEnd(); });

        _resultado = await Task.Run(() => inst.Rodar(op, _cancelar.Token));
        Rodando = false;
        App.Bandeja!.Text = "Servidor no celular";
        if (!_resultado.Ok && atual >= 0 && atual < _etapas.Count)
        {
            var (ic, _, _) = _etapas[atual]; ic.Symbol = SymbolRegular.DismissCircle24; ic.Foreground = B.Vermelho;
        }
        Resultado(_resultado, i);
        _ = MonitorCelular.Atual.Atualizar();
    }

    // ------------------------------------------------------------------ 3. resultado

    void Resultado(ResultadoInstalacao r, InfoCelular i)
    {
        B.ParaOTopo(this);
        if (!r.Ok)
        {
            Sub.Text = "A instalação parou. Nada se perdeu: dá para tentar de novo.";
            Corpo.Children.Insert(0, B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.ErrorCircle24, B.Vermelho, "Não terminou", r.Erro),
                B.Botoes(
                    B.Botao("Tentar de novo", SymbolRegular.ArrowClockwise24, () => { _resultado = null; _chave = ""; Sub.Text = ""; Escolhas(); }, ControlAppearance.Primary),
                    B.Botao("Começar do zero neste aparelho", SymbolRegular.ArrowReset24, () => ComecarDoZeroUi.Abrir(() => { _resultado = null; _chave = ""; Sub.Text = ""; Escolhas(); })),
                    B.Botao("Abrir pasta dos registros", SymbolRegular.FolderOpen24, () => Processo.Abrir(Caminhos.Logs)))),
                (Brush)FindResource("VermelhoFundo")));
            App.Avisar("Instalação não terminou", r.Erro, System.Windows.Forms.ToolTipIcon.Warning);
            return;
        }
        Sub.Text = "Pronto! O servidor está no ar na sua rede. Próximo passo: escolher como acessar de fora.";
        App.Avisar("Servidor instalado!", $"{i.Nome}: {r.Painel}");
        Corpo.Children.Clear();
        var dados = new Grid();
        dados.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(150) });
        dados.ColumnDefinitions.Add(new ColumnDefinition());
        void Linha(string rot, string val)
        {
            var n = dados.RowDefinitions.Count; dados.RowDefinitions.Add(new RowDefinition());
            var a = B.T(rot, "Rotulo"); a.Margin = new Thickness(0, 6, 0, 6); Grid.SetRow(a, n);
            var v = new System.Windows.Controls.TextBox { Text = val, IsReadOnly = true, BorderThickness = new Thickness(0), Background = Brushes.Transparent, FontFamily = new FontFamily("Cascadia Mono, Consolas") };
            Grid.SetRow(v, n); Grid.SetColumn(v, 1);
            dados.Children.Add(a); dados.Children.Add(v);
        }
        Linha("Painel", r.Painel); Linha("Primeiro login", "root"); Linha("Senha inicial", r.SenhaInicial);
        Linha("Tela remota", "senha " + r.VncSenha); Linha("SSH", $"ssh -p 8022 {r.UsuarioSsh}@{r.Ip}");
        if (r.TopicoNtfy != "") Linha("Avisos (ntfy)", r.TopicoNtfy);
        Corpo.Children.Add(B.Cartao(B.Pilha(
            B.Cabecalho(SymbolRegular.CheckmarkCircle24, B.Verde, "Servidor instalado!", $"{i.Nome} já está servindo na sua rede."),
            new Border { Height = 12 }, dados,
            B.T($"Esses dados foram guardados em {r.ArquivoCredenciais}. No primeiro acesso o painel pede para você criar a sua conta de administrador (seu nome e sua senha) e desativa o root.", "Rotulo")),
            (Brush)FindResource("VerdeFundo")));
        Servidor? sv = r.Painel != "" ? Servidores.Adicionar(i.Nome, r.Painel, i.Nome, r.Ip, r.UsuarioSsh, r.TopicoNtfy) : null;
        Corpo.Children.Add(B.Botoes(
            B.Botao("Abrir o painel", SymbolRegular.Globe24, () => { if (sv != null) Provedor.Pagina<PaginaPainel>().Abrir(sv); }, ControlAppearance.Primary),
            B.Botao("Configurar acesso de fora", SymbolRegular.Earth24, () => { if (sv != null) Provedor.Pagina<PaginaPainel>().Abrir(sv, "#acesso"); }),
            // confere a instalação inteira (apps, permissões, tela remota, bateria) e conserta o que faltar
            B.Botao("Conferir o aparelho", SymbolRegular.Stethoscope24, async () => { if (sv != null) await DiagnosticoUi.Abrir(sv); }),
            B.Botao("Copiar senha", SymbolRegular.Copy24, () => { Clipboard.SetText(r.SenhaInicial); Ui.Aviso("Senha copiada"); })));

        // avisos do vigia no celular do dia a dia
        if (sv != null)
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.Alert24, B.Verde, "Avisos no seu celular",
                    "O servidor avisa quando um site cai, o disco enche ou o backup falha. Para receber no seu celular do dia a dia (não neste, que virou servidor), plugue ele no cabo e use o botão abaixo."),
                B.Botoes(B.Botao("Receber avisos no meu celular", SymbolRegular.Alert24, () => PaginaAvisos.Abrir(sv))))));
    }
}
