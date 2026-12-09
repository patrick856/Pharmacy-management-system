using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Entities;
using Pharmacy.Domain.Search;

namespace Pharmacy.Infrastructure.Search;

/// <summary>
/// Thread-safe in-memory AVL exact-key index rebuilt from committed SQL Server catalogue records.
/// </summary>
public sealed class AvlProductIndexService : IAvlProductIndex
{
    private readonly ReaderWriterLockSlim _lock = new();
    private AvlTree _tree = new();

    public async Task RebuildFromDatabaseAsync(IPharmacyDbContext db, CancellationToken ct = default)
    {
        var products = await db.Products.AsNoTracking()
            .Include(p => p.Aliases)
            .Where(p => p.IsActive)
            .ToListAsync(ct);

        var nextTree = new AvlTree();
        foreach (var product in products)
        {
            foreach (var key in KeyNormalizer.BuildProductKeys(
                product.BrandName,
                product.GenericName,
                product.Strength,
                product.DosageForm,
                product.Aliases.Select(a => a.AliasText)))
            {
                nextTree.Insert(key, product.ProductId);
            }
        }

        _lock.EnterWriteLock();
        try
        {
            _tree = nextTree;
        }
        finally
        {
            _lock.ExitWriteLock();
        }
    }

    public void UpsertProduct(Product product)
    {
        _lock.EnterWriteLock();
        try
        {
            if (!product.IsActive) return;
            foreach (var key in KeyNormalizer.BuildProductKeys(
                product.BrandName,
                product.GenericName,
                product.Strength,
                product.DosageForm,
                product.Aliases.Select(a => a.AliasText)))
            {
                _tree.Insert(key, product.ProductId);
            }
        }
        finally
        {
            _lock.ExitWriteLock();
        }
    }

    public void RemoveProduct(long productId, IEnumerable<string> keys)
    {
        _lock.EnterWriteLock();
        try
        {
            foreach (var key in keys) _tree.Remove(key, productId);
        }
        finally
        {
            _lock.ExitWriteLock();
        }
    }

    public AvlLookupResult SearchPrefixOrSuccessor(string query)
    {
        _lock.EnterReadLock();
        try
        {
            return _tree.SearchPrefixOrSuccessor(query);
        }
        finally
        {
            _lock.ExitReadLock();
        }
    }

    public (int KeyCount, int TreeHeight, bool IsBalanced) GetStats()
    {
        _lock.EnterReadLock();
        try
        {
            return (_tree.KeyCount, _tree.Height, _tree.VerifyBalanceInvariant());
        }
        finally
        {
            _lock.ExitReadLock();
        }
    }
}
