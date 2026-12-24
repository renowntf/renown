// Self-test modes: a mission the queue started. Test servers only, never
// shipped. Included from renown_selftest_modes.inc.
//
// An entry with "queue" among its parts, such as mvm_decoy@rift+queue#3,
// plays the queue's part with the Renown test build's commands
// (renown/queue_ready_tests.inc): stand-in mercs join as made-up Steam IDs
// and heartbeat answers name them.
//   wave 1, two mercs on the live setting (renown_queue_auto_ready 0, #333):
//     nobody on RED, bots too, is ready before a merc presses F4. One of the
//     two does: the wave waits for the other, but no longer than TF2's own
//     150-second timer, so an away merc cannot hold it. Then the other does,
//     and the wave starts.
// Waves 2 and 3 play renown_queue_auto_ready 1. No stand-in readies by itself
// before the server did.
//   wave 2, a party of three with a late third: two are in, the answer names
//     a third. Nobody is readied while the third is on the way, nor after the
//     third joins until an answer came after the join. Then all three are
//     readied. One of them then un-readies as F4 does: the test says whether
//     TF2 took it and, if it did, that the server left that merc un-ready and
//     the wave waited.
//   wave 3, a no-show: the answer names a merc who never comes, with
//     renown_inbound_hold at QUEUE_NOSHOW_HOLD seconds. Nobody is readied
//     while the hold runs; the merc who is in is readied once it ran out.

#define QUEUE_ID_A "76561190000000021"
#define QUEUE_ID_B "76561190000000022"
#define QUEUE_ID_C "76561190000000023"
#define QUEUE_ID_D "76561190000000024"
#define QUEUE_NOSHOW_HOLD 20
#define QUEUE_QUIET_SECONDS 8.0
// How long nobody presses F4 in wave 1. A round restart takes about 7 s.
#define QUEUE_OWN_SECONDS 15.0
// How long a merc who un-readied is watched.
#define QUEUE_UNREADY_SECONDS 5.0

// The two other stand-ins of the party: "Renown Test Merc Q2" and "Q3".
int g_QueueHelperUserId[2];
int g_QueueStep;
float g_QueueStepAt;
bool g_QueueFailed;
// Unix time the no-show was first named. The hold runs on that clock
// (inbound.inc); game time falls behind it on a busy server.
int g_QueueNoShowAt;
int g_QueueReadies;
char g_QueueSavedHold[16];
char g_QueueSavedAuto[16];

bool IsQueueEntry()
{
    return g_EntryQueue;
}

// Renown's "queue_ready" trace: it readied a merc.
void OnQueueReadyTrace()
{
    g_QueueReadies++;
}

void QueueRenown(const char[] format, any ...)
{
    char command[256];
    VFormat(command, sizeof(command), format, 2);
    ServerCommand("%s", command);
    // At once: Renown's own tick must not run between two steps.
    ServerExecute();
}

int QueueHelper(int index)
{
    int client = GetClientOfUserId(g_QueueHelperUserId[index]);
    return client > 0 && IsClientInGame(client) ? client : 0;
}

// A party member joins: a stand-in merc on RED that takes this Steam ID.
void AddQueueHelper(int index, const char[] steamId)
{
    char name[MAX_NAME_LENGTH];
    FormatEx(name, sizeof(name), "%s Q%d", MODES_MERC_NAME, index + 2);
    int client = CreateFakeClient(name);
    if (client <= 0)
    {
        Result("FAIL", "queue", "could not add the stand-in %s", name);
        return;
    }
    g_QueueHelperUserId[index] = GetClientUserId(client);
    ChangeClientTeam(client, 2);
    TF2_SetPlayerClass(client, TFClass_Soldier, false, true);
    TF2_RespawnPlayer(client);
    SDKHook(client, SDKHook_OnTakeDamage, OnMercDamage);
    QueueRenown("sm_renown_test_queue_bind %d %s", GetClientUserId(client), steamId);
}

void KickQueueHelpers()
{
    for (int index = 0; index < 2; index++)
    {
        int client = QueueHelper(index);
        if (client > 0)
        {
            KickClient(client, "Renown self-test");
        }
        g_QueueHelperUserId[index] = 0;
    }
}

// Before wave 1: two mercs join and the answer names both.
void OnQueueStaticDone()
{
    g_QueueSavedHold[0] = '\0';
    g_QueueSavedAuto[0] = '\0';
    if (!IsQueueEntry())
    {
        return;
    }
    if (!CommandExists("sm_renown_test_queue_bind"))
    {
        Result("FAIL", "queue", "the Renown test build has no sm_renown_test_queue_* commands");
        return;
    }
    ConVar hold = FindConVar("renown_inbound_hold");
    if (hold != null)
    {
        hold.GetString(g_QueueSavedHold, sizeof(g_QueueSavedHold));
    }
    ConVar autoReady = FindConVar("renown_queue_auto_ready");
    if (autoReady != null)
    {
        autoReady.GetString(g_QueueSavedAuto, sizeof(g_QueueSavedAuto));
    }
    int merc = GetMerc();
    QueueRenown("renown_queue_auto_ready 0");
    QueueRenown("sm_renown_test_queue_reset");
    QueueRenown("sm_renown_test_queue_bind %d %s", GetClientUserId(merc), QUEUE_ID_A);
    AddQueueHelper(0, QUEUE_ID_B);
    QueueRenown("sm_renown_test_queue_answer %s,%s", QUEUE_ID_A, QUEUE_ID_B);
    Info("queue run: two mercs the queue sent, renown_queue_auto_ready 0: the wave waits for their F4");
}

// The game shows these RED players ready.
int CountQueueReadyMercs()
{
    int ready;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && GetClientTeam(client) == 2 && GameRules_GetProp("m_bPlayerReady", 1, client))
        {
            ready++;
        }
    }
    return ready;
}

bool IsQueueReady(int client)
{
    return client > 0 && GameRules_GetProp("m_bPlayerReady", 1, client) != 0;
}

// Seconds left on TF2's start timer, or -1 when none runs.
float QueueCountdownLeft()
{
    float restart = GameRules_GetPropFloat("m_flRestartRoundTime");
    return restart < 0.0 ? -1.0 : restart - GetGameTime();
}

void QueueFail(const char[] check, const char[] format, any ...)
{
    char detail[256];
    VFormat(detail, sizeof(detail), format, 3);
    if (!g_QueueFailed)
    {
        g_QueueFailed = true;
        Result("FAIL", check, "%s", detail);
    }
}

// When a wave is cleared, the next break's queue is set before the break can
// ready anyone.
void OnQueueWaveComplete(int clearedIndex)
{
    if (!IsQueueEntry() || clearedIndex + 1 >= WaveLimit())
    {
        return;
    }
    if (clearedIndex == 0)
    {
        QueueRenown("renown_queue_auto_ready 1");
        if (QueueHelper(0) == 0)
        {
            AddQueueHelper(0, QUEUE_ID_B);
        }
        QueueRenown("sm_renown_test_queue_answer %s,%s,%s", QUEUE_ID_A, QUEUE_ID_B, QUEUE_ID_C);
        Info("queue run: a party of three, two in, the third on the way");
    }
    else if (clearedIndex == 1)
    {
        KickQueueHelpers();
        QueueRenown("renown_inbound_hold %d", QUEUE_NOSHOW_HOLD);
        QueueRenown("sm_renown_test_queue_answer %s,%s", QUEUE_ID_A, QUEUE_ID_D);
        g_QueueNoShowAt = GetTime();
        Info("queue run: the answer names a merc who never comes; renown_inbound_hold %d", QUEUE_NOSHOW_HOLD);
    }
}

// A new break: the queue's part starts over.
void OnQueuePreWave()
{
    g_QueueStep = 0;
    g_QueueStepAt = 0.0;
    g_QueueFailed = false;
    g_QueueReadies = 0;
}

// Each second while a wave waits to start.
void TickQueuePreWave(float seconds)
{
    if (g_WaveIndex == 0)
    {
        TickQueueOwnReady(seconds);
    }
    else if (g_WaveIndex == 1)
    {
        TickQueueParty(seconds);
    }
    else if (g_WaveIndex == 2)
    {
        TickQueueNoShow();
    }
}

void TickQueueOwnReady(float seconds)
{
    char check[48];
    FormatEx(check, sizeof(check), "%s queue own F4", g_WaveCheck);
    float since = StateSeconds() - g_QueueStepAt;
    int merc = GetMerc();
    int helper = QueueHelper(0);
    switch (g_QueueStep)
    {
        case 0:
        {
            if (CountQueueReadyMercs() > 0)
            {
                QueueFail(check, "%d on RED were ready before a merc pressed F4", CountQueueReadyMercs());
            }
            if (seconds >= QUEUE_OWN_SECONDS && merc > 0 && helper > 0)
            {
                FakeClientCommand(merc, "tournament_player_readystate 1");
                if (IsQueueReady(merc))
                {
                    g_QueueStep = 1;
                    g_QueueStepAt = StateSeconds();
                }
            }
        }
        case 1:
        {
            if (since < 3.0)
            {
                return;
            }
            float left = QueueCountdownLeft();
            if (CountQueueReadyMercs() != 1 || left <= 10.0 || left > 150.0)
            {
                QueueFail(check, "one of two mercs ready: %d on RED ready, start timer %.1f s", CountQueueReadyMercs(), left);
            }
            else if (!g_QueueFailed)
            {
                Result("PASS", check, "nobody was ready for %.0f s; with one of two mercs ready the wave waits, at most the %.0f s left on TF2's start timer", QUEUE_OWN_SECONDS, left);
            }
            FakeClientCommand(helper, "tournament_player_readystate 1");
            g_QueueStep = 2;
            g_QueueStepAt = StateSeconds();
        }
    }
}

void TickQueueParty(float seconds)
{
    char check[48];
    FormatEx(check, sizeof(check), "%s queue party", g_WaveCheck);
    float since = StateSeconds() - g_QueueStepAt;
    switch (g_QueueStep)
    {
        case 0:
        {
            if (CountQueueReadyMercs() > 0)
            {
                QueueFail(check, "a merc was readied while the third was on the way");
            }
            if (seconds >= QUEUE_QUIET_SECONDS)
            {
                AddQueueHelper(1, QUEUE_ID_C);
                g_QueueStep = 1;
                g_QueueStepAt = StateSeconds();
            }
        }
        case 1:
        {
            if (CountQueueReadyMercs() > 0)
            {
                QueueFail(check, "a merc was readied on a roster from before the third joined");
            }
            if (since >= 3.0)
            {
                QueueRenown("sm_renown_test_queue_answer %s,%s,%s", QUEUE_ID_A, QUEUE_ID_B, QUEUE_ID_C);
                g_QueueStep = 2;
                g_QueueStepAt = StateSeconds();
            }
        }
        case 2:
        {
            if (CountQueueReadyMercs() >= 3)
            {
                if (!g_QueueFailed)
                {
                    Result("PASS", check, "nobody was readied while the third was on the way or before an answer after the third joined; all three were readied %.0f s after that answer", since);
                }
                QueueUnready();
            }
            else if (since >= 10.0)
            {
                QueueFail(check, "%d of 3 mercs were readied 10 s after the third was in", CountQueueReadyMercs());
                g_QueueStep = 4;
            }
        }
        case 3:
        {
            if (since >= QUEUE_UNREADY_SECONDS)
            {
                CheckQueueUnready();
            }
        }
    }
}

// A merc presses F4 after the server readied them, as one who wants to shop.
void QueueUnready()
{
    char check[48];
    FormatEx(check, sizeof(check), "%s queue F4", g_WaveCheck);
    int helper = QueueHelper(0);
    float before = QueueCountdownLeft();
    if (helper > 0)
    {
        FakeClientCommand(helper, "tournament_player_readystate 0");
    }
    g_QueueStepAt = StateSeconds();
    if (helper > 0 && !IsQueueReady(helper))
    {
        Info("queue run: a merc the server readied un-readied with F4 (start timer was %.1f s, now %.1f s)", before, QueueCountdownLeft());
        g_QueueStep = 3;
        return;
    }
    // TF2 takes no un-ready in the last 10 seconds of its start timer, which
    // runs from the moment everyone on RED is ready.
    Info("%s: TF2 kept the ready of a merc who pressed F4 after the server readied everyone (start timer %.1f s): F4 cannot hold a wave the server's ready started", check, before);
    g_QueueStep = 4;
}

// QUEUE_UNREADY_SECONDS after a merc un-readied.
void CheckQueueUnready()
{
    char check[48];
    FormatEx(check, sizeof(check), "%s queue F4", g_WaveCheck);
    int helper = QueueHelper(0);
    if (helper > 0 && !IsQueueReady(helper))
    {
        Result("PASS", check, "the merc who un-readied after the server's ready stayed un-ready for %.0f s and the wave waited (start timer %.1f s)", QUEUE_UNREADY_SECONDS, QueueCountdownLeft());
    }
    else
    {
        QueueFail(check, "the server readied the merc again after they un-readied");
    }
    if (helper > 0)
    {
        FakeClientCommand(helper, "tournament_player_readystate 1");
    }
    g_QueueStep = 4;
}

void TickQueueNoShow()
{
    char check[48];
    FormatEx(check, sizeof(check), "%s queue no-show", g_WaveCheck);
    int named = GetTime() - g_QueueNoShowAt;
    bool ready = CountQueueReadyMercs() > 0;
    if (g_QueueStep == 0 && ready)
    {
        g_QueueStep = 1;
        if (named < QUEUE_NOSHOW_HOLD)
        {
            QueueFail(check, "the merc was readied %d s after the no-show was named, before the %d s hold ran out", named, QUEUE_NOSHOW_HOLD);
        }
        else
        {
            Result("PASS", check, "the merc who is in was readied %d s after the no-show was named (hold %d s)", named, QUEUE_NOSHOW_HOLD);
        }
    }
    else if (g_QueueStep == 0 && named >= QUEUE_NOSHOW_HOLD + 15)
    {
        g_QueueStep = 1;
        QueueFail(check, "nobody was readied %d s after the no-show was named (hold %d s)", named, QUEUE_NOSHOW_HOLD);
    }
}

// The wave began: the queue's result in place of the usual ready-up one.
void QueueWaveBegan(float waited, bool forced)
{
    char check[48];
    FormatEx(check, sizeof(check), "%s ready-up", g_WaveCheck);
    if (forced)
    {
        Result("FAIL", check, "the wave did not start by itself in 40 s; the test forced the start (Renown readied %d times)", g_QueueReadies);
    }
    else if (g_WaveIndex == 0 && (g_QueueReadies > 0 || g_QueueStep < 2))
    {
        Result("FAIL", check, "own F4: the wave started at step %d, before both mercs readied, or Renown readied one (%d readies)", g_QueueStep, g_QueueReadies);
    }
    else if (g_WaveIndex == 0)
    {
        Result("PASS", check, "own F4: the wave started %.0f s into the break, %.0f s after the second of two mercs readied", waited, waited - g_QueueStepAt);
    }
    else if (g_WaveIndex == 1 && g_QueueStep < 4)
    {
        Result("FAIL", check, "party: the wave started at step %d, before the merc who un-readied readied again", g_QueueStep);
    }
    else if (!g_QueueFailed)
    {
        Result("PASS", check, "the wave started %.0f s into the break, %d readies by Renown", waited, g_QueueReadies);
    }
}

// The entry is done: the queue leaves no trace for the next one.
void FinishQueueEntry()
{
    if (!IsQueueEntry())
    {
        return;
    }
    KickQueueHelpers();
    QueueRenown("sm_renown_test_queue_reset");
    if (g_QueueSavedHold[0] != '\0')
    {
        QueueRenown("renown_inbound_hold %s", g_QueueSavedHold);
    }
    if (g_QueueSavedAuto[0] != '\0')
    {
        QueueRenown("renown_queue_auto_ready %s", g_QueueSavedAuto);
    }
}
