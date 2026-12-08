using System.Security.Claims;
using Pharmacy.Application.Common;

namespace Pharmacy.Api.Middleware;

public static class ClaimsExtensions
{
    public static long GetUserId(this ClaimsPrincipal principal)
    {
        var raw = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!long.TryParse(raw, out var id))
            throw AppException.Unauthorized("Invalid user session.");
        return id;
    }

    public static string GetUserRole(this ClaimsPrincipal principal) =>
        principal.FindFirstValue(ClaimTypes.Role) ?? throw AppException.Unauthorized("Missing role claim.");
}
