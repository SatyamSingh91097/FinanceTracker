using ClosedXML.Excel;
using FinanceTracker.Application.Features.Reports;
using FinanceTracker.Domain.Enums;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace FinanceTracker.Infrastructure.Services;

/// <summary>
/// QuestPDF (fluent, no HTML engine, MIT-style community licence for revenue under $1M) for PDF and
/// ClosedXML (OpenXML wrapper, no Office install needed) for Excel.
/// </summary>
public sealed class ReportExporter : IReportExporter
{
    private const string Brand = "#4F46E5";

    static ReportExporter() => QuestPDF.Settings.License = LicenseType.Community;

    public byte[] ToPdf(ReportDto r)
    {
        string M(decimal v) => $"{r.Currency} {v:N2}";

        return Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(32);
            page.DefaultTextStyle(t => t.FontSize(9.5f).FontColor(Colors.Grey.Darken4));

            page.Header().PaddingBottom(12).Row(row =>
            {
                row.RelativeItem().Column(c =>
                {
                    c.Item().Text("Finance Report").FontSize(20).SemiBold().FontColor(Brand);
                    c.Item().Text($"{r.OwnerName} · {r.From:dd MMM yyyy} – {r.To:dd MMM yyyy}").FontColor(Colors.Grey.Darken1);
                });
                row.ConstantItem(140).AlignRight().Text($"Generated {DateTime.UtcNow:dd MMM yyyy HH:mm} UTC").FontSize(8).FontColor(Colors.Grey.Medium);
            });

            page.Content().Column(col =>
            {
                col.Spacing(16);
                col.Item().Row(row =>
                {
                    row.Spacing(8);
                    row.RelativeItem().Element(c => Kpi(c, "Income", M(r.TotalIncome), Colors.Green.Darken2));
                    row.RelativeItem().Element(c => Kpi(c, "Expenses", M(r.TotalExpense), Colors.Red.Darken2));
                    row.RelativeItem().Element(c => Kpi(c, "Net", M(r.Net), Brand));
                    row.RelativeItem().Element(c => Kpi(c, "Savings rate", $"{r.SavingsRate:N1}%", Colors.Blue.Darken2));
                });

                col.Item().Element(c => Section(c, "By category"));
                col.Item().Table(t =>
                {
                    t.ColumnsDefinition(c => { c.RelativeColumn(3); c.RelativeColumn(1.2f); c.RelativeColumn(); c.RelativeColumn(1.6f); c.RelativeColumn(); });
                    Header(t, "Category", "Type", "Count", "Amount", "%");
                    foreach (var x in r.ByCategory)
                    {
                        Cell(t, x.ParentCategory is null ? x.Category : $"{x.ParentCategory} › {x.Category}");
                        Cell(t, x.Type.ToString());
                        Cell(t, x.Count.ToString(), right: true);
                        Cell(t, M(x.Amount), right: true, color: x.Type == TransactionType.Income ? (string)Colors.Green.Darken2 : null);
                        Cell(t, $"{x.Percent:N1}%", right: true);
                    }
                });

                col.Item().Element(c => Section(c, "By month"));
                col.Item().Table(t =>
                {
                    t.ColumnsDefinition(c => { c.RelativeColumn(2); c.RelativeColumn(); c.RelativeColumn(); c.RelativeColumn(); });
                    Header(t, "Month", "Income", "Expense", "Net");
                    foreach (var m in r.ByMonth)
                    {
                        Cell(t, m.Month); Cell(t, M(m.Income), true); Cell(t, M(m.Expense), true);
                        Cell(t, M(m.Net), true, m.Net < 0 ? Colors.Red.Darken2 : Colors.Green.Darken2);
                    }
                });

                col.Item().Element(c => Section(c, "By account"));
                col.Item().Table(t =>
                {
                    t.ColumnsDefinition(c => { c.RelativeColumn(2); c.RelativeColumn(); c.RelativeColumn(); c.RelativeColumn(); });
                    Header(t, "Account", "Income", "Expense", "Net");
                    foreach (var a in r.ByAccount) { Cell(t, a.Account); Cell(t, M(a.Income), true); Cell(t, M(a.Expense), true); Cell(t, M(a.Net), true); }
                });

                if (r.TopExpenses.Count > 0)
                {
                    col.Item().Element(c => Section(c, "Top 10 expenses"));
                    col.Item().Table(t =>
                    {
                        t.ColumnsDefinition(c => { c.RelativeColumn(1.2f); c.RelativeColumn(3); c.RelativeColumn(1.6f); c.RelativeColumn(1.6f); c.RelativeColumn(1.4f); });
                        Header(t, "Date", "Description", "Category", "Account", "Amount");
                        foreach (var e in r.TopExpenses)
                        { Cell(t, e.Date.ToString("dd MMM yy")); Cell(t, e.Description); Cell(t, e.Category); Cell(t, e.Account); Cell(t, M(e.Amount), true); }
                    });
                }
            });

            page.Footer().AlignCenter().Text(x =>
            {
                x.DefaultTextStyle(s => s.FontSize(8).FontColor(Colors.Grey.Medium));
                x.Span("Page "); x.CurrentPageNumber(); x.Span(" of "); x.TotalPages();
            });
        })).GeneratePdf();
    }

    public byte[] ToExcel(ReportDto r)
    {
        using var wb = new XLWorkbook();

        var s = wb.Worksheets.Add("Summary");
        s.Cell(1, 1).Value = "Finance Report";
        s.Cell(1, 1).Style.Font.SetBold().Font.SetFontSize(16).Font.SetFontColor(XLColor.FromHtml(Brand));
        s.Cell(2, 1).Value = $"{r.OwnerName} · {r.From:dd MMM yyyy} – {r.To:dd MMM yyyy} · {r.Currency}";
        var kpis = new (string Label, double Value, string Format)[]
        {
            ("Total income", (double)r.TotalIncome, "#,##0.00"), ("Total expense", (double)r.TotalExpense, "#,##0.00"),
            ("Net", (double)r.Net, "#,##0.00"), ("Savings rate %", (double)r.SavingsRate, "0.0"),
            ("Transactions", r.TransactionCount, "0"),
        };
        for (var i = 0; i < kpis.Length; i++)
        {
            s.Cell(4 + i, 1).Value = kpis[i].Label;
            s.Cell(4 + i, 1).Style.Font.SetBold();
            s.Cell(4 + i, 2).Value = kpis[i].Value;
            s.Cell(4 + i, 2).Style.NumberFormat.Format = kpis[i].Format;
        }
        s.Columns().AdjustToContents();

        AddTable(wb, "By Category", r.ByCategory.Select(x => new
        { x.Category, Parent = x.ParentCategory ?? "", Type = x.Type.ToString(), x.Count, Amount = (double)x.Amount, Percent = (double)x.Percent }));
        AddTable(wb, "By Month", r.ByMonth.Select(x => new { x.Month, Income = (double)x.Income, Expense = (double)x.Expense, Net = (double)x.Net }));
        AddTable(wb, "By Account", r.ByAccount.Select(x => new { x.Account, Income = (double)x.Income, Expense = (double)x.Expense, Net = (double)x.Net }));
        AddTable(wb, "Top Expenses", r.TopExpenses.Select(x => new
        { Date = x.Date.ToDateTime(TimeOnly.MinValue), x.Description, x.Category, x.Account, Amount = (double)x.Amount }));

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    private static void AddTable<T>(XLWorkbook wb, string name, IEnumerable<T> rows)
    {
        var ws = wb.Worksheets.Add(name);
        var list = rows.ToList();
        if (list.Count == 0) { ws.Cell(1, 1).Value = "No data for this period."; return; }
        var table = ws.Cell(1, 1).InsertTable(list, name.Replace(" ", ""), true);
        table.Theme = XLTableTheme.TableStyleMedium2;
        foreach (var col in table.Columns())
        {
            var header = col.FirstCell().GetString();
            if (header is "Amount" or "Income" or "Expense" or "Net") col.Style.NumberFormat.Format = "#,##0.00";
            if (header == "Date") col.Style.DateFormat.Format = "dd-mmm-yyyy";
        }
        ws.Columns().AdjustToContents();
    }

    private static void Kpi(IContainer c, string label, string value, string color) =>
        c.Border(1).BorderColor(Colors.Grey.Lighten2).Background(Colors.Grey.Lighten5).Padding(10).Column(col =>
        {
            col.Item().Text(label).FontSize(8).FontColor(Colors.Grey.Darken1);
            col.Item().Text(value).FontSize(13).SemiBold().FontColor(color);
        });

    private static void Section(IContainer c, string title) =>
        c.PaddingTop(4).Text(title).FontSize(12).SemiBold().FontColor(Colors.Grey.Darken3);

    private static void Header(TableDescriptor t, params string[] titles) => t.Header(h =>
    {
        for (var i = 0; i < titles.Length; i++)
        {
            var right = i > 0 && titles[i] is not ("Type" or "Description" or "Category" or "Account");
            var cell = h.Cell().Background(Colors.Grey.Lighten4).PaddingVertical(5).PaddingHorizontal(4);
            (right ? cell.AlignRight() : cell).Text(titles[i]).SemiBold().FontSize(8.5f);
        }
    });

    private static void Cell(TableDescriptor t, string text, bool right = false, string? color = null)
    {
        var c = t.Cell().BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten2).PaddingVertical(4).PaddingHorizontal(4);
        var span = (right ? c.AlignRight() : c).Text(text);
        if (color is not null) span.FontColor(color);
    }
}
