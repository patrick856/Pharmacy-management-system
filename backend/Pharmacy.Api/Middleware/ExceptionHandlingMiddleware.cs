using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Common;

namespace Pharmacy.Api.Middleware;

public sealed class ExceptionHandlingMiddleware
{
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (AppException ex)
        {
            await WriteErrorAsync(context, ex.StatusCode, ex.Code, ex.Message, ex.FieldErrors);
        }
        catch (DbUpdateConcurrencyException)
        {
            await WriteErrorAsync(context, 409, "CONCURRENCY_CONFLICT",
                "The stock or record changed while you were submitting. Refresh and try again.", null);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception for request {TraceId}", context.TraceIdentifier);
            await WriteErrorAsync(context, 500, "INTERNAL_SERVER_ERROR",
                "An unexpected error occurred. No internal details are exposed.", null);
        }
    }

    private static async Task WriteErrorAsync(
        HttpContext context, int statusCode, string code, string message, IDictionary<string, string>? fieldErrors)
    {
        if (context.Response.HasStarted) return;
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/json";

        var envelope = new ApiErrorEnvelope(new ApiErrorDetail(
            code, message, fieldErrors, context.TraceIdentifier));
        await context.Response.WriteAsync(JsonSerializer.Serialize(envelope, JsonOpts));
    }
}
