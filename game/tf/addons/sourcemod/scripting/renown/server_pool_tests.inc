#if defined _RENOWN_SERVER_POOL_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SERVER_POOL_TESTS_INCLUDED

// Tests of server_pool.inc. Included from there.

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_ServerPool()
{
    char map[PLATFORM_MAX_PATH];
    char list[] = "ctf_2fort, cp_badlands,cp_foundry";
    AssertTrue("renown_pool exists", g_CvarPool != null);
    AssertTrue("an AOT map after an MvM map", NextRenownAotMap(list, "mvm_decoy", false, map, sizeof(map)));
    AssertTrue("from an MvM map: the first AOT map", StrEqual(map, "ctf_2fort"));
    NextRenownAotMap(list, "ctf_2fort", false, map, sizeof(map));
    AssertTrue("the next AOT map, spaces trimmed", StrEqual(map, "cp_badlands"));
    NextRenownAotMap(list, "CP_FOUNDRY", false, map, sizeof(map));
    AssertTrue("after the last map: the first again", StrEqual(map, "ctf_2fort"));
    NextRenownAotMap("ctf_2fort", "ctf_2fort", false, map, sizeof(map));
    AssertTrue("one map: that map again", StrEqual(map, "ctf_2fort"));
    AssertFalse("no map in an empty list", NextRenownAotMap("", "ctf_2fort", false, map, sizeof(map)));
    NextRenownAotMap("../cfg/x,pl_upward", "mvm_decoy", false, map, sizeof(map));
    AssertTrue("an unsafe map name is skipped", StrEqual(map, "pl_upward"));
    // The pool's file: a map a line, more than the setting can hold (#164).
    char poolPath[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, poolPath, sizeof(poolPath), "data/renown_test_aot_maps.txt");
    File poolFile = OpenFile(poolPath, "w");
    AssertTrue("the test's map file opens", poolFile != null);
    if (poolFile != null)
    {
        poolFile.WriteLine("// a comment");
        for (int index = 1; index <= 40; index++)
        {
            poolFile.WriteLine("koth_test%d", index);
        }
        poolFile.WriteLine("");
        delete poolFile;
        ArrayList poolMaps = ReadRenownAotMapFile(poolPath);
        AssertEq("every map of the file, no comment or empty line", poolMaps.Length, 40);
        NextRenownAotMapOf(poolMaps, "koth_test39", false, map, sizeof(map));
        AssertStrEq("the file's next map", map, "koth_test40");
        NextRenownAotMapOf(poolMaps, "koth_test40", false, map, sizeof(map));
        AssertStrEq("after the file's last map: the first again", map, "koth_test1");
        delete poolMaps;
        DeleteFile(poolPath);
    }
    ArrayList noMaps = ReadRenownAotMapFile(poolPath);
    AssertEq("no file: no maps", noMaps.Length, 0);
    delete noMaps;
    AssertTrue("aot is a switch the plugin takes", StrEqual(RENOWN_AOT_TYPE, "aot"));
    AssertEq("aot is no playlist", FindRenownPlaylist(RENOWN_AOT_TYPE), -1);

    // sm_renown_mode takes the mode names admins type (playlist_notices.inc).
    char typed[32] = " Mission ";
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode mission is Missions", StrEqual(typed, "missions") && FindRenownPlaylist(typed) != -1);
    strcopy(typed, sizeof(typed), "EXPEDITION");
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode expedition is Expeditions", StrEqual(typed, "expeditions") && FindRenownPlaylist(typed) != -1);
    strcopy(typed, sizeof(typed), "none");
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode none is off", StrEqual(typed, "off"));
    strcopy(typed, sizeof(typed), "Raid");
    NormalizeRenownModeArg(typed, sizeof(typed));
    AssertTrue("sm_renown_mode raid is the Raid playlist", StrEqual(typed, "raid") && FindRenownPlaylist(typed) != -1);
    AssertTrue("one admin command under both names", CommandExists("sm_renown_mode") && CommandExists("sm_renown_playlist"));

    // A switch by the queue or an admin sets the override (and renown_playlist,
    // left alone here so the test server keeps its own).
    bool poolBefore = IsRenownPoolOn();
    bool overrideSet = g_PlaylistAdminOverrideSet;
    char overrideId[sizeof(g_PlaylistAdminOverride)];
    strcopy(overrideId, sizeof(overrideId), g_PlaylistAdminOverride);

    // The pool off (the default): everything as before the pool.
    g_CvarPool.SetBool(false);
    AssertFalse("renown_pool is 0: the pool is off", IsRenownPoolOn());
    g_PlaylistAdminOverrideSet = true;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
    AssertFalse("pool off: renown_playlist aot does not make it AOT", IsRenownAotServerType());
    char cfgMode[24], offMode[24];
    GetConVarString(g_CvarMode, cfgMode, sizeof(cfgMode));
    GetRenownConfiguredMode(offMode, sizeof(offMode));
    AssertStrEq("pool off: renown_mode is the profile's", offMode, cfgMode);
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), "missions");
    AssertFalse("pool off: the queue's aot is ignored", SwitchRenownServerType(RENOWN_AOT_TYPE));
    AssertStrEq("pool off: the playlist stays", g_PlaylistAdminOverride, "missions");
    if (g_Mode != Mode_Aot && !g_RenownAotRuntime)
    {
        char offTag[32], offLabel[48];
        strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
        GetRenownBrowserMode(offTag, sizeof(offTag), offLabel, sizeof(offLabel));
        AssertFalse("pool off: the browser never says aot on an MvM map", StrEqual(offTag, "aot"));
    }

    // The pool on.
    g_PlaylistAdminOverrideSet = false;
    g_CvarPool.SetBool(true);
    AssertTrue("renown_pool is 1: the pool is on", IsRenownPoolOn());
    g_PlaylistAdminOverrideSet = true;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
    AssertTrue("switched to aot: the server runs AOT", IsRenownAotServerType());
    char mode[24];
    GetRenownConfiguredMode(mode, sizeof(mode));
    AssertTrue("on aot the profile's renown_mode gives way", StrEqual(mode, "rift"));
    // The browser (server_browser.inc) shows AOT before the map changes.
    char tag[32], label[48];
    GetRenownBrowserMode(tag, sizeof(tag), label, sizeof(label));
    AssertStrEq("on aot the browser tag is aot", tag, "aot");
    AssertStrEq("on aot the game name is Attack on Teufort", label, "Attack on Teufort");
    char wanted[RENOWN_BROWSER_TAGS_MAX];
    BuildRenownBrowserTags("renown,renown.tf,mvm,coop,pve,missions,tf2", tag, false, wanted, sizeof(wanted));
    AssertStrEq("on aot the tags say aot, not missions", wanted, "renown,renown.tf,mvm,coop,pve,aot,tf2");
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), "expeditions");
    AssertFalse("switched to a playlist: no longer AOT", IsRenownAotServerType());
    if (g_Mode != Mode_Aot && !g_RenownAotRuntime)
    {
        // On an MvM map the browser no longer says aot.
        GetRenownBrowserMode(tag, sizeof(tag), label, sizeof(label));
        AssertFalse("off aot the browser tag is no longer aot", StrEqual(tag, "aot"));
    }
    // Turned off while on AOT: back to the config's playlist.
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), RENOWN_AOT_TYPE);
    g_CvarPool.SetBool(false);
    AssertFalse("turned off on aot: the override is dropped", g_PlaylistAdminOverrideSet);
    AssertFalse("turned off on aot: no longer AOT", IsRenownAotServerType());
    // A switch outlives a reload of the plugin (#146): it is kept in
    // renown_playlist_held, which the next build reads back.
    char heldBefore[32];
    g_CvarPlaylistHeld.GetString(heldBefore, sizeof(heldBefore));
    HoldRenownPlaylistOverride("invasion");
    char held[32];
    g_CvarPlaylistHeld.GetString(held, sizeof(held));
    AssertStrEq("a switch is held in renown_playlist_held", held, "invasion");
    g_PlaylistAdminOverrideSet = false;
    g_PlaylistAdminOverride[0] = '\0';
    RestoreRenownHeldPlaylist();
    AssertTrue("after a reload the switch is back", g_PlaylistAdminOverrideSet && StrEqual(g_PlaylistAdminOverride, "invasion"));
    // An admin's hold (#151) is told apart from the queue's, and goes with it.
    bool adminBefore = g_CvarPlaylistAdminHeld.BoolValue;
    SetRenownModeAdminHeld(true);
    AssertTrue("an admin's switch is held for the admin", IsRenownModeAdminHeld());
    DropRenownPlaylistOverride();
    g_CvarPlaylistHeld.GetString(held, sizeof(held));
    AssertTrue("sm_renown_mode default lets go of it", !g_PlaylistAdminOverrideSet && held[0] == '\0');
    AssertFalse("sm_renown_mode default ends the admin's hold", g_CvarPlaylistAdminHeld.BoolValue || IsRenownModeAdminHeld());
    HoldRenownPlaylistOverride("invasion");
    AssertFalse("the queue's switch is not an admin's hold", IsRenownModeAdminHeld());
    DropRenownPlaylistOverride();
    g_CvarPlaylistHeld.SetString(heldBefore);
    g_CvarPlaylistAdminHeld.SetBool(adminBefore);

    g_PlaylistAdminOverrideSet = overrideSet;
    strcopy(g_PlaylistAdminOverride, sizeof(g_PlaylistAdminOverride), overrideId);
    g_CvarPool.SetBool(poolBefore);

    // The change-level votes: on for AOT, back to what they were after.
    ConVar vote = FindConVar(g_RenownAotVoteCvars[0]);
    if (vote != null && g_RenownAotVoteSaved[0] == -1)
    {
        int before = vote.IntValue;
        vote.IntValue = 0;
        ApplyRenownAotVotes(true);
        AssertEq("on aot the change-level vote is on", vote.IntValue, 1);
        ApplyRenownAotVotes(true);
        ApplyRenownAotVotes(false);
        AssertEq("off aot the vote is as it was, after two switches in", vote.IntValue, 0);
        AssertEq("off aot nothing is left to put back", g_RenownAotVoteSaved[0], -1);
        vote.IntValue = before;
    }
}
#endif
