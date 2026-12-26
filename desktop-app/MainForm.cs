using System.Diagnostics;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace RaufHardwareStore;

public sealed class MainForm : Form
{
    private readonly AppConfig _config;
    private readonly string _initialUrl;
    private readonly bool _isPrimaryWindow;

    private readonly WebView2 _webView;
    private readonly Panel _splashPanel;
    private readonly Label _splashStatusLabel;
    private readonly Panel _errorPanel;
    private readonly Label _errorDetailLabel;

    private bool _isFullscreen;
    private FormWindowState _preFullscreenState = FormWindowState.Maximized;
    private FormBorderStyle _preFullscreenBorder = FormBorderStyle.Sizable;

    private static readonly Color BrandNavy = Color.FromArgb(15, 23, 42);
    private static readonly Color BrandPink = Color.FromArgb(236, 72, 153);
    private static readonly Color BrandPinkDark = Color.FromArgb(219, 39, 119);

    public MainForm(AppConfig config, string initialUrl, bool isPrimaryWindow = true)
    {
        _config = config;
        _initialUrl = initialUrl;
        _isPrimaryWindow = isPrimaryWindow;

        Text = _config.AppTitle;
        MinimumSize = new Size(1024, 680);
        Size = new Size(1366, 820);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = BrandNavy;
        KeyPreview = true;

        var embeddedIcon = LoadEmbeddedIcon();
        if (embeddedIcon is not null)
        {
            Icon = embeddedIcon;
        }

        if (_config.StartMaximized)
        {
            WindowState = FormWindowState.Maximized;
        }

        // Main WebView2 surface
        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = Color.White,
            Visible = false
        };
        Controls.Add(_webView);

        // Splash screen with recolored Pink Logo
        _splashPanel = new Panel
        {
            Dock = DockStyle.Fill,
            BackColor = BrandNavy
        };

        var splashCenter = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 5,
            BackColor = BrandNavy
        };
        splashCenter.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
        splashCenter.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        splashCenter.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        splashCenter.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        splashCenter.RowStyles.Add(new RowStyle(SizeType.Percent, 50));

        var logoBox = new PictureBox
        {
            Size = new Size(140, 140),
            SizeMode = PictureBoxSizeMode.Zoom,
            Anchor = AnchorStyles.None,
            BackColor = Color.Transparent,
            Margin = new Padding(0, 0, 0, 16),
            Image = LoadEmbeddedLogoImage()
        };

        var titleLabel = new Label
        {
            Text = "RAUF HARDWARE STORE",
            Font = new Font("Segoe UI", 20f, FontStyle.Bold),
            ForeColor = Color.White,
            AutoSize = true,
            Anchor = AnchorStyles.None,
            Margin = new Padding(0, 0, 0, 6)
        };

        _splashStatusLabel = new Label
        {
            Text = "Starting Enterprise ERP...",
            Font = new Font("Segoe UI", 10.5f, FontStyle.Regular),
            ForeColor = BrandPink,
            AutoSize = true,
            Anchor = AnchorStyles.None,
            Margin = new Padding(0, 4, 0, 0)
        };

        splashCenter.Controls.Add(logoBox, 0, 1);
        splashCenter.Controls.Add(titleLabel, 0, 2);
        splashCenter.Controls.Add(_splashStatusLabel, 0, 3);
        _splashPanel.Controls.Add(splashCenter);
        Controls.Add(_splashPanel);

        // Error / Offline fallback panel
        _errorPanel = new Panel
        {
            Dock = DockStyle.Fill,
            BackColor = BrandNavy,
            Visible = false
        };

        var errLayout = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoSize = true,
            BackColor = BrandNavy
        };

        var errHeading = new Label
        {
            Text = "Unable to Connect to ERP Server",
            Font = new Font("Segoe UI", 16f, FontStyle.Bold),
            ForeColor = Color.White,
            AutoSize = true,
            Margin = new Padding(0, 0, 0, 8)
        };

        _errorDetailLabel = new Label
        {
            Text = "",
            Font = new Font("Segoe UI", 10f, FontStyle.Regular),
            ForeColor = Color.FromArgb(203, 213, 225),
            AutoSize = true,
            MaximumSize = new Size(560, 0),
            Margin = new Padding(0, 0, 0, 18)
        };

        var btnRow = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.LeftToRight,
            AutoSize = true,
            BackColor = BrandNavy
        };

        var retryBtn = new Button
        {
            Text = "Retry Connection",
            BackColor = BrandPink,
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            Size = new Size(165, 40),
            Cursor = Cursors.Hand,
            Margin = new Padding(0, 0, 12, 0)
        };
        retryBtn.FlatAppearance.BorderSize = 0;
        retryBtn.FlatAppearance.MouseOverBackColor = BrandPinkDark;
        retryBtn.Click += (_, _) => ReloadCurrentUrl();

        var urlBtn = new Button
        {
            Text = "Change Server URL",
            BackColor = Color.FromArgb(30, 41, 59),
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            Size = new Size(175, 40),
            Cursor = Cursors.Hand
        };
        urlBtn.FlatAppearance.BorderColor = Color.FromArgb(71, 85, 105);
        urlBtn.Click += (_, _) => PromptServerUrlChange();

        btnRow.Controls.Add(retryBtn);
        btnRow.Controls.Add(urlBtn);

        errLayout.Controls.Add(errHeading);
        errLayout.Controls.Add(_errorDetailLabel);
        errLayout.Controls.Add(btnRow);
        _errorPanel.Controls.Add(errLayout);
        _errorPanel.Resize += (_, _) =>
        {
            errLayout.Location = new Point(
                Math.Max(24, (_errorPanel.ClientSize.Width - errLayout.Width) / 2),
                Math.Max(24, (_errorPanel.ClientSize.Height - errLayout.Height) / 2)
            );
        };
        Controls.Add(_errorPanel);

        _splashPanel.BringToFront();

        Load += async (_, _) => await InitializeWebViewAsync();
        KeyDown += OnFormKeyDown;
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            _splashStatusLabel.Text = "Initializing browser engine...";
            var userDataFolder = Path.Combine(AppConfig.UserDataDir, "WebView2");
            Directory.CreateDirectory(userDataFolder);

            var env = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.IsZoomControlEnabled = true;
            core.Settings.IsBuiltInErrorPageEnabled = false;

            core.DocumentTitleChanged += (_, _) =>
            {
                if (!string.IsNullOrWhiteSpace(core.DocumentTitle))
                {
                    Text = $"{core.DocumentTitle} — Rauf Hardware Store";
                }
            };

            core.NavigationStarting += (_, args) =>
            {
                if (IsExternalProtocol(args.Uri))
                {
                    args.Cancel = true;
                    OpenExternally(args.Uri);
                }
            };

            core.NewWindowRequested += (_, args) =>
            {
                if (string.IsNullOrWhiteSpace(args.Uri)) return;

                if (IsExternalProtocol(args.Uri))
                {
                    args.Handled = true;
                    OpenExternally(args.Uri);
                    return;
                }

                // Open internal ERP links (e.g. Customers Page / Products Page / Receipt Print) in a child desktop window
                if (IsSameOrigin(args.Uri, _config.AppUrl))
                {
                    args.Handled = true;
                    var child = new MainForm(_config, args.Uri, isPrimaryWindow: false)
                    {
                        WindowState = FormWindowState.Normal,
                        Size = new Size(1240, 780)
                    };
                    child.Show();
                }
                else
                {
                    args.Handled = true;
                    OpenExternally(args.Uri);
                }
            };

            core.NavigationCompleted += (_, args) =>
            {
                if (args.IsSuccess)
                {
                    _errorPanel.Visible = false;
                    _splashPanel.Visible = false;
                    _webView.Visible = true;
                }
                else if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                {
                    ShowConnectionError(
                        $"Could not load {_config.AppUrl}\nError: {args.WebErrorStatus}\n\nCheck your internet connection or press Ctrl+Shift+U to configure the server URL."
                    );
                }
            };

            _splashStatusLabel.Text = $"Connecting to {_initialUrl}...";
            core.Navigate(_initialUrl);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            ShowConnectionError(
                "Microsoft Edge WebView2 Runtime is not installed on this Windows PC.\nPlease install Microsoft Edge WebView2 Runtime (Evergreen) and reopen Rauf Hardware Store."
            );
        }
        catch (Exception ex)
        {
            ShowConnectionError($"Unexpected startup error:\n{ex.Message}");
        }
    }

    private void ReloadCurrentUrl()
    {
        _errorPanel.Visible = false;
        _splashPanel.Visible = true;
        _splashPanel.BringToFront();
        _splashStatusLabel.Text = $"Reconnecting to {_config.AppUrl}...";

        if (_webView.CoreWebView2 is not null)
        {
            _webView.CoreWebView2.Navigate(_config.AppUrl);
        }
        else
        {
            _ = InitializeWebViewAsync();
        }
    }

    private void ShowConnectionError(string message)
    {
        _webView.Visible = false;
        _splashPanel.Visible = false;
        _errorDetailLabel.Text = message;
        _errorPanel.Visible = true;
        _errorPanel.BringToFront();
        _errorPanel.PerformLayout();
    }

    private void OnFormKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.KeyCode == Keys.F11)
        {
            e.SuppressKeyPress = true;
            ToggleFullscreen();
        }
        else if (e.KeyCode == Keys.F5)
        {
            e.SuppressKeyPress = true;
            _webView.CoreWebView2?.Reload();
        }
        else if (e.Control && e.Shift && e.KeyCode == Keys.U)
        {
            e.SuppressKeyPress = true;
            PromptServerUrlChange();
        }
    }

    private void ToggleFullscreen()
    {
        if (!_isFullscreen)
        {
            _preFullscreenState = WindowState;
            _preFullscreenBorder = FormBorderStyle;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Normal;
            WindowState = FormWindowState.Maximized;
            _isFullscreen = true;
        }
        else
        {
            FormBorderStyle = _preFullscreenBorder;
            WindowState = _preFullscreenState;
            _isFullscreen = false;
        }
    }

    private void PromptServerUrlChange()
    {
        using var dialog = new Form
        {
            Text = "Configure ERP Server URL",
            Size = new Size(480, 190),
            FormBorderStyle = FormBorderStyle.FixedDialog,
            StartPosition = FormStartPosition.CenterParent,
            MaximizeBox = false,
            MinimizeBox = false,
            BackColor = Color.White,
            Icon = Icon
        };

        var label = new Label
        {
            Text = "ERP Server URL (e.g. https://raufhardwarestore.vercel.app or http://localhost:3000):",
            Location = new Point(16, 16),
            Size = new Size(430, 34),
            Font = new Font("Segoe UI", 9f, FontStyle.Bold)
        };

        var input = new TextBox
        {
            Text = _config.AppUrl,
            Location = new Point(16, 56),
            Size = new Size(430, 28),
            Font = new Font("Segoe UI", 10f)
        };

        var saveBtn = new Button
        {
            Text = "Save & Connect",
            DialogResult = DialogResult.OK,
            BackColor = BrandPink,
            ForeColor = Color.White,
            FlatStyle = FlatStyle.Flat,
            Location = new Point(316, 102),
            Size = new Size(130, 34),
            Font = new Font("Segoe UI", 9.5f, FontStyle.Bold)
        };
        saveBtn.FlatAppearance.BorderSize = 0;

        var cancelBtn = new Button
        {
            Text = "Cancel",
            DialogResult = DialogResult.Cancel,
            Location = new Point(220, 102),
            Size = new Size(86, 34),
            Font = new Font("Segoe UI", 9.5f)
        };

        dialog.Controls.AddRange(new Control[] { label, input, saveBtn, cancelBtn });
        dialog.AcceptButton = saveBtn;
        dialog.CancelButton = cancelBtn;

        if (dialog.ShowDialog(this) == DialogResult.OK && Uri.TryCreate(input.Text.Trim(), UriKind.Absolute, out var parsedUri))
        {
            _config.AppUrl = parsedUri.ToString().TrimEnd('/');
            _config.SaveUserOverride();
            ReloadCurrentUrl();
        }
    }

    private static bool IsExternalProtocol(string? uri)
    {
        if (string.IsNullOrWhiteSpace(uri)) return false;
        return uri.StartsWith("whatsapp:", StringComparison.OrdinalIgnoreCase)
            || uri.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase)
            || uri.StartsWith("tel:", StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsSameOrigin(string targetUrl, string baseUrl)
    {
        if (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var t)) return false;
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var b)) return false;
        return string.Equals(t.Host, b.Host, StringComparison.OrdinalIgnoreCase) && t.Port == b.Port;
    }

    private static void OpenExternally(string uri)
    {
        try
        {
            Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
        }
        catch
        {
            // Ignore shell open failure
        }
    }

    private static Icon? LoadEmbeddedIcon()
    {
        try
        {
            var asm = Assembly.GetExecutingAssembly();
            using var stream = asm.GetManifestResourceStream("RaufHardwareStore.Assets.app.ico");
            if (stream is not null)
            {
                return new Icon(stream);
            }
        }
        catch { }

        try
        {
            var exePath = Environment.ProcessPath;
            if (!string.IsNullOrWhiteSpace(exePath))
            {
                return Icon.ExtractAssociatedIcon(exePath);
            }
        }
        catch { }

        return null;
    }

    private static Image? LoadEmbeddedLogoImage()
    {
        try
        {
            var asm = Assembly.GetExecutingAssembly();
            using var stream = asm.GetManifestResourceStream("RaufHardwareStore.Assets.rauf-logo-pink.png");
            if (stream is not null)
            {
                return Image.FromStream(stream);
            }
        }
        catch { }
        return null;
    }
}
