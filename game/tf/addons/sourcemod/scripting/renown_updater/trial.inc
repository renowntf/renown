#if defined _renown_updater_trial_included
    #endinput
#endif
#define _renown_updater_trial_included

// The trial of renown_updater.sp: a build that went in has to load Renown, or
// the files it replaced go back and it is never installed again.

// On load, before any plugin starts: a trial.txt means a build went in that
// nobody has seen work yet.
void StartTrial()
{
    char path[PLATFORM_MAX_PATH], version[64], from[64];
    WorkPath(path, sizeof(path), "trial.txt");
    if (!FileExists(path))
    {
        return;
    }
    KeyValues trial = new KeyValues("trial");
    trial.ImportFromFile(path);
    trial.GetString("version", version, sizeof(version));
    trial.GetString("from", from, sizeof(from));
    int starts = trial.GetNum("starts") + 1;
    trial.SetNum("starts", starts);
    trial.ExportToFile(path);
    delete trial;

    if (StrEqual(version, RENOWN_PLUGIN_VERSION))
    {
        if (starts > UPDATE_TRIAL_STARTS)
        {
            RejectTrial("the server stopped before it was up, again and again");
            return;
        }
        g_Trial = true;
        return;
    }
    if (StrEqual(from, RENOWN_PLUGIN_VERSION))
    {
        LogError("Renown update %s was cut off, the files it replaced go back", version);
        RestoreBackup();
        g_Undone = true;
        return;
    }
    // A server package was installed over it.
    DeleteFile(path);
}

Action Timer_JudgeTrial(Handle timer)
{
    if (g_Trial)
    {
        g_Trial = false;
        Handle renown = FindPluginByFile("renown.smx");
        Handle aot = FindPluginByFile("aot.smx");
        if (renown == null || GetPluginStatus(renown) != Plugin_Running)
        {
            RejectTrial("renown.smx does not run");
        }
        else if (aot != null && (GetPluginStatus(aot) == Plugin_Failed || GetPluginStatus(aot) == Plugin_Error))
        {
            RejectTrial("aot.smx does not run");
        }
    }
    if (!g_Undone)
    {
        char path[PLATFORM_MAX_PATH];
        WorkPath(path, sizeof(path), "trial.txt");
        DeleteFile(path);
        LogMessage("Renown %s runs", RENOWN_PLUGIN_VERSION);
        KeepInstalledList();
        RetireFiles();
        CheckForUpdate();
        return Plugin_Stop;
    }
    // Load the build that went back now, not at the end of the map.
    g_Undone = false;
    char map[PLATFORM_MAX_PATH];
    GetCurrentMap(map, sizeof(map));
    ForceChangeLevel(map, "Renown update undone");
    return Plugin_Stop;
}

void RejectTrial(const char[] why)
{
    LogError("Renown update %s: %s. The build before it goes back, and this one is not installed again", RENOWN_PLUGIN_VERSION, why);
    WriteLine("bad.txt", RENOWN_PLUGIN_VERSION);
    RestoreBackup();
    g_Undone = true;
}

// Puts the replaced files back and deletes the ones the build added. They are
// written again, not moved: SourceMod loads a plugin again only when its file
// is newer than the one it loaded. A full disk leaves only the move.
void RestoreBackup()
{
    char path[PLATFORM_MAX_PATH], live[PLATFORM_MAX_PATH], backup[PLATFORM_MAX_PATH], key[12];
    WorkPath(path, sizeof(path), "trial.txt");
    KeyValues trial = new KeyValues("trial");
    if (trial.ImportFromFile(path) && trial.JumpToKey("files") && trial.GotoFirstSubKey())
    {
        do
        {
            trial.GetSectionName(key, sizeof(key));
            trial.GetString("path", live, sizeof(live));
            if (!CanUpdate(live))
            {
                continue;
            }
            SlotPath("backup", StringToInt(key), backup, sizeof(backup));
            if (FileExists(backup))
            {
                if (!CopyFile(backup, live) && !RenameFile(live, backup))
                {
                    LogError("Renown update: cannot put %s back", live);
                }
            }
            else if (trial.GetNum("new") == 1)
            {
                DeleteFile(live);
            }
        }
        while (trial.GotoNextKey());
    }
    delete trial;
    DeleteFile(path);
}
