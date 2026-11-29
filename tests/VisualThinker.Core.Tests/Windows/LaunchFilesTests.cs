using VisualThinker.Core.Windows;

namespace VisualThinker.Core.Tests.Windows;

public class LaunchFilesTests
{
    private static readonly string Dir = Path.Combine(Path.GetTempPath(), "vt-launch");

    [Test]
    public async Task FirstBoard_SkipsFlagsAndOtherFiles_AndUpperCaseExtensionsCount()
    {
        var wanted = Path.Combine(Dir, "A.BOARD");
        var got = LaunchFiles.FirstBoard(["--automated", Path.Combine(Dir, "x.txt"), wanted], null, _ => true);
        await Assert.That(got).IsEqualTo(wanted);
    }

    [Test]
    public async Task FirstBoard_ResolvesRelativePathsAgainstTheOtherProcessesDirectory()
    {
        var got = LaunchFiles.FirstBoard(["sub/plan.board"], Dir, _ => true);
        await Assert.That(got).IsEqualTo(Path.Combine(Dir, "sub", "plan.board"));
    }

    [Test]
    public async Task FirstBoard_IgnoresFilesThatDoNotExist()
    {
        await Assert.That(LaunchFiles.FirstBoard([Path.Combine(Dir, "gone.board")], null, _ => false)).IsNull();
    }

    [Test]
    public async Task FirstBoard_IgnoresInvalidPaths()
    {
        await Assert.That(LaunchFiles.FirstBoard(["bad\0name.board"], null, _ => true)).IsNull();
    }
}
