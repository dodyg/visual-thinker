using VisualThinker.Core;

namespace VisualThinker.Core.Tests;

public class ProductInfoTests
{
    [Test]
    public async Task FileExtension_Default_StartsWithDot()
    {
        await Assert.That(ProductInfo.FileExtension).StartsWith(".");
    }
}
