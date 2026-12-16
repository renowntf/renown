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

    AssertTrue("a Mission, Blitz or Elite Ops gets fill", RenownSquadFillModeAllowed(Mode_Rift, false));
    AssertTrue("Attack on Teufort gets fill", RenownSquadFillModeAllowed(Mode_Aot, false));
    AssertFalse("Expeditions, Raid, Escort and Gauntlet scale to the mercs instead", RenownSquadFillModeAllowed(Mode_Expedition, false));
    AssertFalse("Invasion's own fill keeps RED, BLU is the mission's robots", RenownSquadFillModeAllowed(Mode_Rift, true));
}

// Invasion's Defender Bots on RED (invasion_teams.inc, #96).
public void RenownTest_InvasionFill()
{
    AssertEq("Invasion: an empty server has no bot", RenownInvasionDefendersWanted(0), 0);
    AssertEq("Invasion: one player gets 5 bots", RenownInvasionDefendersWanted(1), 5);
    AssertEq("Invasion: a full squad of robots still meets 5 bots", RenownInvasionDefendersWanted(6), 5);

    AssertEq("Invasion: RED has room for 5 bots and all 6 players", RenownInvasionRedSize(6), 11);
    if (g_CvarMvmDefenders != null && IsRenownMvmRuntime() && g_Mode != Mode_Expedition)
    {
        bool savedInvasion = g_RenownInvasion;
        g_RenownInvasion = true;
        ApplyMvMPlayerLimits();
        AssertEq("Invasion: Steam lists a seat for every player besides the bots", g_CvarMvmDefenders.IntValue, RenownInvasionRedSize(g_CvarMvmMaxConnectedPlayers.IntValue));
        g_RenownInvasion = false;
        ApplyMvMPlayerLimits();
        AssertTrue("Invasion: RED is the squad's size again after it", g_CvarMvmDefenders.IntValue <= 10);
        g_RenownInvasion = savedInvasion;
        ApplyMvMPlayerLimits();
    }

    AssertEq("Invasion: the last player gone takes every bot out", RenownInvasionDefendersExtra(0, 5, false, false), 5);
    AssertEq("Invasion: 5 bots stay", RenownInvasionDefendersExtra(1, 5, false, false), 0);
    AssertEq("Invasion: a 6th bot steps out", RenownInvasionDefendersExtra(1, 6, true, false), 1);
    AssertEq("Invasion: a player passing through RED bumps no bot", RenownInvasionDefendersExtra(1, 5, true, false), 0);
    AssertEq("Invasion: a waiting player with a seat open bumps no bot", RenownInvasionDefendersExtra(2, 5, false, true), 0);
    AssertEq("Invasion: a waiting player with RED full bumps one bot", RenownInvasionDefendersExtra(2, 5, true, true), 1);
    AssertEq("Invasion: no bot, nothing to kick", RenownInvasionDefendersExtra(7, 0, true, true), 0);

    AssertTrue("Invasion: bots come in between rounds", RenownInvasionCanAddDefenders(false, 3));
    AssertFalse("Invasion: no bot joins others in a running round", RenownInvasionCanAddDefenders(true, 3));
    AssertTrue("Invasion: an empty RED gets its bots back in a running round", RenownInvasionCanAddDefenders(true, 0));
}
