using System.Text.Json.Serialization;
using NeoAstra;
using NeoAstra.Desktop;
using NeoAstra.Desktop.Opener;
using NeoAstra.Rpc;
using VisualThinker.Core;
using VisualThinker.Core.Agent;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc;
using VisualThinker.Desktop.Rpc.Dtos;

[assembly: NeoRpcJsonContext(typeof(VisualThinker.Desktop.AppJsonContext))]

namespace VisualThinker.Desktop;

internal static class OfflineBrowser
{
    /// <summary>Chromium switches that turn off the browser engine's own background network use.</summary>
    internal const string Switches =
        "--disable-background-networking --disable-component-update --disable-domain-reliability --disable-sync " +
        "--no-pings --disable-breakpad --metrics-recording-only --no-first-run --disable-client-side-phishing-detection " +
        "--disable-features=msSmartScreenProtection,OptimizationHints,MediaRouter,msEdgeShoppingUI,msWebOOUI,msEdgeTelemetry";

    private const string Variable = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";

    /// <summary>Adds the switches to whatever the environment already holds (for example a debugging port).</summary>
    internal static void Apply()
    {
        var existing = Environment.GetEnvironmentVariable(Variable);
        Environment.SetEnvironmentVariable(Variable, string.IsNullOrWhiteSpace(existing) ? Switches : existing + " " + Switches);
    }
}

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        // The app must not touch the network (spec: offline). WebView2 itself makes background requests (component
        // updates, telemetry, URL reputation, sync) unless told not to; this is read when the first view is created.
        OfflineBrowser.Apply();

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

            app.ConfigureMainWindow((application, window) =>
            {
                services.Shell.AttachMainWindow(window);
                window.CloseRequested += services.Close.OnCloseRequestedAsync;
                services.Launch.AttachMainWindow(window);
                services.Launch.Start(application, args);
            });

            // Desktop services: dialogs and the opener only. They are NOT exposed to the page generically (no
            // AddNeoAstraDesktopHandlers); the page reaches them only through the narrow RPC methods below.
            app.UsePlugins((application, plugins) =>
            {
                var desktop = NeoDesktopServices.CreateSystem(
                    "com.visualthinker.app",
                    ProductInfo.Name,
                    typeof(Program).Assembly.GetName().Version?.ToString() ?? "0.1.0",
                    services.Paths.Root,
                    NeoAstra.Desktop.Opener.NeoUrlScope.AnyWebAddress, // only used by app.openLink, which allows http and https only
                    [.. NeoDesktopShell.FileRoots()],
                    [.. NeoDesktopShell.FileRoots()],
                    [NeoOpenFileIntent.Image],
                    application.Dispatcher);
                services.Shell.Attach(desktop, application.Dispatcher);
            });

            // Agents (MCP) reach the open board through a per-user named pipe; see docs/MCP.md.
            var agentPipe = new AgentPipeServer(services.Agent, services.Log);
            agentPipe.Start();

            app.UseRpc(rpc =>
            {
                rpc.AddBoardService(
                    _ => new BoardService(services.Boards, services.Recent, services.Shell, services.Recovery, services.WindowState, services.Close, services.Startup, services.Log, services.Images),
                    NeoRpcServiceLifetime.PerView);
                var flushRequested = rpc.AddBoardEventsFlushRequestedEvent();
                services.Close.UsePublisher((boardId, action) => flushRequested.PublishAsync(new FlushRequestedEvent(boardId, action)).AsTask());
                var openRequested = rpc.AddBoardEventsOpenRequestedEvent();
                services.Launch.UsePublisher(path => openRequested.PublishAsync(new OpenRequestedEvent(path)).AsTask());
                rpc.AddSettingsService(new SettingsService(services.Settings, services.Agent));
                rpc.AddExporterService(new ExporterService(services.Renderer, services.Shell, services.Log));
                rpc.AddShareService(services.Share);
                rpc.AddAppService(new AppService(services.Log, services.Shell));
                rpc.AddAgentService(new AgentService(services.Agent));
                var commandRequested = rpc.AddAgentEventsCommandRequestedEvent();
                services.Agent.UsePublisher(command => commandRequested.PublishAsync(command).AsTask());
#if DEBUG
                rpc.AddDebugService(new DebugService());
#endif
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
[JsonSerializable(typeof(ListRecoveredRequest))]
[JsonSerializable(typeof(ListRecoveredResponse))]
[JsonSerializable(typeof(RestoreRecoveredRequest))]
[JsonSerializable(typeof(DiscardRecoveredRequest))]
[JsonSerializable(typeof(DiscardRecoveredResponse))]
[JsonSerializable(typeof(FlushRequestedEvent))]
[JsonSerializable(typeof(OpenRequestedEvent))]
[JsonSerializable(typeof(FlushedRequest))]
[JsonSerializable(typeof(FlushedResponse))]
#if DEBUG
[JsonSerializable(typeof(GetDebugEditsRequest))]
[JsonSerializable(typeof(GetDebugEditsResponse))]
#endif
[JsonSerializable(typeof(ReportStateRequest))]
[JsonSerializable(typeof(ReportStateResponse))]
[JsonSerializable(typeof(ImportImageRequest))]
[JsonSerializable(typeof(ImportImageResponse))]
[JsonSerializable(typeof(GetSettingsRequest))]
[JsonSerializable(typeof(SetSettingsRequest))]
[JsonSerializable(typeof(SettingsResponse))]
[JsonSerializable(typeof(LogRequest))]
[JsonSerializable(typeof(LogResponse))]
[JsonSerializable(typeof(OpenLinkRequest))]
[JsonSerializable(typeof(OpenLinkResponse))]
[JsonSerializable(typeof(ExitRequest))]
[JsonSerializable(typeof(ExitResponse))]
[JsonSerializable(typeof(AgentReadyRequest))]
[JsonSerializable(typeof(AgentReadyResponse))]
[JsonSerializable(typeof(AgentRespondRequest))]
[JsonSerializable(typeof(AgentRespondResponse))]
[JsonSerializable(typeof(AgentCommandEvent))]
[JsonSerializable(typeof(ExportPngRequest))]
[JsonSerializable(typeof(ExportSvgRequest))]
[JsonSerializable(typeof(ExportPdfRequest))]
[JsonSerializable(typeof(PdfFrame))]
[JsonSerializable(typeof(ExportTextRequest))]
[JsonSerializable(typeof(ImportTextRequest))]
[JsonSerializable(typeof(ImportTextResponse))]
[JsonSerializable(typeof(ExportResponse))]
[JsonSerializable(typeof(CopyPngRequest))]
[JsonSerializable(typeof(CopyPngResponse))]
[JsonSerializable(typeof(ShareStatusRequest))]
[JsonSerializable(typeof(ShareStatusResponse))]
[JsonSerializable(typeof(StartSignInRequest))]
[JsonSerializable(typeof(VerifySignInRequest))]
[JsonSerializable(typeof(SignOutRequest))]
[JsonSerializable(typeof(ShareAckResponse))]
[JsonSerializable(typeof(CreateShareRequest))]
[JsonSerializable(typeof(CreateShareResponse))]
[JsonSerializable(typeof(UpdateShareRequest))]
[JsonSerializable(typeof(ListSharesRequest))]
[JsonSerializable(typeof(ListSharesResponse))]
[JsonSerializable(typeof(DeleteShareRequest))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
internal sealed partial class AppJsonContext : JsonSerializerContext;
