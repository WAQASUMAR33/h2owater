using System.Text.Json;

namespace RaufHardwareStore;

public sealed class AppConfig
{
    public string AppUrl { get; set; } = "https://raufhardwarestore.vercel.app";
    public string AppTitle { get; set; } = "Rauf Hardware Store - Enterprise ERP";
    public bool StartMaximized { get; set; } = true;

    public static string UserDataDir =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RaufHardwareStore");

    public static string UserConfigPath => Path.Combine(UserDataDir, "config.json");

    public static AppConfig Load(string[] args)
    {
        var config = new AppConfig();

        // 1. Load appsettings.json next to executable if present
        TryMergeFromFile(config, Path.Combine(AppContext.BaseDirectory, "appsettings.json"));

        // 2. Override with user-saved config in %LOCALAPPDATA%\RaufHardwareStore\config.json
        TryMergeFromFile(config, UserConfigPath);

        // 3. Optional CLI override: --url https://...
        for (var i = 0; i < args.Length - 1; i++)
        {
            if (args[i].Equals("--url", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(args[i + 1]))
            {
                config.AppUrl = args[i + 1].Trim();
            }
        }

        if (string.IsNullOrWhiteSpace(config.AppUrl))
        {
            config.AppUrl = "https://raufhardwarestore.vercel.app";
        }

        return config;
    }

    public void SaveUserOverride()
    {
        Directory.CreateDirectory(UserDataDir);
        var json = JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(UserConfigPath, json);
    }

    private static void TryMergeFromFile(AppConfig target, string path)
    {
        try
        {
            if (!File.Exists(path)) return;
            var json = File.ReadAllText(path);
            var parsed = JsonSerializer.Deserialize<AppConfig>(json, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });
            if (parsed is null) return;
            if (!string.IsNullOrWhiteSpace(parsed.AppUrl)) target.AppUrl = parsed.AppUrl.Trim();
            if (!string.IsNullOrWhiteSpace(parsed.AppTitle)) target.AppTitle = parsed.AppTitle.Trim();
            target.StartMaximized = parsed.StartMaximized;
        }
        catch
        {
            // Ignore malformed optional config file
        }
    }
}
