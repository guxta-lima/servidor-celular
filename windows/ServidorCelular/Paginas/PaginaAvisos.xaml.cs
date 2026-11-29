using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using RadioButton = System.Windows.Controls.RadioButton;
using TextBlock = System.Windows.Controls.TextBlock;
using TextBox = Wpf.Ui.Controls.TextBox;

namespace ServidorCelular.Paginas;

/// <summary>
/// "Receber os avisos do servidor neste celular": liga o celular do dia a dia (o escolhido na tela Celular,
/// que NÃO é servidor) ao tópico do ntfy de um servidor e confere com um aviso de teste.
/// </summary>
public partial class PaginaAvisos : Page
{
    Servidor? _servidor;
    bool _rodando, _terminou;
    CancellationTokenSource? _cancelar;
    string _chave = "";
    readonly string _subPadrao;

    public PaginaAvisos()
    {
        InitializeComponent();
        _subPadrao = Sub.Text;
        MonitorCelular.Atual.Mudou += e => Dispatcher.Invoke(() => { if (!_rodando && !_terminou && Chave(e) != _chave) Montar(); });
        Loaded += (_, _) => { if (!_rodando && !_terminou) Montar(); };
    }

    /// <summary>Abre a tela (já com o servidor escolhido, se vier um). Não interrompe um teste em andamento.</summary>
    public static void Abrir(Servidor? sv = null)
    {
        var p = Provedor.Pagina<PaginaAvisos>();
        if (!p._rodando)
        {
            if (sv != null) p._servidor = sv;
            p._terminou = false;
            p.Montar();
        }
        Ui.Navegar(typeof(PaginaAvisos));
    }

    static string Chave(EstadoCelular e) => $"{e.Situacao}|{e.Atual?.Id}|{e.Info?.TemServidor}|{string.Join(",", e.Aparelhos.Select(a => a.Id + a.Situacao))}";

    // ------------------------------------------------------------------ 1. escolhas

    void Montar()
    {
        var e = MonitorCelular.Atual.Estado;
        _chave = Chave(e);
        _terminou = false;
        Sub.Text = _subPadrao;
        Corpo.Children.Clear();
        if (B.Seletor(e, "Em qual celular receber os avisos") is { } sel) Corpo.Children.Add(sel);

        if (e.Situacao != SituacaoCelular.Pronto)
        {
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.PlugDisconnected24, B.Apagado, "Plugue o seu celular do dia a dia",
                    "Ligue a depuração USB nele (a tela Celular mostra como) e plugue no cabo. É só para configurar: depois os avisos chegam pela internet, sem cabo."),
                B.Botoes(B.Botao("Ir para Celular", SymbolRegular.Phone24, () => Ui.Navegar(typeof(PaginaCelular)), ControlAppearance.Primary)))));
            return;
        }
        if (e.Info!.TemServidor)
        {
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.Server24, B.Amarelo, $"{e.Atual!.Titulo} é um servidor",
                    "Os avisos são para o celular que fica com você. Plugue o seu celular do dia a dia e escolha-o na lista acima."))));
            return;
        }
        if (Servidores.Lista.Count == 0)
        {
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.Server24, B.Apagado, "Nenhum servidor na lista",
                    "Instale um servidor num celular ou adicione um que você já tem (no Início). Depois volte aqui."),
                B.Botoes(B.Botao("Ir para o Início", SymbolRegular.Home24, () => Ui.Navegar(typeof(PaginaInicio)), ControlAppearance.Primary)))));
            return;
        }

        var celular = e.Atual!.Titulo;
        if (_servidor == null || !Servidores.Lista.Contains(_servidor))
            _servidor = Servidores.Lista.FirstOrDefault(s => s.TopicoNtfy != "") ?? Servidores.Lista[0];
        Corpo.Children.Add(B.Cartao(B.Cabecalho(SymbolRegular.PhoneCheckmark20, B.Verde, celular,
            $"{e.Info.Nome} · Android {e.Info.Android} · vai receber os avisos pelo app ntfy")));

        // servidor
        Corpo.Children.Add(B.T("De qual servidor", "Secao"));
        if (Servidores.Lista.Count > 1)
        {
            var op = new StackPanel();
            foreach (var s in Servidores.Lista)
            {
                var r = new RadioButton
                {
                    GroupName = "servidor", IsChecked = s == _servidor, Margin = new Thickness(0, 4, 0, 8),
                    Content = B.Pilha(B.T(s.Nome, "Texto", 14, (Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold),
                        B.T(s.Host + (s.TopicoNtfy != "" ? $" · tópico {s.TopicoNtfy}" : ""), "Rotulo")),
                };
                var este = s;
                r.Checked += (_, _) => _servidor = este;
                op.Children.Add(r);
            }
            Corpo.Children.Add(B.Cartao(op));
        }
        else
            Corpo.Children.Add(B.Cartao(B.Pilha(
                B.T(_servidor.Nome, "Texto", 14, (Brush)FindResource("TextFillColorPrimaryBrush"), FontWeights.SemiBold),
                B.T(_servidor.Host + (_servidor.TopicoNtfy != "" ? $" · tópico {_servidor.TopicoNtfy}" : ""), "Rotulo"))));

        // o que vai acontecer
        Corpo.Children.Add(B.T("O que vai acontecer", "Secao"));
        Corpo.Children.Add(B.Cartao(B.Pilha(
            B.Passos(
                "Descobre o tópico do ntfy do servidor (pelo SSH): é o canal por onde ele manda os avisos.",
                "Se o app ntfy não estiver no celular, abre a página dele na Play Store para você tocar em Instalar.",
                "Abre o tópico no ntfy, que passa a receber os avisos.",
                "Manda um aviso de teste daqui do PC e confere se a notificação chegou no celular."),
            B.T("No seu celular o app só acende a tela e abre a Play Store e o ntfy. Não muda configurações, não remove nem instala outra coisa.", "Rotulo"))));
        Corpo.Children.Add(B.Botoes(B.Botao("Receber os avisos neste celular", SymbolRegular.Alert24, Comecar, ControlAppearance.Primary)));
    }

    /// <summary>Confere de novo o aparelho escolhido (pode ter mudado) e começa.</summary>
    async Task Comecar()
    {
        var e = MonitorCelular.Atual.Estado;
        if (e.Situacao != SituacaoCelular.Pronto || e.Info!.TemServidor || _servidor == null) { Montar(); return; }
        await Rodar(_servidor, e.Info.Serial, e.Atual!.Titulo);
    }

    // ------------------------------------------------------------------ 2. o fluxo

    readonly string[] _nomes = ["Tópico do servidor", "App ntfy no celular", "Inscrever no tópico", "Aviso de teste", "Conferir a notificação"];
    readonly List<(SymbolIcon icone, TextBlock texto, TextBlock detalhe)> _etapas = [];
    TextBlock _agora = new();

    void Etapa(int k, string detalhe = "")
    {
        for (int i = 0; i < _etapas.Count; i++)
        {
            var (ic, t, d) = _etapas[i];
            if (i < k && ic.Symbol != SymbolRegular.CheckmarkCircle24) { ic.Symbol = SymbolRegular.CheckmarkCircle24; ic.Foreground = B.Verde; ic.Filled = true; t.FontWeight = FontWeights.Normal; }
            if (i == k) { ic.Symbol = SymbolRegular.ArrowCircleRight24; ic.Foreground = B.Verde; ic.Filled = true; t.FontWeight = FontWeights.SemiBold; d.Text = detalhe; }
        }
    }

    void Detalhe(int k, string texto) { if (k < _etapas.Count) _etapas[k].detalhe.Text = texto; }
    void Agora(string texto) => _agora.Text = texto;

    void MontarProgresso(Servidor sv, string celular)
    {
        Corpo.Children.Clear(); _etapas.Clear();
        _agora = B.T("Começando…", "Texto", 14);
        Corpo.Children.Add(B.Cartao(B.Pilha(B.T($"{sv.Nome} → {celular}", "Rotulo"), _agora)));
        var lista = new StackPanel();
        foreach (var n in _nomes)
        {
            var g = new Grid { Margin = new Thickness(0, 6, 0, 6) };
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(36) });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(200) });
            g.ColumnDefinitions.Add(new ColumnDefinition());
            var ic = new SymbolIcon(SymbolRegular.Circle24) { FontSize = 20, Foreground = B.Apagado };
            var t = B.T(n, "Texto", 14);
            var d = B.T("", "Rotulo"); d.VerticalAlignment = VerticalAlignment.Center; d.TextWrapping = TextWrapping.Wrap;
            Grid.SetColumn(t, 1); Grid.SetColumn(d, 2);
            g.Children.Add(ic); g.Children.Add(t); g.Children.Add(d);
            lista.Children.Add(g);
            _etapas.Add((ic, t, d));
        }
        Corpo.Children.Add(B.Cartao(lista));
        Corpo.Children.Add(B.Botoes(B.Botao("Cancelar", SymbolRegular.Dismiss24, () => _cancelar?.Cancel())));
    }

    /// <summary>
    /// REGRA DESTE FLUXO: o aparelho aqui é o celular PESSOAL de alguém, não um servidor.
    /// Nele o app só pode: acender a tela (KEYCODE_WAKEUP); conferir se o ntfy está instalado e se a tela está
    /// bloqueada; abrir a página do ntfy na Play Store (quem toca em Instalar é a pessoa); abrir o link ntfy:// do
    /// tópico; voltar para a tela inicial; e ler SÓ as notificações do pacote io.heckel.ntfy (o filtro roda no
    /// próprio celular; as de outros apps não são lidas nem registradas).
    /// Nunca: limpeza de apps, brilho, permissões, configurações, instalar ou remover qualquer outra coisa.
    /// </summary>
    async Task Rodar(Servidor sv, string serial, string celular)
    {
        _rodando = true; _terminou = false;
        _cancelar = new CancellationTokenSource();
        var ct = _cancelar.Token;
        MontarProgresso(sv, celular);
        Rolagem.ScrollToTop();
        int etapa = 0;
        try
        {
            // a) tópico do servidor
            Etapa(etapa = 0); Agora("Procurando o tópico do ntfy do servidor…");
            var (topico, servidorNtfy, motivo) = await Topico(sv, ct);
            if (topico == null) { _rodando = false; PedirTopico(sv, motivo); return; }
            Detalhe(0, topico);

            // b) app ntfy
            Etapa(etapa = 1); Agora("Conferindo se o app ntfy está no celular…");
            if (await Avisos.NtfyInstalado(serial, ct)) Detalhe(1, "já instalado");
            else
            {
                await Avisos.AbrirLoja(serial, ct);
                Agora("No celular, toque em Instalar. (Se a tela estiver bloqueada, desbloqueie: a Play Store já está aberta na página do ntfy.)");
                var fim = DateTime.Now.AddMinutes(5);
                var instalou = false;
                while (DateTime.Now < fim)
                {
                    await Task.Delay(3000, ct);
                    if (await Avisos.NtfyInstalado(serial, ct)) { instalou = true; break; }
                    Detalhe(1, $"esperando a instalação… (até {fim:HH:mm})");
                }
                if (!instalou) throw new InvalidOperationException("O ntfy não foi instalado em 5 minutos. Instale pela Play Store no celular e tente de novo.");
                Detalhe(1, "instalado agora");
                await Task.Delay(3000, ct);   // a Play Store termina de preparar o app
            }

            // c) abrir o tópico no ntfy (com a tela desbloqueada: por trás do bloqueio o ntfy se perde)
            Etapa(etapa = 2);
            await Avisos.AcenderTela(serial, ct);
            if (await Avisos.Bloqueado(serial, ct))
            {
                Agora("Desbloqueie o celular (a tela já acendeu). O app espera.");
                var fim = DateTime.Now.AddMinutes(3);
                while (await Avisos.Bloqueado(serial, ct))
                {
                    if (DateTime.Now > fim) throw new InvalidOperationException("O celular continuou bloqueado. Desbloqueie e tente de novo.");
                    Detalhe(2, "esperando desbloquear…");
                    await Task.Delay(2000, ct);
                }
            }
            Agora("Abrindo o tópico no ntfy…"); Detalhe(2, "");
            await Avisos.AbrirTopico(serial, servidorNtfy, topico, ct);
            await Task.Delay(5000, ct);
            if (await Avisos.PodeNotificar(serial, ct) == false)
            {
                Agora("No celular, toque em Permitir para o ntfy poder mostrar notificações.");
                var fim = DateTime.Now.AddMinutes(2);
                while (await Avisos.PodeNotificar(serial, ct) == false && DateTime.Now < fim)
                {
                    Detalhe(2, "esperando a permissão de notificações…");
                    await Task.Delay(3000, ct);
                }
            }
            Detalhe(2, "inscrito");
            // com a tela do tópico aberta o ntfy não solta notificação: volta para a tela inicial
            await Avisos.IrParaInicio(serial, ct);
            await Task.Delay(2000, ct);

            // d) aviso de teste, direto do PC
            Etapa(etapa = 3); Agora("Mandando um aviso de teste…");
            var antes = await Avisos.NotificacoesDoNtfy(serial, ct);
            using (var limite = CancellationTokenSource.CreateLinkedTokenSource(ct))
            {
                limite.CancelAfter(TimeSpan.FromSeconds(20));
                await Avisos.EnviarTeste(servidorNtfy, topico, sv.Nome, limite.Token);
            }
            Detalhe(3, "enviado");

            // e) conferir se a notificação apareceu
            Etapa(etapa = 4); Agora("Esperando a notificação aparecer no celular…");
            var chegou = false;
            for (int i = 0; i < 20 && !chegou; i++)
            {
                await Task.Delay(3000, ct);
                Detalhe(4, $"conferindo… {(i + 1) * 3} s");
                chegou = (await Avisos.NotificacoesDoNtfy(serial, ct))
                    .Any(n => !antes.ContainsKey(n.Key) && (n.Value.Contains("Teste de aviso") || !n.Value.Contains("android.title")));
            }
            Etapa(etapa = 5);
            Fim(sv, celular, topico, chegou);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { Falhou(etapa, "Cancelado", "Nada mais foi feito no celular.", sv); }
        catch (Exception ex)
        {
            Registro.Erro($"avisos {sv.Nome}", ex);
            Falhou(etapa, "Não terminou", ex.Message, sv);
        }
        finally { _rodando = false; }
    }

    /// <summary>O tópico: o guardado; senão o do servidor (pelo SSH); se o servidor não tiver, cria e grava lá.</summary>
    async Task<(string? topico, string servidorNtfy, string motivo)> Topico(Servidor sv, CancellationToken ct)
    {
        if (sv.TopicoNtfy.Trim() != "") return (sv.TopicoNtfy.Trim(), Avisos.ServidorPadrao, "");
        if (!sv.TemAcessoSsh) return (null, "", "Este servidor ainda não tem o acesso SSH configurado, e é por ele que o app lê o tópico.");
        var l = await Avisos.LerDoServidor(sv, ct);
        if (!l.Conectou) return (null, "", $"Não consegui ler o tópico pelo SSH ({l.Erro}).");
        var t = l.Topico;
        if (t == "")
        {
            Agora("O servidor ainda não tem tópico do ntfy: criando um…");
            try { t = await Avisos.GravarNoServidor(sv, Avisos.NovoTopico(), ct); }
            catch (InvalidOperationException ex) { return (null, "", ex.Message); }
        }
        sv.TopicoNtfy = t; Servidores.Salvar();
        return (t, l.ServidorNtfy, "");
    }

    // ------------------------------------------------------------------ 3. fim

    /// <summary>Sem tópico: configurar o SSH ou colar o tópico copiado do painel.</summary>
    void PedirTopico(Servidor sv, string motivo)
    {
        _terminou = true;
        Corpo.Children.Clear();
        var caixa = new TextBox { PlaceholderText = "ex.: servidor-a1b2c3d4e5f6", Margin = new Thickness(0, 6, 0, 0), Width = 360, HorizontalAlignment = HorizontalAlignment.Left };
        var ou = B.T("— ou —", "Rotulo"); ou.Margin = new Thickness(0, 4, 0, 8);
        Corpo.Children.Add(B.Cartao(B.Pilha(
            B.Cabecalho(SymbolRegular.Key24, B.Amarelo, "Falta o tópico do ntfy", motivo),
            B.Botoes(B.Botao("Configurar acesso SSH", SymbolRegular.Key24, async () =>
            {
                if (await PaginaInicio.EditarAcessoSsh(sv, "O app lê (ou cria) o tópico do ntfy no servidor pelo SSH. Preencha um dos dois jeitos.")) await Comecar();
            }, ControlAppearance.Primary)),
            ou,
            B.T("Cole o tópico copiado do painel do servidor (Sistema → avisos):", "Rotulo"), caixa,
            B.Botoes(
                B.Botao("Usar este tópico", SymbolRegular.Checkmark24, async () =>
                {
                    var t = caixa.Text.Trim();
                    if (!Avisos.TopicoValido().IsMatch(t)) { Ui.Aviso("Tópico inválido", "Use só letras, números, - e _ (6 a 64).", ControlAppearance.Caution); return; }
                    sv.TopicoNtfy = t; Servidores.Salvar();
                    await Comecar();
                }),
                B.Botao("Voltar", SymbolRegular.ArrowLeft24, Montar)))));
    }

    void Fim(Servidor sv, string celular, string topico, bool chegou)
    {
        _terminou = true;
        Sub.Text = chegou ? "Pronto: os avisos do servidor chegam no seu celular." : "O aviso de teste foi enviado, mas não vi a notificação.";
        Corpo.Children.Insert(0, chegou
            ? B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.CheckmarkCircle24, B.Verde, "Chegou ✔",
                    $"Os avisos de {sv.Nome} vão aparecer no {celular} pelo app ntfy (tópico {topico}). Pode desplugar o cabo: eles chegam pela internet."),
                B.Botoes(B.Botao("Ir para o Início", SymbolRegular.Home24, () => Ui.Navegar(typeof(PaginaInicio)), ControlAppearance.Primary),
                         B.Botao("Configurar outro celular", SymbolRegular.Phone24, Montar))),
                (Brush)FindResource("VerdeFundo"))
            : B.Cartao(B.Pilha(
                B.Cabecalho(SymbolRegular.Warning24, B.Amarelo, "Não vi a notificação",
                    $"Abra o ntfy no celular e confira se o tópico {topico} aparece. Se ele estiver lá com o aviso de teste, está tudo certo: às vezes o Android segura a notificação. Se o tópico não estiver, toque em + no ntfy e inscreva-se nele à mão."),
                B.Botoes(B.Botao("Tentar de novo", SymbolRegular.ArrowClockwise24, Comecar, ControlAppearance.Primary),
                         B.Botao("Voltar", SymbolRegular.ArrowLeft24, Montar))),
                (Brush)FindResource("AmareloFundo")));
        RemoverCancelar();
        Rolagem.ScrollToTop();
    }

    void Falhou(int etapa, string titulo, string texto, Servidor sv)
    {
        _terminou = true;
        if (etapa < _etapas.Count) { var (ic, _, _) = _etapas[etapa]; ic.Symbol = SymbolRegular.DismissCircle24; ic.Foreground = B.Vermelho; }
        Corpo.Children.Insert(0, B.Cartao(B.Pilha(
            B.Cabecalho(SymbolRegular.ErrorCircle24, B.Vermelho, titulo, texto),
            B.Botoes(B.Botao("Tentar de novo", SymbolRegular.ArrowClockwise24, Comecar, ControlAppearance.Primary),
                     B.Botao("Voltar", SymbolRegular.ArrowLeft24, Montar))),
            (Brush)FindResource("VermelhoFundo")));
        RemoverCancelar();
        Rolagem.ScrollToTop();
    }

    /// <summary>Tira o botão Cancelar (o último bloco de botões do progresso).</summary>
    void RemoverCancelar()
    {
        if (Corpo.Children.Count > 0 && Corpo.Children[^1] is WrapPanel w && w.Children.Count == 1) Corpo.Children.Remove(w);
    }
}
