using Pharmacy.Domain.Search;
using Xunit;

namespace Pharmacy.Tests;

public sealed class AvlTreeTests
{
    [Fact]
    public void Insert_SortedKeys_MaintainsAvlBalanceAndLogarithmicHeight()
    {
        var tree = new AvlTree();
        for (int i = 1; i <= 1024; i++)
        {
            tree.Insert($"Medicine {i:D4}", i);
        }

        Assert.Equal(1024, tree.KeyCount);
        Assert.True(tree.VerifyBalanceInvariant());
        Assert.True(tree.Height <= 15, $"Expected O(log n) height <= 15, got {tree.Height}");

        var found = tree.SearchExact("  medicine   0512 ");
        Assert.Single(found.ProductIds);
        Assert.Equal(512L, found.ProductIds[0]);
        Assert.True(found.Comparisons <= tree.Height);
    }

    [Fact]
    public void Insert_DuplicateNormalizedKeys_MapsToAllMatchingProductIds()
    {
        var tree = new AvlTree();
        tree.Insert("Paracetamol 500", 10L);
        tree.Insert("  PARACETAMOL   500 ", 20L);

        Assert.Equal(1, tree.KeyCount);
        var res = tree.SearchExact("paracetamol 500");
        Assert.Equal(new[] { 10L, 20L }, res.ProductIds);
    }

    [Fact]
    public void SearchAtOrAfter_ReturnsExactKeyOrSmallestGreaterKey()
    {
        var tree = new AvlTree();
        tree.Insert("Amlodipine", 1);
        tree.Insert("Acamprosate", 2);
        tree.Insert("Ampicillin", 3);
        tree.Insert("Amaryl", 4);
        tree.Insert("Amaryl", 5);

        var successor = tree.SearchAtOrAfter("  AM  ");
        Assert.Equal(new[] { 4L, 5L }, successor.ProductIds);
        Assert.True(successor.IsSuccessor);
        Assert.InRange(successor.Comparisons, 1, tree.Height);

        var exact = tree.SearchAtOrAfter("Amaryl");
        Assert.Equal(new[] { 4L, 5L }, exact.ProductIds);
        Assert.False(exact.IsSuccessor);
        Assert.Empty(tree.SearchAtOrAfter("zzz").ProductIds);
        Assert.Empty(tree.SearchExact("am").ProductIds);
    }

    [Fact]
    public void Remove_ProductIdFromDuplicateAndUniqueKeys_PreservesBalance()
    {
        var tree = new AvlTree();
        tree.Insert("alpha", 1);
        tree.Insert("alpha", 2);
        tree.Insert("beta", 3);
        tree.Insert("gamma", 4);
        tree.Insert("delta", 5);

        Assert.True(tree.Remove("alpha", 1));
        Assert.Equal(new[] { 2L }, tree.SearchExact("alpha").ProductIds);

        Assert.True(tree.Remove("alpha", 2));
        Assert.Empty(tree.SearchExact("alpha").ProductIds);
        Assert.True(tree.VerifyBalanceInvariant());
    }

    [Fact]
    public void Benchmark_SortedReverseRandomized_AllBalancedWithBoundedComparisons()
    {
        var results = AvlBenchmark.RunDemonstration(500);
        Assert.Equal(3, results.Count);
        Assert.All(results, r =>
        {
            Assert.Equal(500, r.DatasetSize);
            Assert.True(r.IsBalanced);
            Assert.True(r.TreeHeight <= 12);
            Assert.True(r.MaxComparisons <= r.TreeHeight);
        });
    }
}
