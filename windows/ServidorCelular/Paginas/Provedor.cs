using Wpf.Ui.Abstractions;

namespace ServidorCelular.Paginas;

/// <summary>Cada página é criada uma vez e reaproveitada: a instalação em andamento não some ao trocar de tela.</summary>
public class Provedor : INavigationViewPageProvider
{
    static readonly Dictionary<Type, object> Paginas = [];

    public object? GetPage(Type tipo)
    {
        if (!Paginas.TryGetValue(tipo, out var p)) Paginas[tipo] = p = Activator.CreateInstance(tipo)!;
        return p;
    }

    public static T Pagina<T>() where T : class => (T)new Provedor().GetPage(typeof(T))!;
}
