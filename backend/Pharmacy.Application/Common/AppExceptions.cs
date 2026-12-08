namespace Pharmacy.Application.Common;

public class AppException : Exception
{
    public int StatusCode { get; }
    public string Code { get; }
    public IDictionary<string, string>? FieldErrors { get; }

    public AppException(int statusCode, string code, string message, IDictionary<string, string>? fieldErrors = null)
        : base(message)
    {
        StatusCode = statusCode;
        Code = code;
        FieldErrors = fieldErrors;
    }

    public static AppException BadRequest(string message, string code = "BAD_REQUEST") =>
        new(400, code, message);

    public static AppException Unauthorized(string message = "Authentication is required.") =>
        new(401, "UNAUTHORIZED", message);

    public static AppException Forbidden(string message = "You do not have permission to perform this action.") =>
        new(403, "FORBIDDEN", message);

    public static AppException NotFound(string message = "The requested resource was not found.") =>
        new(404, "NOT_FOUND", message);

    public static AppException Conflict(string message, string code = "CONFLICT", IDictionary<string, string>? fieldErrors = null) =>
        new(409, code, message, fieldErrors);

    public static AppException Validation(string message, IDictionary<string, string> fieldErrors) =>
        new(422, "VALIDATION_ERROR", message, fieldErrors);

    public static AppException Validation(string field, string error) =>
        new(422, "VALIDATION_ERROR", "Check the highlighted fields.", new Dictionary<string, string> { [field] = error });
}
