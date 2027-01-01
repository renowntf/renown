#if defined _renown_updater_files_included
    #endinput
#endif
#define _renown_updater_files_included

// The files of renown_updater.sp: which ones a release may write, what is on
// disk, and this plugin's own folder, addons/sourcemod/data/renown-updater/.

int g_CrcTable[256];

// The files a release may write: what tools/updater-pack.ts puts in a build.
bool CanUpdate(const char[] path)
{
    if (!IsPlainPath(path))
    {
        return false;
    }
    int length = strlen(path);
    if (StrContains(path, "addons/sourcemod/plugins/") == 0)
    {
        return FindCharInString(path[25], '/') == -1 && length > 29 && StrEqual(path[length - 4], ".smx");
    }
    if (StrContains(path, "scripts/population/") == 0)
    {
        return length > 23 && StrEqual(path[length - 4], ".pop");
    }
    return StrContains(path, "addons/sourcemod/configs/") == 0
        || StrContains(path, "addons/sourcemod/gamedata/") == 0
        || StrContains(path, "addons/sourcemod/translations/") == 0;
}

// Letters, digits and . _ + - in every part, and no part starts with a dot.
bool IsPlainPath(const char[] path)
{
    bool start = true;
    for (int i = 0; path[i] != '\0'; i++)
    {
        int c = path[i];
        if (start && (c == '.' || c == '/'))
        {
            return false;
        }
        start = c == '/';
        if (!IsCharAlpha(c) && !IsCharNumeric(c) && c != '/' && c != '.' && c != '_' && c != '+' && c != '-')
        {
            return false;
        }
    }
    return !start;
}

// Reads the file entry a build's list is at, but for its slot. False for one
// this server does not take.
bool ReadEntry(KeyValues list, UpdateFile file)
{
    list.GetString("path", file.path, sizeof(file.path));
    // "x" plus 8 hex digits: KeyValues turns a bare "03e93692" into a
    // number. Builds before the x still give 8 digits when they survive.
    char crc[16];
    list.GetString("crc", crc, sizeof(crc));
    strcopy(file.crc, sizeof(file.crc), crc[crc[0] == 'x' ? 1 : 0]);
    file.size = list.GetNum("size", -1);
    return CanUpdate(file.path) && file.size >= 0 && strlen(crc) == (crc[0] == 'x' ? 9 : 8);
}

// Whether a file on disk is the one the build lists.
bool IsFile(const char[] path, const UpdateFile file)
{
    if (!FileExists(path) || FileSize(path) != file.size)
    {
        return false;
    }
    File handle = OpenFile(path, "rb");
    if (handle == null)
    {
        return false;
    }
    int block[4096], read, crc = -1;
    while ((read = handle.Read(block, sizeof(block), 1)) > 0)
    {
        for (int i = 0; i < read; i++)
        {
            crc = g_CrcTable[(crc ^ block[i]) & 0xFF] ^ (crc >>> 8);
        }
    }
    delete handle;
    char hex[9];
    Format(hex, sizeof(hex), "%08x", ~crc);
    return StrEqual(hex, file.crc);
}

void BuildCrcTable()
{
    for (int n = 0; n < 256; n++)
    {
        int c = n;
        for (int bit = 0; bit < 8; bit++)
        {
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        g_CrcTable[n] = c;
    }
}

// Moves a fetched file in, and the one it replaces to the backup folder. A
// dropped file only moves out.
bool SwapIn(const UpdateFile file)
{
    char staged[PLATFORM_MAX_PATH], backup[PLATFORM_MAX_PATH];
    SlotPath("stage", file.slot, staged, sizeof(staged));
    SlotPath("backup", file.slot, backup, sizeof(backup));
    if (file.size == UPDATE_DROPPED)
    {
        return !FileExists(file.path) || RenameFile(backup, file.path);
    }
    if (StrEqual(file.path, SELF))
    {
        // Never without an updater on disk, not even between two renames: a
        // server that stops there would have nothing to put the files back.
        if (!CopyFile(file.path, backup))
        {
            DeleteFile(backup);
            return false;
        }
        return RenameFile(file.path, staged);
    }
    MakeFolders(file.path);
    if (FileExists(file.path) && !RenameFile(backup, file.path))
    {
        return false;
    }
    return RenameFile(file.path, staged);
}

// Writes a new file next to it first: on a full disk the file that was there
// stays, and the server may still have that one open.
bool CopyFile(const char[] from, const char[] to)
{
    char written[PLATFORM_MAX_PATH];
    WorkPath(written, sizeof(written), "copy.tmp");
    File source = OpenFile(from, "rb");
    if (source == null)
    {
        return false;
    }
    File target = OpenFile(written, "wb");
    if (target == null)
    {
        delete source;
        return false;
    }
    int block[4096], read;
    bool whole = true;
    while (whole && (read = source.Read(block, sizeof(block), 1)) > 0)
    {
        whole = target.Write(block, read, 1);
    }
    delete source;
    delete target;
    if (!whole || FileSize(from) != FileSize(written) || !RenameFile(to, written))
    {
        DeleteFile(written);
        return false;
    }
    return true;
}

// A path in this plugin's own folder.
void WorkPath(char[] path, int size, const char[] name)
{
    BuildPath(Path_SM, path, size, "data/renown-updater/%s", name);
}

void SlotPath(const char[] folder, int slot, char[] path, int size)
{
    BuildPath(Path_SM, path, size, "data/renown-updater/%s/%d", folder, slot);
}

// Makes every folder on the way to a file; a path ending in / is a folder.
void MakeFolders(const char[] path)
{
    char folder[PLATFORM_MAX_PATH];
    for (int i = 0; path[i] != '\0' && i < sizeof(folder) - 1; i++)
    {
        if (path[i] == '/' && i > 0)
        {
            strcopy(folder, i + 1, path);
            if (!DirExists(folder))
            {
                CreateDirectory(folder, 493); // 0755
            }
        }
    }
}

void WriteLine(const char[] name, const char[] text)
{
    char path[PLATFORM_MAX_PATH];
    WorkPath(path, sizeof(path), name);
    File file = OpenFile(path, "w");
    if (file == null)
    {
        LogError("Cannot write %s", path);
        return;
    }
    file.WriteLine("%s", text);
    delete file;
}

void ReadLine(const char[] name, char[] text, int size)
{
    text[0] = '\0';
    char path[PLATFORM_MAX_PATH];
    WorkPath(path, sizeof(path), name);
    File file = FileExists(path) ? OpenFile(path, "r") : null;
    if (file != null)
    {
        file.ReadLine(text, size);
        TrimString(text);
        delete file;
    }
}

// People on or joining; bots do not count.
int CountPeople()
{
    int count = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientConnected(client) && !IsFakeClient(client))
        {
            count++;
        }
    }
    return count;
}
