#if defined _RENOWN_HEADS_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_LIVE_TESTS_INCLUDED

// Robot heads in a running game (RENOWN_TESTS builds only): every merc gets
// their own copy of a dropped head. Included from renown.sp's test block.
//
// sm_renown_test_heads spawns two stand-in mercs (A and B) as Soldiers on the
// mercs' team and a stand-in robot, drops one head at A's feet and checks,
// step by step on timers so the head timer runs for real:
//   1. A picks up their copy; B, far away, has none. A's copy is hidden from
//      A (the prop and its outline), still shown to B, and the head stays.
//   2. Standing on it longer gives A nothing more.
//   3. B walks onto it and picks up their own copy; with every merc served,
//      the head goes.
//   4. A head A looks at and calls with MEDIC, that an explosion does not
//      move and that comes back from out of bounds (heads_reach_tests.inc).
//   5. A second head: B is dead and still counts, so the head stays; a merc
//      who leaves sees heads again under a new player; a head nobody took
//      goes when its time runs out.
// It prints "heads live: PASS|FAIL <check>" lines and "heads live: DONE
// failed=<n>" (tools/plugin-test.ts --live heads).

#if defined RENOWN_TESTS

#define RENOWN_HEADS_LIVE_MERC_A "Renown Test Merc Heads A"
#define RENOWN_HEADS_LIVE_MERC_B "Renown Test Merc Heads B"
#define RENOWN_HEADS_LIVE_ROBOT "Renown Test Head Robot Live"
#define RENOWN_HEADS_LIVE_RUN "renown-test-heads-live"
// How far B stands from the head while A picks it up.
#define RENOWN_HEADS_LIVE_AWAY 600.0

int g_RenownHeadsLiveA;
int g_RenownHeadsLiveB;
int g_RenownHeadsLiveRobot;
int g_RenownHeadsLiveRobotId;
int g_RenownHeadsLiveSlot;
int g_RenownHeadsLiveSackA;
int g_RenownHeadsLiveSackB;
int g_RenownHeadsLiveFailed;
bool g_RenownHeadsLiveSavedRun;
bool g_RenownHeadsLiveSavedHeads;
char g_RenownHeadsLiveSavedRunId[64];

void InitRenownHeadLiveTests()
{
    RegServerCmd("sm_renown_test_heads", Command_RenownTestHeads, "Test build: check that every merc gets their own copy of a dropped robot head");
}

void NoteRenownHeadsLive(const char[] check, bool passed)
{
    PrintToServer("%s heads live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownHeadsLiveFailed++;
    }
}

int SpawnRenownHeadsLiveMerc(const char[] name)
{
    int client = CreateFakeClient(name);
    if (client <= 0)
    {
        return 0;
    }
    ChangeClientTeam(client, RenownMercTeam());
    TF2_SetPlayerClass(client, TFClass_Soldier, false, true);
    TF2_RespawnPlayer(client);
    return GetClientUserId(client);
}

public Action Command_RenownTestHeads(int args)
{
    g_RenownHeadsLiveFailed = 0;
    g_RenownHeadsLiveSlot = -1;
    g_RenownHeadsLiveSavedRun = g_RunActive;
    g_RenownHeadsLiveSavedHeads = GetConVarBool(g_CvarHeads);
    strcopy(g_RenownHeadsLiveSavedRunId, sizeof(g_RenownHeadsLiveSavedRunId), g_RunId);
    g_RunActive = true;
    SetConVarBool(g_CvarHeads, true);
    strcopy(g_RunId, sizeof(g_RunId), RENOWN_HEADS_LIVE_RUN);
    g_RenownHeadsLiveA = SpawnRenownHeadsLiveMerc(RENOWN_HEADS_LIVE_MERC_A);
    g_RenownHeadsLiveB = SpawnRenownHeadsLiveMerc(RENOWN_HEADS_LIVE_MERC_B);
    int robot = CreateRenownTestRobot(RENOWN_HEADS_LIVE_ROBOT, false, 1.0);
    g_RenownHeadsLiveRobot = robot > 0 ? GetClientUserId(robot) : 0;
    g_RenownHeadsLiveRobotId = robot > 0 ? IdentifyRenownRobot(robot) : -1;
    CreateTimer(1.0, Timer_RenownHeadsLiveDrop, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

// Puts an entity (a head, or a merc) at a spot, standing still.
void PlaceRenownHeadsLive(int entity, const float spot[3])
{
    float still[3];
    TeleportEntity(entity, spot, NULL_VECTOR, still);
}

int RenownHeadsLiveEntity(int slot)
{
    return slot < 0 ? INVALID_ENT_REFERENCE : EntRefToEntIndex(g_HeadRef[slot]);
}

// Step 1 and 2: a head at A's feet, B far away.
public Action Timer_RenownHeadsLiveDrop(Handle timer)
{
    int a = GetClientOfUserId(g_RenownHeadsLiveA);
    int b = GetClientOfUserId(g_RenownHeadsLiveB);
    bool ready = a > 0 && b > 0 && IsPlayerAlive(a) && IsPlayerAlive(b) && g_RenownHeadsLiveRobotId != -1;
    NoteRenownHeadsLive("two stand-in mercs and a stand-in robot spawned", ready);
    if (!ready)
    {
        FinishRenownHeadsLive();
        return Plugin_Stop;
    }
    float feet[3], away[3];
    GetClientAbsOrigin(a, feet);
    away = feet;
    away[0] += RENOWN_HEADS_LIVE_AWAY;
    PlaceRenownHeadsLive(b, away);
    g_RenownHeadsLiveSackA = GetRenownHeadSackTotal(a);
    g_RenownHeadsLiveSackB = GetRenownHeadSackTotal(b);

    float spot[3];
    spot = feet;
    spot[2] += 8.0;
    g_RenownHeadsLiveSlot = SpawnRenownHead(spot, g_RenownHeadsLiveRobotId, view_as<int>(TFClass_Heavy), RENOWN_HEAD_SIZE_ROBOT, false, false, "heavy");
    int head = RenownHeadsLiveEntity(g_RenownHeadsLiveSlot);
    NoteRenownHeadsLive("the head dropped", head != INVALID_ENT_REFERENCE);
    if (head == INVALID_ENT_REFERENCE)
    {
        FinishRenownHeadsLive();
        return Plugin_Stop;
    }
    PlaceRenownHeadsLive(head, spot);
    NoteRenownHeadsLive("the head shows its BLU skin (m_nSkin 1)", GetEntProp(head, Prop_Send, "m_nSkin") == 1);
    int glow = EntRefToEntIndex(g_HeadGlow[g_RenownHeadsLiveSlot]);
    NoteRenownHeadsLive("the head has its outline", glow != INVALID_ENT_REFERENCE);

    int slot = g_RenownHeadsLiveSlot;
    NoteRenownHeadsLive("both mercs could take a copy", CanRenownMercTakeHead(a, slot) && CanRenownMercTakeHead(b, slot));
    NoteRenownHeadsLive("only A is on the head, so one copy is taken", CollectRenownHeadCopies(head, slot) == 1);
    NoteRenownHeadsLive("A has their copy", g_HeadTaken[slot][a]);
    NoteRenownHeadsLive("B has none yet", !g_HeadTaken[slot][b]);
    NoteRenownHeadsLive("it went into A's sack", GetRenownHeadSackTotal(a) == g_RenownHeadsLiveSackA + 1);
    NoteRenownHeadsLive("the head is asked about, not always sent", (GetEdictFlags(head) & FL_EDICT_ALWAYS) == 0);
    NoteRenownHeadsLive("its outline is asked about, not always sent", glow == INVALID_ENT_REFERENCE || (GetEdictFlags(glow) & FL_EDICT_ALWAYS) == 0);
    NoteRenownHeadsLive("A no longer sees the head", OnRenownHeadTransmit(head, a) == Plugin_Handled);
    NoteRenownHeadsLive("nor its outline", glow == INVALID_ENT_REFERENCE || OnRenownHeadTransmit(glow, a) == Plugin_Handled);
    NoteRenownHeadsLive("B still sees the head", OnRenownHeadTransmit(head, b) == Plugin_Continue);
    NoteRenownHeadsLive("and its outline", glow == INVALID_ENT_REFERENCE || OnRenownHeadTransmit(glow, b) == Plugin_Continue);
    NoteRenownHeadsLive("the head stays for B", IsRenownHeadWanted(slot));
    NoteRenownHeadsLive("standing on it longer gives A nothing more", CollectRenownHeadCopies(head, slot) == 0);
    NoteRenownHeadsLive("A's sack holds one", GetRenownHeadSackTotal(a) == g_RenownHeadsLiveSackA + 1);

    // Step 3: B walks onto it; the head timer does the rest.
    GetEntPropVector(head, Prop_Data, "m_vecAbsOrigin", spot);
    spot[2] -= 8.0;
    PlaceRenownHeadsLive(b, spot);
    CreateTimer(0.6, Timer_RenownHeadsLiveSecond, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownHeadsLiveSecond(Handle timer)
{
    int a = GetClientOfUserId(g_RenownHeadsLiveA);
    int b = GetClientOfUserId(g_RenownHeadsLiveB);
    if (a <= 0 || b <= 0)
    {
        NoteRenownHeadsLive("the stand-ins stayed", false);
        FinishRenownHeadsLive();
        return Plugin_Stop;
    }
    NoteRenownHeadsLive("B picked up their own copy", GetRenownHeadSackTotal(b) == g_RenownHeadsLiveSackB + 1);
    NoteRenownHeadsLive("A still has just one", GetRenownHeadSackTotal(a) == g_RenownHeadsLiveSackA + 1);
    NoteRenownHeadsLive("with both served, the head is gone", RenownHeadsLiveEntity(g_RenownHeadsLiveSlot) == INVALID_ENT_REFERENCE);

    // A MEDIC call, an explosion and a head out of bounds (heads_reach_tests.inc).
    CheckRenownHeadsLiveReach(a, g_RenownHeadsLiveRobotId);

    // Step 5: a second head at A's feet, with B dead.
    float feet[3];
    GetClientAbsOrigin(a, feet);
    feet[2] += 8.0;
    ForcePlayerSuicide(b);
    g_RenownHeadsLiveSlot = SpawnRenownHead(feet, g_RenownHeadsLiveRobotId, view_as<int>(TFClass_Heavy), RENOWN_HEAD_SIZE_ROBOT, false, false, "heavy");
    int slot = g_RenownHeadsLiveSlot;
    int head = RenownHeadsLiveEntity(slot);
    NoteRenownHeadsLive("a second head dropped", head != INVALID_ENT_REFERENCE);
    if (head == INVALID_ENT_REFERENCE)
    {
        FinishRenownHeadsLive();
        return Plugin_Stop;
    }
    PlaceRenownHeadsLive(head, feet);
    NoteRenownHeadsLive("a new head starts with no copies taken", !g_HeadTaken[slot][a] && !g_HeadTaken[slot][b]);
    NoteRenownHeadsLive("B is dead", !IsPlayerAlive(b));
    CollectRenownHeadCopies(head, slot);
    NoteRenownHeadsLive("A took their copy of it", g_HeadTaken[slot][a]);
    NoteRenownHeadsLive("a dead merc cannot pick it up", !g_HeadTaken[slot][b]);
    NoteRenownHeadsLive("but still counts, so the head stays for B's respawn", IsRenownHeadWanted(slot));

    // A merc who leaves: whoever gets their client slot sees every head.
    ForgetRenownHeadsTakenBy(a);
    NoteRenownHeadsLive("a merc who left no longer blocks the head for their slot", OnRenownHeadTransmit(head, a) == Plugin_Continue);
    g_HeadTaken[slot][a] = true;

    // Out of time: the head goes though B never took it.
    g_HeadBornAt[slot] = GetGameTime() - RENOWN_HEAD_PICKUP_SECONDS - 1.0;
    CreateTimer(0.5, Timer_RenownHeadsLiveExpired, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownHeadsLiveExpired(Handle timer)
{
    NoteRenownHeadsLive("a head nobody else took goes after its time", RenownHeadsLiveEntity(g_RenownHeadsLiveSlot) == INVALID_ENT_REFERENCE);
    NoteRenownHeadsLive("the head lasts 60 seconds", RoundToNearest(RENOWN_HEAD_PICKUP_SECONDS) == 60);
    FinishRenownHeadsLive();
    return Plugin_Stop;
}

void FinishRenownHeadsLive()
{
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        RemoveRenownHead(slot);
    }
    int clients[3];
    clients[0] = GetClientOfUserId(g_RenownHeadsLiveA);
    clients[1] = GetClientOfUserId(g_RenownHeadsLiveB);
    clients[2] = GetClientOfUserId(g_RenownHeadsLiveRobot);
    for (int index = 0; index < sizeof(clients); index++)
    {
        if (clients[index] > 0)
        {
            ResetRenownHeadClient(clients[index]);
            KickClient(clients[index], "Renown test");
        }
    }
    strcopy(g_RunId, sizeof(g_RunId), g_RenownHeadsLiveSavedRunId);
    SetConVarBool(g_CvarHeads, g_RenownHeadsLiveSavedHeads);
    g_RunActive = g_RenownHeadsLiveSavedRun;
    PrintToServer("%s heads live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownHeadsLiveFailed);
}
#endif
