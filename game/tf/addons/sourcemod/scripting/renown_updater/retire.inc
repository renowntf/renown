#if defined _renown_updater_retire_included
    #endinput
#endif
#define _renown_updater_retire_included

// Files earlier packages had and this one has not. A ship or a release writes
// files and never removes one, so a dropped plugin left its gamedata,
// translations and configs behind (#268). configs/renown_retired.txt lists
// them, and tools/updater-pack.ts fails a release that still ships one.

#define RETIRED_LIST "addons/sourcemod/configs/renown_retired.txt"

bool g_Retired; // the list ran for this load

// Once per load, when the build runs: never during a trial, so a build that
// goes back finds the files it had.
void RetireFiles()
{
    if (g_Retired)
    {
        return;
    }
    g_Retired = true;
    File list = FileExists(RETIRED_LIST) ? OpenFile(RETIRED_LIST, "r") : null;
    if (list == null)
    {
        return;
    }
    char line[PLATFORM_MAX_PATH];
    while (list.ReadLine(line, sizeof(line)))
    {
        TrimString(line);
        int length = strlen(line);
        if (length == 0 || StrContains(line, "//") == 0)
        {
            continue;
        }
        bool folder = line[length - 1] == '/';
        if (folder)
        {
            line[length - 1] = '\0';
        }
        if (!CanRetire(line, folder))
        {
            LogError("%s names %s, a path this plugin never deletes", RETIRED_LIST, line);
            continue;
        }
        if (folder)
        {
            // Only an empty folder goes: a file nobody listed stays.
            if (DirExists(line) && RemoveDir(line))
            {
                LogMessage("Removed %s/, no Renown build has it any more", line);
            }
        }
        else if (FileExists(line))
        {
            if (DeleteFile(line))
            {
                LogMessage("Removed %s, no Renown build has it any more", line);
            }
            else
            {
                LogError("Cannot remove %s, which no Renown build has any more", line);
            }
        }
    }
    delete list;
}

// What the list may name: plugins (also plugins/disabled/, where a ship moves
// a plugin the package dropped), gamedata, translations, and files or folders
// inside a configs/ subfolder. Never configs/*.cfg itself (core.cfg and the
// admin files are the server's own), data/, logs/, extensions or cfg/.
bool CanRetire(const char[] path, bool folder)
{
    if (!IsPlainPath(path))
    {
        return false;
    }
    int length = strlen(path);
    if (StrContains(path, "addons/sourcemod/configs/") == 0)
    {
        return length > 25 && (folder || FindCharInString(path[25], '/') > 0);
    }
    if (folder)
    {
        return false;
    }
    if (StrContains(path, "addons/sourcemod/plugins/disabled/") == 0)
    {
        return FindCharInString(path[34], '/') == -1 && length > 38 && StrEqual(path[length - 4], ".smx");
    }
    if (StrContains(path, "addons/sourcemod/plugins/") == 0)
    {
        return FindCharInString(path[25], '/') == -1 && length > 29 && StrEqual(path[length - 4], ".smx");
    }
    return StrContains(path, "addons/sourcemod/gamedata/") == 0
        || StrContains(path, "addons/sourcemod/translations/") == 0;
}
