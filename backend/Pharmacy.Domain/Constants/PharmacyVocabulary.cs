namespace Pharmacy.Domain.Constants;

/// <summary>
/// Canonical status, category, role, and unit values matching data_dictionary.md Section 8
/// and use_cases_and_workflows.md Section 6.
/// </summary>
public static class RoleNames
{
    public const string Admin = "Admin";
    public const string Pharmacist = "Pharmacist";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Admin, Pharmacist
    };
}

public static class ProductCategories
{
    public const string Medicine = "medicine";
    public const string MedicalSupply = "medical_supply";
    public const string PersonalCare = "personal_care";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Medicine, MedicalSupply, PersonalCare
    };
}

public static class PrescriptionClasses
{
    public const string PrescriptionOnly = "prescription_only";
    public const string Otc = "OTC";
    public const string NotApplicable = "not_applicable";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        PrescriptionOnly, Otc, NotApplicable
    };
}

public static class UnitsOfMeasure
{
    public const string Pack = "pack";
    public const string Piece = "piece";
    public const string Milliliter = "mL";
    public const string Gram = "g";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Pack, Piece, Milliliter, Gram
    };
}

public static class BatchStatuses
{
    public const string Available = "available";
    public const string Quarantined = "quarantined";
    public const string Recalled = "recalled";
    public const string Expired = "expired";
    public const string Depleted = "depleted";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Available, Quarantined, Recalled, Expired, Depleted
    };
}

public static class StockMovementTypes
{
    public const string Receipt = "receipt";
    public const string Sale = "sale";
    public const string Dispense = "dispense";
    public const string CustomerReturn = "customer_return";
    public const string SupplierReturn = "supplier_return";
    public const string Adjustment = "adjustment";
    public const string Wastage = "wastage";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Receipt, Sale, Dispense, CustomerReturn, SupplierReturn, Adjustment, Wastage
    };
}

public static class PurchaseOrderStatuses
{
    public const string Draft = "draft";
    public const string Submitted = "submitted";
    public const string PartiallyReceived = "partially_received";
    public const string Received = "received";
    public const string Cancelled = "cancelled";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Draft, Submitted, PartiallyReceived, Received, Cancelled
    };
}

public static class PurchaseOrderLineStatuses
{
    public const string Open = "open";
    public const string PartiallyReceived = "partially_received";
    public const string Received = "received";
    public const string Cancelled = "cancelled";
}

public static class GoodsReceiptStatuses
{
    public const string Draft = "draft";
    public const string Confirmed = "confirmed";
    public const string Cancelled = "cancelled";
}

public static class SaleStatuses
{
    public const string Completed = "completed";
    public const string PartiallyRefunded = "partially_refunded";
    public const string Refunded = "refunded";
    public const string Voided = "voided";
}

public static class PaymentMethods
{
    public const string Cash = "cash";
    public const string Card = "card";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Cash, Card
    };
}

public static class PaymentStatuses
{
    public const string Completed = "completed";
    public const string Reversed = "reversed";
}

public static class PrescriptionSources
{
    public const string Paper = "paper";
    public const string ManualEntry = "manual_entry";
    public const string Other = "other";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Paper, ManualEntry, Other
    };
}

public static class PrescriptionStatuses
{
    public const string PendingReview = "pending_review";
    public const string Ready = "ready";
    public const string PartiallyDispensed = "partially_dispensed";
    public const string Dispensed = "dispensed";
    public const string AwaitingStock = "awaiting_stock";
    public const string AwaitingClarification = "awaiting_clarification";
    public const string Cancelled = "cancelled";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        PendingReview, Ready, PartiallyDispensed, Dispensed,
        AwaitingStock, AwaitingClarification, Cancelled
    };
}

public static class DispenseStatuses
{
    public const string Completed = "completed";
    public const string Cancelled = "cancelled";
}

public static class ReturnStatuses
{
    public const string Completed = "completed";
    public const string Cancelled = "cancelled";
}

public static class StockDispositions
{
    public const string Quarantine = "quarantine";
    public const string Wastage = "wastage";
    public const string RestockEligible = "restock_eligible";
    public const string NoStockReturn = "no_stock_return";

    public static readonly HashSet<string> All = new(StringComparer.Ordinal)
    {
        Quarantine, Wastage, RestockEligible, NoStockReturn
    };
}

public static class CurrencyCodes
{
    public const string Egp = "EGP";
}

public static class CairoClock
{
    private static readonly TimeZoneInfo CairoTz = ResolveCairoTimeZone();

    private static TimeZoneInfo ResolveCairoTimeZone()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById("Africa/Cairo"); }
        catch
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time"); }
            catch { return TimeZoneInfo.CreateCustomTimeZone("Africa/Cairo", TimeSpan.FromHours(2), "Africa/Cairo", "EET"); }
        }
    }

    public static DateOnly TodayInCairo() => DateInCairo(DateTime.UtcNow);

    public static DateOnly DateInCairo(DateTime utc) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(utc, CairoTz));

    public static DateTime StartOfDayUtc(DateOnly day)
    {
        var local = day.ToDateTime(TimeOnly.MinValue);
        if (CairoTz.IsInvalidTime(local)) local = local.AddHours(1);
        return TimeZoneInfo.ConvertTimeToUtc(local, CairoTz);
    }
}
