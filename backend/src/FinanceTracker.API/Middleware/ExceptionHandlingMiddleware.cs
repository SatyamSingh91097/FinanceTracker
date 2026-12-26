using FinanceTracker.Application.Common.Exceptions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.API.Middleware;

/// <summary>
/// Converts every exception into RFC 7807 ProblemDetails. Known AppExceptions keep their message;
/// unknown errors return a generic message plus a traceId so internals never leak to clients.
/// </summary>
public sealed class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;
    private readonly IHostEnvironment _env;

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger, IHostEnvironment env)
    {
        _next = next; _logger = logger; _env = env;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex) when (!context.Response.HasStarted)
        {
            await HandleAsync(context, ex);
        }
    }

    private async Task HandleAsync(HttpContext context, Exception ex)
    {
        ProblemDetails problem;
        switch (ex)
        {
            case RequestValidationException v:
                problem = new ValidationProblemDetails(v.Errors) { Status = 400, Title = v.Message };
                break;
            case AppException app:
                problem = new ProblemDetails { Status = app.StatusCode, Title = app.Message };
                break;
            case DbUpdateConcurrencyException:
                problem = new ProblemDetails { Status = 409, Title = "The record was modified by someone else. Reload and try again." };
                break;
            case OperationCanceledException when context.RequestAborted.IsCancellationRequested:
                context.Response.StatusCode = 499; // client closed request
                return;
            case FileNotFoundException:
                problem = new ProblemDetails { Status = 404, Title = "File not found." };
                break;
            default:
                _logger.LogError(ex, "Unhandled exception for {Method} {Path}", context.Request.Method, context.Request.Path);
                problem = new ProblemDetails
                {
                    Status = 500,
                    Title = "An unexpected error occurred.",
                    Detail = _env.IsDevelopment() ? ex.ToString() : null
                };
                break;
        }

        if (problem.Status is >= 400 and < 500)
            _logger.LogInformation("Request failed {Status}: {Title}", problem.Status, problem.Title);

        problem.Instance = context.Request.Path;
        problem.Extensions["traceId"] = context.TraceIdentifier;
        context.Response.StatusCode = problem.Status ?? 500;
        context.Response.ContentType = "application/problem+json";
        await context.Response.WriteAsJsonAsync(problem, problem.GetType());
    }
}
