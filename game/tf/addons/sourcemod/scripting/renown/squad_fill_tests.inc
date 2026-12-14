#if defined _RENOWN_SQUAD_FILL_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SQUAD_FILL_TESTS_INCLUDED

// Squad fill (squad_fill.inc): how many Defender Bots take empty seats on the
// mercs' team, which ones step out, and in which playlists. Included from
// tests.inc.

public void RenownTest_SquadFill()
{
    AssertEq("a lone merc in a squad of 6 gets 5 bots", RenownSquadFillWanted(6, 1, 0), 5);
    AssertEq("3 mercs in a squad of 6 get 3 bots", RenownSquadFillWanted(6, 3, 0), 3);
    AssertEq("a full squad gets no bot", RenownSquadFillWanted(6, 6, 0), 0);
    AssertEq("Big Squad: a lone merc gets 9 bots", RenownSquadFillWanted(10, 1, 0), 9);
    AssertEq("a seat held for a merc on the way stays free", RenownSquadFillWanted(6, 2, 1), 3);
    AssertEq("more held seats than room means no bot", RenownSquadFillWanted(6, 2, 9), 0);
    AssertEq("no merc on the team means no bot", RenownSquadFillWanted(6, 0, 0), 0);

    AssertEq("bots in exactly the empty seats stay", RenownSquadFillExtra(6, 2, 4, false), 0);
    AssertEq("a merc who joined over the size bumps a bot", RenownSquadFillExtra(6, 3, 4, false), 1);
    AssertEq("a merc waiting for a full team bumps one bot", RenownSquadFillExtra(6, 2, 4, true), 1);
    AssertEq("a merc waiting with room left bumps no bot", RenownSquadFillExtra(6, 2, 3, true), 0);
    AssertEq("the last merc gone takes every bot out", RenownSquadFillExtra(6, 0, 5, false), 5);
    AssertEq("no bot, nothing to kick", RenownSquadFillExtra(6, 7, 0, true), 0);
    AssertEq("never more kicks than bots", RenownSquadFillExtra(6, 9, 2, false), 2);

    AssertTrue("a Mission, Blitz or Elite Ops gets fill", RenownSquadFillModeAllowed(Mode_Rift, false));
    AssertTrue("Attack on Teufort gets fill", RenownSquadFillModeAllowed(Mode_Aot, false));
    AssertFalse("Expeditions, Raid, Escort and Gauntlet scale to the mercs instead", RenownSquadFillModeAllowed(Mode_Expedition, false));
    AssertFalse("Invasion's own fill keeps RED, BLU is the mission's robots", RenownSquadFillModeAllowed(Mode_Rift, true));
}
