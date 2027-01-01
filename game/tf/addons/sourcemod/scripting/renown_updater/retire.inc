#if defined _renown_updater_retire_included
    #endinput
#endif
#define _renown_updater_retire_included

// Files earlier packages had and this one has not. A ship writes files and
// never removes one, so a dropped plugin left its gamedata, translations and
// configs behind (#268); an update takes out what it drops (dropped.inc). configs/renown_retired.txt lists
// them, and tools/updater-pack.ts fails a release that still ships one.

#define RETIRED_LIST "addons/sourcemod/configs/renown_retired.txt"
// Workshop missions whose file has a new name (#315): old name, new name.
#define RENAMED_MISSIONS "addons/sourcemod/configs/renown_mission_files.cfg"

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
    RetireRenamedMissions();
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

// A renamed mission's old file would be in TF2's mission lists next to the new
// one. It goes only when the new file is here: a release may bring the config
// before a ship brings the files.
void RetireRenamedMissions()
{
    KeyValues config = new KeyValues("RenownMissionFiles");
    if (FileExists(RENAMED_MISSIONS) && config.ImportFromFile(RENAMED_MISSIONS) && config.GotoFirstSubKey(false))
    {
        do
        {
            char name[96], file[96], old[PLATFORM_MAX_PATH], current[PLATFORM_MAX_PATH];
            config.GetSectionName(name, sizeof(name));
            config.GetString(NULL_STRING, file, sizeof(file));
            FormatEx(old, sizeof(old), "scripts/population/%s.pop", name);
            FormatEx(current, sizeof(current), "scripts/population/%s.pop", file);
            if (StrEqual(name, file, false) || !IsPlainPath(old) || !IsPlainPath(current) || !FileExists(old) || !FileExists(current))
            {
                continue;
            }
            if (DeleteFile(old))
            {
                LogMessage("Removed %s, the mission is in %s now", old, current);
            }
            else
            {
                LogError("Cannot remove %s, the mission is in %s now", old, current);
            }
        }
        while (config.GotoNextKey(false));
    }
    delete config;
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
