namespace FinanceTracker.Application.Common.Exceptions;

/// <summary>Base for exceptions the global middleware converts into ProblemDetails.</summary>
public abstract class AppException : Exception
{
    protected AppException(string message) : base(message) { }
    public abstract int StatusCode { get; }
}

public sealed class NotFoundException : AppException
{
    public NotFoundException(string entity, object key) : base($"{entity} '{key}' was not found.") { }
    public override int StatusCode => 404;
}

public sealed class ForbiddenException : AppException
{
    public ForbiddenException(string message = "You do not have permission to perform this action.") : base(message) { }
    public override int StatusCode => 403;
}

public sealed class UnauthorizedException : AppException
{
    public UnauthorizedException(string message = "Invalid credentials.") : base(message) { }
    public override int StatusCode => 401;
}

public sealed class ConflictException : AppException
{
    public ConflictException(string message) : base(message) { }
    public override int StatusCode => 409;
}

public sealed class BadRequestException : AppException
{
    public BadRequestException(string message) : base(message) { }
    public override int StatusCode => 400;
}

/// <summary>Field-level validation failures (FluentValidation or domain rules).</summary>
public sealed class RequestValidationException : AppException
{
    public RequestValidationException(IDictionary<string, string[]> errors)
        : base("One or more validation errors occurred.") => Errors = errors;

    public IDictionary<string, string[]> Errors { get; }
    public override int StatusCode => 400;
}
