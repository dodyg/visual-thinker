using NeoAstra.Rpc;
using VisualThinker.Core.Logging;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Rpc;

/// <summary>Small app-level services the page needs: writing to the log and opening links.</summary>
[NeoRpcService("app", Version = 1)]
public sealed class AppService(ILog log, IDesktopShell shell)
{
    private const int MaxMessageLength = 2000;

    [NeoRpcMethod("log")]
    public ValueTask<LogResponse> LogAsync(LogRequest request)
    {
        var level = request.Level.ToUpperInvariant() switch
        {
            "DEBUG" => LogLevel.Debug,
            "WARN" or "WARNING" => LogLevel.Warning,
            "ERROR" => LogLevel.Error,
            _ => LogLevel.Info,
        };
        var message = request.Message.Length > MaxMessageLength ? request.Message[..MaxMessageLength] : request.Message;
        log.Write(level, "[ui] " + message);
        return ValueTask.FromResult(new LogResponse());
    }

    /// <summary>Asks the window to close, which runs the normal close flow (save prompt, recovery copy); Cancel keeps it open.</summary>
    [NeoRpcMethod("exit")]
    public ValueTask<ExitResponse> ExitAsync(ExitRequest request)
    {
        shell.CloseWindow();
        return ValueTask.FromResult(new ExitResponse());
    }

    /// <summary>Opens an http or https address in the system browser; anything else is refused.</summary>
    [NeoRpcMethod("openLink")]
    public async ValueTask<OpenLinkResponse> OpenLinkAsync(OpenLinkRequest request, CancellationToken cancellationToken)
    {
        if (!Uri.TryCreate(request.Url, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
            || !string.IsNullOrEmpty(uri.UserInfo))
        {
            return new OpenLinkResponse(Status.Error);
        }

        var opened = await shell.OpenLinkAsync(uri, cancellationToken).ConfigureAwait(false);
        return new OpenLinkResponse(opened ? Status.Ok : Status.Error);
    }
}
