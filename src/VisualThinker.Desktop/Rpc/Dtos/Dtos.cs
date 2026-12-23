namespace VisualThinker.Desktop.Rpc.Dtos;

/// <summary>Result status strings shared by all methods.</summary>
public static class Status
{
    public const string Ok = "ok";
    public const string Canceled = "canceled";
    public const string Error = "error";
}

public sealed record ErrorDto(string Code, string Message);

// ---- board service ---------------------------------------------------------------------------------------------

public sealed record AssetDto(string Id, int W, int H, string PngBase64);

public sealed record BoardPayload(
    string BoardId,
    string? Path,
    string DisplayName,
    string BoardJson,
    IReadOnlyList<AssetDto> Assets,
    bool ReadOnlyUntilEdit);

public sealed record GetStartupBoardRequest;

public sealed record BoardResponse(string Status, BoardPayload? Board, ErrorDto? Error);

public sealed record OpenBoardRequest(string? Path);

public sealed record SaveBoardRequest(string BoardId, int Revision, string BoardJson);

public sealed record SaveBoardAsRequest(string BoardId, int Revision, string BoardJson, string SuggestedName);

public sealed record SaveResponse(string Status, string? Path, ErrorDto? Error);

public sealed record AutosaveRequest(string BoardId, int Revision, string BoardJson);

/// <summary><c>Target</c> is <c>file</c> or <c>recovery</c> (where the autosave went).</summary>
public sealed record AutosaveResponse(string Status, string? Target, ErrorDto? Error);

public sealed record ListRecentRequest;

public sealed record RecentItemDto(string Path, string Name, string LastOpenedUtc, bool Exists);

public sealed record ListRecentResponse(IReadOnlyList<RecentItemDto> Items);

public sealed record ReportStateRequest(string BoardId, bool Dirty, string Title);

public sealed record ReportStateResponse;

/// <summary>An image to add to the board: the original bytes (any common format) as base64.</summary>
public sealed record ImportImageRequest(string BoardId, string DataBase64, string MimeType);

/// <summary>The re-encoded image: a clean PNG and its size. <c>Asset</c> is set when <c>Status</c> is ok.</summary>
public sealed record ImportImageResponse(string Status, AssetDto? Asset, ErrorDto? Error);

public sealed record ListRecoveredRequest;

public sealed record RecoveredItemDto(string BoardId, string DisplayName, string SavedUtc, string? OriginalPath);

public sealed record ListRecoveredResponse(IReadOnlyList<RecoveredItemDto> Items);

public sealed record RestoreRecoveredRequest(string BoardId);

public sealed record DiscardRecoveredRequest(string BoardId);

public sealed record DiscardRecoveredResponse(bool Ok);

public sealed record FlushRequestedEvent(string BoardId, string Action);

public sealed record FlushedRequest(string BoardId, bool Ok);

public sealed record FlushedResponse;

// ---- settings service ------------------------------------------------------------------------------------------

public sealed record GetSettingsRequest;

public sealed record AppSettingsDto(
    string Theme,
    string Language,
    IReadOnlyList<string> RecentColors,
    string? LastExportOptionsJson,
    bool GridByDefault,
    bool MinimapByDefault,
    bool AgentAccess = true);

public sealed record SetSettingsRequest(AppSettingsDto Settings);

public sealed record SettingsResponse(AppSettingsDto Settings);

// ---- app service -----------------------------------------------------------------------------------------------

public sealed record LogRequest(string Level, string Message);

public sealed record LogResponse;

public sealed record OpenLinkRequest(string Url);

public sealed record OpenLinkResponse(string Status);

public sealed record ExitRequest;

public sealed record ExitResponse;

// ---- export service --------------------------------------------------------------------------------------------

/// <summary>
/// <c>Svg</c> is the normal path; <c>PngBase64</c> is the fallback the page rendered itself. <c>Background</c> is a
/// <c>#rrggbb</c> colour or <c>transparent</c>.
/// </summary>
public sealed record ExportPngRequest(string? Svg, string? PngBase64, int WidthPx, int HeightPx, double Scale, string Background, string SuggestedName);

public sealed record ExportResponse(string Status, string? Path, ErrorDto? Error);

/// <summary>The SVG text the page built, saved as-is (it is already a complete, standalone document).</summary>
public sealed record ExportSvgRequest(string Svg, string SuggestedName);

/// <summary><c>Extension</c> is one of md, opml, mm, txt, html (no dot).</summary>
public sealed record PdfFrame(double X, double Y, double W, double H);
public sealed record ExportPdfRequest(string Svg, PdfFrame[] Frames, string Background, string SuggestedName);
public sealed record ExportTextRequest(string Content, string SuggestedName, string Extension);

public sealed record ImportTextRequest;

/// <summary>The chosen file's name and text. <c>Text</c> is set when <c>Status</c> is ok.</summary>
public sealed record ImportTextResponse(string Status, string? FileName, string? Text, ErrorDto? Error);

public sealed record CopyPngRequest(string? Svg, string? PngBase64, int WidthPx, int HeightPx, double Scale, string Background);

public sealed record CopyPngResponse(string Status, ErrorDto? Error);

public sealed record OpenRequestedEvent(string Path);

// ---- share service ---------------------------------------------------------------------------------------------

public sealed record ShareStatusRequest;

/// <summary><c>Configured</c> is false until a sharing server address is set; <c>SignedIn</c> is a local check (no network).</summary>
public sealed record ShareStatusResponse(bool Configured, bool SignedIn);

public sealed record StartSignInRequest(string Email);

public sealed record VerifySignInRequest(string Email, string Code);

public sealed record SignOutRequest;

public sealed record ShareAckResponse(string Status, ErrorDto? Error);

/// <summary><c>ExpiresIn</c> is one of <c>1d 3d 7d 14d 30d</c>; <c>Password</c> null means public.</summary>
public sealed record CreateShareRequest(string Html, string ExpiresIn, string? Title, string? Password);

public sealed record ShareDto(string Id, string Url, string Title, string CreatedUtc, string ExpiresUtc, bool Protected);

public sealed record CreateShareResponse(string Status, ShareDto? Share, ErrorDto? Error);

/// <summary>Replaces the page behind an existing link; expiry and password are not touched.</summary>
public sealed record UpdateShareRequest(string Id, string Html, string? Title);

public sealed record ListSharesRequest;

public sealed record ListSharesResponse(string Status, IReadOnlyList<ShareDto> Shares, ErrorDto? Error);

public sealed record DeleteShareRequest(string Id);
