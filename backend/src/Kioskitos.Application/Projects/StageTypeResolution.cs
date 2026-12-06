using Kioskitos.Application.StageNames;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

/// <summary>Turns the stage type typed by the user into a stage name, shared by adding and editing a stage.</summary>
internal static class StageTypeResolution
{
    /// <summary>
    /// Returns the user's stage name that matches <paramref name="typedName"/> ignoring case, or
    /// creates it on the fly. A new one is only added to the unit of work: the caller saves it.
    /// </summary>
    public static async Task<StageName> FindOrCreateAsync(
        IStageNameRepository stageNames, Guid userId, string typedName, CancellationToken ct)
    {
        var name = typedName.Trim();
        var existing = await stageNames.FindByNamesAsync(userId, [name], ct);
        var stageName = existing.FirstOrDefault(sn =>
            string.Equals(sn.Name, name, StringComparison.OrdinalIgnoreCase));

        if (stageName is null)
        {
            stageName = new StageName(userId, name);
            await stageNames.AddAsync(stageName, ct);
        }

        return stageName;
    }
}
