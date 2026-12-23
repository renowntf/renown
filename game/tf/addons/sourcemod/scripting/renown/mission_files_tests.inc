#if defined _RENOWN_MISSION_FILES_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_MISSION_FILES_TESTS_INCLUDED

// The Workshop missions' file names (mission_files.inc, #315): what TF2
// reports becomes the Renown name, and a Renown name becomes a file this
// server has. Included from tests.inc.

public void RenownTest_MissionFiles()
{
    AssertTrue("mission files: the config is loaded", g_RenownMissionFiles.Size > 0);
    AssertEq("mission files: one name per file", g_RenownMissionNames.Size, g_RenownMissionFiles.Size);

    char name[RENOWN_MAX_RUN_MISSION], file[RENOWN_MAX_RUN_MISSION], back[RENOWN_MAX_RUN_MISSION], loads[RENOWN_MAX_RUN_MISSION];
    StringMapSnapshot names = g_RenownMissionFiles.Snapshot();
    for (int index = 0; index < names.Length; index++)
    {
        names.GetKey(index, name, sizeof(name));
        g_RenownMissionFiles.GetString(name, file, sizeof(file));
        strcopy(back, sizeof(back), file);
        RestoreRenownMissionName(back, sizeof(back));
        AssertStrEq("mission files: a file is reported under its Renown name", back, name);
        GetRenownMissionFile(name, loads, sizeof(loads));
        AssertStrEq("mission files: the new file when this server has it", loads, IsRenownMissionFilePresent(file) ? file : name);
    }
    delete names;

    strcopy(back, sizeof(back), "mvm_newnormandy_exp_d-day");
    RestoreRenownMissionName(back, sizeof(back));
    AssertStrEq("mission files: D-Day keeps its name on record", back, "mvm_newnormandy_d-day");

    // TF2's own missions and the Full Roster are not in the config.
    strcopy(back, sizeof(back), "mvm_decoy_advanced");
    RestoreRenownMissionName(back, sizeof(back));
    AssertStrEq("mission files: a stock mission keeps its name", back, "mvm_decoy_advanced");
    GetRenownMissionFile("mvm_decoy_advanced", loads, sizeof(loads));
    AssertStrEq("mission files: a stock mission loads its own file", loads, "mvm_decoy_advanced");
}
