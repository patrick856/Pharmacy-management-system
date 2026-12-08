namespace Pharmacy.Domain.Search;

public sealed record AvlOrderBenchmarkResult(
    string InputOrder,
    int DatasetSize,
    int TreeHeight,
    bool IsBalanced,
    double AverageComparisons,
    int MaxComparisons);

/// <summary>
/// Demonstrates AVL tree O(log n) lookup behavior across sorted, reverse-sorted,
/// and randomized key insertion orders per FR-017 and NFR-008.
/// </summary>
public static class AvlBenchmark
{
    public static IReadOnlyList<AvlOrderBenchmarkResult> RunDemonstration(int datasetSize = 1000, int seed = 42)
    {
        var sortedKeys = Enumerable.Range(1, datasetSize)
            .Select(i => ($"demo medicine {i:D5} 500 mg tablet", (long)i))
            .ToList();

        var reverseKeys = sortedKeys.AsEnumerable().Reverse().ToList();

        var rng = new Random(seed);
        var randomizedKeys = sortedKeys.OrderBy(_ => rng.Next()).ToList();

        return new[]
        {
            Measure("sorted", sortedKeys),
            Measure("reverse_sorted", reverseKeys),
            Measure("randomized", randomizedKeys)
        };
    }

    private static AvlOrderBenchmarkResult Measure(string orderName, List<(string Key, long Id)> entries)
    {
        var tree = new AvlTree();
        foreach (var (key, id) in entries)
        {
            tree.Insert(key, id);
        }

        long totalComparisons = 0;
        int maxComparisons = 0;
        foreach (var (key, _) in entries)
        {
            var res = tree.SearchExact(key);
            totalComparisons += res.Comparisons;
            if (res.Comparisons > maxComparisons) maxComparisons = res.Comparisons;
        }

        return new AvlOrderBenchmarkResult(
            orderName,
            entries.Count,
            tree.Height,
            tree.VerifyBalanceInvariant(),
            entries.Count == 0 ? 0 : Math.Round((double)totalComparisons / entries.Count, 2),
            maxComparisons);
    }
}
