using System.Text.Json.Serialization;
using NeoAstra;
using NeoAstra.Desktop;
using NeoAstra.Desktop.Opener;
using NeoAstra.Rpc;
using VisualThinker.Core;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc;
using VisualThinker.Desktop.Rpc.Dtos;

[assembly: NeoRpcJsonContext(typeof(VisualThinker.Desktop.AppJsonContext))]

namespace VisualThinker.Desktop;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        // The object graph is built once, here, before the application starts.
        var services = AppComposition.Create(args);
        return NeoApp.Run(args, app =>
        {
            app.Title = ProductInfo.Name;
            // The app has its own shortcuts (zoom, find-like keys, reload...), so the engine's built-in ones, its
            // context menu, page zoom and history navigation are switched off. Editing keys (copy, paste, undo in
            // text fields) are never affected.
            app.BrowserFeatures = new NeoBrowserFeatures
            {
                AcceleratorKeys = false,
                ContextMenus = false,
                ZoomControls = false,
                StatusBar = false,
                HistoryNavigation = false,
            };

            app.ConfigureMainWindow((_, window) => services.Shell.AttachMainWindow(window));

            // Desktop services: dialogs and the opener only. They are NOT exposed to the page generically (no
            // AddNeoAstraDesktopHandlers); the page reaches them only through the narrow RPC methods below.
            app.UsePlugins((application, plugins) =>
            {
                var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                var desktop = NeoDesktopServices.CreateSystem(
                    "com.visualthinker.app",
                    ProductInfo.Name,
                    typeof(Program).Assembly.GetName().Version?.ToString() ?? "0.1.0",
                    services.Paths.Root,
                    NeoAstra.Desktop.Opener.NeoUrlScope.AnyWebAddress, // only used by app.openLink, which allows http and https only
                    [profile],
                    [profile],
                    [NeoOpenFileIntent.Image],
                    application.Dispatcher);
                services.Shell.Attach(desktop, application.Dispatcher);
            });

            app.UseRpc(rpc =>
            {
                rpc.AddBoardService(
                    _ => new BoardService(services.Boards, services.Recent, services.Shell, services.Paths, services.Startup, services.Log),
                    NeoRpcServiceLifetime.PerView);
                rpc.AddSettingsService(new SettingsService(services.Settings));
                rpc.AddExporterService(new ExporterService(services.Renderer, services.Shell, services.Log));
                rpc.AddAppService(new AppService(services.Log, services.Shell));
            });
        });
    }
}

[JsonSerializable(typeof(GetStartupBoardRequest))]
[JsonSerializable(typeof(BoardResponse))]
[JsonSerializable(typeof(OpenBoardRequest))]
[JsonSerializable(typeof(SaveBoardRequest))]
[JsonSerializable(typeof(SaveBoardAsRequest))]
[JsonSerializable(typeof(SaveResponse))]
[JsonSerializable(typeof(AutosaveRequest))]
[JsonSerializable(typeof(AutosaveResponse))]
[JsonSerializable(typeof(ListRecentRequest))]
[JsonSerializable(typeof(ListRecentResponse))]
[JsonSerializable(typeof(ReportStateRequest))]
[JsonSerializable(typeof(ReportStateResponse))]
[JsonSerializable(typeof(GetSettingsRequest))]
[JsonSerializable(typeof(SetSettingsRequest))]
[JsonSerializable(typeof(SettingsResponse))]
[JsonSerializable(typeof(LogRequest))]
[JsonSerializable(typeof(LogResponse))]
[JsonSerializable(typeof(OpenLinkRequest))]
[JsonSerializable(typeof(OpenLinkResponse))]
[JsonSerializable(typeof(ExportPngRequest))]
[JsonSerializable(typeof(ExportResponse))]
[JsonSerializable(typeof(CopyPngRequest))]
[JsonSerializable(typeof(CopyPngResponse))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
internal sealed partial class AppJsonContext : JsonSerializerContext;
