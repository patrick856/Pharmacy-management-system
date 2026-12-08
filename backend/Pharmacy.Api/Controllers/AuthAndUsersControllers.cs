using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Pharmacy.Api.Middleware;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Application.Services;

namespace Pharmacy.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
public sealed class AuthController : ControllerBase
{
    private readonly IPharmacyDbContext _db;
    private readonly IPasswordService _passwords;
    private readonly IAuditService _audit;
    private readonly IAntiforgery _antiforgery;

    public AuthController(IPharmacyDbContext db, IPasswordService passwords, IAuditService audit, IAntiforgery antiforgery)
    {
        _db = db;
        _passwords = passwords;
        _audit = audit;
        _antiforgery = antiforgery;
    }

    [HttpGet("antiforgery")]
    [AllowAnonymous]
    public IActionResult GetAntiforgeryToken()
    {
        var tokens = _antiforgery.GetAndStoreTokens(HttpContext);
        return Ok(new ApiResponse<object>(new { token = tokens.RequestToken }));
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<LoginResponseDto>>> Login([FromBody] LoginRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Username) || string.IsNullOrWhiteSpace(req.Password))
            throw AppException.Unauthorized("Invalid username or password.");

        var norm = req.Username.Trim().ToLowerInvariant();
        var user = await _db.UserAccounts.Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Username == norm, ct);

        if (user is null || !_passwords.VerifyPassword(user, req.Password))
            throw AppException.Unauthorized("Invalid username or password.");

        if (!user.IsActive)
            throw AppException.Forbidden("This account is inactive. Contact an administrator.");

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.UserId.ToString()),
            new(ClaimTypes.Name, user.Username),
            new("full_name", user.FullName),
            new(ClaimTypes.Role, user.Role.RoleName)
        };

        var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
        await HttpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity));
        await _audit.RecordAsync(user.UserId, "auth.login", "user_account", user.UserId.ToString(), ct: ct);

        var dto = new CurrentUserDto(user.UserId.ToString(), user.Username, user.FullName, user.Role.RoleName);
        return Ok(new ApiResponse<LoginResponseDto>(new LoginResponseDto(dto)));
    }

    [HttpPost("logout")]
    [Authorize(Policy = "AnyRole")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        var userId = User.GetUserId();
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        await _audit.RecordAsync(userId, "auth.logout", "user_account", userId.ToString(), ct: ct);
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize(Policy = "AnyRole")]
    public ActionResult<ApiResponse<CurrentUserDto>> Me()
    {
        var dto = new CurrentUserDto(
            User.GetUserId().ToString(),
            User.Identity?.Name ?? string.Empty,
            User.FindFirst("full_name")?.Value ?? string.Empty,
            User.GetUserRole());
        return Ok(new ApiResponse<CurrentUserDto>(dto));
    }
}

[ApiController]
[Route("api/v1/users")]
[Authorize(Policy = "AdminOnly")]
public sealed class UsersController : ControllerBase
{
    private readonly UserManagementService _service;

    public UsersController(UserManagementService service) => _service = service;

    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<UserDto>>>> List(CancellationToken ct) =>
        Ok(new ApiResponse<IReadOnlyList<UserDto>>(await _service.ListAsync(ct)));

    [HttpPost]
    public async Task<ActionResult<ApiResponse<UserDto>>> Create([FromBody] CreateUserRequest req, CancellationToken ct)
    {
        var created = await _service.CreateAsync(req, User.GetUserId(), ct);
        return StatusCode(201, new ApiResponse<UserDto>(created));
    }

    [HttpPatch("{userId:long}")]
    public async Task<ActionResult<ApiResponse<UserDto>>> Update(long userId, [FromBody] UpdateUserRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<UserDto>(await _service.UpdateAsync(userId, req, User.GetUserId(), ct)));

    [HttpPost("{userId:long}/reset-password")]
    public async Task<IActionResult> ResetPassword(long userId, [FromBody] ResetPasswordRequest req, CancellationToken ct)
    {
        await _service.ResetPasswordAsync(userId, req, User.GetUserId(), ct);
        return NoContent();
    }
}
