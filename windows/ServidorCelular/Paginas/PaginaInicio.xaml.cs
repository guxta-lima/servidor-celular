using System.Windows;
using System.Windows.Controls;
using ServidorCelular.Servicos;
using Wpf.Ui.Controls;
using TextBox = Wpf.Ui.Controls.TextBox;

namespace ServidorCelular.Paginas;

public partial class PaginaInicio : Page
{
    public PaginaInicio()
    {
        InitializeComponent();
        Lista.ItemsSource = Servidores.Lista;
        Servidores.Lista.CollectionChanged += (_, _) => Atualizar();
        Atualizar();
        ComoFunciona.Children.Add(B.Medida(SymbolRegular.UsbStick24, "1 · PLUGUE", "Android no cabo", "o app reconhece o celular, confere espaço e bateria"));
        ComoFunciona.Children.Add(B.Medida(SymbolRegular.Rocket24, "2 · INSTALE", "Assistente", "limpa, instala o Termux e o servidor sozinho (20–40 min)"));
        ComoFunciona.Children.Add(B.Medida(SymbolRegular.Globe24, "3 · PUBLIQUE", "Painel", "seus sites no ar, com acesso de qualquer lugar"));
        Atualizacao.Mudou += () => Dispatcher.Invoke(MostrarVersao);
        // fechou o aviso no X: some o painel inteiro (volta na próxima consulta)
        System.ComponentModel.DependencyPropertyDescriptor.FromProperty(InfoBar.IsOpenProperty, typeof(InfoBar))
            .AddValueChanged(AvisoVersao, (_, _) => PainelVersao.Visibility = AvisoVersao.IsOpen ? Visibility.Visible : Visibility.Collapsed);
        MostrarVersao();
    }

    // ---------- versão nova do app ----------

    /// <summary>Se a pessoa fechar o aviso, ele volta na próxima consulta (a cada 6 h).</summary>
    void MostrarVersao()
    {
        var n = Atualizacao.Disponivel;
        if (n == null || Atualizacao.Baixando) { if (n == null) AvisoVersao.IsOpen = false; return; }
        AvisoVersao.Title = $"Versão {n.Texto} disponível";
        AvisoVersao.Message = $"Você está na {Atualizacao.AtualTexto}. A atualização baixa o instalador" +
            (n.Tamanho > 0 ? $" ({Formatar.Bytes(n.Tamanho)})" : "") + " e reabre o app sozinha.";
        AvisoVersao.IsOpen = true;
    }

    async void Atualizar_Click(object s, RoutedEventArgs e)
    {
        BotaoAtualizar.IsEnabled = false; Baixando.Visibility = Visibility.Visible; BarraDownload.Value = 0;
        TextoDownload.Text = "Baixando o instalador…";
        var total = Atualizacao.Disponivel?.Tamanho ?? 0;
        var prog = new Progress<double>(p =>
        {
            BarraDownload.Value = p;
            TextoDownload.Text = p >= 1 ? "Instalando… o app fecha e abre de novo em instantes."
                : total > 0 ? $"Baixando o instalador… {Formatar.Bytes(total * p)} de {Formatar.Bytes(total)}" : $"Baixando o instalador… {p:P0}";
        });
        try { await Atualizacao.Instalar(prog); }
        catch (Exception ex)
        {
            Registro.Erro("atualização: baixar", ex);
            TextoDownload.Text = "Não deu para baixar agora. Tente de novo em instantes ou baixe pela página da versão.";
        }
        finally { BotaoAtualizar.IsEnabled = true; }
    }

    void VerMudancas_Click(object s, RoutedEventArgs e)
    {
        if (Atualizacao.Disponivel is { } n) Processo.AbrirUrl(n.Pagina);
    }

    // ---------- backup para o PC ----------

    async void CopiarBackup_Click(object s, RoutedEventArgs e)
    {
        var sv = (Servidor)((FrameworkElement)s).Tag;
        var r = await Backups.Copiar(sv);
        if (sv.BackupErro == "") Ui.Aviso("Backup", r, r.StartsWith("backup copiado") ? ControlAppearance.Success : ControlAppearance.Info);
    }

    async void AcessoSsh_Click(object s, RoutedEventArgs e)
    {
        var sv = (Servidor)((FrameworkElement)s).Tag;
        if (!await EditarAcessoSsh(sv)) return;
        Ui.Aviso("Acesso salvo", "Copiando o último backup…", ControlAppearance.Info);
        var r = await Backups.Copiar(sv);
        if (sv.BackupErro == "") Ui.Aviso("Backup", r, r.StartsWith("backup copiado") ? ControlAppearance.Success : ControlAppearance.Info);
    }

    /// <summary>
    /// Diálogo do acesso SSH de um servidor (apelido do .ssh\config, ou IP + usuário). Salva na lista.
    /// Devolve true se ficou com acesso configurado. Usado aqui (backup) e na tela de avisos (tópico do ntfy).
    /// </summary>
    public static async Task<bool> EditarAcessoSsh(Servidor sv, string explicacao = "O app copia o último backup do servidor para este PC pelo SSH. Preencha um dos dois jeitos.")
    {
        var apelido = new TextBox { Text = sv.ApelidoSsh, PlaceholderText = "ex.: a5", Margin = new Thickness(0, 6, 0, 4) };
        var ip = new TextBox { Text = sv.IpLocal, PlaceholderText = "IP do celular, ex.: 192.168.0.50", Margin = new Thickness(0, 6, 0, 12) };
        var us = new TextBox { Text = sv.UsuarioSsh, PlaceholderText = "usuário do Termux, ex.: u0_a123", Margin = new Thickness(0, 6, 0, 0) };
        var ou = B.T("— ou —", "Rotulo"); ou.Margin = new Thickness(0, 12, 0, 8); ou.HorizontalAlignment = HorizontalAlignment.Center;
        var p = B.Pilha(
            B.T(explicacao, "Texto"),
            Espaco(),
            B.T("Apelido do SSH (se você já tem um no arquivo .ssh\\config)", "Rotulo"), apelido,
            ou,
            B.T("IP do celular na rede de casa", "Rotulo"), ip,
            B.T("Usuário (aparece no fim da instalação)", "Rotulo"), us,
            Espaco(),
            B.T("Pelo IP, o app usa a porta 8022 e a chave id_ed25519_celular, se ela existir na pasta .ssh.", "Rotulo"));
        p.Width = 440;
        if (!await Ui.Dialogo($"Acesso SSH · {sv.Nome}", p, "Salvar")) return false;
        sv.ApelidoSsh = apelido.Text.Trim(); sv.IpLocal = ip.Text.Trim(); sv.UsuarioSsh = us.Text.Trim();
        Servidores.Salvar(); sv.MudouAcesso();
        if (!sv.TemAcessoSsh) { Ui.Aviso("Faltou o acesso", "Preencha o apelido, ou o IP e o usuário.", ControlAppearance.Caution); return false; }
        return true;
    }

    static FrameworkElement Espaco() => new Border { Height = 10 };

    void Atualizar() => Vazio.Visibility = Servidores.Lista.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

    void Instalar_Click(object s, RoutedEventArgs e) => Ui.Navegar(MonitorCelular.Atual.Estado.Situacao == SituacaoCelular.Pronto ? typeof(PaginaInstalar) : typeof(PaginaCelular));

    async void Adicionar_Click(object s, RoutedEventArgs e)
    {
        var nome = new TextBox { PlaceholderText = "ex.: Celular da sala", Margin = new Thickness(0, 6, 0, 12) };
        var url = new TextBox { PlaceholderText = "ex.: painel.meudominio.com.br ou 192.168.0.50:8090", Margin = new Thickness(0, 6, 0, 0) };
        var p = B.Pilha(B.T("Nome", "Rotulo"), nome, B.T("Endereço do painel", "Rotulo"), url);
        p.Width = 420;
        if (!await Ui.Dialogo("Adicionar servidor", p, "Adicionar")) return;
        if (string.IsNullOrWhiteSpace(url.Text)) { Ui.Aviso("Faltou o endereço", "", ControlAppearance.Caution); return; }
        var sv = Servidores.Adicionar(nome.Text, url.Text);
        Ui.Aviso("Servidor adicionado", sv.Url);
    }

    async void Conferir_Click(object s, RoutedEventArgs e) { await Servidores.ConferirTodos(); Ui.Aviso("Conferido", $"{Servidores.Lista.Count(x => x.Online == true)} de {Servidores.Lista.Count} no ar."); }

    void AbrirPainel_Click(object s, RoutedEventArgs e) => Provedor.Pagina<PaginaPainel>().Abrir((Servidor)((FrameworkElement)s).Tag);

    void Navegador_Click(object s, RoutedEventArgs e) => Processo.AbrirUrl(((Servidor)((FrameworkElement)s).Tag).Url);

    async void Remover_Click(object s, RoutedEventArgs e)
    {
        var sv = (Servidor)((FrameworkElement)s).Tag;
        if (await Ui.Confirmar("Tirar da lista?", $"\"{sv.Nome}\" sai só da lista deste app. O servidor no celular continua funcionando.", "Tirar da lista"))
            Servidores.Remover(sv);
    }
}
