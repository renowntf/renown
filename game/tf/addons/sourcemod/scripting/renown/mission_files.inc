#if defined _RENOWN_MISSION_FILES_INCLUDED
    #endinput
#endif
#define _RENOWN_MISSION_FILES_INCLUDED

// The population files of the Workshop missions (#315). A file is named
// mvm_<map>_<nor|int|adv|exp>_<mission>, so TF2's mission lists show how hard
// it is. Stats, contracts, playlists and the API keep the mission's Renown
// name, the one it had first. configs/renown_mission_files.cfg pairs the two
// (written by tools/workshop-import.ts): a Renown name becomes a file name
// where TF2 opens or loads a file, and what TF2 reports is turned back
// (ReadRenownMvmPopfile).

#define RENOWN_MISSION_FILES_CONFIG "configs/renown_mission_files.cfg"

StringMap g_RenownMissionFiles; // Renown name -> file
StringMap g_RenownMissionNames; // file -> Renown name

void InitRenownMissionFiles()
{
    g_RenownMissionFiles = new StringMap();
    g_RenownMissionNames = new StringMap();
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), RENOWN_MISSION_FILES_CONFIG);
    KeyValues config = new KeyValues("RenownMissionFiles");
    if (!config.ImportFromFile(path))
    {
        LogError("Renown mission files could not be loaded: %s", path);
    }
    else if (config.GotoFirstSubKey(false))
    {
        do
        {
            char name[RENOWN_MAX_RUN_MISSION], file[RENOWN_MAX_RUN_MISSION];
            config.GetSectionName(name, sizeof(name));
            config.GetString(NULL_STRING, file, sizeof(file));
            LowercaseRenownString(name);
            LowercaseRenownString(file);
            if (name[0] != '\0' && file[0] != '\0')
            {
                g_RenownMissionFiles.SetString(name, file);
                g_RenownMissionNames.SetString(file, name);
            }
        }
        while (config.GotoNextKey(false));
    }
    delete config;
    AddCommandListener(Command_RenownMissionByName, "tf_mvm_popfile");
}

bool IsRenownMissionFilePresent(const char[] file)
{
    char path[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "scripts/population/%s.pop", file);
    return FileExists(path, true, NULL_STRING);
}

// The file TF2 loads for a mission, without ".pop". A mission that is not in
// the config keeps its name, and so does one whose new file this server does
// not have yet: a release brings the plugin, a ship brings the files.
void GetRenownMissionFile(const char[] popfile, char[] file, int maxlen)
{
    char name[RENOWN_MAX_RUN_MISSION];
    strcopy(name, sizeof(name), popfile);
    LowercaseRenownString(name);
    if (g_RenownMissionFiles == null || !g_RenownMissionFiles.GetString(name, file, maxlen) || !IsRenownMissionFilePresent(file))
    {
        strcopy(file, maxlen, popfile);
    }
}

// The Renown name behind the file TF2 reports; any other name stays.
void RestoreRenownMissionName(char[] popfile, int maxlen)
{
    char file[RENOWN_MAX_RUN_MISSION], name[RENOWN_MAX_RUN_MISSION];
    strcopy(file, sizeof(file), popfile);
    LowercaseRenownString(file);
    if (g_RenownMissionNames != null && g_RenownMissionNames.GetString(file, name, sizeof(name)))
    {
        strcopy(popfile, maxlen, name);
    }
}

// tf_mvm_popfile typed at the server's console or sent by rcon with a
// mission's Renown name loads the mission's file.
public Action Command_RenownMissionByName(int client, const char[] command, int args)
{
    if (client != 0 || args < 1)
    {
        return Plugin_Continue;
    }
    char popfile[RENOWN_MAX_RUN_MISSION], file[RENOWN_MAX_RUN_MISSION];
    GetCmdArg(1, popfile, sizeof(popfile));
    NormalizeRenownPopfile(popfile, sizeof(popfile));
    GetRenownMissionFile(popfile, file, sizeof(file));
    if (StrEqual(popfile, file, false))
    {
        return Plugin_Continue;
    }
    ServerCommand("tf_mvm_popfile %s", file);
    return Plugin_Stop;
}
