using VisualThinker.Core.Files;
using VisualThinker.Core.Images;
using VisualThinker.Core.Rendering;
using VisualThinker.Desktop.Rpc.Dtos;
using VisualThinker.Share;

namespace VisualThinker.Desktop.Rpc;

/// <summary>
/// One place that turns expected exceptions into <see cref="ErrorDto"/> data (codes such as <c>board:too_new</c>).
/// Unexpected exceptions are not mapped: NeoAstra redacts them before they reach the page.
/// </summary>
public static class RpcErrors
{
    public static ErrorDto? Map(Exception exception) => exception switch
    {
        BoardException b => new ErrorDto(b.Code, b.Message),
        ExportException e => new ErrorDto(e.Code, e.Message),
        ImageImportException i => new ErrorDto(i.Code, i.Message),
        ShareException s => new ErrorDto(s.Code, s.Message),
        FileNotFoundException or DirectoryNotFoundException => new ErrorDto(BoardException.NotFound, "The file or folder was not found."),
        UnauthorizedAccessException => new ErrorDto("board:access_denied", "Access to the file was denied."),
        IOException => new ErrorDto("board:io", "The file could not be read or written."),
        _ => null,
    };

    /// <summary>Runs an action and returns its mapped error, or rethrows exceptions that are not expected ones.</summary>
    public static async Task<ErrorDto?> CatchAsync(Func<Task> action)
    {
        try
        {
            await action().ConfigureAwait(false);
            return null;
        }
        catch (Exception ex) when (Map(ex) is not null)
        {
            return Map(ex);
        }
    }
}
