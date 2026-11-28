using VisualThinker.Core.Files;
using VisualThinker.Core.Tests.TestSupport;

namespace VisualThinker.Core.Tests.Files;

public class AtomicFileTests : TempFolderTests
{
    [Test]
    public async Task WriteAsync_NewFile_CreatesItWithTheContent()
    {
        var path = PathIn("sub/new.txt");
        await AtomicFile.WriteAllTextAsync(path, "hello");
        await Assert.That(await File.ReadAllTextAsync(path)).IsEqualTo("hello");
    }

    [Test]
    public async Task WriteAsync_ExistingFile_ReplacesIt()
    {
        var path = PathIn("a.txt");
        await File.WriteAllTextAsync(path, "old");
        await AtomicFile.WriteAllTextAsync(path, "new");
        await Assert.That(await File.ReadAllTextAsync(path)).IsEqualTo("new");
    }

    [Test]
    public async Task WriteAsync_WriterThrowsMidWay_LeavesOriginalIntactAndNoTempFiles()
    {
        var path = PathIn("keep.txt");
        await File.WriteAllTextAsync(path, "original");

        await Assert.That(async () => await AtomicFile.WriteAsync(path, async stream =>
        {
            await stream.WriteAsync("partial"u8.ToArray());
            throw new InvalidOperationException("boom");
        })).Throws<InvalidOperationException>();

        await Assert.That(await File.ReadAllTextAsync(path)).IsEqualTo("original");
        await Assert.That(Directory.GetFiles(Root).Length).IsEqualTo(1);
    }

    [Test]
    public async Task WriteAsync_WriterThrowsForNewFile_CreatesNothing()
    {
        var path = PathIn("never.txt");
        await Assert.That(async () => await AtomicFile.WriteAsync(path, _ => throw new IOException("disk full")))
            .Throws<IOException>();
        await Assert.That(Directory.GetFiles(Root).Length).IsEqualTo(0);
    }
}
