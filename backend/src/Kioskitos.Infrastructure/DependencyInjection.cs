using Kioskitos.Application.Auth;
using Kioskitos.Application.Users;
using Kioskitos.Infrastructure.Auth;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Infrastructure.GoogleCalendar;
using Microsoft.AspNetCore.DataProtection;
using Kioskitos.Application.Clients;
using Kioskitos.Application.ProjectProgress;
using Kioskitos.Application.Projects;
using Kioskitos.Application.StageNames;
using Kioskitos.Application.Tags;
using Kioskitos.Application.ProjectTasks;
using Kioskitos.Application.Events;

namespace Kioskitos.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("Default");

        services.AddDbContext<AppDbContext>(options =>
        {
            if (string.IsNullOrWhiteSpace(connectionString))
            {
                throw new InvalidOperationException(
                    "ConnectionStrings__Default must be configured.");
            }

            options.UseNpgsql(connectionString);
        });

        services.Configure<JwtOptions>(configuration.GetSection("Jwt"));
        services.Configure<GoogleOptions>(configuration.GetSection("Google"));

        services.AddScoped<IUserRepository, UserRepository>();
        services.AddSingleton<IGoogleTokenValidator, GoogleTokenValidator>();
        services.AddSingleton<IJwtTokenGenerator, JwtTokenGenerator>();

        services.AddDataProtection()
    .SetApplicationName("Kioskitos")
    .PersistKeysToDbContext<AppDbContext>();

        services.AddScoped<IGoogleCalendarConnectionRepository, GoogleCalendarConnectionRepository>();
        services.AddSingleton<ITokenProtector, DataProtectionTokenProtector>();
        services.AddSingleton<GoogleCalendarGateway>();
        services.AddSingleton<IGoogleCalendarGateway>(sp => sp.GetRequiredService<GoogleCalendarGateway>());
        services.AddSingleton<IGoogleCalendarEventGateway>(sp => sp.GetRequiredService<GoogleCalendarGateway>());
        services.AddSingleton<IGoogleCalendarEventDeleter>(sp => sp.GetRequiredService<GoogleCalendarGateway>());
        services.AddScoped<IClientRepository, ClientRepository>();
        services.AddScoped<IClientOwnershipChecker, ClientOwnershipChecker>();
        services.AddScoped<IProjectRepository, ProjectRepository>();
        services.AddScoped<ITagRepository, TagRepository>();
        services.AddScoped<IStageNameRepository, StageNameRepository>();
        services.AddScoped<IProjectTaskRepository, ProjectTaskRepository>();
        services.AddScoped<IUserTaskReader, UserTaskReader>();
        services.AddScoped<ICalendarEventRepository, CalendarEventRepository>();
        services.AddScoped<IEventLinkResolver, EventLinkResolver>();
        services.AddScoped<IProjectProgressReader, ProjectProgressReader>();

        return services;
    }
}