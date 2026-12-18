#if defined _RENOWN_SQUAD_FILL_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQUAD_FILL_TESTS_INCLUDED

// Squad fill (squad_fill.inc): how many Defender Bots take empty seats on the
// mercs' team, which ones step out, and in which playlists. Included from
// tests.inc.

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

    AssertTrue("a Mission, Blitz or Elite Ops gets fill", RenownSquadFillModeAllowed(Mode_Rift, false, RenownObjective_None));
    AssertTrue("Attack on Teufort gets fill", RenownSquadFillModeAllowed(Mode_Aot, false, RenownObjective_None));
    AssertTrue("a Raid gets fill", RenownSquadFillModeAllowed(Mode_Expedition, false, RenownObjective_Raid));
    AssertTrue("an Escort gets fill", RenownSquadFillModeAllowed(Mode_Expedition, false, RenownObjective_Escort));
    AssertTrue("a Gauntlet gets fill", RenownSquadFillModeAllowed(Mode_Expedition, false, RenownObjective_Gauntlet));
    AssertTrue("a Civilian run gets fill", RenownSquadFillModeAllowed(Mode_Expedition, false, RenownObjective_Civilian));
    AssertFalse("a plain Expedition gets none", RenownSquadFillModeAllowed(Mode_Expedition, false, RenownObjective_None));
    AssertFalse("an Attack mission gets none: Defender Bots only play RED, the robots' side", RenownSquadFillModeAllowed(Mode_Aot, true, RenownObjective_None));

    AssertTrue("a Raid gone plain Expedition takes its bots out", RenownSquadFillClears(true, false, Mode_Expedition));
    AssertFalse("fill that stays on keeps its bots", RenownSquadFillClears(true, true, Mode_Expedition));
    AssertFalse("fill that was never on kicks nobody's bots", RenownSquadFillClears(false, false, Mode_Expedition));
    AssertFalse("fill turning on kicks nobody", RenownSquadFillClears(false, true, Mode_Expedition));
    AssertFalse("an Attack mission keeps RED's bots: RED is the robots' side", RenownSquadFillClears(true, false, Mode_Aot));
    AssertFalse("a Mission keeps the bots as before", RenownSquadFillClears(true, false, Mode_Rift));

    // Raid, Escort and Gauntlet fill a squad of 6 the same way (#97): a lone
    // merc gets 4 bots, and a second merc bumps one out.
    AssertEq("a lone merc in a Raid gets 4 bots", RenownSquadFillWanted(6, 1, 0), 4);
    AssertEq("a merc joining a Raid with 4 bots bumps one", RenownSquadFillExtra(6, 2, 4, false), 1);
}
