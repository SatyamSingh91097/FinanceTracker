# Build from the backend/ folder:  docker build -t finance-tracker-api .
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY Directory.Build.props FinanceTracker.sln ./
COPY src/FinanceTracker.Domain/*.csproj src/FinanceTracker.Domain/
COPY src/FinanceTracker.Application/*.csproj src/FinanceTracker.Application/
COPY src/FinanceTracker.Infrastructure/*.csproj src/FinanceTracker.Infrastructure/
COPY src/FinanceTracker.API/*.csproj src/FinanceTracker.API/
COPY tests/FinanceTracker.UnitTests/*.csproj tests/FinanceTracker.UnitTests/
RUN dotnet restore
COPY . .
RUN dotnet publish src/FinanceTracker.API/FinanceTracker.API.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "FinanceTracker.API.dll"]
