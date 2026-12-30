#if defined _RENOWN_PLAYER_MISSION_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYER_MISSION_TESTS_INCLUDED

// Mission workshop missions on a server (player_mission.inc,
// renowntf/renown#360): names, the check of the file, the order in the
// heartbeat answer, the pause, and one loaded without an order. No call to the
// API here. Test build only,
// included from gauntlet_tests.inc after gauntlet_mission_tests.inc, whose
// test mission it writes.

#define RENOWN_PLAYER_MISSION_TEST_ID "a1b2c3d4e5f6"
#define RENOWN_PLAYER_MISSION_TEST_ORDER "0rder0000001"
#define RENOWN_PLAYER_MISSION_TEST_HEADER "// renown-workshop v1 a1b2c3d4e5f6 mvm_decoy 2"

public void RenownTest_PlayerMissionNames()
{
    AssertTrue("an id", IsRenownPlayerMissionId(RENOWN_PLAYER_MISSION_TEST_ID));
    AssertFalse("no capitals", IsRenownPlayerMissionId("A1b2c3d4e5f6"));
    AssertFalse("not eleven characters", IsRenownPlayerMissionId("a1b2c3d4e5f"));
    AssertFalse("no path", IsRenownPlayerMissionId("../../cfg/ab"));
    AssertFalse("no command", IsRenownPlayerMissionId("a1b2c3;quit1"));
    AssertFalse("not nothing", IsRenownPlayerMissionId(""));
    AssertTrue("a map", IsRenownPlayerMissionMapName("mvm_decoy"));
    AssertFalse("no folder", IsRenownPlayerMissionMapName("workshop/123456"));
    AssertFalse("no command as a map", IsRenownPlayerMissionMapName("mvm_decoy;quit"));

    char name[RENOWN_MAX_RUN_MISSION], id[64], map[64], order[64];
    FormatRenownPlayerMissionName("mvm_decoy", RENOWN_PLAYER_MISSION_TEST_ID, name, sizeof(name));
    AssertStrEq("the file's name", name, "mvm_decoy_workshop_a1b2c3d4e5f6");
    AssertTrue("is a workshop mission's", IsRenownPlayerMissionName(name));
    AssertTrue("and safe in a command", IsRenownSafePopfileName(name));
    AssertFalse("a stock mission's is not", IsRenownPlayerMissionName("mvm_decoy_advanced"));
    AssertFalse("nor one without a map", IsRenownPlayerMissionName("_workshop_a1b2c3d4e5f6"));
    AssertTrue("its file", IsRenownPlayerMissionFile("mvm_decoy_workshop_a1b2c3d4e5f6.pop"));
    AssertTrue("a download nobody took", IsRenownPlayerMissionFile("renown_workshop.27015.4.tmp"));
    AssertFalse("a stock mission stays", IsRenownPlayerMissionFile("mvm_decoy_advanced.pop"));
    AssertFalse("the Gauntlet's download stays", IsRenownPlayerMissionFile("renown_gauntlet.27015.4.tmp"));

    int waves;
    AssertTrue("the first line", ReadRenownPlayerMissionHeader("// renown-workshop v1 a1b2c3d4e5f6 mvm_decoy 7\n", id, sizeof(id), map, sizeof(map), waves));
    AssertStrEq("its id", id, RENOWN_PLAYER_MISSION_TEST_ID);
    AssertStrEq("its map", map, "mvm_decoy");
    AssertEq("its waves", waves, 7);
    AssertFalse("another version", ReadRenownPlayerMissionHeader("// renown-workshop v2 a1b2c3d4e5f6 mvm_decoy 7", id, sizeof(id), map, sizeof(map), waves));
    AssertFalse("no waves", ReadRenownPlayerMissionHeader("// renown-workshop v1 a1b2c3d4e5f6 mvm_decoy 0", id, sizeof(id), map, sizeof(map), waves));
    AssertFalse("more words", ReadRenownPlayerMissionHeader("// renown-workshop v1 a1b2c3d4e5f6 mvm_decoy 7 by me", id, sizeof(id), map, sizeof(map), waves));
    AssertFalse("an error page", ReadRenownPlayerMissionHeader("<html>", id, sizeof(id), map, sizeof(map), waves));

    RenownPlayerMissionStep step;
    AssertTrue("a kept order", ReadRenownPlayerMissionCvar("a1b2c3d4e5f6 mvm_decoy 0rder0000001 here", id, sizeof(id), map, sizeof(map), order, sizeof(order), step));
    AssertStrEq("its order", order, RENOWN_PLAYER_MISSION_TEST_ORDER);
    AssertEq("on its map", view_as<int>(step), view_as<int>(PlayerMissionStep_Here));
    AssertFalse("no order", ReadRenownPlayerMissionCvar("", id, sizeof(id), map, sizeof(map), order, sizeof(order), step));
    AssertFalse("an unknown step", ReadRenownPlayerMissionCvar("a1b2c3d4e5f6 mvm_decoy 0rder0000001 soon", id, sizeof(id), map, sizeof(map), order, sizeof(order), step));

    AssertTrue("an API restart is asked again", ShouldRenownRetryPlayerMission(502, 1));
    AssertTrue("a lost answer too", ShouldRenownRetryPlayerMission(0, 1));
    AssertFalse("a mission taken down is not", ShouldRenownRetryPlayerMission(410, 1));
    AssertFalse("nor for ever", ShouldRenownRetryPlayerMission(502, RENOWN_PLAYER_MISSION_FETCHES));
}

// The Gauntlet's test mission from line `first` on, without its comment, and
// `last` when it is not empty.
bool WriteRenownPlayerMissionTestPop(const char[] path, const char[] header, int first, int lines, const char[] last = "")
{
    File file = OpenFile(path, "w");
    if (file == null)
    {
        return false;
    }
    file.WriteLine("%s", header);
    for (int line = first; line < lines; line++)
    {
        file.WriteLine("%s", g_RenownGauntletTestPop[line]);
    }
    if (last[0] != '\0')
    {
        file.WriteLine("%s", last);
    }
    delete file;
    return true;
}

public void RenownTest_PlayerMissionFile()
{
    char path[PLATFORM_MAX_PATH], moved[PLATFORM_MAX_PATH];
    if (!DirExists("scripts/population"))
    {
        CreateDirectory("scripts/population", 511);
    }
    // A serial no real call has.
    FormatRenownPlayerMissionTemp(-1, path, sizeof(path));
    int all = sizeof(g_RenownGauntletTestPop);
    int waves;
    AssertTrue("the test mission is written", WriteRenownPlayerMissionTestPop(path, RENOWN_PLAYER_MISSION_TEST_HEADER, 1, all));
    AssertTrue("a whole mission passes", CheckRenownPlayerMissionFile(path, RENOWN_PLAYER_MISSION_TEST_ID, "mvm_decoy", waves));
    AssertEq("with its waves", waves, 2);
    AssertFalse("not on another map", CheckRenownPlayerMissionFile(path, RENOWN_PLAYER_MISSION_TEST_ID, "mvm_coaltown", waves));
    AssertFalse("not as another mission", CheckRenownPlayerMissionFile(path, "ffffffffffff", "mvm_decoy", waves));

    WriteRenownPlayerMissionTestPop(path, RENOWN_PLAYER_MISSION_TEST_HEADER, 0, all);
    AssertFalse("another comment", CheckRenownPlayerMissionFile(path, RENOWN_PLAYER_MISSION_TEST_ID, "mvm_decoy", waves));
    WriteRenownPlayerMissionTestPop(path, RENOWN_PLAYER_MISSION_TEST_HEADER, 1, all - 1);
    AssertFalse("the end is missing", CheckRenownPlayerMissionFile(path, RENOWN_PLAYER_MISSION_TEST_ID, "mvm_decoy", waves));
    WriteRenownPlayerMissionTestPop(path, RENOWN_PLAYER_MISSION_TEST_HEADER, 1, all, "#base ../../cfg/other.pop");
    AssertFalse("another #base file", CheckRenownPlayerMissionFile(path, RENOWN_PLAYER_MISSION_TEST_ID, "mvm_decoy", waves));
    WriteRenownPlayerMissionTestPop(path, "// renown-workshop v1 a1b2c3d4e5f6 mvm_decoy 3", 1, all);
    AssertFalse("a wave is missing", CheckRenownPlayerMissionFile(path, RENOWN_PLAYER_MISSION_TEST_ID, "mvm_decoy", waves));
    WriteRenownPlayerMissionTestPop(path, "{\"error\":\"no\"}", 0, 0);
    AssertFalse("an API error", CheckRenownPlayerMissionFile(path, RENOWN_PLAYER_MISSION_TEST_ID, "mvm_decoy", waves));

    WriteRenownPlayerMissionTestPop(path, RENOWN_PLAYER_MISSION_TEST_HEADER, 1, all);
    FormatEx(moved, sizeof(moved), "scripts/population/renown_test_workshop_%s.pop", RENOWN_PLAYER_MISSION_TEST_ID);
    AssertTrue("it is moved in place", MoveRenownGauntletMission(path, "renown_test_workshop_a1b2c3d4e5f6"));
    AssertTrue("and known as Renown's", IsRenownPlayerMissionOurs(moved));
    RemoveOldRenownPlayerMissions("");
    AssertTrue("a new one is not cleaned up", FileExists(moved));
    DeleteFile(moved);
}

public void RenownTest_PlayerMissionOrder()
{
    // On a server that holds a real order nothing may change.
    if (g_PlayerMissionStep != PlayerMissionStep_None || g_PlayerMissionHere || g_PlayerMissionDoneUnheard)
    {
        PrintToServer("[RENOWN TEST] workshop mission order: this server has one, not checked");
        return;
    }
    int playlist = GetConfiguredRenownPlaylist();
    bool knows = g_PlayerMissionApiKnows;

    strcopy(g_PlayerMissionId, sizeof(g_PlayerMissionId), RENOWN_PLAYER_MISSION_TEST_ID);
    strcopy(g_PlayerMissionMap, sizeof(g_PlayerMissionMap), "mvm_renown_nowhere");
    strcopy(g_PlayerMissionOrder, sizeof(g_PlayerMissionOrder), RENOWN_PLAYER_MISSION_TEST_ORDER);
    SetRenownPlayerMissionStep(PlayerMissionStep_Here);
    char kept[160];
    g_CvarPlayerMissionOrder.GetString(kept, sizeof(kept));
    bool held = IsRenownPlayerMissionHeld();
    int heldPlaylist = GetConfiguredRenownPlaylist();

    // Its map: paused, not timed, and a plain mission.
    g_PlayerMissionHere = true;
    char track[RENOWN_MAX_RUN_MISSION], mode[24];
    bool timed = ResolveRenownTimerTrack(track, sizeof(track));
    GetRenownConfiguredMode(mode, sizeof(mode));

#if defined _ripext_included_
    JSONObject report = new JSONObject();
    g_PlayerMissionStage = PlayerMissionStage_Ready;
    g_PlayerMissionApiKnows = false;
    AddRenownPlayerMissionReport(report);
    // An API from before #360 refuses a field it does not know.
    bool quiet = !report.HasKey("playsWorkshop") && !report.HasKey("workshop");
    g_PlayerMissionApiKnows = true;
    AddRenownPlayerMissionReport(report);
    char order[64], text[64];
    JSONObject workshop = view_as<JSONObject>(report.Get("workshop"));
    workshop.GetString("order", order, sizeof(order));
    workshop.GetString("state", text, sizeof(text));
    delete workshop;
    delete report;
    // An older API says nothing: the order stays.
    JSONObject older = new JSONObject();
    older.SetBool("accepted", true);
    ApplyRenownPlayerMissionAnswer(older, g_HeartbeatSequence + 1);
    bool olderKeeps = IsRenownPlayerMissionHeld();
    delete older;
    // The answer to a heartbeat from before the order is late.
    g_PlayerMissionTakenAt = 5;
    JSONObject none = new JSONObject();
    none.SetNull("workshop");
    ApplyRenownPlayerMissionAnswer(none, 5);
    bool lateKeeps = IsRenownPlayerMissionHeld();
    JSONObject later = new JSONObject();
    AddRenownPlayerMissionReport(later);
    bool says = later.HasKey("playsWorkshop");
    delete later;
    // An API that went back to an older build refuses the heartbeat.
    NoteRenownPlayerMissionRefused(502);
    bool restartKnows = g_PlayerMissionApiKnows;
    NoteRenownPlayerMissionRefused(403);
    bool refusedKnows = g_PlayerMissionApiKnows;
    delete none;
#endif

    g_PlayerMissionHere = false;
    g_PlayerMissionStage = PlayerMissionStage_None;
    g_PlayerMissionTakenAt = 0;
    g_PlayerMissionApiKnows = knows;
    SetRenownPlayerMissionStep(PlayerMissionStep_None);
    int after = GetConfiguredRenownPlaylist();

#if defined _ripext_included_
    // An order for a map that is not here is refused, and the API is told.
    TakeRenownPlayerMissionOrder(RENOWN_PLAYER_MISSION_TEST_ID, "mvm_renown_nowhere", RENOWN_PLAYER_MISSION_TEST_ORDER, 6);
    bool refusedHeld = IsRenownPlayerMissionHeld();
    char state[8];
    strcopy(state, sizeof(state), g_PlayerMissionDoneState);
    bool unheard = g_PlayerMissionDoneUnheard;
    NoteRenownPlayerMissionNone(g_PlayerMissionDoneAt);
    bool lateUnheard = g_PlayerMissionDoneUnheard;
    NoteRenownPlayerMissionNone(g_PlayerMissionDoneAt + 1);
    bool heard = !g_PlayerMissionDoneUnheard;
    g_PlayerMissionDoneOrder[0] = '\0';
    g_PlayerMissionDoneState[0] = '\0';
    g_PlayerMissionDoneReason[0] = '\0';
    g_PlayerMissionDoneAt = 0;
#endif

    AssertStrEq("the order is kept for a reload", kept, "a1b2c3d4e5f6 mvm_renown_nowhere 0rder0000001 here");
    AssertTrue("it holds the server", held);
    AssertEq("the playlist rests", heldPlaylist, -1);
    AssertEq("and is back afterwards", after, playlist);
    AssertFalse("the run is not timed", timed);
    AssertStrEq("it plays as a mission", mode, "rift");
#if defined _ripext_included_
    AssertStrEq("the heartbeat names the order", order, RENOWN_PLAYER_MISSION_TEST_ORDER);
    AssertStrEq("and that it is ready", text, "ready");
    AssertTrue("nothing new for an API that never asked", quiet);
    AssertTrue("this one hears the server can play them", says);
    AssertTrue("an API restart changes nothing", restartKnows);
    AssertFalse("a refused heartbeat goes on without the new fields", refusedKnows);
    AssertTrue("an older API keeps it", olderKeeps);
    AssertTrue("a late answer keeps it", lateKeeps);
    AssertFalse("a map that is not here is refused", refusedHeld);
    AssertStrEq("as failed", state, "failed");
    AssertTrue("the API is told", unheard);
    AssertTrue("a late answer is not a receipt", lateUnheard);
    AssertTrue("the next one is", heard);
#endif
}

// A workshop mission that no order brought here (renowntf/renown#890).
public void RenownTest_PlayerMissionLoaded()
{
    if (g_PlayerMissionStep != PlayerMissionStep_None || IsRenownPlayerMissionMap())
    {
        PrintToServer("[RENOWN TEST] workshop mission loaded: this server plays one, not checked");
        return;
    }
    bool savedPaused = g_RenownProgressPaused, savedActive = g_RunActive, savedLive = g_TimerLive;
    float savedAt = g_PlayerMissionAt;
    // No run and no timed run here, so no merc gets a row and nothing stops.
    g_RenownProgressPaused = false;
    g_RunActive = false;
    g_TimerLive = false;

    NoteRenownLoadedMission("mvm_decoy_advanced");
    bool stockPaused = IsRenownProgressPaused(0) || IsRenownPlayerMissionMap();

    NoteRenownLoadedMission("mvm_decoy_workshop_a1b2c3d4e5f6");
    bool paused = IsRenownProgressPaused(0);
    bool named = IsRenownPlayerMissionMap();
    char track[RENOWN_MAX_RUN_MISSION];
    bool timed = ResolveRenownTimerTrack(track, sizeof(track));
    float origin[3];
    int crystal = CreateRenownBarCrystal(origin, RENOWN_CHAOS_KILL_BARS);
    g_RunActive = true;
    bool heads = AreRenownHeadsOn();
    g_RunActive = false;

    // Back to a stock mission on the same map.
    NoteRenownLoadedMission("mvm_decoy_advanced");
    bool stays = IsRenownProgressPaused(0) && IsRenownPlayerMissionMap();

    g_PlayerMissionNamed = false;
    g_PlayerMissionAt = savedAt;
    g_RenownProgressPaused = savedPaused;
    g_RunActive = savedActive;
    g_TimerLive = savedLive;
    if (crystal > 0 && IsValidEntity(crystal))
    {
        RemoveDropRecord(crystal);
        AcceptEntityInput(crystal, "Kill");
    }

    AssertFalse("a stock mission counts", stockPaused);
    AssertTrue("a workshop mission without an order is paused", paused);
    AssertTrue("the end screen, stars and rating leave it out", named);
    AssertFalse("it is not timed", timed);
    AssertEq("no bar crystal falls", crystal, -1);
    AssertFalse("no robot head falls", heads);
    AssertTrue("a stock mission after it stays paused until the next map", stays);
}
