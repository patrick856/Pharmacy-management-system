using System.Text.Json;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Pharmacy.Api.Middleware;
using Pharmacy.Application.Common;
using Pharmacy.Application.Interfaces;
using Pharmacy.Application.Services;
using Pharmacy.Domain.Constants;
using Pharmacy.Infrastructure.Persistence;
using Pharmacy.Infrastructure.Search;
using Pharmacy.Infrastructure.Security;

var builder = WebApplication.CreateBuilder(args);

const string frontendCorsPolicy = "HostedFrontend";
const string productionFrontendOrigin = "https://frontend-taupe-nine-tp442azw87.vercel.app";
var frontendOrigin = builder.Configuration["Pharmacy:FrontendOrigin"]?.Trim().TrimEnd('/')
    ?? (builder.Environment.IsProduction() ? productionFrontendOrigin : null);
var allowHostedFrontend = !string.IsNullOrEmpty(frontendOrigin);
if (allowHostedFrontend)
{
    if (!Uri.TryCreate(frontendOrigin, UriKind.Absolute, out var origin)
        || origin.Scheme != Uri.UriSchemeHttps
        || origin.AbsolutePath != "/"
        || origin.UserInfo != ""
        || origin.Query != ""
        || origin.Fragment != "")
    {
        throw new InvalidOperationException("Pharmacy:FrontendOrigin must be an HTTPS origin without a path.");
    }

    builder.Services.AddCors(options => options.AddPolicy(frontendCorsPolicy, policy => policy
        .WithOrigins(origin.GetLeftPart(UriPartial.Authority))
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials()));
}

var cookieSameSite = allowHostedFrontend ? SameSiteMode.None : SameSiteMode.Lax;
var cookieSecurePolicy = builder.Environment.IsDevelopment() && !allowHostedFrontend
    ? CookieSecurePolicy.SameAsRequest
    : CookieSecurePolicy.Always;

builder.Services.AddControllersWithViews()
    .AddMvcOptions(options => options.Filters.Add(new AutoValidateAntiforgeryTokenAttribute()))
    .AddJsonOptions(opts =>
    {
        opts.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    });

builder.Services.AddOpenApi();

var connectionString = builder.Configuration.GetConnectionString("PharmacyDb")
    ?? throw new InvalidOperationException("ConnectionStrings:PharmacyDb is required.");

builder.Services.AddDbContext<PharmacyDbContext>(opt =>
    opt.UseSqlServer(connectionString));
builder.Services.AddScoped<IPharmacyDbContext>(sp => sp.GetRequiredService<PharmacyDbContext>());

// Session and antiforgery cookies use the same site and HTTPS policy.
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "pharmacy.session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = cookieSameSite;
        options.Cookie.SecurePolicy = cookieSecurePolicy;
        options.SlidingExpiration = true;
        options.ExpireTimeSpan = TimeSpan.FromHours(8);
        options.Events = new CookieAuthenticationEvents
        {
            OnRedirectToLogin = ctx =>
            {
                ctx.Response.StatusCode = 401;
                ctx.Response.ContentType = "application/json";
                var payload = new ApiErrorEnvelope(new ApiErrorDetail("UNAUTHORIZED", "Sign in to continue.", null, ctx.HttpContext.TraceIdentifier));
                return ctx.Response.WriteAsJsonAsync(payload);
            },
            OnRedirectToAccessDenied = ctx =>
            {
                ctx.Response.StatusCode = 403;
                ctx.Response.ContentType = "application/json";
                var payload = new ApiErrorEnvelope(new ApiErrorDetail("FORBIDDEN", "You do not have permission to perform this action.", null, ctx.HttpContext.TraceIdentifier));
                return ctx.Response.WriteAsJsonAsync(payload);
            }
        };
    });

builder.Services.AddAuthorizationBuilder()
    .AddPolicy("AdminOnly", p => p.RequireRole(RoleNames.Admin))
    .AddPolicy("PharmacistOnly", p => p.RequireRole(RoleNames.Pharmacist))
    .AddPolicy("InventoryOnly", p => p.RequireRole(RoleNames.Inventory))
    .AddPolicy("AdminOrInventory", p => p.RequireRole(RoleNames.Admin, RoleNames.Inventory))
    .AddPolicy("AdminOrPharmacist", p => p.RequireRole(RoleNames.Admin, RoleNames.Pharmacist))
    .AddPolicy("AnyRole", p => p.RequireRole(RoleNames.Admin, RoleNames.Pharmacist, RoleNames.Inventory));

builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "pharmacy.csrf";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = cookieSameSite;
    options.Cookie.SecurePolicy = cookieSecurePolicy;
});

// Domain & Application Services
builder.Services.AddSingleton<IAvlProductIndex, AvlProductIndexService>();
builder.Services.AddScoped<IPasswordService, PasswordService>();
builder.Services.AddScoped<IAuditService, AuditService>();
builder.Services.AddScoped<IIdempotencyService, IdempotencyService>();
builder.Services.AddScoped<ProductService>();
builder.Services.AddScoped<PurchasingService>();
builder.Services.AddScoped<InventoryService>();
builder.Services.AddScoped<SalesService>();
builder.Services.AddScoped<PrescriptionService>();
builder.Services.AddScoped<ReportService>();
builder.Services.AddScoped<UserManagementService>();

var app = builder.Build();

app.UseMiddleware<ExceptionHandlingMiddleware>();

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
else
{
    app.MapOpenApi();
}

if (allowHostedFrontend)
{
    app.UseCors(frontendCorsPolicy);
}

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

// Startup: optional seed + mandatory AVL exact-key index rebuild from SQL Server
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<PharmacyDbContext>();
    var passwords = scope.ServiceProvider.GetRequiredService<IPasswordService>();
    var avl = scope.ServiceProvider.GetRequiredService<IAvlProductIndex>();

    await db.Database.MigrateAsync();
    if (app.Configuration.GetValue<bool>("Pharmacy:SeedDemoData"))
    {
        await DatabaseSeeder.SeedAsync(db, passwords);
    }

    if (await db.Database.CanConnectAsync())
    {
        await avl.RebuildFromDatabaseAsync(db);
    }
}

app.Run();

public partial class Program { }
