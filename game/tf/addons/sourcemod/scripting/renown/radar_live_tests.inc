#if defined _RENOWN_RADAR_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_LIVE_TESTS_INCLUDED

// The live radar's objective on a real map (RENOWN_TESTS builds only).
// Included from tests.inc.
//
// sm_renown_test_radar reads the map as an Attack on Teufort match would
// (radar_objective.inc) and checks what it finds. On a payload map such as
// pl_upward: the objective is payload, the cart is there with its progress
// in range, its track has at least two spots and the checkpoints are found.
// The AOT state is put back after. It prints "radar live: PASS|FAIL <check>"
// lines and "radar live: DONE failed=<n>" (tools/plugin-test.ts --live
// radar --map pl_upward).

#if defined RENOWN_TESTS

int g_RenownRadarLiveFailed;

void InitRenownRadarLiveTests()
{
    RegServerCmd("sm_renown_test_radar", Command_RenownTestRadar, "Test build: check the live radar's payload cart, track and checkpoints on this map");
}

void NoteRenownRadarLive(const char[] check, bool passed)
{
    PrintToServer("%s radar live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownRadarLiveFailed++;
    }
}

public Action Command_RenownTestRadar(int args)
{
    g_RenownRadarLiveFailed = 0;
    bool aot = g_RenownAotRuntime;
    g_RenownAotRuntime = true;
    g_RadarObjective = -1;
    int objective = GetRenownRadarObjective();
    char name[16];
    GetRenownRadarObjectiveName(objective, name, sizeof(name));
    PrintToServer("%s radar live: objective %s", RENOWN_TEST_TAG, name[0] != '\0' ? name : "none");
    NoteRenownRadarLive("the objective is payload", objective == RENOWN_RADAR_OBJECTIVE_PAYLOAD);
    NoteRenownRadarLive("a payload map has no bomb", !UsesRenownRadarBomb());

    float x, y;
    int progress, pushers;
    bool cart = ReadRenownRadarCart(x, y, progress, pushers);
    NoteRenownRadarLive("the cart is found", cart);
    NoteRenownRadarLive("its progress is 0 to 1000", cart && progress >= 0 && progress <= 1000);
    PrintToServer("%s radar live: cart at %.0f %.0f, progress %d, pushers %d", RENOWN_TEST_TAG, x, y, progress, pushers);

    int watcher = FindRenownRadarWatcher();
    float xs[RENOWN_RADAR_TRACK_SPOTS], ys[RENOWN_RADAR_TRACK_SPOTS];
    int spots = watcher != -1 ? ReadRenownRadarTrack(watcher, xs, ys) : 0;
    PrintToServer("%s radar live: track of %d spots", RENOWN_TEST_TAG, spots);
    for (int index = 0; index < spots; index++)
    {
        PrintToServer("%s radar live: track spot %d %.0f %.0f", RENOWN_TEST_TAG, index, xs[index], ys[index]);
    }
    NoteRenownRadarLive("the track has two spots or more", spots >= 2);
    NoteRenownRadarLive("the track fits the API", spots <= RENOWN_RADAR_TRACK_SPOTS);

    int indexes[RENOWN_RADAR_MAX_POINTS], owners[RENOWN_RADAR_MAX_POINTS];
    float pointXs[RENOWN_RADAR_MAX_POINTS], pointYs[RENOWN_RADAR_MAX_POINTS];
    int points = ReadRenownRadarPoints(indexes, owners, pointXs, pointYs);
    PrintToServer("%s radar live: %d checkpoints", RENOWN_TEST_TAG, points);
    for (int index = 0; index < points; index++)
    {
        PrintToServer("%s radar live: checkpoint %d at %.0f %.0f, owner %d", RENOWN_TEST_TAG, indexes[index], pointXs[index], pointYs[index], owners[index]);
    }
    NoteRenownRadarLive("the checkpoints are found", points > 0);

    g_RenownAotRuntime = aot;
    g_RadarObjective = -1;
    NoteRenownRadarLive("outside AOT there is no objective", aot || GetRenownRadarObjective() == RENOWN_RADAR_OBJECTIVE_NONE);
    ForgetRenownRadarSent();
    PrintToServer("%s radar live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownRadarLiveFailed);
    return Plugin_Handled;
}

#endif
