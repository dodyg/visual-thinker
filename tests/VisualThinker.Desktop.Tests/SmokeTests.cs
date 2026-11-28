namespace VisualThinker.Desktop.Tests;

public class SmokeTests
{
    [Test]
    public async Task Runner_Discovery_RunsTests()
    {
        await Assert.That(Math.Max(1, 2)).IsEqualTo(2);
    }
}
