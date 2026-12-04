// Starts ByteBait's browser client, mounts its root component, and registers shared services.
// The API and database remain separate; this entry point only configures the WebAssembly app.
using Microsoft.AspNetCore.Components.Web;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;
using ByteBait.Client;
using ByteBait.Client.Accounts;
using ByteBait.Client.Admin;
using ByteBait.Client.Aquarium;
using ByteBait.Client.Casts;
using ByteBait.Client.Hub;
using ByteBait.Client.Opla;
using ByteBait.Client.Weather;
using Microsoft.AspNetCore.Components.Authorization;

var builder = WebAssemblyHostBuilder.CreateDefault(args);
builder.RootComponents.Add<App>("#app");
builder.RootComponents.Add<HeadOutlet>("head::after");

// LoginExpiredHandler notices when the API answers 401 (S2.14)
builder.Services.AddScoped(sp => new HttpClient(new LoginExpiredHandler(sp)) { BaseAddress = new Uri(builder.HostEnvironment.BaseAddress) });

// Who is logged in, read from GET /api/account/me (S2.14)
builder.Services.AddAuthorizationCore();
builder.Services.AddCascadingAuthenticationState();
builder.Services.AddScoped<PlayerAuthenticationStateProvider>();
builder.Services.AddScoped<AuthenticationStateProvider>(sp => sp.GetRequiredService<PlayerAuthenticationStateProvider>());
builder.Services.AddScoped<AccountClient>();
builder.Services.AddScoped<CatchClient>();

// The admin panel (S2.11). The API checks the admin role on every call.
builder.Services.AddScoped<AdminClient>();
builder.Services.AddScoped<AquariumClient>();

// The hub (S3.5): sell fish and buy equipment
builder.Services.AddScoped<HubClient>();

// The Oplà's WiFi token (S3.9)
builder.Services.AddScoped<OplaWifiClient>();

// The lane's weather in the game (S3.3/S3.4)
builder.Services.AddScoped<WeatherClient>();

await builder.Build().RunAsync();
