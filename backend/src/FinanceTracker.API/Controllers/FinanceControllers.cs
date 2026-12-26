using FinanceTracker.Application.Common.Models;
using FinanceTracker.Application.Features.Accounts;
using FinanceTracker.Application.Features.Budgets;
using FinanceTracker.Application.Features.Categories;
using FinanceTracker.Application.Features.Recurring;
using FinanceTracker.Application.Features.Transactions;
using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FinanceTracker.API.Controllers;

// Read endpoints: any authenticated non-viewer role (CanViewReports). Write endpoints: CanWrite.
// The optional ?userId lets Admin/Accountant operate on another user's books.

[Authorize(Policy = Policies.CanViewReports)]
public sealed class AccountsController : ApiControllerBase
{
    private readonly IAccountService _svc;
    public AccountsController(IAccountService svc) => _svc = svc;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<AccountDto>>> GetAll([FromQuery] Guid? userId, [FromQuery] bool includeArchived, CancellationToken ct) =>
        Ok(await _svc.GetAllAsync(userId, includeArchived, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<AccountDto>> Get(Guid id, CancellationToken ct) => Ok(await _svc.GetByIdAsync(id, ct));

    [HttpPost, Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<AccountDto>> Create(UpsertAccountRequest request, [FromQuery] Guid? userId, CancellationToken ct)
    {
        var dto = await _svc.CreateAsync(request, userId, ct);
        return CreatedAtAction(nameof(Get), new { id = dto.Id, version = "1" }, dto);
    }

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<AccountDto>> Update(Guid id, UpsertAccountRequest request, CancellationToken ct) =>
        Ok(await _svc.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _svc.DeleteAsync(id, ct);
        return NoContent();
    }
}

[Authorize(Policy = Policies.CanViewReports)]
public sealed class CategoriesController : ApiControllerBase
{
    private readonly ICategoryService _svc;
    public CategoriesController(ICategoryService svc) => _svc = svc;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CategoryDto>>> GetTree([FromQuery] Guid? userId, [FromQuery] TransactionType? type, CancellationToken ct) =>
        Ok(await _svc.GetTreeAsync(userId, type, ct));

    [HttpPost, Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<CategoryDto>> Create(UpsertCategoryRequest request, [FromQuery] Guid? userId, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await _svc.CreateAsync(request, userId, ct));

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<CategoryDto>> Update(Guid id, UpsertCategoryRequest request, CancellationToken ct) =>
        Ok(await _svc.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _svc.DeleteAsync(id, ct);
        return NoContent();
    }
}

[Authorize(Policy = Policies.CanViewReports)]
public sealed class TransactionsController : ApiControllerBase
{
    private readonly ITransactionService _svc;
    public TransactionsController(ITransactionService svc) => _svc = svc;

    [HttpGet]
    public async Task<ActionResult<PagedResult<TransactionDto>>> Get([FromQuery] TransactionQuery query, CancellationToken ct) =>
        Ok(await _svc.GetPagedAsync(query, ct));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<TransactionDto>> GetById(Guid id, CancellationToken ct) => Ok(await _svc.GetByIdAsync(id, ct));

    [HttpPost, Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<TransactionDto>> Create(UpsertTransactionRequest request, [FromQuery] Guid? userId, CancellationToken ct)
    {
        var dto = await _svc.CreateAsync(request, userId, ct);
        return CreatedAtAction(nameof(GetById), new { id = dto.Id, version = "1" }, dto);
    }

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<TransactionDto>> Update(Guid id, UpsertTransactionRequest request, CancellationToken ct) =>
        Ok(await _svc.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _svc.DeleteAsync(id, ct);
        return NoContent();
    }

    /// <summary>CSV export honouring the same filters as the list endpoint.</summary>
    [HttpGet("export"), Produces("text/csv")]
    public async Task<IActionResult> Export([FromQuery] TransactionQuery query, CancellationToken ct) =>
        FileResult(await _svc.ExportCsvAsync(query, ct));

    /// <summary>CSV columns: Date, Type, Amount, Account, Category, Description, Notes (optional).</summary>
    [HttpPost("import"), Authorize(Policy = Policies.CanWrite), RequestSizeLimit(5 * 1024 * 1024)]
    public async Task<ActionResult<ImportResult>> Import(IFormFile file, [FromQuery] Guid? userId, CancellationToken ct)
    {
        if (file is null || file.Length == 0) return BadRequest(new ProblemDetails { Title = "Please upload a CSV file." });
        await using var stream = file.OpenReadStream();
        return Ok(await _svc.ImportCsvAsync(stream, userId, ct));
    }

    [HttpPost("{id:guid}/attachments"), Authorize(Policy = Policies.CanWrite), RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<ActionResult<AttachmentDto>> UploadAttachment(Guid id, IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0) return BadRequest(new ProblemDetails { Title = "Please choose a file." });
        await using var stream = file.OpenReadStream();
        return Ok(await _svc.AddAttachmentAsync(id, stream, file.FileName, file.ContentType, file.Length, ct));
    }

    [HttpGet("attachments/{attachmentId:guid}")]
    public async Task<IActionResult> DownloadAttachment(Guid attachmentId, CancellationToken ct)
    {
        var (content, type, name) = await _svc.GetAttachmentAsync(attachmentId, ct);
        return File(content, type, name);
    }

    [HttpDelete("attachments/{attachmentId:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<IActionResult> DeleteAttachment(Guid attachmentId, CancellationToken ct)
    {
        await _svc.DeleteAttachmentAsync(attachmentId, ct);
        return NoContent();
    }
}

[Authorize(Policy = Policies.CanViewReports)]
public sealed class BudgetsController : ApiControllerBase
{
    private readonly IBudgetService _svc;
    public BudgetsController(IBudgetService svc) => _svc = svc;

    /// <summary>Budgets for a year (and optionally month). Includes spent/remaining/status.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<BudgetDto>>> Get([FromQuery] int year, [FromQuery] int? month, [FromQuery] Guid? userId, CancellationToken ct) =>
        Ok(await _svc.GetAsync(userId, year == 0 ? DateTime.UtcNow.Year : year, month, ct));

    [HttpPost, Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<BudgetDto>> Create(UpsertBudgetRequest request, [FromQuery] Guid? userId, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await _svc.CreateAsync(request, userId, ct));

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<BudgetDto>> Update(Guid id, UpsertBudgetRequest request, CancellationToken ct) =>
        Ok(await _svc.UpdateAsync(id, request, ct));

    [HttpDelete("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _svc.DeleteAsync(id, ct);
        return NoContent();
    }
}

[Route("api/v{version:apiVersion}/recurring")]
[Authorize(Policy = Policies.CanViewReports)]
public sealed class RecurringController : ApiControllerBase
{
    private readonly IRecurringTransactionService _svc;
    public RecurringController(IRecurringTransactionService svc) => _svc = svc;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<RecurringTransactionDto>>> GetAll([FromQuery] Guid? userId, CancellationToken ct) =>
        Ok(await _svc.GetAllAsync(userId, ct));

    [HttpPost, Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<RecurringTransactionDto>> Create(UpsertRecurringRequest request, [FromQuery] Guid? userId, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await _svc.CreateAsync(request, userId, ct));

    [HttpPut("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<RecurringTransactionDto>> Update(Guid id, UpsertRecurringRequest request, CancellationToken ct) =>
        Ok(await _svc.UpdateAsync(id, request, ct));

    [HttpPost("{id:guid}/skip"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<RecurringTransactionDto>> Skip(Guid id, CancellationToken ct) => Ok(await _svc.SkipNextAsync(id, ct));

    [HttpDelete("{id:guid}"), Authorize(Policy = Policies.CanWrite)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _svc.DeleteAsync(id, ct);
        return NoContent();
    }
}
