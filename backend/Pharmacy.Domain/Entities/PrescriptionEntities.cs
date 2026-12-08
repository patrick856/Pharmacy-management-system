using Pharmacy.Domain.Constants;

namespace Pharmacy.Domain.Entities;

public sealed class Patient
{
    public long PatientId { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public DateOnly? DateOfBirth { get; set; }
    public long? GuardianPatientId { get; set; }
    public DateTime CreatedAt { get; set; }
    public bool IsActive { get; set; } = true;

    public Patient? GuardianPatient { get; set; }
}

public sealed class Prescriber
{
    public long PrescriberId { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public string? ProfessionalReference { get; set; }
    public string? ContactDetails { get; set; }
}

public sealed class Prescription
{
    public long PrescriptionId { get; set; }
    public long PatientId { get; set; }
    public long? PrescriberId { get; set; }
    public long CreatedBy { get; set; }
    public long? ReviewedBy { get; set; }
    public DateOnly? IssueDate { get; set; }
    public string Source { get; set; } = PrescriptionSources.Paper;
    public string PrescriptionStatus { get; set; } = PrescriptionStatuses.PendingReview;
    public DateTime CreatedAt { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string? ReviewNote { get; set; }

    public Patient Patient { get; set; } = null!;
    public Prescriber? Prescriber { get; set; }
    public UserAccount CreatedByUser { get; set; } = null!;
    public UserAccount? ReviewedByUser { get; set; }
    public ICollection<PrescriptionLine> Lines { get; set; } = new List<PrescriptionLine>();
    public ICollection<Dispense> Dispenses { get; set; } = new List<Dispense>();
}

public sealed class PrescriptionLine
{
    public long PrescriptionLineId { get; set; }
    public long PrescriptionId { get; set; }
    public long? ProductId { get; set; }
    public string PrescribedItemText { get; set; } = string.Empty;
    public string DirectionsText { get; set; } = string.Empty;
    public decimal QuantityPrescribed { get; set; }
    public string LineStatus { get; set; } = PrescriptionStatuses.PendingReview;

    public Prescription Prescription { get; set; } = null!;
    public Product? Product { get; set; }
    public ICollection<DispenseLine> DispenseLines { get; set; } = new List<DispenseLine>();
}

public sealed class Dispense
{
    public long DispenseId { get; set; }
    public long PrescriptionId { get; set; }
    public long DispensedBy { get; set; }
    public string DispenseStatus { get; set; } = DispenseStatuses.Completed;
    public DateTime DispensedAt { get; set; }
    public string? Notes { get; set; }

    public Prescription Prescription { get; set; } = null!;
    public UserAccount DispensedByUser { get; set; } = null!;
    public ICollection<DispenseLine> Lines { get; set; } = new List<DispenseLine>();
}

public sealed class DispenseLine
{
    public long DispenseLineId { get; set; }
    public long DispenseId { get; set; }
    public long PrescriptionLineId { get; set; }
    public long ProductId { get; set; }
    public decimal QuantityDispensed { get; set; }
    public string DescriptionSnapshot { get; set; } = string.Empty;

    public Dispense Dispense { get; set; } = null!;
    public PrescriptionLine PrescriptionLine { get; set; } = null!;
    public Product Product { get; set; } = null!;
    public ICollection<DispenseBatchAllocation> Allocations { get; set; } = new List<DispenseBatchAllocation>();
}

public sealed class DispenseBatchAllocation
{
    public long DispenseAllocationId { get; set; }
    public long DispenseLineId { get; set; }
    public long BatchId { get; set; }
    public decimal QuantityAllocated { get; set; }
    public long StockMovementId { get; set; }

    public DispenseLine DispenseLine { get; set; } = null!;
    public Batch Batch { get; set; } = null!;
    public StockMovement StockMovement { get; set; } = null!;
}
