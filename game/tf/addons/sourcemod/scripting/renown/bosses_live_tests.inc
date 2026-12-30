#if defined _RENOWN_BOSSES_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_BOSSES_LIVE_TESTS_INCLUDED

// Halloween bosses in a running game (RENOWN_TESTS builds only). Included
// from live_tests.inc.
//
// sm_renown_test_bosses brings in MONOCULUS! the way a boss wave does and
// checks it is on TF2's Halloween team, still there and still on that team
// half a second later: on RED or BLU, TF2 makes it the small spell version a
// Spellbook summons. The test then removes it. It also opens a portal like
// the one MONOCULUS! leaves: on an MvM map, which has no place behind it, it
// is gone by then. It prints "bosses live: PASS|FAIL <check>" lines and
// "bosses live: DONE failed=<n>" (tools/plugin-test.ts --live bosses).

#if defined RENOWN_TESTS

#define RENOWN_BOSS_LIVE_WAIT 0.5

int g_RenownBossLiveFailed;
int g_RenownBossLiveEntity = INVALID_ENT_REFERENCE;
int g_RenownBossLivePortal = INVALID_ENT_REFERENCE;

void InitRenownBossLiveTests()
{
    RegServerCmd("sm_renown_test_bosses", Command_RenownTestBosses, "Test build: check that MONOCULUS! comes as the real boss, not the spell one");
}

void NoteRenownBossLive(const char[] check, bool passed)
{
    PrintToServer("%s bosses live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownBossLiveFailed++;
    }
}

bool IsRenownBossLiveOnHalloweenTeam(int boss)
{
    return GetEntProp(boss, Prop_Send, "m_iTeamNum") == RENOWN_BOSS_TEAM_HALLOWEEN;
}

public Action Command_RenownTestBosses(int args)
{
    g_RenownBossLiveFailed = 0;
    // Above a RED spawn point, so it is on the map and in the open.
    float origin[3];
    int spawn = -1;
    while ((spawn = FindEntityByClassname(spawn, "info_player_teamspawn")) != -1)
    {
        if (GetEntProp(spawn, Prop_Send, "m_iTeamNum") == view_as<int>(TFTeam_Red))
        {
            GetEntPropVector(spawn, Prop_Send, "m_vecOrigin", origin);
            break;
        }
    }
    origin[2] += 160.0;
    int boss = SpawnRenownBossEntity(RENOWN_BOSS_MONOCULUS, origin);
    NoteRenownBossLive("MONOCULUS! can be brought in", boss != -1);
    if (boss == -1)
    {
        PrintToServer("%s bosses live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownBossLiveFailed);
        return Plugin_Handled;
    }
    NoteRenownBossLive("MONOCULUS! comes on the Halloween team", IsRenownBossLiveOnHalloweenTeam(boss));
    g_RenownBossLiveEntity = EntIndexToEntRef(boss);
    int portal = CreateEntityByName(RENOWN_BOSS_PORTAL);
    NoteRenownBossLive("TF2 has the portal MONOCULUS! leaves", portal != -1);
    if (portal != -1)
    {
        TeleportEntity(portal, origin, NULL_VECTOR, NULL_VECTOR);
        DispatchSpawn(portal);
        g_RenownBossLivePortal = EntIndexToEntRef(portal);
    }
    CreateTimer(RENOWN_BOSS_LIVE_WAIT, Timer_RenownBossLive, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownBossLive(Handle timer)
{
    int boss = EntRefToEntIndex(g_RenownBossLiveEntity);
    g_RenownBossLiveEntity = INVALID_ENT_REFERENCE;
    bool there = boss != INVALID_ENT_REFERENCE;
    NoteRenownBossLive("MONOCULUS! is still there", there);
    if (there)
    {
        NoteRenownBossLive("MONOCULUS! stays on the Halloween team", IsRenownBossLiveOnHalloweenTeam(boss));
        RemoveEntity(boss);
    }
    if (g_RenownBossLivePortal != INVALID_ENT_REFERENCE)
    {
        bool gone = EntRefToEntIndex(g_RenownBossLivePortal) == INVALID_ENT_REFERENCE;
        NoteRenownBossLive("a portal that leads nowhere is gone, one with a place behind it stays", gone != HasRenownBossPortalExit());
        g_RenownBossLivePortal = INVALID_ENT_REFERENCE;
    }
    PrintToServer("%s bosses live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownBossLiveFailed);
    return Plugin_Stop;
}

#endif
