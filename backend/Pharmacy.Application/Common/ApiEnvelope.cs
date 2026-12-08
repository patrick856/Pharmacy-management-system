namespace Pharmacy.Application.Common;

public sealed record ApiResponse<T>(T Data, PagedMeta? Meta = null);

public sealed record PagedMeta(int Page, int PageSize, int TotalItems);

public sealed record ApiErrorEnvelope(ApiErrorDetail Error);

public sealed record ApiErrorDetail(
    string Code,
    string Message,
    IDictionary<string, string>? FieldErrors,
    string RequestId);

public static class Formatting
{
    public static string Money(decimal value) =>
        decimal.Round(value, 2, MidpointRounding.AwayFromZero)
            .ToString("0.00", System.Globalization.CultureInfo.InvariantCulture);

    public static string Quantity(decimal value) =>
        value.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture);

    public static string Date(DateOnly value) => value.ToString("yyyy-MM-dd");

    public static string Timestamp(DateTime utc) =>
        DateTime.SpecifyKind(utc, DateTimeKind.Utc).ToString("yyyy-MM-ddTHH:mm:ssZ");

    public static bool TryParseDecimal(string? raw, out decimal parsed) =>
        decimal.TryParse(
            raw,
            System.Globalization.NumberStyles.Number,
            System.Globalization.CultureInfo.InvariantCulture,
            out parsed);

    public static bool TryParseLong(string? raw, out long parsed) =>
        long.TryParse(raw, System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out parsed);
}
