using System.Text.Json.Serialization;
using NeoAstra;
using NeoAstra.Rpc;
using VisualThinker.Core;

[assembly: NeoRpcJsonContext(typeof(VisualThinker.Desktop.AppJsonContext))]

namespace VisualThinker.Desktop;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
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
            app.UseRpc(rpc => rpc.AddGreetingService(new GreetingService()));
        });
    }
}

[NeoRpcService("greeting", Version = 1)]
public sealed class GreetingService
{
    [NeoRpcMethod("hello")]
    public ValueTask<GreetingResponse> HelloAsync(GreetingRequest request, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        return ValueTask.FromResult(new GreetingResponse($"Hello, {request.Name}!"));
    }
}

public sealed record GreetingRequest(string Name);
public sealed record GreetingResponse(string Message);

[JsonSerializable(typeof(GreetingRequest))]
[JsonSerializable(typeof(GreetingResponse))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
internal sealed partial class AppJsonContext : JsonSerializerContext;
