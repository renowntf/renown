#if defined _RENOWN_QUEUE_READY_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_QUEUE_READY_TESTS_INCLUDED

// Unit tests of the queue run's ready (queue_run.inc, auto_ready.inc), and
// the commands the self-test plays a queue with. Test build only (tests.inc).
// Steam IDs are made up and never connect: a stand-in merc takes one with
// sm_renown_test_queue_bind, as a merc joining with it would.
//
//   sm_renown_test_queue_bind <userid> <steamid>  a stand-in joins as this merc
//   sm_renown_test_queue_answer <id,id,...|none>  a heartbeat answer naming
//                                                 these mercs as queued
//   sm_renown_test_queue_reset                    no queue run, no roster

#define RENOWN_QUEUE_TEST_A "76561190000000011"
#define RENOWN_QUEUE_TEST_B "76561190000000012"
#define RENOWN_QUEUE_TEST_C "76561190000000013"
#define RENOWN_QUEUE_TEST_D "76561190000000014"

// Steam ID to the user ID of the stand-in that holds it.
StringMap g_RenownTestRoster;

void InitRenownQueueReadyTests()
{
    g_RenownTestRoster = new StringMap();
    RegServerCmd("sm_renown_test_queue_bind", Command_RenownTestQueueBind, "Test build: a stand-in merc joins as the merc with this Steam ID (sm_renown_test_queue_bind <userid> <steamid>)");
    RegServerCmd("sm_renown_test_queue_answer", Command_RenownTestQueueAnswer, "Test build: a heartbeat answer naming these Steam IDs as queued (comma list, or none)");
    RegServerCmd("sm_renown_test_queue_reset", Command_RenownTestQueueReset, "Test build: no queue run and no roster");
}

int FindRenownTestRosterClient(const char[] steamId)
{
    int userId;
    if (g_RenownTestRoster == null || !g_RenownTestRoster.GetValue(steamId, userId))
    {
        return 0;
    }
    int client = GetClientOfUserId(userId);
    return client > 0 && IsClientInGame(client) ? client : 0;
}

// What a merc joining with this Steam ID does (RenownQueueClientPutInServer).
void BindRenownTestRosterClient(int client, const char[] steamId)
{
    g_RenownTestRoster.SetValue(steamId, GetClientUserId(client));
    ResetRenownAutoReadyClient(client);
    NoteRenownQueueJoin();
    if (FindRenownInbound(steamId) != -1)
    {
        StartRenownQueueRun();
    }
}

// What the answer to a heartbeat sent now does (ApplyRenownInboundAnswer).
void AnswerRenownTestRoster(const char[] csv)
{
    char parts[RENOWN_INBOUND_MAX][32];
    int count = StrEqual(csv, "none", false) ? 0 : ExplodeString(csv, ",", parts, sizeof(parts), sizeof(parts[]));
    char ids[RENOWN_INBOUND_MAX][32];
    int added = 0;
    for (int index = 0; index < count; index++)
    {
        TrimString(parts[index]);
        AddRenownRosterId(ids, added, parts[index]);
    }
    g_HeartbeatSequence++;
    ApplyRenownRoster(ids, added);
    NoteRenownQueueAnswer(g_HeartbeatSequence);
}

void ResetRenownTestQueue()
{
    g_RenownTestRoster.Clear();
    g_InboundCount = 0;
    EndRenownQueueRun("test reset");
    g_QueueJoinSequence = 0;
    g_QueueJoinAt = 0;
    ResetRenownAutoReadyBreak();
}

public Action Command_RenownTestQueueBind(int args)
{
    int client = GetClientOfUserId(GetCmdArgInt(1));
    char steamId[32];
    GetCmdArg(2, steamId, sizeof(steamId));
    if (client <= 0 || !IsRenownTestMerc(client) || steamId[0] == '\0')
    {
        PrintToServer("%s queue bind: no stand-in merc with user ID %d", RENOWN_TEST_TAG, GetCmdArgInt(1));
        return Plugin_Handled;
    }
    BindRenownTestRosterClient(client, steamId);
    PrintToServer("%s queue bind: %N joins as %s (queue run %d)", RENOWN_TEST_TAG, client, steamId, g_QueueRun);
    return Plugin_Handled;
}

public Action Command_RenownTestQueueAnswer(int args)
{
    char csv[RENOWN_INBOUND_MAX * 20];
    GetCmdArg(1, csv, sizeof(csv));
    AnswerRenownTestRoster(csv);
    PrintToServer("%s queue answer: %d on the roster, %d waited for, queue run %d", RENOWN_TEST_TAG, g_InboundCount, CountRenownInboundWaiting(), g_QueueRun);
    return Plugin_Handled;
}

public Action Command_RenownTestQueueReset(int args)
{
    ResetRenownTestQueue();
    PrintToServer("%s queue reset", RENOWN_TEST_TAG);
    return Plugin_Handled;
}

void RunRenownQueueReadyTests()
{
    RunRenownTestSuite("queue run ready", RenownTest_QueueReady);
    // Defined in squad_fill_tests.inc: bots never ready before the mercs.
    RunRenownTestSuite("bots wait for ready", RenownTest_BotsWaitForReady);
}

public void RenownTest_QueueReady()
{
    RenownMode savedMode = g_Mode;
    bool savedQueueAutoReady = GetConVarBool(g_CvarQueueAutoReady);
    bool savedExpeditionAutoReady = GetConVarBool(g_CvarExpeditionAutoReady);
    int hold = GetConVarInt(g_CvarInboundHold);
    // Live, a queue run waits for the mercs' own F4 (#333).
    char queueDefault[8];
    g_CvarQueueAutoReady.GetDefault(queueDefault, sizeof(queueDefault));
    AssertTrue("a queue run waits for F4 by default", StrEqual(queueDefault, "0"));
    char line[160];
    FormatRenownReadyLine(line, sizeof(line), 1, true, 2, 2, false, 14);
    AssertTrue("the log says the mercs readied with F4", StrEqual(line, "Renown: wave 1 started in a queue run, 2 of 2 mercs ready with F4, the first 14 s before"));
    FormatRenownReadyLine(line, sizeof(line), 3, false, 0, 1, false, 0);
    AssertTrue("the log says nobody was ready", StrEqual(line, "Renown: wave 3 started, 0 of 1 mercs ready"));
    SetConVarBool(g_CvarQueueAutoReady, true);
    ResetRenownTestQueue();
    g_Mode = Mode_Rift;
    int first = CreateRenownExpTestMerc("Queue A");
    int second = CreateRenownExpTestMerc("Queue B");
    int third = CreateRenownExpTestMerc("Queue C");
    AssertTrue("three stand-in mercs joined", first > 0 && second > 0 && third > 0);
    AssertTrue("a stand-in is in play", IsRenownMercInPlay(first));

    // A server no queue filled: mercs press F4.
    AssertEq("not a queue run: no auto ready", GetRenownAutoReadyRule(), RenownAutoReady_None);

    // Solo: the merc joins, the answer after the join names them.
    BindRenownTestRosterClient(first, RENOWN_QUEUE_TEST_A);
    AssertFalse("a merc nobody named does not make a queue run", g_QueueRun);
    AnswerRenownTestRoster(RENOWN_QUEUE_TEST_A);
    AssertTrue("the answer names a merc who is here: a queue run", g_QueueRun);
    AssertEq("the queue rule applies", GetRenownAutoReadyRule(), RenownAutoReady_Queue);
    AssertTrue("solo queued merc in: ready wanted", IsRenownQueueRosterIn());

    // Party of three, the third still on the way.
    BindRenownTestRosterClient(second, RENOWN_QUEUE_TEST_B);
    AnswerRenownTestRoster(RENOWN_QUEUE_TEST_A ... "," ... RENOWN_QUEUE_TEST_B ... "," ... RENOWN_QUEUE_TEST_C);
    AssertEq("the third is waited for", CountRenownInboundWaiting(), hold > 0 ? 1 : 0);
    AssertEq("third still inbound: no ready", IsRenownQueueRosterIn(), hold <= 0);

    // The third joins: a roster from before the join is stale.
    BindRenownTestRosterClient(third, RENOWN_QUEUE_TEST_C);
    AssertEq("stale answer after a join: no ready", IsRenownQueueRosterIn(), hold <= 0);
    AnswerRenownTestRoster(RENOWN_QUEUE_TEST_A ... "," ... RENOWN_QUEUE_TEST_B ... "," ... RENOWN_QUEUE_TEST_C);
    AssertTrue("third in, fresh answer: ready all", IsRenownQueueRosterIn());

    // A no-show holds the others for renown_inbound_hold seconds only.
    KickRenownExpTestMerc(third);
    third = 0;
    AnswerRenownTestRoster(RENOWN_QUEUE_TEST_A ... "," ... RENOWN_QUEUE_TEST_B ... "," ... RENOWN_QUEUE_TEST_D);
    AssertEq("a merc who has not come yet is waited for", IsRenownQueueRosterIn(), hold <= 0);
    int noShow = FindRenownInbound(RENOWN_QUEUE_TEST_D);
    AssertTrue("the no-show is on the roster", noShow != -1);
    g_InboundSeenAt[noShow] = GetTime() - hold - 1;
    AssertTrue("no-show after the hold ran out: ready the two", IsRenownQueueRosterIn());

    // The cvar turns the rule off.
    SetConVarBool(g_CvarQueueAutoReady, false);
    AssertEq("cvar off: no auto ready", GetRenownAutoReadyRule(), RenownAutoReady_None);
    SetConVarBool(g_CvarQueueAutoReady, true);

    // Expedition keeps its own rule, queue run or not.
    g_Mode = Mode_Expedition;
    SetConVarBool(g_CvarExpeditionAutoReady, true);
    AssertEq("Expedition unchanged: its own rule", GetRenownAutoReadyRule(), RenownAutoReady_Expedition);
    SetConVarBool(g_CvarExpeditionAutoReady, false);
    AssertEq("Expedition with its cvar off: no auto ready, queue run or not", GetRenownAutoReadyRule(), RenownAutoReady_None);
    // A Raid or an Escort waits for F4, queue run or not (#101).
    SetConVarBool(g_CvarExpeditionAutoReady, true);
    char savedObjective[16];
    GetConVarString(g_CvarObjective, savedObjective, sizeof(savedObjective));
    RenownObjective savedOff = g_RenownObjectiveOff;
    g_RenownObjectiveOff = RenownObjective_None;
    SetConVarString(g_CvarObjective, "raid");
    AssertEq("Raid: no auto ready, the mercs upgrade and press F4", GetRenownAutoReadyRule(), RenownAutoReady_None);
    SetConVarString(g_CvarObjective, "escort");
    AssertEq("Escort: no auto ready, the mercs upgrade and press F4", GetRenownAutoReadyRule(), RenownAutoReady_None);
    SetConVarString(g_CvarObjective, "none");
    AssertEq("a plain Expedition keeps its auto ready", GetRenownAutoReadyRule(), RenownAutoReady_Expedition);
    SetConVarString(g_CvarObjective, savedObjective);
    g_RenownObjectiveOff = savedOff;
    SetConVarBool(g_CvarExpeditionAutoReady, savedExpeditionAutoReady);
    g_Mode = Mode_Rift;

    // The server's ready, once per break, and an un-ready stays.
    if (GameRules_GetRoundState() == RoundState_BetweenRounds)
    {
        TryRenownQueueReady(first);
        AssertTrue("the server readied the merc", IsRenownMercReady(first));
        AssertTrue("the ready is taken for this break", g_AutoReadyTaken[first]);
        FakeClientCommand(first, "tournament_player_readystate 0");
        AssertFalse("the merc un-readied", IsRenownMercReady(first));
        TryRenownQueueReady(first);
        AssertFalse("an un-ready after the server's ready is not overridden", IsRenownMercReady(first));
        ResetRenownAutoReadyBreak();
    }
    else
    {
        PrintToServer("%s queue run ready: round state %d, live ready check skipped", RENOWN_TEST_TAG, GameRules_GetRoundState());
    }

    KickRenownExpTestMerc(first);
    KickRenownExpTestMerc(second);
    ResetRenownTestQueue();
    SetConVarBool(g_CvarQueueAutoReady, savedQueueAutoReady);
    g_Mode = savedMode;
}
