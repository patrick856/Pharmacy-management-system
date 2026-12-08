using System.Text;
using System.Text.RegularExpressions;

namespace Pharmacy.Domain.Search;

/// <summary>
/// Culture-independent key normalization per architecture_and_technology_decisions.md Section 4:
/// Unicode NFKC normalize, trim, collapse internal whitespace, and invariant lowercase fold.
/// </summary>
public static partial class KeyNormalizer
{
    [GeneratedRegex(@"\s+", RegexOptions.Compiled)]
    private static partial Regex MultiWhitespaceRegex();

    public static string Normalize(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return string.Empty;
        }

        var normalized = raw.Normalize(NormalizationForm.FormKC).Trim();
        var collapsed = MultiWhitespaceRegex().Replace(normalized, " ");
        return collapsed.ToLowerInvariant();
    }

    public static IEnumerable<string> BuildProductKeys(
        string brandName,
        string? genericName,
        string? strength,
        string? dosageForm,
        IEnumerable<string>? aliases = null)
    {
        var keys = new HashSet<string>(StringComparer.Ordinal);

        void AddIfNotEmpty(string? candidate)
        {
            var k = Normalize(candidate);
            if (!string.IsNullOrEmpty(k))
            {
                keys.Add(k);
            }
        }

        AddIfNotEmpty(brandName);
        AddIfNotEmpty(genericName);

        var parts = new List<string> { brandName };
        if (!string.IsNullOrWhiteSpace(strength)) parts.Add(strength);
        if (!string.IsNullOrWhiteSpace(dosageForm)) parts.Add(dosageForm);
        AddIfNotEmpty(string.Join(" ", parts));

        if (!string.IsNullOrWhiteSpace(strength))
        {
            AddIfNotEmpty($"{brandName} {strength}");
        }

        if (!string.IsNullOrWhiteSpace(genericName) && !string.IsNullOrWhiteSpace(strength))
        {
            AddIfNotEmpty($"{genericName} {strength}");
            if (!string.IsNullOrWhiteSpace(dosageForm))
            {
                AddIfNotEmpty($"{genericName} {strength} {dosageForm}");
            }
        }

        if (aliases is not null)
        {
            foreach (var alias in aliases)
            {
                AddIfNotEmpty(alias);
            }
        }

        return keys;
    }
}
