namespace Kioskitos.Application.Common;

internal static class NameResolution
{
    /// <summary>Trims the names and drops repeated ones (ignoring case), keeping the first occurrence.</summary>
    public static IReadOnlyList<string> Clean(IReadOnlyList<string> names) => names
        .Select(n => n.Trim())
        .Distinct(StringComparer.OrdinalIgnoreCase)
        .ToList();

    /// <summary>Reuses the user's existing entities with those names (ignoring case) and creates the missing ones.</summary>
    public static async Task<IReadOnlyList<T>> ResolveAsync<T>(
        IReadOnlyList<string> names,
        Func<IReadOnlyList<string>, Task<IReadOnlyList<T>>> findExisting,
        Func<string, T> create,
        Func<T, Task> add,
        Func<T, string> nameOf)
    {
        if (names.Count == 0)
        {
            return [];
        }

        var existing = await findExisting(names);
        var resolved = new List<T>(names.Count);

        foreach (var name in names)
        {
            var entity = existing.FirstOrDefault(e =>
                string.Equals(nameOf(e), name, StringComparison.OrdinalIgnoreCase));

            if (entity is null)
            {
                entity = create(name);
                await add(entity);
            }

            resolved.Add(entity);
        }

        return resolved;
    }

    /// <summary>True if every name is non-blank and fits <paramref name="maxLength"/> once trimmed.</summary>
    public static bool AreValid(IReadOnlyList<string> names, int maxLength) =>
        names.All(n => !string.IsNullOrWhiteSpace(n) && n.Trim().Length <= maxLength);
}