using System.IO.Compression;
using VisualThinker.Core.Files;
using VisualThinker.Core.Tests.TestSupport;

namespace VisualThinker.Core.Tests.Files;

public class BoardArchiveTests : TempFolderTests
{
    private const string Json = """{"schemaVersion":1,"assets":[{"id":"asset-one"}],"items":[]}""";

    private static MemoryStream Zip(Action<ZipArchive> fill)
    {
        var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            fill(zip);
        }

        ms.Position = 0;
        return ms;
    }

    private static void Add(ZipArchive zip, string name, byte[] data)
    {
        using var s = zip.CreateEntry(name, CompressionLevel.Optimal).Open();
        s.Write(data);
    }

    private static byte[] Text(string s) => System.Text.Encoding.UTF8.GetBytes(s);

    [Test]
    public async Task WriteAsync_ThenExtract_RoundTripsJsonAndAssets()
    {
        var png = PathIn("one.png");
        await File.WriteAllBytesAsync(png, [1, 2, 3, 4]);
        using var ms = new MemoryStream();
        await BoardArchive.WriteAsync(ms, Json, [("asset-one", png)]);
        ms.Position = 0;

        var result = await BoardArchive.ExtractAsync(ms, PathIn("out"));

        using (Assert.Multiple())
        {
            await Assert.That(result.Json).IsEqualTo(Json);
            await Assert.That(result.ExtractedAssetIds).IsEquivalentTo(["asset-one"]);
            await Assert.That(await File.ReadAllBytesAsync(PathIn("out/asset-one.png"))).IsEquivalentTo(new byte[] { 1, 2, 3, 4 });
        }
    }

    [Test]
    public async Task WriteAsync_StoresAssetsWithoutCompression()
    {
        var png = PathIn("one.png");
        await File.WriteAllBytesAsync(png, new byte[1000]);
        using var ms = new MemoryStream();
        await BoardArchive.WriteAsync(ms, Json, [("asset-one", png)]);
        ms.Position = 0;
        using var zip = new ZipArchive(ms);

        await Assert.That(zip.GetEntry("assets/asset-one.png")!.CompressedLength).IsEqualTo(1000);
        await Assert.That(zip.GetEntry("board.json")!.CompressedLength).IsLessThan(zip.GetEntry("board.json")!.Length);
    }

    [Test]
    public async Task WriteAsync_InvalidAssetId_Throws()
    {
        var png = PathIn("x.png");
        await File.WriteAllBytesAsync(png, [1]);
        using var ms = new MemoryStream();
        await Assert.That(async () => await BoardArchive.WriteAsync(ms, Json, [("../evil", png)]))
            .Throws<ArgumentException>();
    }

    [Test]
    public async Task ExtractAsync_TraversalAndUnknownNames_AreIgnored()
    {
        using var ms = Zip(zip =>
        {
            Add(zip, "board.json", Text(Json));
            Add(zip, "../evil.png", [9]);
            Add(zip, "assets/../escape.png", [9]);
            Add(zip, "assets/sub/nested1.png", [9]);
            Add(zip, "assets/short.png", [9]); // id shorter than six characters
            Add(zip, "assets/with space.png", [9]);
            Add(zip, "assets/good-id1.txt", [9]);
            Add(zip, "assets/good-id1.png", [5]);
            Add(zip, "other/file.bin", [9]);
        });
        var outDir = PathIn("out");

        var result = await BoardArchive.ExtractAsync(ms, outDir);

        using (Assert.Multiple())
        {
            await Assert.That(result.ExtractedAssetIds).IsEquivalentTo(["good-id1"]);
            await Assert.That(Directory.GetFiles(outDir).Length).IsEqualTo(1);
            await Assert.That(File.Exists(PathIn("evil.png"))).IsFalse();
            await Assert.That(File.Exists(PathIn("escape.png"))).IsFalse();
        }
    }

    [Test]
    public async Task ExtractAsync_OversizedAsset_IsRefused()
    {
        using var ms = Zip(zip =>
        {
            Add(zip, "board.json", Text(Json));
            Add(zip, "assets/huge-one.png", new byte[(int)BoardArchive.MaxAssetBytes + 1]);
        });

        var ex = await Assert.That(async () => await BoardArchive.ExtractAsync(ms, PathIn("out"))).Throws<BoardException>();
        await Assert.That(ex!.Code).IsEqualTo(BoardException.TooLarge);
    }

    [Test]
    public async Task ExtractAsync_TooManyEntries_IsRefused()
    {
        using var ms = Zip(zip =>
        {
            Add(zip, "board.json", Text(Json));
            for (var i = 0; i < BoardArchive.MaxEntries; i++)
            {
                Add(zip, $"junk/{i}.txt", []);
            }
        });

        var ex = await Assert.That(async () => await BoardArchive.ExtractAsync(ms, PathIn("out"))).Throws<BoardException>();
        await Assert.That(ex!.Code).IsEqualTo(BoardException.TooLarge);
    }

    [Test]
    public async Task ExtractAsync_NewerSchema_IsRefusedAsTooNew()
    {
        using var ms = Zip(zip => Add(zip, "board.json", Text("""{"schemaVersion":99}""")));
        var ex = await Assert.That(async () => await BoardArchive.ExtractAsync(ms, PathIn("out"))).Throws<BoardException>();
        await Assert.That(ex!.Code).IsEqualTo(BoardException.TooNew);
    }

    [Test]
    [Arguments("not json at all")]
    [Arguments("[1,2,3]")]
    [Arguments("")]
    public async Task ExtractAsync_InvalidBoardJson_IsCorrupt(string json)
    {
        using var ms = Zip(zip => Add(zip, "board.json", Text(json)));
        var ex = await Assert.That(async () => await BoardArchive.ExtractAsync(ms, PathIn("out"))).Throws<BoardException>();
        await Assert.That(ex!.Code).IsEqualTo(BoardException.Corrupt);
    }

    [Test]
    public async Task ExtractAsync_NotAZipOrNoBoardJson_IsCorrupt()
    {
        using var notZip = new MemoryStream(Text("this is not a zip file, just text"));
        var a = await Assert.That(async () => await BoardArchive.ExtractAsync(notZip, PathIn("o1"))).Throws<BoardException>();
        await Assert.That(a!.Code).IsEqualTo(BoardException.Corrupt);

        using var empty = Zip(zip => Add(zip, "readme.txt", Text("hi")));
        var b = await Assert.That(async () => await BoardArchive.ExtractAsync(empty, PathIn("o2"))).Throws<BoardException>();
        await Assert.That(b!.Code).IsEqualTo(BoardException.Corrupt);
    }

    [Test]
    public async Task HeaderParse_ReadsVersionAndValidUniqueAssetIds()
    {
        var header = BoardJsonHeader.Parse(
            """{"schemaVersion":1,"assets":[{"id":"abcdef"},{"id":"abcdef"},{"id":"bad id"},{"id":"../x"},{"id":5},{"file":"x"},7],"items":[{"id":"zzzzzz"}]}""");
        using (Assert.Multiple())
        {
            await Assert.That(header.SchemaVersion).IsEqualTo(1);
            await Assert.That(header.AssetIds).IsEquivalentTo(["abcdef"]);
        }
    }

    [Test]
    public async Task HeaderParse_MissingVersionAndAssets_UsesDefaults()
    {
        var header = BoardJsonHeader.Parse("""{"assets":"nope","schemaVersion":"x"}""");
        using (Assert.Multiple())
        {
            await Assert.That(header.SchemaVersion).IsEqualTo(0);
            await Assert.That(header.AssetIds.Count).IsEqualTo(0);
        }
    }
}
