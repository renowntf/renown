#if defined _RENOWN_SEAT_HOLD_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SEAT_HOLD_TESTS_INCLUDED

// Unit tests of the seat hold (shorthanded.inc) and the ready-up hold for
// queued mercs (inbound.inc). Test build only (tests.inc). Steam IDs are
// made up and never connected.

#define RENOWN_SEAT_TEST_A "76561190000000001"
#define RENOWN_SEAT_TEST_B "76561190000000002"
#define RENOWN_SEAT_TEST_C "76561190000000003"

void RunRenownSeatHoldTests()
{
    RunRenownTestSuite("seat hold", RenownTest_SeatHold);
    RunRenownTestSuite("seat hold matches game-data", RenownTest_SeatHoldParity);
    RunRenownTestSuite("full server slot hold", RenownTest_FullSlotHold);
    RunRenownTestSuite("crew of a full Expedition", RenownTest_CrewFullSquad);
    RunRenownTestSuite("seat leave reason", RenownTest_SeatLeaveReason);
    RunRenownTestSuite("dropped before the first wave", RenownTest_SeatEarlyDrop);
    RunRenownTestSuite("inbound ready hold", RenownTest_InboundHold);
    // Defined in run_restart_tests.inc.
    RunRenownTestSuite("a mission started over", RenownTest_RunRestart);
    // Defined in afk_kick_tests.inc.
    RunRenownTestSuite("AFK mercs moved out", RenownTest_AfkKick);
    RunRenownTestSuite("an AFK merc's slot", RenownTest_AfkKickSlot);
    // Defined in demos_tests.inc.
    RunRenownTestSuite("run recordings", RenownTest_DemoSteps);
    RunRenownTestSuite("run recording names", RenownTest_DemoNames);
    RunRenownTestSuite("SourceTV's seat", RenownTest_DemoSeat);
}

void AddRenownSeatTestHold(const char[] steamId, int since)
{
    strcopy(g_SeatSteamIds[g_SeatCount], sizeof(g_SeatSteamIds[]), steamId);
    strcopy(g_SeatNames[g_SeatCount], sizeof(g_SeatNames[]), steamId);
    g_SeatSince[g_SeatCount] = since;
    g_SeatFullOnly[g_SeatCount] = false;
    g_SeatCrashed[g_SeatCount] = false;
    g_SeatEarly[g_SeatCount] = false;
    g_SeatCount++;
}

// A slot held only because the server was full.
void AddRenownFullSlotTestHold(const char[] steamId, int since)
{
    AddRenownSeatTestHold(steamId, since);
    g_SeatFullOnly[g_SeatCount - 1] = true;
}

// Every human here holds a seat, as from spectator: each counts once (#508).
void SeatTestRenownSpectatorHold(int now)
{
    int before = GetRenownOpenRedSlots();
    char steamId[32];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownCrewHuman(client) && g_SeatCount < RENOWN_SEAT_MAX && GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) && FindRenownSeatClient(steamId) != 0)
        {
            AddRenownSeatTestHold(steamId, now);
        }
    }
    AssertEq("a held merc still on the server counts once", GetRenownOpenRedSlots(), before);
    g_SeatCount = 0;
}

public void RenownTest_SeatHold()
{
    bool savedRun = g_RunActive;
    RenownMode savedMode = g_Mode;
    char savedRunId[sizeof(g_RunId)];
    strcopy(savedRunId, sizeof(savedRunId), g_RunId);
    char savedMatchId[sizeof(g_RenownMatchRunId)];
    strcopy(savedMatchId, sizeof(savedMatchId), g_RenownMatchRunId);
    int savedOpened = g_SeatsOpened;
    g_SeatCount = 0;
    ClearRenownCrew();

    // The run id the API takes.
    g_RenownMatchRunId[0] = '\0';
    strcopy(g_RunId, sizeof(g_RunId), "MvM_Decoy.Adv-1764800000");
    char runId[72];
    GetRenownApiRunId(runId, sizeof(runId));
    AssertStrEq("run id: lower case, other characters to '-'", runId, "mvm_decoy-adv-1764800000");
    // A mission started over is the same match.
    strcopy(g_RenownMatchRunId, sizeof(g_RenownMatchRunId), "mvm_decoy-1764800000");
    GetRenownApiRunId(runId, sizeof(runId));
    AssertStrEq("run id: a leave is reported under the match's id", runId, "mvm_decoy-1764800000");

    // Which runs hold seats.
    g_Mode = Mode_Rift;
    g_RunActive = true;
    AssertTrue("a Mission in play is a squad run", IsRenownSquadRun());
    g_Mode = Mode_Expedition;
    AssertFalse("a free-for-all Expedition is not", IsRenownSquadRun() && !IsRenownGauntletRun());
    g_Mode = Mode_Rift;
    g_RunActive = false;
    AssertFalse("between runs no seat is held", IsRenownSquadRun());
    g_RunActive = true;

    // The list keeps its order when one leaves it.
    int now = GetTime();
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_A, now - 10);
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_B, now - 20);
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_C, now - 30);
    AssertTrue("seats are held", HasRenownSeatHolds());
    // An empty server waits for them, and the updater reads the cvar (#698).
    AssertFalse("a held seat: the server is not free yet", IsRenownPlaylistEmpty());
    ShareRenownSeatsHeld();
    AssertEq("the updater sees the seats", FindConVar("renown_seats_held").IntValue, 3);
    RemoveRenownSeatHold(1);
    AssertEq("two seats left", g_SeatCount, 2);
    AssertEq("and so does the updater", FindConVar("renown_seats_held").IntValue, 2);
    g_SeatFullOnly[0] = true;
    AssertEq("a full server's slot holds no run", CountRenownRunSeats(), 1);
    g_SeatFullOnly[0] = false;
    AssertEq("the first stays first", FindRenownSeatHold(RENOWN_SEAT_TEST_A), 0);
    AssertEq("the third moves up", FindRenownSeatHold(RENOWN_SEAT_TEST_C), 1);
    AssertEq("the removed one is gone", FindRenownSeatHold(RENOWN_SEAT_TEST_B), -1);
    AssertEq("a seat opens a grace after the drop", GetRenownSeatHoldEnd(0), now - 10 + GetRenownReconnectGrace());
    AssertEq("both held mercs are away", CountRenownSeatsGone(), 2);
    int left = GetRenownSeatHoldLeft();
    AssertTrue("the last seat opens within the grace", left > 0 && left <= GetRenownReconnectGrace());

    // Open seats: only those opened this run, and only if really empty. A
    // squad of RENOWN_SEAT_MAX at most: a suite before this one may leave the
    // cap above it, as an Expedition's own merc cap does (exp_public.inc).
    int savedCapacity = g_CvarMvmMaxConnectedPlayers == null ? 0 : GetConVarInt(g_CvarMvmMaxConnectedPlayers);
    if (g_CvarMvmMaxConnectedPlayers != null)
    {
        SetConVarInt(g_CvarMvmMaxConnectedPlayers, RENOWN_SEAT_MAX);
    }
    g_SeatCount = 0;
    g_SeatsOpened = 2;
    int capacity = g_CvarMvmMaxConnectedPlayers == null ? 6 : GetConVarInt(g_CvarMvmMaxConnectedPlayers);
    int humans = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownCrewHuman(client))
        {
            humans++;
        }
    }
    int empty = capacity - humans;
    AssertEq("two opened seats are reported open", GetRenownOpenRedSlots(), empty < 2 ? empty : 2);
    for (int index = 0; index < capacity; index++)
    {
        AddRenownSeatTestHold(RENOWN_SEAT_TEST_A, now);
    }
    AssertEq("seats held for a reconnect are not open", GetRenownOpenRedSlots(), 0);
    g_SeatCount = 0;
    SeatTestRenownSpectatorHold(now);
    OnRenownSeatFilled();
    AssertEq("a reinforcement fills one", g_SeatsOpened, 1);
    g_RunActive = false;
    AssertEq("no open seats between runs", GetRenownOpenRedSlots(), 0);
    g_RunActive = true;
    if (g_CvarMvmMaxConnectedPlayers != null)
    {
        SetConVarInt(g_CvarMvmMaxConnectedPlayers, savedCapacity);
    }

    // The run ends: held seats go without an offence, into the crew hold.
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_A, now - 5);
    OnRenownSeatHoldRunEnded();
    AssertFalse("no seat is held after the run", HasRenownSeatHolds());
    AssertEq("no open seats after the run", g_SeatsOpened, 0);
    bool crewOn = g_CvarCrewHold != null && GetConVarInt(g_CvarCrewHold) > 0;
    AssertEq("the merc keeps a slot with the crew", IsRenownCrewHeldFor(RENOWN_SEAT_TEST_A), crewOn);
    AssertFalse("a stranger does not", IsRenownCrewHeldFor(RENOWN_SEAT_TEST_B));

    ClearRenownCrew();
    g_SeatCount = 0;
    g_SeatsOpened = savedOpened;
    g_RunActive = savedRun;
    g_Mode = savedMode;
    strcopy(g_RunId, sizeof(g_RunId), savedRunId);
    strcopy(g_RenownMatchRunId, sizeof(g_RenownMatchRunId), savedMatchId);
}

// A merc who drops out of a full server keeps their slot in any MvM mode,
// in a run or not, and it just opens when the grace runs out.
public void RenownTest_FullSlotHold()
{
    bool savedRun = g_RunActive;
    RenownMode savedMode = g_Mode;
    int savedOpened = g_SeatsOpened;
    g_SeatCount = 0;
    g_SeatsOpened = 0;
    ClearRenownCrew();
    int now = GetTime();
    int grace = GetRenownReconnectGrace();

    // Which modes keep a full server's slot.
    AssertEq("an MvM mode keeps a full server's slot", IsRenownFullSlotMode(), IsRenownMvmRuntime());

    // Slots taken: humans here and held mercs away.
    int humans = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownCrewHuman(client))
        {
            humans++;
        }
    }
    AssertEq("with nothing held, slots taken are the humans here", CountRenownSlotsTaken(0), humans);
    AddRenownFullSlotTestHold(RENOWN_SEAT_TEST_A, now);
    AssertEq("a held slot is taken", CountRenownSlotsTaken(0), humans + 1);

    // A free-for-all Expedition: the full server's slot stays, a squad seat
    // left from a run that ended without its end does not.
    g_Mode = Mode_Expedition;
    g_RunActive = true;
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_B, now);
    if (!IsRenownSquadRun() && grace > 0)
    {
        Timer_RenownSeatTick(null);
        AssertEq("the full server's slot stays held", FindRenownSeatHold(RENOWN_SEAT_TEST_A), 0);
        AssertEq("a squad seat outside a squad run goes", FindRenownSeatHold(RENOWN_SEAT_TEST_B), -1);

        // The grace runs out: the slot opens, and it is not a leave.
        g_SeatSince[0] = now - grace - 1;
        Timer_RenownSeatTick(null);
        AssertFalse("the slot opens after the grace", HasRenownSeatHolds());
        AssertEq("an opened slot is no open seat of a run", g_SeatsOpened, 0);
    }
    g_SeatCount = 0;

    // Between runs of a Mission too, and a run's end leaves it be.
    g_Mode = Mode_Rift;
    g_RunActive = false;
    AddRenownFullSlotTestHold(RENOWN_SEAT_TEST_A, now);
    if (grace > 0)
    {
        Timer_RenownSeatTick(null);
        AssertEq("between runs the full server's slot stays", FindRenownSeatHold(RENOWN_SEAT_TEST_A), 0);
    }
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_B, now);
    OnRenownSeatHoldRunEnded();
    AssertEq("the run's end keeps the full server's slot", FindRenownSeatHold(RENOWN_SEAT_TEST_A), 0);
    AssertEq("and hands the squad seat to the crew", FindRenownSeatHold(RENOWN_SEAT_TEST_B), -1);
    AssertEq("one slot is still held", g_SeatCount, 1);

    ClearRenownCrew();
    g_SeatCount = 0;
    g_SeatsOpened = savedOpened;
    g_RunActive = savedRun;
    g_Mode = savedMode;
}

// Why a seat opens (#247): a lost connection is a crash, still on the server
// is AFK, else a leave; a reported leaver who comes back takes it back once.
public void RenownTest_SeatLeaveReason()
{
    AssertTrue("a timed out connection is a crash", IsRenownCrashReason("Client 3 timed out"));
    AssertTrue("in any case", IsRenownCrashReason("TIMED OUT"));
    AssertFalse("a disconnect by hand is not", IsRenownCrashReason("Disconnect by user."));
    AssertFalse("nor an empty reason", IsRenownCrashReason(""));

    char reason[16];
    GetRenownSeatLeaveReason(true, false, reason, sizeof(reason));
    AssertStrEq("still on the server: afk", reason, "afk");
    GetRenownSeatLeaveReason(true, true, reason, sizeof(reason));
    AssertStrEq("still on the server after a crash: afk", reason, "afk");
    GetRenownSeatLeaveReason(false, true, reason, sizeof(reason));
    AssertStrEq("gone after a crash: crash", reason, "crash");
    GetRenownSeatLeaveReason(false, false, reason, sizeof(reason));
    AssertStrEq("gone otherwise: left", reason, "left");

    // The crash flag moves with its seat.
    g_SeatCount = 0;
    int now = GetTime();
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_A, now);
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_B, now);
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_C, now);
    g_SeatCrashed[2] = true;
    RemoveRenownSeatHold(0);
    AssertFalse("the second seat moved up without a crash", g_SeatCrashed[0]);
    AssertTrue("the crashed seat moved up with its crash", g_SeatCrashed[1]);
    g_SeatCount = 0;

    // Held from spectator, then the connection went (#512).
    AssertFalse("a drop without a held seat is not noted", NoteRenownHeldSeatDrop(RENOWN_SEAT_TEST_A, true));
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_A, now);
    AssertTrue("a drop by hand keeps the seat", NoteRenownHeldSeatDrop(RENOWN_SEAT_TEST_A, false));
    AssertFalse("and is no crash", g_SeatCrashed[0]);
    AssertTrue("a lost connection keeps it too", NoteRenownHeldSeatDrop(RENOWN_SEAT_TEST_A, true));
    AssertTrue("and is a crash", g_SeatCrashed[0]);
    AssertEq("the seat is held once", g_SeatCount, 1);
    g_SeatCount = 0;

    // A reported leaver who is back takes the leave back once.
    ClearRenownSeatLeavers();
    AssertFalse("nobody reported, nothing to take back", TakeBackRenownSeatLeave(RENOWN_SEAT_TEST_A));
    RememberRenownSeatLeaver(RENOWN_SEAT_TEST_A);
    AssertFalse("another merc has none", TakeBackRenownSeatLeave(RENOWN_SEAT_TEST_B));
    AssertTrue("the leaver back takes it back", TakeBackRenownSeatLeave(RENOWN_SEAT_TEST_A));
    AssertFalse("only once", TakeBackRenownSeatLeave(RENOWN_SEAT_TEST_A));
    RememberRenownSeatLeaver(RENOWN_SEAT_TEST_B);
    OnRenownSeatHoldRunEnded();
    AssertFalse("a run's end forgets the leavers", TakeBackRenownSeatLeave(RENOWN_SEAT_TEST_B));
#if defined _ripext_included_
    CheckRenownLeaverReports();
#endif
}

#if defined _ripext_included_
// Reports wait for the API in order, each with the run it was about.
void CheckRenownLeaverReports()
{
    ArrayList saved = g_LeaverUnsent;
    g_LeaverUnsent = null;
    RenownLeaverReport report;
    AssertFalse("no report waits", GetRenownLeaverReport(report, 1000));
    KeepRenownLeaverReport(RENOWN_SEAT_TEST_A, "left", "run-one", 1000);
    KeepRenownLeaverReport(RENOWN_SEAT_TEST_A, "back", "run-two", 1300);
    AssertTrue("the oldest goes first", GetRenownLeaverReport(report, 1600));
    AssertStrEq("the leave", report.reason, "left");
    AssertStrEq("with its own run", report.runId, "run-one");
    AssertStrEq("and merc", report.steamId, RENOWN_SEAT_TEST_A);
    AssertEq("it waits until the API took it", g_LeaverUnsent.Length, 2);
    AssertTrue("one that is too old is dropped", GetRenownLeaverReport(report, 1601));
    AssertStrEq("the next one goes", report.reason, "back");
    AssertStrEq("with its own run too", report.runId, "run-two");
    AssertFalse("until it is too old", GetRenownLeaverReport(report, 1901));
    for (int index = 0; index < RENOWN_LEAVER_UNSENT_MAX; index++)
    {
        KeepRenownLeaverReport(RENOWN_SEAT_TEST_B, "left", "run-two", 2000);
    }
    AssertFalse("a full list takes no more", KeepRenownLeaverReport(RENOWN_SEAT_TEST_C, "left", "run-two", 2000));
    delete g_LeaverUnsent;
    g_LeaverUnsent = saved;
}
#endif

// A merc who drops before the run's first wave left no run: the seat opens,
// and no leave is reported.
public void RenownTest_SeatEarlyDrop()
{
    char savedCreditRun[sizeof(g_WaveCreditRunId)];
    strcopy(savedCreditRun, sizeof(savedCreditRun), g_WaveCreditRunId);
    int savedBegun = g_WaveCreditWave;
    int savedOpened = g_SeatsOpened;

    strcopy(g_WaveCreditRunId, sizeof(g_WaveCreditRunId), g_RunId);
    g_WaveCreditWave = 0;
    bool setup = IsRenownSeatDropEarly();
    g_WaveCreditWave = 1;
    bool begun = IsRenownSeatDropEarly();
    strcopy(g_WaveCreditRunId, sizeof(g_WaveCreditRunId), savedCreditRun);
    g_WaveCreditWave = savedBegun;
    AssertTrue("before the first wave it is no leave", setup);
    AssertFalse("once the first wave began it is", begun);

    // The flag moves with its seat.
    g_SeatCount = 0;
    int now = GetTime();
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_A, now);
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_B, now);
    g_SeatEarly[1] = true;
    RemoveRenownSeatHold(0);
    AssertTrue("the early seat moved up as early", g_SeatEarly[0]);
    g_SeatCount = 0;

    // The seat opens for the queue, with nobody reported.
    ClearRenownSeatLeavers();
    g_SeatsOpened = 0;
    OpenRenownSeat(RENOWN_SEAT_TEST_A, RENOWN_SEAT_TEST_A, "");
    AssertEq("the seat is open", g_SeatsOpened, 1);
    AssertFalse("and there is no leave to take back", TakeBackRenownSeatLeave(RENOWN_SEAT_TEST_A));
    g_SeatsOpened = savedOpened;
}

public void RenownTest_SeatHoldParity()
{
    RequireRenownTestFixture("seats");
    int grace = g_RenownTestFixtures.GetNum("reconnect_grace", -1);
    g_RenownTestFixtures.Rewind();
    char text[96];
    FormatEx(text, sizeof(text), "renown_reconnect_grace default is game-data's %d s", grace);
    char value[16];
    g_CvarReconnectGrace.GetDefault(value, sizeof(value));
    AssertEq(text, StringToInt(value), grace);
}

// 32 mercs end a run together: each keeps a slot, and the heartbeat names
// them all with a seat held besides (#1215).
public void RenownTest_CrewFullSquad()
{
    if (GetConVarInt(g_CvarCrewHold) <= 0)
    {
        return;
    }
    ClearRenownCrew();
    char steamId[32];
    for (int merc = 0; merc < 32; merc++)
    {
        FormatEx(steamId, sizeof(steamId), "76561190000000%03d", 100 + merc);
        AddRenownCrewMember(steamId);
    }
    AssertTrue("the last of 32 mercs keeps a slot", IsRenownCrewHeldFor(steamId));
#if defined _ripext_included_
    g_SeatCount = 0;
    AddRenownSeatTestHold(RENOWN_SEAT_TEST_A, GetTime());
    JSONObject payload = new JSONObject();
    AddRenownCrewHeld(payload);
    JSONArray held = view_as<JSONArray>(payload.Get("crewHeld"));
    AssertEq("the heartbeat names all 32 and the held seat", held.Length, 33);
    delete held;
    delete payload;
    g_SeatCount = 0;
#endif
    ClearRenownCrew();
}

public void RenownTest_InboundHold()
{
    RenownMode savedMode = g_Mode;
    int savedCount = g_InboundCount;
    g_Mode = Mode_Rift;
    int hold = GetConVarInt(g_CvarInboundHold);
    int now = GetTime();

    g_InboundCount = 1;
    strcopy(g_InboundSteamIds[0], sizeof(g_InboundSteamIds[]), RENOWN_SEAT_TEST_A);
    g_InboundSeenAt[0] = now;
    AssertEq("a merc on the way is waited for", CountRenownInboundWaiting(), hold > 0 ? 1 : 0);
    AssertTrue("for the hold at most", GetRenownInboundHoldLeft() <= hold);
    g_InboundSeenAt[0] = now - hold - 1;
    AssertEq("not once the hold ran out", CountRenownInboundWaiting(), 0);
    g_InboundSeenAt[0] = now;

    // A merc the queue sends late does not start a new wait: the break's
    // wait is the hold at most, from when it began.
    int savedBreakFrom = g_InboundBreakWaitFrom;
    g_InboundBreakWaitFrom = now - hold - 1;
    AssertEq("a late merc waits no longer than the break's hold", CountRenownInboundWaiting(), 0);
    AssertEq("and no time is left on it", GetRenownInboundHoldLeft(), 0);
    g_InboundBreakWaitFrom = now - 10;
    AssertEq("within the break's hold a late merc is waited for", CountRenownInboundWaiting(), hold > 10 ? 1 : 0);
    AssertTrue("for what is left of the break's hold", GetRenownInboundHoldLeft() <= hold - 10);
    ResetRenownInboundBreak();
    AssertEq("a new break starts without a wait", g_InboundBreakWaitFrom, 0);
    g_InboundBreakWaitFrom = savedBreakFrom;

    // The last ready is held back while one is on the way, between waves.
    int merc = CreateRenownExpTestMerc("Inbound");
    AssertTrue("a stand-in merc joined", merc > 0);
    if (GameRules_GetRoundState() == RoundState_BetweenRounds && hold > 0)
    {
        // Every other merc on RED is ready, so this one's ready would start
        // the wave. Stand-ins earlier suites kicked are still in game until
        // the next frame, so they are marked ready here, and put back after.
        bool wasReady[MAXPLAYERS + 1];
        for (int other = 1; other <= MaxClients; other++)
        {
            if (other != merc && IsRenownPlayer(other) && GetClientTeam(other) == view_as<int>(TFTeam_Red))
            {
                wasReady[other] = GameRules_GetProp("m_bPlayerReady", 1, other) != 0;
                GameRules_SetProp("m_bPlayerReady", 1, 1, other);
            }
        }
        AssertEq("the ready that would start the wave waits", Listener_RenownInboundReady(merc, "tournament_player_readystate", 0), Plugin_Handled);
        AssertTrue("the merc is readied later", g_InboundHeldReady[merc]);
        g_InboundCount = 0;
        AssertEq("with nobody on the way it goes through", Listener_RenownInboundReady(merc, "tournament_player_readystate", 0), Plugin_Continue);
        for (int other = 1; other <= MaxClients; other++)
        {
            if (other != merc && IsRenownPlayer(other) && GetClientTeam(other) == view_as<int>(TFTeam_Red))
            {
                GameRules_SetProp("m_bPlayerReady", wasReady[other] ? 1 : 0, 1, other);
            }
        }
    }
    else
    {
        PrintToServer("%s inbound ready hold: round state %d, listener check skipped", RENOWN_TEST_TAG, GameRules_GetRoundState());
    }
    g_Mode = Mode_Expedition;
    g_InboundCount = 1;
    if (!IsRenownGauntletRun())
    {
        AssertFalse("a free-for-all Expedition never waits", IsRenownInboundHolding());
    }
    ResetRenownInboundClient(merc);
    KickRenownExpTestMerc(merc);

    g_InboundCount = savedCount;
    g_Mode = savedMode;
}

#include "renown/afk_kick_tests.inc"
#include "renown/demos_tests.inc"
#include "renown/run_restart_tests.inc"
