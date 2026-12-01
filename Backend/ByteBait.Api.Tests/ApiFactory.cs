using System.Net;
using System.Text;
using ByteBait.Api.Weather;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// Starts the API in memory for the tests.
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    // Set by CI to its Postgres container. User-secrets are never read here, so the tests can't write to Neon.
    public static string? ConnectionString => Environment.GetEnvironmentVariable("ConnectionStrings__Default");

    public static bool HasDatabase => !string.IsNullOrWhiteSpace(ConnectionString);

    // Open-Meteo for this host. It answers 503 until a test sets the weather, so the tests never call the real
    // Open-Meteo (a cast on lanes 1-4 fetches the weather, S3.4). Tests can still replace the handler themselves.
    public OpenMeteoStub OpenMeteo { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // Not "Development", so user-secrets are not loaded
        builder.UseEnvironment("Testing");

        // Blazor files from Frontend/ByteBait.Client are only found automatically in Development
        builder.UseStaticWebAssets();

        // Validation tests never reach the database, so they can run without one
        builder.UseSetting("ConnectionStrings:Default", HasDatabase ? ConnectionString : "Host=localhost;Database=unused");

        builder.ConfigureTestServices(services =>
            services.AddHttpClient(OpenMeteoClient.HttpClientName).ConfigurePrimaryHttpMessageHandler(() => OpenMeteo));

        // Otherwise every start waits for a database that is not there, to read the cookie keys
        if (!HasDatabase)
        {
            builder.ConfigureTestServices(services =>
                services.PostConfigure<KeyManagementOptions>(options => options.XmlRepository = null));
        }
    }
}

// Answers Open-Meteo's forecast call with the JSON a test sets, or 503 until then
public sealed class OpenMeteoStub : HttpMessageHandler
{
    private volatile string? _json;

    public void RespondWith(string json) => _json = json;

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var json = _json;
        return Task.FromResult(json is null
            ? new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
            : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") });
    }
}
