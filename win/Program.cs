using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace ZxAyPlayer;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm(args.Length > 0 ? args[0] : null));
    }
}

sealed class MainForm : Form
{
    readonly WebView2 web = new() { Dock = DockStyle.Fill };
    readonly string? openPath;

    public MainForm(string? path)
    {
        openPath = path;
        Text = "ZX AY Player";
        FormBorderStyle = FormBorderStyle.FixedSingle; // fixed size: no resizing, no maximize
        MaximizeBox = false;
        ClientSize = new Size(570, 632); // 560px card + 5px margin on every side
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(0x14, 0x16, 0x1a);
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        Load += async (_, _) => await InitAsync();
    }

    [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int dark = 1; // dark title bar to match the page
        DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
    }

    async Task InitAsync()
    {
        try
        {
            var dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ZxAyPlayer");
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.NavigationCompleted += async (_, _) => await OpenArgAsync();
            using var s = typeof(MainForm).Assembly.GetManifestResourceStream("pt2player.html")!;
            using var r = new StreamReader(s);
            core.NavigateToString(await r.ReadToEndAsync());
        }
        catch (Exception ex)
        {
            MessageBox.Show("Не удалось запустить встроенный браузер (WebView2 Runtime).\n\n" + ex.Message, "ZX AY Player",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    bool opened;
    async Task OpenArgAsync()
    {
        if (opened || openPath is null || !File.Exists(openPath)) return;
        opened = true;
        var b64 = Convert.ToBase64String(await File.ReadAllBytesAsync(openPath));
        var name = Path.GetFileName(openPath).Replace("\\", "\\\\").Replace("'", "\'");
        await web.CoreWebView2.ExecuteScriptAsync(
            $"ptLoad(new File([Uint8Array.from(atob('{b64}'), c => c.charCodeAt(0))], '{name}'))");
    }
}
