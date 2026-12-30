#if defined _RENOWN_DEMOS_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_DEMOS_LIVE_TESTS_INCLUDED

// sm_renown_test_demos (test build): run recordings in game (demos.inc, #290),
// on a server that has SourceTV from its first map. It asks TF2's own door
// (CTFGameRules::ClientConnected) whether a sixth merc gets in beside
// SourceTV, reads what `status` says of an empty server, and records a run into
// a file. It prints "demos live: PASS|FAIL <check>" lines and "demos live:
// DONE failed=<n>" (tools/plugin-test.ts --live demos).

#define RENOWN_DEMOS_LIVE_MERCS 7
// Seconds each step may take, and how long SourceTV is alone and is recorded.
#define RENOWN_DEMOS_LIVE_WAIT 30
#define RENOWN_DEMOS_LIVE_HOLD 10

enum RenownDemosLiveStep
{
    DemosLive_SourceTv = 0,
    DemosLive_Door,
    DemosLive_Start,
    DemosLive_File,
    DemosLive_Stop
}

RenownDemosLiveStep g_DemosLiveStep;
int g_DemosLiveWaited;
int g_DemosLiveFailed;
int g_DemosLiveMercs[RENOWN_DEMOS_LIVE_MERCS];
char g_DemosLivePath[RENOWN_DEMO_MAX_PATH];

void InitRenownDemosLiveTests()
{
    RegServerCmd("sm_renown_test_demos", Command_RenownTestDemos, "Test build: SourceTV's seat at TF2's door, and one recorded run");
}

void NoteRenownDemosLive(const char[] check, bool passed)
{
    PrintToServer("%s demos live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    g_DemosLiveFailed += passed ? 0 : 1;
}

public Action Command_RenownTestDemos(int args)
{
    g_DemosLiveStep = DemosLive_SourceTv;
    g_DemosLiveWaited = 0;
    g_DemosLiveFailed = 0;
    g_DemosLivePath[0] = '\0';
    CreateTimer(1.0, Timer_RenownDemosLive, 0, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

void StepRenownDemosLive(RenownDemosLiveStep step)
{
    g_DemosLiveStep = step;
    g_DemosLiveWaited = 0;
}

public Action Timer_RenownDemosLive(Handle timer)
{
    g_DemosLiveWaited++;
    bool late = g_DemosLiveWaited >= RENOWN_DEMOS_LIVE_WAIT;
    switch (g_DemosLiveStep)
    {
        case DemosLive_SourceTv:
        {
            if (!IsRenownSourceTvHere() && !late)
            {
                return Plugin_Continue;
            }
            NoteRenownDemosLive("SourceTV is on the server", IsRenownSourceTvHere());
            NoteRenownDemosLive("TF2 counts one seat for it", CountRenownTvSeats() == 1);
            char status[4096];
            ServerCommandEx(status, sizeof(status), "status");
            int line = StrContains(status, "players ");
            if (line != -1)
            {
                PrintToServer("%s demos live: status says %.60s", RENOWN_TEST_TAG, status[line]);
            }
            NoteRenownDemosLive("status says 0 humans", StrContains(status, " 0 humans") != -1);
            if (!IsRenownSourceTvHere())
            {
                return EndRenownDemosLive();
            }
            StepRenownDemosLive(DemosLive_Door);
        }
        case DemosLive_Door:
        {
            // SourceTV alone for a while, as on a server nobody is on.
            if (g_DemosLiveWaited < RENOWN_DEMOS_LIVE_HOLD)
            {
                return Plugin_Continue;
            }
            CheckRenownDemosLiveDoor();
            g_CvarDemos.BoolValue = true;
            strcopy(g_RunId, sizeof(g_RunId), "demos-live-check");
            g_RunActive = true;
            g_RunWaveTimed = true;
            StepRenownDemosLive(DemosLive_Start);
        }
        case DemosLive_Start:
        {
            if (g_RenownDemoPath[0] == '\0' && !late)
            {
                return Plugin_Continue;
            }
            strcopy(g_DemosLivePath, sizeof(g_DemosLivePath), g_RenownDemoPath);
            NoteRenownDemosLive("a run's first wave starts a recording", g_DemosLivePath[0] != '\0');
            if (g_DemosLivePath[0] == '\0')
            {
                return EndRenownDemosLive();
            }
            StepRenownDemosLive(DemosLive_File);
        }
        case DemosLive_File:
        {
            if (g_DemosLiveWaited < RENOWN_DEMOS_LIVE_HOLD)
            {
                return Plugin_Continue;
            }
            NoteRenownDemosLive("SourceTV writes the file", FileExists(g_DemosLivePath));
            NoteRenownDemosLive("it still records", StrEqual(g_RenownDemoPath, g_DemosLivePath));
            g_RunActive = false;
            StepRenownDemosLive(DemosLive_Stop);
        }
        case DemosLive_Stop:
        {
            if (g_RenownDemoPath[0] != '\0' && !late)
            {
                return Plugin_Continue;
            }
            NoteRenownDemosLive("the run's end stops it", g_RenownDemoPath[0] == '\0');
            int size = FileExists(g_DemosLivePath) ? FileSize(g_DemosLivePath) : 0;
            PrintToServer("%s demos live: %s has %d bytes", RENOWN_TEST_TAG, g_DemosLivePath, size);
            // A demo's header alone is 1072 bytes.
            NoteRenownDemosLive("the file holds the run", size > 1072);
            return EndRenownDemosLive();
        }
    }
    return Plugin_Continue;
}

// Five mercs and SourceTV are on: does TF2 let the sixth in, and not a seventh?
void CheckRenownDemosLiveDoor()
{
    for (int index = 0; index < RENOWN_DEMOS_LIVE_MERCS; index++)
    {
        char name[MAX_NAME_LENGTH];
        FormatEx(name, sizeof(name), "%s Demos %d", RENOWN_TEST_MERC_NAME, index + 1);
        int merc = CreateFakeClient(name);
        g_DemosLiveMercs[index] = merc > 0 ? GetClientUserId(merc) : 0;
        if (merc < 1)
        {
            NoteRenownDemosLive("seven stand-ins are on", false);
            return;
        }
    }
    StartPrepSDKCall(SDKCall_GameRules);
    bool found = PrepSDKCall_SetSignature(SDKLibrary_Server, "@_ZN12CTFGameRules15ClientConnectedEP7edict_tPKcS3_Pci", 0);
    PrepSDKCall_AddParameter(SDKType_Edict, SDKPass_Pointer);
    PrepSDKCall_AddParameter(SDKType_String, SDKPass_Pointer);
    PrepSDKCall_AddParameter(SDKType_String, SDKPass_Pointer);
    PrepSDKCall_AddParameter(SDKType_String, SDKPass_Pointer);
    PrepSDKCall_AddParameter(SDKType_PlainOldData, SDKPass_Plain);
    PrepSDKCall_SetReturnInfo(SDKType_Bool, SDKPass_Plain);
    Handle door = EndPrepSDKCall();
    NoteRenownDemosLive("TF2's door is found", found && door != null && g_CvarMvmMaxConnectedPlayers != null);
    if (!found || door == null || g_CvarMvmMaxConnectedPlayers == null)
    {
        delete door;
        return;
    }
    SetRenownMaxMercs(6);
    NoteRenownDemosLive("six mercs is 7 for TF2 and 6 for everyone else", g_CvarMvmMaxConnectedPlayers.IntValue == 7 && GetRenownMaxMercs() == 6);
    NoteRenownDemosLive("a sixth merc gets in beside SourceTV", AskRenownDemosLiveDoor(door, 5));
    NoteRenownDemosLive("a seventh merc does not", !AskRenownDemosLiveDoor(door, 6));
    // Without the extra seat SourceTV would take the sixth merc's.
    g_CvarMvmMaxConnectedPlayers.IntValue = 6;
    NoteRenownDemosLive("with a plain 6 the sixth merc is turned away", !AskRenownDemosLiveDoor(door, 5));
    RefreshRenownMaxMercs();
    NoteRenownDemosLive("the plugin puts the seat back", g_CvarMvmMaxConnectedPlayers.IntValue == 7);
    delete door;
}

// `mercs` stand-ins look like people to TF2 for this one call; the last
// stand-in is the one at the door.
bool AskRenownDemosLiveDoor(Handle door, int mercs)
{
    int flags[RENOWN_DEMOS_LIVE_MERCS];
    int last = RENOWN_DEMOS_LIVE_MERCS - 1;
    for (int index = 0; index <= last; index++)
    {
        int merc = GetClientOfUserId(g_DemosLiveMercs[index]);
        flags[index] = GetEntityFlags(merc);
        SetEntityFlags(merc, index < mercs ? flags[index] & ~FL_FAKECLIENT : flags[index] | FL_FAKECLIENT);
    }
    char reject[256];
    bool open = SDKCall(door, GetClientOfUserId(g_DemosLiveMercs[last]), "Renown Test Merc Door", "127.0.0.1:27005", reject, sizeof(reject));
    for (int index = 0; index <= last; index++)
    {
        SetEntityFlags(GetClientOfUserId(g_DemosLiveMercs[index]), flags[index]);
    }
    PrintToServer("%s demos live: %d mercs on, limit %d: %s %s", RENOWN_TEST_TAG, mercs, g_CvarMvmMaxConnectedPlayers.IntValue, open ? "let in" : "turned away", reject);
    return open;
}

Action EndRenownDemosLive()
{
    PrintToServer("%s demos live: DONE failed=%d", RENOWN_TEST_TAG, g_DemosLiveFailed);
    if (FindCommandLineParam("-renown_test_quit"))
    {
        CreateTimer(1.0, Timer_RenownTestQuit, 0);
    }
    return Plugin_Stop;
}
