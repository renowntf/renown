#if defined _renown_updater_dropped_included
    #endinput
#endif
#define _renown_updater_dropped_included

// Files the build that runs has and the next one has not, in an update or a
// rollback. They move to the backup folder with the files it replaces, so a
// build that does not load gets them back.
//
// files.txt is the list (a stable.txt) of the build that runs, next.txt the
// one of the build that waits or is on trial.

// The version a list in this plugin's folder names, empty without one.
void ReadListVersion(const char[] name, char[] version, int size)
{
    version[0] = '\0';
    char path[PLATFORM_MAX_PATH];
    WorkPath(path, sizeof(path), name);
    KeyValues list = new KeyValues("renown");
    if (FileExists(path) && list.ImportFromFile(path))
    {
        list.GetString("version", version, size);
    }
    delete list;
}

// stable.txt names the build that runs: keep its list. After a server package
// no update wrote one.
void KeepRunningList()
{
    char version[64], from[PLATFORM_MAX_PATH], to[PLATFORM_MAX_PATH];
    ReadListVersion("files.txt", version, sizeof(version));
    if (!StrEqual(version, RENOWN_PLUGIN_VERSION))
    {
        WorkPath(from, sizeof(from), "stable.txt");
        WorkPath(to, sizeof(to), "files.txt");
        CopyFile(from, to);
    }
}

// The build on trial runs: its list is the one of the running build now.
void KeepInstalledList()
{
    char from[PLATFORM_MAX_PATH], to[PLATFORM_MAX_PATH];
    WorkPath(from, sizeof(from), "next.txt");
    WorkPath(to, sizeof(to), "files.txt");
    if (FileExists(from))
    {
        RenameFile(to, from);
    }
}

// The build in stable.txt is staged: keeps its list, and adds the files it
// drops to g_Files. A file somebody changed since stays.
void AddDropped()
{
    char from[PLATFORM_MAX_PATH], to[PLATFORM_MAX_PATH], version[64];
    WorkPath(from, sizeof(from), "stable.txt");
    WorkPath(to, sizeof(to), "next.txt");
    if (!CopyFile(from, to))
    {
        DeleteFile(to);
    }
    ReadListVersion("files.txt", version, sizeof(version));
    if (!StrEqual(version, RENOWN_PLUGIN_VERSION))
    {
        return; // the list of another build says nothing about this one
    }

    UpdateFile file;
    StringMap listed = new StringMap();
    KeyValues next = new KeyValues("renown");
    int slot = 0;
    if (next.ImportFromFile(from) && next.JumpToKey("files") && next.GotoFirstSubKey())
    {
        do
        {
            ReadEntry(next, file);
            listed.SetValue(file.path, true);
            slot++;
        }
        while (next.GotoNextKey());
    }
    delete next;

    WorkPath(to, sizeof(to), "files.txt");
    KeyValues running = new KeyValues("renown");
    if (slot > 0 && running.ImportFromFile(to) && running.JumpToKey("files") && running.GotoFirstSubKey())
    {
        do
        {
            if (!ReadEntry(running, file) || listed.ContainsKey(file.path) || !IsFile(file.path, file))
            {
                continue;
            }
            LogMessage("Renown %s has no %s, it goes out with the update", g_Version, file.path);
            file.size = UPDATE_DROPPED;
            file.slot = slot++;
            g_Files.PushArray(file);
        }
        while (running.GotoNextKey());
    }
    delete running;
    delete listed;
}
