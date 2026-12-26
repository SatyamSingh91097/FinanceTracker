using System.Globalization;
using CsvHelper;
using CsvHelper.Configuration;
using CsvHelper.TypeConversion;
using FinanceTracker.Application.Features.Transactions;

namespace FinanceTracker.Infrastructure.Services;

public sealed class TransactionCsvService : ITransactionCsvService
{
    private static readonly string[] DateFormats = { "yyyy-MM-dd", "dd/MM/yyyy", "dd-MM-yyyy", "MM/dd/yyyy", "d/M/yyyy" };

    private sealed class RowMap : ClassMap<TransactionCsvRow>
    {
        public RowMap()
        {
            Map(r => r.Date).Name("Date").TypeConverterOption.Format(DateFormats);
            Map(r => r.Type).Name("Type");
            Map(r => r.Amount).Name("Amount");
            Map(r => r.Account).Name("Account");
            Map(r => r.Category).Name("Category");
            Map(r => r.Description).Name("Description");
            Map(r => r.Notes).Name("Notes").Optional();
        }
    }

    private static CsvConfiguration Config => new(CultureInfo.InvariantCulture)
    {
        TrimOptions = TrimOptions.Trim,
        MissingFieldFound = null,
        HeaderValidated = null,
        PrepareHeaderForMatch = args => args.Header.Trim().ToLowerInvariant(),
    };

    public byte[] Write(IEnumerable<TransactionCsvRow> rows)
    {
        using var ms = new MemoryStream();
        using (var writer = new StreamWriter(ms, new System.Text.UTF8Encoding(true)))
        using (var csv = new CsvWriter(writer, CultureInfo.InvariantCulture))
        {
            // The first configured format (yyyy-MM-dd) is used when writing.
            csv.Context.RegisterClassMap<RowMap>();
            csv.WriteRecords(rows);
        }
        return ms.ToArray();
    }

    public (IReadOnlyList<(int Line, TransactionCsvRow Row)> Rows, IReadOnlyList<string> Errors) Read(Stream stream)
    {
        var rows = new List<(int, TransactionCsvRow)>();
        var errors = new List<string>();
        using var reader = new StreamReader(stream);
        using var csv = new CsvReader(reader, Config);
        csv.Context.RegisterClassMap<RowMap>();

        if (!csv.Read() || !csv.ReadHeader())
        {
            errors.Add("The file is empty or has no header row.");
            return (rows, errors);
        }

        var required = new[] { "date", "type", "amount", "account", "category", "description" };
        var missing = required.Where(h => !csv.HeaderRecord!.Select(x => x.Trim().ToLowerInvariant()).Contains(h)).ToList();
        if (missing.Count > 0)
        {
            errors.Add($"Missing required column(s): {string.Join(", ", missing)}.");
            return (rows, errors);
        }

        while (csv.Read())
        {
            var line = csv.Parser.RawRow;
            try
            {
                rows.Add((line, csv.GetRecord<TransactionCsvRow>()));
            }
            catch (Exception ex) when (ex is TypeConverterException or CsvHelperException)
            {
                errors.Add($"Line {line}: could not parse row ({ex.GetType().Name.Replace("Exception", "")}).");
            }
        }
        return (rows, errors);
    }
}
