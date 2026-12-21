using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Kioskitos.API.Tests;

/// <summary>
/// Covers the behaviour the API needs behind the AWS load balancer: forwarded headers and CORS
/// for the deployed frontend origins.
/// </summary>
public sealed class DeploymentConfigurationTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    [Fact]
    public async Task ForwardedProtoHeader_SetsRequestSchemeToHttps()
    {
        using var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureServices(services =>
                services.AddSingleton<IStartupFilter, SchemeEchoStartupFilter>()))
            .CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, SchemeEchoStartupFilter.Path);
        request.Headers.Add("X-Forwarded-Proto", "https");
        request.Headers.Add("X-Forwarded-For", "203.0.113.10");

        using var response = await client.SendAsync(request);

        Assert.Equal("https", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("https://main.example.amplifyapp.com")]
    [InlineData("https://app.example.com")]
    public async Task Preflight_FromConfiguredOrigin_IsAllowed(string origin)
    {
        using var client = CreateClientWithFrontendUrl(
            "https://main.example.amplifyapp.com, https://app.example.com");

        using var response = await client.SendAsync(CreatePreflight(origin));

        Assert.True(response.Headers.TryGetValues("Access-Control-Allow-Origin", out var values));
        Assert.Equal(origin, Assert.Single(values));
    }

    [Fact]
    public async Task Preflight_FromUnknownOrigin_IsNotAllowed()
    {
        using var client = CreateClientWithFrontendUrl("https://main.example.amplifyapp.com");

        using var response = await client.SendAsync(CreatePreflight("https://evil.example.com"));

        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    private HttpClient CreateClientWithFrontendUrl(string frontendUrl) =>
        factory
            .WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, configuration) =>
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["FrontendUrl"] = frontendUrl
                })))
            .CreateClient();

    private static HttpRequestMessage CreatePreflight(string origin)
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/clients");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "GET");
        request.Headers.Add("Access-Control-Request-Headers", "authorization");
        return request;
    }

    // Appends a terminal middleware after the API pipeline, so requests that match no endpoint
    // report the scheme the API saw after UseForwardedHeaders ran.
    private sealed class SchemeEchoStartupFilter : IStartupFilter
    {
        public const string Path = "/test/request-scheme";

        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            next(app);
            app.Run(context => context.Response.WriteAsync(context.Request.Scheme));
        };
    }
}
