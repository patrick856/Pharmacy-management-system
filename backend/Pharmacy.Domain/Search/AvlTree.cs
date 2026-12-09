namespace Pharmacy.Domain.Search;

public sealed record AvlLookupResult(
    IReadOnlyList<long> ProductIds,
    int Comparisons,
    int TreeHeight,
    int KeyCount)
{
    public int PrefixChecks { get; init; }
    public bool IsSuccessor { get; init; }
    public bool IsPrefix { get; init; }
}

/// <summary>
/// Self-balancing AVL tree storing normalized exact catalogue keys mapped to one or more product IDs.
/// Guarantees O(log n) lookup, insertion, and deletion height balance.
/// Never stores authoritative prices or stock balances.
/// </summary>
public sealed class AvlTree
{
    private sealed class Node
    {
        public string Key { get; set; }
        public HashSet<long> ProductIds { get; } = new();
        public Node? Left { get; set; }
        public Node? Right { get; set; }
        public int Height { get; set; } = 1;

        public Node(string key, long productId)
        {
            Key = key;
            ProductIds.Add(productId);
        }
    }

    private Node? _root;
    public int KeyCount { get; private set; }
    public int Height => GetHeight(_root);

    public void Insert(string rawKey, long productId)
    {
        var key = KeyNormalizer.Normalize(rawKey);
        if (string.IsNullOrEmpty(key)) return;

        bool insertedNewKey = false;
        _root = Insert(_root, key, productId, ref insertedNewKey);
        if (insertedNewKey) KeyCount++;
    }

    public bool Remove(string rawKey, long productId)
    {
        var key = KeyNormalizer.Normalize(rawKey);
        if (string.IsNullOrEmpty(key)) return false;

        bool removedKey = false;
        bool removedValue = false;
        _root = Remove(_root, key, productId, ref removedKey, ref removedValue);
        if (removedKey) KeyCount--;
        return removedValue;
    }

    public void Clear()
    {
        _root = null;
        KeyCount = 0;
    }

    public AvlLookupResult SearchExact(string rawQuery) => Search(rawQuery, includeSuccessor: false);

    public AvlLookupResult SearchAtOrAfter(string rawQuery) => Search(rawQuery, includeSuccessor: true);

    public AvlLookupResult SearchPrefixOrSuccessor(string rawQuery)
    {
        var prefix = KeyNormalizer.Normalize(rawQuery);
        if (prefix.Length == 0)
            return new AvlLookupResult(Array.Empty<long>(), 0, Height, KeyCount);

        // Keep the search path needed to enumerate keys starting at the lower bound.
        var path = new Stack<Node>();
        int comparisons = 0;
        int exactCount = 0;
        var current = _root;
        while (current is not null)
        {
            comparisons++;
            int comparison = string.CompareOrdinal(current.Key, prefix);
            if (comparison < 0)
            {
                current = current.Right;
                continue;
            }

            path.Push(current);
            if (comparison == 0)
            {
                exactCount = current.ProductIds.Count;
                break;
            }

            current = current.Left;
        }

        var ids = new HashSet<long>();
        int prefixChecks = 0;
        while (path.TryPop(out var node))
        {
            prefixChecks++;
            if (!node.Key.StartsWith(prefix, StringComparison.Ordinal))
            {
                if (ids.Count == 0)
                {
                    return new AvlLookupResult(node.ProductIds.Order().ToArray(), comparisons, Height, KeyCount)
                    {
                        IsSuccessor = true,
                        PrefixChecks = prefixChecks
                    };
                }
                break;
            }

            ids.UnionWith(node.ProductIds);
            current = node.Right;
            while (current is not null)
            {
                path.Push(current);
                current = current.Left;
            }
        }

        return new AvlLookupResult(ids.Order().ToArray(), comparisons, Height, KeyCount)
        {
            IsPrefix = ids.Count > exactCount,
            PrefixChecks = prefixChecks
        };
    }

    private AvlLookupResult Search(string rawQuery, bool includeSuccessor)
    {
        var key = KeyNormalizer.Normalize(rawQuery);
        if (string.IsNullOrEmpty(key))
        {
            return new AvlLookupResult(Array.Empty<long>(), 0, Height, KeyCount);
        }

        int comparisons = 0;
        Node? successor = null;
        var current = _root;
        while (current is not null)
        {
            comparisons++;
            int cmp = string.CompareOrdinal(key, current.Key);
            if (cmp == 0)
            {
                var ids = current.ProductIds.OrderBy(id => id).ToArray();
                return new AvlLookupResult(ids, comparisons, Height, KeyCount);
            }
            if (cmp < 0)
            {
                successor = current;
                current = current.Left;
            }
            else
            {
                current = current.Right;
            }
        }

        if (includeSuccessor && successor is not null)
        {
            var ids = successor.ProductIds.OrderBy(id => id).ToArray();
            return new AvlLookupResult(ids, comparisons, Height, KeyCount) { IsSuccessor = true };
        }

        return new AvlLookupResult(Array.Empty<long>(), comparisons, Height, KeyCount);
    }

    public bool VerifyBalanceInvariant() => VerifyNode(_root, out _);

    private static bool VerifyNode(Node? node, out int height)
    {
        if (node is null)
        {
            height = 0;
            return true;
        }

        if (!VerifyNode(node.Left, out int lh) || !VerifyNode(node.Right, out int rh))
        {
            height = 0;
            return false;
        }

        if (Math.Abs(lh - rh) > 1)
        {
            height = 0;
            return false;
        }

        height = 1 + Math.Max(lh, rh);
        return node.Height == height;
    }

    private static int GetHeight(Node? node) => node?.Height ?? 0;

    private static int GetBalance(Node? node) => node is null ? 0 : GetHeight(node.Left) - GetHeight(node.Right);

    private static void UpdateHeight(Node node) =>
        node.Height = 1 + Math.Max(GetHeight(node.Left), GetHeight(node.Right));

    private static Node RotateRight(Node y)
    {
        var x = y.Left!;
        var t2 = x.Right;

        x.Right = y;
        y.Left = t2;

        UpdateHeight(y);
        UpdateHeight(x);
        return x;
    }

    private static Node RotateLeft(Node x)
    {
        var y = x.Right!;
        var t2 = y.Left;

        y.Left = x;
        x.Right = t2;

        UpdateHeight(x);
        UpdateHeight(y);
        return y;
    }

    private static Node Rebalance(Node node)
    {
        UpdateHeight(node);
        int balance = GetBalance(node);

        // Left-Left
        if (balance > 1 && GetBalance(node.Left) >= 0)
            return RotateRight(node);

        // Left-Right
        if (balance > 1 && GetBalance(node.Left) < 0)
        {
            node.Left = RotateLeft(node.Left!);
            return RotateRight(node);
        }

        // Right-Right
        if (balance < -1 && GetBalance(node.Right) <= 0)
            return RotateLeft(node);

        // Right-Left
        if (balance < -1 && GetBalance(node.Right) > 0)
        {
            node.Right = RotateRight(node.Right!);
            return RotateLeft(node);
        }

        return node;
    }

    private static Node Insert(Node? node, string key, long productId, ref bool insertedNewKey)
    {
        if (node is null)
        {
            insertedNewKey = true;
            return new Node(key, productId);
        }

        int cmp = string.CompareOrdinal(key, node.Key);
        if (cmp == 0)
        {
            node.ProductIds.Add(productId);
            return node;
        }

        if (cmp < 0)
            node.Left = Insert(node.Left, key, productId, ref insertedNewKey);
        else
            node.Right = Insert(node.Right, key, productId, ref insertedNewKey);

        return Rebalance(node);
    }

    private static Node? Remove(Node? node, string key, long productId, ref bool removedKey, ref bool removedValue)
    {
        if (node is null) return null;

        int cmp = string.CompareOrdinal(key, node.Key);
        if (cmp < 0)
        {
            node.Left = Remove(node.Left, key, productId, ref removedKey, ref removedValue);
        }
        else if (cmp > 0)
        {
            node.Right = Remove(node.Right, key, productId, ref removedKey, ref removedValue);
        }
        else
        {
            removedValue = node.ProductIds.Remove(productId);
            if (node.ProductIds.Count > 0)
            {
                return node;
            }

            removedKey = true;
            if (node.Left is null) return node.Right;
            if (node.Right is null) return node.Left;

            var successor = MinValueNode(node.Right);
            node.Key = successor.Key;
            node.ProductIds.Clear();
            foreach (var id in successor.ProductIds) node.ProductIds.Add(id);

            bool dummyKey = false;
            bool dummyVal = false;
            // Remove entire successor node
            node.Right = RemoveNodeByKey(node.Right, successor.Key, ref dummyKey, ref dummyVal);
        }

        return Rebalance(node);
    }

    private static Node? RemoveNodeByKey(Node? node, string key, ref bool removedKey, ref bool removedValue)
    {
        if (node is null) return null;

        int cmp = string.CompareOrdinal(key, node.Key);
        if (cmp < 0)
            node.Left = RemoveNodeByKey(node.Left, key, ref removedKey, ref removedValue);
        else if (cmp > 0)
            node.Right = RemoveNodeByKey(node.Right, key, ref removedKey, ref removedValue);
        else
        {
            removedKey = true;
            removedValue = true;
            if (node.Left is null) return node.Right;
            if (node.Right is null) return node.Left;

            var successor = MinValueNode(node.Right);
            node.Key = successor.Key;
            node.ProductIds.Clear();
            foreach (var id in successor.ProductIds) node.ProductIds.Add(id);
            node.Right = RemoveNodeByKey(node.Right, successor.Key, ref removedKey, ref removedValue);
        }

        return Rebalance(node);
    }

    private static Node MinValueNode(Node node)
    {
        var current = node;
        while (current.Left is not null) current = current.Left;
        return current;
    }
}
