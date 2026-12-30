#if defined _RENOWN_HEADS_REACH_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_REACH_TESTS_INCLUDED

// Robot heads within reach: unit tests, listed in RunRenownHeadTests, and the
// live steps of sm_renown_test_heads (heads_live_tests.inc). Included from
// heads_tests.inc, RENOWN_TESTS builds only.

#define RENOWN_HEADS_REACH_TEST_ALL 65536.0

public void RenownTest_HeadReach()
{
    float eyes[3] = { 0.0, 0.0, 68.0 };
    float ahead[3] = { 1.0, 0.0, 0.0 };
    float head[3] = { 200.0, 0.0, 68.0 };
    AssertTrue("a head dead ahead is looked at", GetRenownHeadAim(eyes, ahead, head, 250.0) > 0.99);
    AssertTrue("but not from out of range", GetRenownHeadAim(eyes, ahead, head, 150.0) < 0.0);
    head[0] = -200.0;
    AssertTrue("a head behind the merc is not", GetRenownHeadAim(eyes, ahead, head, 250.0) < 0.0);
    head[0] = 0.0;
    head[1] = 200.0;
    AssertTrue("nor one to the side", GetRenownHeadAim(eyes, ahead, head, 250.0) < 0.5);

    AssertTrue("another voice line goes out", AnswerRenownHeadCall(0, "0", "1") == Plugin_Continue);
    AssertTrue("so does MEDIC from the console", AnswerRenownHeadCall(0, "0", "0") == Plugin_Continue);

    float lies[3] = { 100.0, 100.0, 20.0 };
    float point[3];
    bool inReach = true;
    for (int index = 0; index < RENOWN_HEAD_STAND_POINTS; index++)
    {
        GetRenownHeadStandPoint(lies, index, point);
        point[2] = 0.0;
        inReach = inReach && IsRenownHeadAtFeet(point, lies);
    }
    AssertTrue("a merc on any of the stand points walks over the head", inReach);
    point = lies;
    point[0] += RENOWN_HEAD_REACH + 1.0;
    AssertFalse("one step further they do not", IsRenownHeadAtFeet(point, lies));

    AssertTrue("a held head stands on its lowest point", FloatAbs(GetRenownHeadHoldLift(-8.0, 1.75) - 14.0) < 0.01);
    AssertTrue("a model that starts over its origin is not lifted", GetRenownHeadHoldLift(4.0, 1.0) == 0.0);
    AssertTrue("nor does a tall one hang in the air", GetRenownHeadHoldLift(-90.0, 1.0) == RENOWN_HEAD_HOLD_LIFT);
}

// An Expedition does not end while it is played, so its sack banks as the
// merc leaves.
public void RenownTest_HeadExpeditionLeave()
{
    RenownMode savedMode = g_Mode;
    bool savedRunActive = g_RunActive;
    g_Mode = Mode_Expedition;
    g_RunActive = true;
    int merc = CreateRenownExpTestMerc("H1");
    BeginRenownSession(merc);
    bool started = HasRenownSession(merc);
    char start[16], pendingRun[RENOWN_HEAD_RUN_LENGTH];
    int left = -1;
    if (started)
    {
        ResetRenownHeadClient(merc);
        strcopy(start, sizeof(start), g_ExpSessionRunId[merc]);
        AddRenownHeadToSack(merc, "scout", RENOWN_HEAD_SIZE_ROBOT);
        RecordRenownLeavingExpeditionMerc(merc);
        left = GetRenownHeadSackTotal(merc);
        strcopy(pendingRun, sizeof(pendingRun), g_HeadPendingRun[merc]);
        ResetRenownHeadClient(merc);
    }
    g_Mode = savedMode;
    g_RunActive = savedRunActive;
    if (merc > 0 && IsClientInGame(merc))
    {
        // Gone at once: later suites in this frame count the mercs on RED.
        ClearRenownSession(merc);
        KickClientEx(merc, "Renown test");
    }

    AssertTrue("a stand-in merc has a session", started);
    AssertEq("leaving an Expedition closes the sack", left, 0);
    AssertTrue("under the session's run", started && StrContains(pendingRun, start) == 0);
    AssertTrue("with a leaving id", StrContains(pendingRun, "-left-") != -1);
}

// Live, with merc A alive: a head of its own at their feet, taken away after.
void CheckRenownHeadsLiveReach(int merc, int robot)
{
    float feet[3], spot[3], down[3], up[3];
    GetClientAbsOrigin(merc, feet);
    spot = feet;
    spot[2] += 8.0;
    down[0] = 89.0;
    up[0] = -89.0;
    int slot = SpawnRenownHead(spot, robot, view_as<int>(TFClass_Heavy), RENOWN_HEAD_SIZE_ROBOT, false, false, "heavy");
    int head = RenownHeadsLiveEntity(slot);
    NoteRenownHeadsLive("a head for the MEDIC call dropped", head != INVALID_ENT_REFERENCE);
    if (head == INVALID_ENT_REFERENCE)
    {
        return;
    }
    PlaceRenownHeadsLive(head, spot);

    // The hook has to be on the prop: this damage asks it.
    float push[3] = { 0.0, 0.0, 50000.0 };
    SDKHooks_TakeDamage(head, 0, 0, 100.0, DMG_BLAST, -1, push, spot, false);
    NoteRenownHeadsLive("an explosion on the head was stopped", g_HeadBlastTold[slot]);

    TeleportEntity(merc, NULL_VECTOR, up, NULL_VECTOR);
    NoteRenownHeadsLive("looking up, there is no head to call", FindRenownHeadToCall(merc) == -1);
    NoteRenownHeadsLive("so MEDIC is shouted", AnswerRenownHeadCall(merc, "0", "0") == Plugin_Continue);
    TeleportEntity(merc, NULL_VECTOR, down, NULL_VECTOR);
    NoteRenownHeadsLive("looking at the head, it can be called", FindRenownHeadToCall(merc) == slot);
    int before = GetRenownHeadSackTotal(merc);
    NoteRenownHeadsLive("MEDIC is not shouted", AnswerRenownHeadCall(merc, "0", "0") == Plugin_Handled);
    NoteRenownHeadsLive("the head is in the sack", GetRenownHeadSackTotal(merc) == before + 1 && g_HeadTaken[slot][merc]);
    NoteRenownHeadsLive("a second MEDIC is shouted", AnswerRenownHeadCall(merc, "0", "0") == Plugin_Continue);

    CheckRenownHeadsLiveMove(head, slot);
    RemoveRenownHead(slot);
}

// A head thrown out of the map comes back to a place a merc can walk to.
void CheckRenownHeadsLiveMove(int head, int slot)
{
    ArrayList places = GetRenownNavPlaces();
    float beyond[3] = { 16000.0, 16000.0, 16000.0 };
    if (places == null || places.Length == 0 || !IsRenownHeadOutsideWorld(beyond))
    {
        PrintToServer("%s heads live: the move back is not checked, this map has no nav places", RENOWN_TEST_TAG);
        return;
    }
    float savedReach = g_CvarHeadsMoveReach.FloatValue;
    g_CvarHeadsMoveReach.FloatValue = RENOWN_HEADS_REACH_TEST_ALL;
    PlaceRenownHeadsLive(head, beyond);
    KeepRenownHeadReachable(head, slot, GetGameTime());
    g_CvarHeadsMoveReach.FloatValue = savedReach;
    float back[3];
    GetEntPropVector(head, Prop_Data, "m_vecAbsOrigin", back);
    NoteRenownHeadsLive("a head out of bounds is moved", g_HeadMoves[slot] == 1 && !IsRenownHeadOutsideWorld(back));
    NoteRenownHeadsLive("to where a merc can walk over it", IsRenownHeadReachable(back));
    NoteRenownHeadsLive("and is held there, not let go to fall again", GetEntityMoveType(head) == MOVETYPE_NONE);
}
