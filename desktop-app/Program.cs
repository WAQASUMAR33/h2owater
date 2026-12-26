namespace RaufHardwareStore;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();

        var config = AppConfig.Load(args);
        Application.Run(new MainForm(config, config.AppUrl, isPrimaryWindow: true));
    }
}
