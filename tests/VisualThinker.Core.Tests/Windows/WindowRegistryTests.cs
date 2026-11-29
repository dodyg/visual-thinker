using VisualThinker.Core.Windows;

namespace VisualThinker.Core.Tests.Windows;

public class WindowRegistryTests
{
    private sealed class Win;

    private static string Abs(string tail) => Path.Combine(Path.GetTempPath(), "vt-registry", tail);

    [Test]
    public async Task Normalize_ResolvesDotSegments_AndTrimsTrailingSeparators()
    {
        var a = BoardPath.Normalize(Abs("Boards/Plan.board"));
        using (Assert.Multiple())
        {
            await Assert.That(string.Equals(BoardPath.Normalize(Abs("boards/./plan.BOARD")), a, StringComparison.OrdinalIgnoreCase)).IsTrue();
            await Assert.That(BoardPath.Normalize(Abs("other/../Boards/Plan.board"))).IsEqualTo(a);
            await Assert.That(BoardPath.Normalize(Abs("Boards") + Path.DirectorySeparatorChar)).IsEqualTo(Abs("Boards"));
            await Assert.That(BoardPath.Normalize(Abs("Boards") + Path.AltDirectorySeparatorChar)).IsEqualTo(Abs("Boards"));
        }
    }

    [Test]
    public async Task Normalize_KeepsADriveRoot()
    {
        var root = Path.GetPathRoot(Path.GetTempPath())!;
        await Assert.That(BoardPath.Normalize(root)).IsEqualTo(root);
    }

    [Test]
    public async Task Normalize_RejectsEmptyPaths()
    {
        await Assert.That(() => BoardPath.Normalize("  ")).Throws<ArgumentException>();
    }

    [Test]
    public async Task TryGet_FindsTheWindowByAnyEquivalentSpelling()
    {
        var registry = new WindowRegistry<Win>();
        var w = new Win();
        await Assert.That(registry.TryRegister(Abs("Boards/Plan.board"), w)).IsTrue();

        var found = registry.TryGet(Abs("boards/x/../PLAN.board"), out var got);
        using (Assert.Multiple())
        {
            await Assert.That(found).IsTrue();
            await Assert.That(ReferenceEquals(got, w)).IsTrue();
            await Assert.That(registry.TryGet(Abs("Boards/Other.board"), out _)).IsFalse();
        }
    }

    [Test]
    public async Task TryRegister_RefusesAFileAnotherWindowHas_ButAcceptsTheSameWindowAgain()
    {
        var registry = new WindowRegistry<Win>();
        var first = new Win();
        var second = new Win();
        registry.TryRegister(Abs("a.board"), first);

        using (Assert.Multiple())
        {
            await Assert.That(registry.TryRegister(Abs("A.BOARD"), second)).IsFalse();
            await Assert.That(registry.TryRegister(Abs("a.board"), first)).IsTrue();
            await Assert.That(registry.Count).IsEqualTo(1);
        }
    }

    [Test]
    public async Task SaveAs_MovesAWindowToItsNewPath()
    {
        var registry = new WindowRegistry<Win>();
        var w = new Win();
        registry.TryRegister(Abs("old.board"), w);
        registry.TryRegister(Abs("new.board"), w);

        using (Assert.Multiple())
        {
            await Assert.That(registry.TryGet(Abs("old.board"), out _)).IsFalse();
            await Assert.That(registry.TryGet(Abs("new.board"), out _)).IsTrue();
            await Assert.That(registry.Count).IsEqualTo(1);
        }
    }

    [Test]
    public async Task Remove_FreesThePathForAnotherWindow()
    {
        var registry = new WindowRegistry<Win>();
        var first = new Win();
        registry.TryRegister(Abs("a.board"), first);
        registry.Remove(first);

        using (Assert.Multiple())
        {
            await Assert.That(registry.Count).IsEqualTo(0);
            await Assert.That(registry.TryRegister(Abs("a.board"), new Win())).IsTrue();
        }
    }
}
