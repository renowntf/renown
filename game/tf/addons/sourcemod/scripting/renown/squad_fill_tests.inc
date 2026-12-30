#if defined _RENOWN_SQUAD_FILL_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQUAD_FILL_TESTS_INCLUDED

// Squad fill (squad_fill.inc): how many Defender Bots take empty seats on the
// mercs' team, which ones step out, and in which playlists. Included from
// tests.inc.

void RunRenownSquadFillTests()
{
    RunRenownTestSuite("squad fill", RenownTest_SquadFill);
    RunRenownTestSuite("bot votes", RenownTest_BotVotes);
    // Defined in nav_marker.inc: the bots' route searches stay apart.
    RunRenownTestSuite("nav search counters", RenownTest_NavMarker);
}

public void RenownTest_SquadFill()
{
    AssertEq("a lone merc in a squad of 6 gets 4 bots, one seat stays open", RenownSquadFillWanted(6, 1, 0), 4);
    AssertEq("3 mercs in a squad of 6 get 2 bots", RenownSquadFillWanted(6, 3, 0), 2);
    AssertEq("5 mercs leave the last seat open, no bot", RenownSquadFillWanted(6, 5, 0), 0);
    AssertEq("a full squad gets no bot", RenownSquadFillWanted(6, 6, 0), 0);
    AssertEq("Big Squad: a lone merc gets 8 bots", RenownSquadFillWanted(10, 1, 0), 8);
    AssertEq("a seat held for a merc on the way stays free", RenownSquadFillWanted(6, 2, 1), 2);
    AssertEq("more held seats than room means no bot", RenownSquadFillWanted(6, 2, 9), 0);
    AssertEq("no merc on the team means no bot", RenownSquadFillWanted(6, 0, 0), 0);

    AssertEq("bots in the empty seats but one stay", RenownSquadFillExtra(6, 2, 3, false), 0);
    AssertEq("a bot in the open seat steps out", RenownSquadFillExtra(6, 2, 4, false), 1);
    AssertEq("a merc who joined into the bots' seats bumps a bot", RenownSquadFillExtra(6, 3, 3, false), 1);
    AssertEq("a merc waiting with no seat open bumps one bot", RenownSquadFillExtra(6, 2, 3, true), 1);
    AssertEq("a merc waiting with a seat open bumps no bot", RenownSquadFillExtra(6, 2, 2, true), 0);
    AssertEq("the last merc gone takes every bot out", RenownSquadFillExtra(6, 0, 5, false), 5);
    AssertEq("no bot, nothing to kick", RenownSquadFillExtra(6, 7, 0, true), 0);
    AssertEq("never more kicks than bots", RenownSquadFillExtra(6, 9, 2, false), 2);

    AssertTrue("a Mission, Blitz or Elite Ops gets fill", RenownSquadFillModeAllowed(Mode_Rift, RenownObjective_None));
    AssertTrue("Attack on Teufort gets fill, Defend, Attack and Invasion alike", RenownSquadFillModeAllowed(Mode_Aot, RenownObjective_None));
    AssertTrue("a Raid gets fill", RenownSquadFillModeAllowed(Mode_Expedition, RenownObjective_Raid));
    AssertTrue("an Escort gets fill", RenownSquadFillModeAllowed(Mode_Expedition, RenownObjective_Escort));
    AssertTrue("a Gauntlet gets fill", RenownSquadFillModeAllowed(Mode_Expedition, RenownObjective_Gauntlet));
    AssertTrue("a Civilian run gets fill", RenownSquadFillModeAllowed(Mode_Expedition, RenownObjective_Civilian));
    AssertTrue("a Fort run gets fill", RenownSquadFillModeAllowed(Mode_Expedition, RenownObjective_Fort));
    AssertFalse("a plain Expedition gets none", RenownSquadFillModeAllowed(Mode_Expedition, RenownObjective_None));

    // #346: on an Attack mission and in Invasion the bots fill BLU, the mercs'
    // side, and RED stays the robots'.
    AssertEq("bots join RED on a Defend mission", RenownFillTeamValue(false), view_as<int>(TFTeam_Red));
    AssertEq("bots join BLU on an Attack mission", RenownFillTeamValue(true), view_as<int>(TFTeam_Blue));
    AssertTrue("an Attack mission fills with the team setting and AOT's mark", RenownFillSideReady(true, true, true));
    AssertFalse("an older Defender Bots gets no fill on Attack: it would join RED", RenownFillSideReady(true, false, true));
    AssertFalse("no mark, no fill on Attack: AOT would send the bots to RED", RenownFillSideReady(true, true, false));
    AssertTrue("a Defend mission needs neither", RenownFillSideReady(false, false, false));

    AssertTrue("a Raid gone plain Expedition takes its bots out", RenownSquadFillClears(true, false, Mode_Expedition));
    AssertFalse("fill that stays on keeps its bots", RenownSquadFillClears(true, true, Mode_Expedition));
    AssertFalse("fill that was never on kicks nobody's bots", RenownSquadFillClears(false, false, Mode_Expedition));
    AssertFalse("fill turning on kicks nobody", RenownSquadFillClears(false, true, Mode_Expedition));
    AssertFalse("an Attack mission keeps the bots as before", RenownSquadFillClears(true, false, Mode_Aot));
    AssertFalse("a Mission keeps the bots as before", RenownSquadFillClears(true, false, Mode_Rift));

    // Raid, Escort and Gauntlet fill a squad of 6 the same way (#97): a lone
    // merc gets 4 bots, and a second merc bumps one out.
    AssertEq("a lone merc in a Raid gets 4 bots", RenownSquadFillWanted(6, 1, 0), 4);
    AssertEq("a merc joining a Raid with 4 bots bumps one", RenownSquadFillExtra(6, 2, 4, false), 1);
}

// #892: Defender Bots' own votes and line-up fight the fill, so they wait
// while it is on, and nobody is told to look at a line-up that never comes.
public void RenownTest_BotVotes()
{
    static const char votes[][] = {"sm_votebots", "sm_vb", "sm_requestbot", "sm_playwithbots", "sm_redobots", "sm_viewbotlineup", "SM_VOTEBOTS"};
    for (int index = 0; index < sizeof(votes); index++)
    {
        AssertTrue(votes[index], IsRenownBotVoteBlocked(votes[index], true));
        AssertFalse(votes[index], IsRenownBotVoteBlocked(votes[index], false));
    }
    // Fill's own command and what staff use.
    static const char kept[][] = {"sm_addbots", "sm_purgebots", "sm_botmanager_stop", "sm_view_bot_upgrades"};
    for (int index = 0; index < sizeof(kept); index++)
    {
        AssertFalse(kept[index], IsRenownBotVoteBlocked(kept[index], true));
    }

    int merc = CreateRenownExpTestMerc("Votes");
    AssertTrue("a stand-in merc joined", merc > 0);
    RenownMode savedMode = g_Mode;
    bool savedFill = g_CvarSquadFill.BoolValue;
    g_Mode = Mode_Rift;
    g_CvarSquadFill.SetBool(false);
    Action off = Listener_RenownBotVote(merc, "sm_votebots", 0);
    g_CvarSquadFill.SetBool(true);
    // Off here too when this server has no Defender Bots.
    bool on = IsRenownSquadFillOn();
    Action voted = Listener_RenownBotVote(merc, "sm_votebots", 0);
    Action server = Listener_RenownBotVote(0, "sm_votebots", 0);
    bool hintOn = ShouldShowRenownChatLineupHint(merc, true);
    bool hintOff = ShouldShowRenownChatLineupHint(merc, false);
    bool hintAgain = ShouldShowRenownChatLineupHint(merc, false);
    ResetRenownChatLineupHints();
    g_CvarSquadFill.SetBool(savedFill);
    g_Mode = savedMode;
    DropRenownExpTestMerc(merc);

    AssertTrue("fill off: the vote goes through", off == Plugin_Continue);
    AssertTrue("fill on: the vote stops here", (voted == Plugin_Handled) == on);
    AssertTrue("the server console may still vote", server == Plugin_Continue);
    AssertFalse("fill on: no hint at a line-up that never comes", hintOn);
    AssertTrue("fill off: the hint is shown, and fill did not use it up", hintOff);
    AssertFalse("once per map", hintAgain);
}

// #333: a Defender Bot never readies before every merc on the team has, with
// squad fill on or off, in a Mission and in a plain Expedition. Run late, from
// queue_ready_tests.inc: its kicked stand-ins stay in game until the next frame.
// What the gate sends for the bot is checked, not whether TF2 takes it: on the
// Linux test server, one second after its start, TF2 did not. The queue
// self-test plays real waves.
int g_RenownTestGateSent;

public Action Listener_RenownTestGate(int client, const char[] command, int argc)
{
    if (g_RenownSquadFillReadying)
    {
        g_RenownTestGateSent = GetCmdArgInt(1);
    }
    return Plugin_Continue;
}

public void RenownTest_BotsWaitForReady()
{
    AssertTrue("the test map runs MvM with the mercs on RED", IsRenownMvmRuntime() && RenownMercTeam() == view_as<int>(TFTeam_Red));
    int first = CreateRenownExpTestMerc("Ready A");
    int second = CreateRenownExpTestMerc("Ready B");
    int bot = CreateFakeClient("Voted In Bot");
    AssertTrue("two stand-in mercs and a bot joined", first > 0 && second > 0 && bot > 0);
    ChangeClientTeam(bot, view_as<int>(TFTeam_Red));
    TF2_SetPlayerClass(bot, TFClass_Heavy);
    TF2_RespawnPlayer(bot);
    AssertTrue("the bot sits in a merc's seat", IsRenownSquadFillBot(bot));

    RenownMode savedMode = g_Mode;
    bool savedFill = g_CvarSquadFill.BoolValue;
    RoundState savedState = GameRules_GetRoundState();
    float savedRestart = GameRules_GetPropFloat("m_flRestartRoundTime");
    // Stand-ins earlier suites kicked are in game until the next frame: they
    // count as ready here, and everyone's ready is put back after.
    bool wasReady[MAXPLAYERS + 1];
    for (int client = 1; client <= MaxClients; client++)
    {
        wasReady[client] = IsClientInGame(client) && IsRenownMercReady(client);
    }
    GameRules_SetProp("m_iRoundState", RoundState_BetweenRounds);

    AddCommandListener(Listener_RenownTestGate, "tournament_player_readystate");

    // What the bot did in each case is checked once the server is put back.
    static const char cases[][] = {"fill on, Mission", "fill off, Mission", "fill off, plain Expedition"};
    bool alone[sizeof(cases)], half[sizeof(cases)], all[sizeof(cases)], after[sizeof(cases)], sentAlone[sizeof(cases)], sentHalf[sizeof(cases)], sentAll[sizeof(cases)];
    for (int index = 0; index < sizeof(cases); index++)
    {
        g_CvarSquadFill.SetBool(index == 0);
        g_Mode = index == 2 ? Mode_Expedition : Mode_Rift;
        // TF2 takes no ready in the last 10 seconds of a start timer, and an
        // earlier suite can leave one there.
        GameRules_SetPropFloat("m_flRestartRoundTime", -1.0);
        for (int client = 1; client <= MaxClients; client++)
        {
            if (IsRenownSquadFillMerc(client))
            {
                GameRules_SetProp("m_bPlayerReady", client != first && client != second ? 1 : 0, 1, client);
            }
        }
        GameRules_SetProp("m_bPlayerReady", 0, 1, bot);

        // Nobody ready: the bot's own ready is held, and one the game already
        // took is taken back.
        sentAlone[index] = Listener_RenownSquadFillReady(bot, "tournament_player_readystate", 0) == Plugin_Handled;
        FakeClientCommand(bot, "tournament_player_readystate 1");
        alone[index] = IsRenownMercReady(bot);

        // One of the two mercs ready: still held.
        GameRules_SetProp("m_bPlayerReady", 1, 1, first);
        GateRenownSquadFillReady();
        sentHalf[index] = Listener_RenownSquadFillReady(bot, "tournament_player_readystate", 0) == Plugin_Handled;
        FakeClientCommand(bot, "tournament_player_readystate 1");
        half[index] = IsRenownMercReady(bot);

        // Both ready: the bot follows.
        g_RenownTestGateSent = -1;
        GameRules_SetProp("m_bPlayerReady", 1, 1, second);
        sentAll[index] = Listener_RenownSquadFillReady(bot, "tournament_player_readystate", 0) == Plugin_Continue;
        GateRenownSquadFillReady();
        all[index] = g_RenownTestGateSent == 1;

        // A merc un-readies while the countdown is off: the bot does too.
        GameRules_SetPropFloat("m_flRestartRoundTime", -1.0);
        GameRules_SetProp("m_bPlayerReady", 1, 1, bot);
        GameRules_SetProp("m_bPlayerReady", 0, 1, second);
        GateRenownSquadFillReady();
        after[index] = g_RenownTestGateSent == 0;
        GameRules_SetPropFloat("m_flRestartRoundTime", -1.0);
    }

    RemoveCommandListener(Listener_RenownTestGate, "tournament_player_readystate");
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client))
        {
            GameRules_SetProp("m_bPlayerReady", wasReady[client] ? 1 : 0, 1, client);
        }
    }
    GameRules_SetPropFloat("m_flRestartRoundTime", savedRestart);
    GameRules_SetProp("m_iRoundState", savedState);
    g_CvarSquadFill.SetBool(savedFill);
    g_Mode = savedMode;
    // Kicked, they are in game until the next frame: off RED now, so the next
    // suites do not count them.
    ChangeClientTeam(first, view_as<int>(TFTeam_Spectator));
    ChangeClientTeam(second, view_as<int>(TFTeam_Spectator));
    ChangeClientTeam(bot, view_as<int>(TFTeam_Spectator));
    KickRenownExpTestMerc(first);
    KickRenownExpTestMerc(second);
    KickClient(bot, "Renown test");

    char what[96];
    for (int index = 0; index < sizeof(cases); index++)
    {
        FormatEx(what, sizeof(what), "%s: nobody ready, the bot's ready is held", cases[index]);
        AssertTrue(what, sentAlone[index] && !alone[index]);
        FormatEx(what, sizeof(what), "%s: one of two ready, the bot's ready is held", cases[index]);
        AssertTrue(what, sentHalf[index] && !half[index]);
        FormatEx(what, sizeof(what), "%s: both ready, the bot readies", cases[index]);
        AssertTrue(what, sentAll[index] && all[index]);
        FormatEx(what, sizeof(what), "%s: a merc un-readies, the bot does too", cases[index]);
        AssertTrue(what, after[index]);
    }
}
