#if defined _RENOWN_WAVE_COUNTING_INCLUDED
    #endinput
#endif
#define _RENOWN_WAVE_COUNTING_INCLUDED

// Contracts, weapon mastery and records count play only while a wave runs
// (renowntf/renown#217): a kill, a hit or a heal in setup or after the clear
// counts for nothing. What ends a wave, a mission or an objective still
// counts, and so does a building: an Engineer builds in setup. Weapon
// mastery has its own check (weapons_jobs.inc).

// The game events that are play. Anything else (a wave or mission end, an
// objective, a building, a pickup of credits) counts as before.
char g_RenownPlayEvents[][] =
{
    "player_death",
    "player_hurt",
    "player_healed",
    "building_healed",
    "player_extinguished",
    "player_teleported",
    "player_stealsandvich",
    "player_chargedeployed",
    "player_invulned",
    "player_ignited",
    "player_jarated",
    "object_destroyed",
    "npc_hurt",
    "medic_death",
    "environmental_death",
    "killed_capping_player",
    "revive_player_complete",
    "mvm_sniper_headshot_currency",
    "mvm_kill_robot_delivering_bomb",
    "mvm_bomb_carrier_killed",
    "mvm_bomb_reset_by_player",
    "mvm_bomb_deploy_reset_by_player",
    "mvm_tank_destroyed_by_players",
    "mvm_sentrybuster_killed",
    "mvm_medic_powerup_shared"
};

// True while a play event out of a wave is handled: AddStat
// (progression.inc) leaves the records alone.
bool g_RenownEventUncounted;
// Play events counted and left out, for the line at each wave's clear.
int g_RenownPlayCounted;
int g_RenownPlayLeftOut;
int g_RenownPlayLeftOutBefore;
// Buildings put up since the last wave's clear: new ones, which count, and
// carried ones put down again, which do not (renowntf/renown#226).
int g_RenownBuildingsNew;
int g_RenownBuildingsMoved;
#if defined RENOWN_TESTS
// -1: the server's own wave state; 0: no wave; 1: a wave (the unit test).
int g_RenownWaveCountingTest = -1;
#endif

bool IsRenownPlayEvent(const char[] name)
{
    for (int index = 0; index < sizeof(g_RenownPlayEvents); index++)
    {
        if (StrEqual(name, g_RenownPlayEvents[index], false))
        {
            return true;
        }
    }
    return false;
}

// A wave runs: MvM's round runs (not its setup between waves), or another
// mode's run is on (live.inc). A cp or pl map's setup, as in Attack on
// Teufort, is a running round with the gates still shut.
bool IsRenownWaveCounting()
{
#if defined RENOWN_TESTS
    if (g_RenownWaveCountingTest != -1)
    {
        return g_RenownWaveCountingTest == 1;
    }
#endif
    if (!IsRenownLiveWaveRunning())
    {
        return false;
    }
    return IsMvMMap() || GameRules_GetProp("m_bInSetup") == 0;
}

// Whether this event counts now, and the tally for the log.
bool IsRenownEventCounted(const char[] name)
{
    if (!IsRenownPlayEvent(name))
    {
        return true;
    }
    if (IsRenownWaveCounting())
    {
        g_RenownPlayCounted++;
        return true;
    }
    g_RenownPlayLeftOut++;
    return false;
}

void NoteRenownBuilding(bool moved)
{
    if (moved)
    {
        g_RenownBuildingsMoved++;
        return;
    }
    g_RenownBuildingsNew++;
}

// At a wave's start the tally of the setup before it is kept; at its clear
// one line says what the wave counted and what was left out before it.
void NoteRenownWaveCounting(int wave, bool cleared)
{
    if (!cleared)
    {
        g_RenownPlayLeftOutBefore = g_RenownPlayLeftOut;
        g_RenownPlayLeftOut = 0;
        g_RenownPlayCounted = 0;
        return;
    }
    RenownTrace("wave_counting", "wave=%d counted=%d left_out_before=%d", wave, g_RenownPlayCounted, g_RenownPlayLeftOutBefore);
    LogMessage("Renown counted %d play events in wave %d and left out %d from before it (contracts, mastery and records count only in a wave)", g_RenownPlayCounted, wave, g_RenownPlayLeftOutBefore);
    if (g_RenownBuildingsNew > 0 || g_RenownBuildingsMoved > 0)
    {
        LogMessage("Renown counted %d new buildings up to the end of wave %d and left out %d that were carried and put down again", g_RenownBuildingsNew, wave, g_RenownBuildingsMoved);
    }
    g_RenownBuildingsNew = 0;
    g_RenownBuildingsMoved = 0;
    g_RenownPlayCounted = 0;
    g_RenownPlayLeftOut = 0;
    g_RenownPlayLeftOutBefore = 0;
}

#if defined RENOWN_TESTS
void FireRenownCountingHeal(int merc, int amount)
{
    Event heal = CreateEvent("player_healed", true);
    if (heal == null)
    {
        return;
    }
    heal.SetInt("healer", GetClientUserId(merc));
    heal.SetInt("patient", GetClientUserId(merc));
    heal.SetInt("amount", amount);
    Event_RenownGameEvent(heal, "player_healed", false);
    heal.Cancel();
}

public void RenownTest_WaveCounting()
{
    AssertTrue("a kill is play", IsRenownPlayEvent("player_death"));
    AssertTrue("a heal is play", IsRenownPlayEvent("player_healed"));
    AssertTrue("a bomb reset is play", IsRenownPlayEvent("mvm_bomb_reset_by_player"));
    AssertTrue("a wave clear still counts", !IsRenownPlayEvent("mvm_wave_complete"));
    AssertTrue("a mission's end still counts", !IsRenownPlayEvent("mvm_mission_complete"));
    AssertTrue("a building in setup still counts", !IsRenownPlayEvent("player_builtobject"));
    AssertTrue("a team objective still counts", !IsRenownPlayEvent("renown_team_objective"));

    // A stand-in merc ("Renown Test Merc", tests.inc) heals in setup, in
    // the wave and after the clear.
    int merc = CreateFakeClient("Renown Test Merc Counting");
    int savedTest = g_RenownWaveCountingTest;
    int savedCounted = g_RenownPlayCounted;
    int savedLeftOut = g_RenownPlayLeftOut;
    int setup = -1;
    int wave = -1;
    int after = -1;
    int counted = -1;
    int leftOut = -1;
    if (merc > 0)
    {
        for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
        {
            g_Stats[merc][stat] = 0;
        }
        g_RenownPlayCounted = 0;
        g_RenownPlayLeftOut = 0;
        g_RenownWaveCountingTest = 0;
        FireRenownCountingHeal(merc, 40);
        setup = g_Stats[merc][Stat_Healing];
        g_RenownWaveCountingTest = 1;
        FireRenownCountingHeal(merc, 40);
        wave = g_Stats[merc][Stat_Healing];
        g_RenownWaveCountingTest = 0;
        FireRenownCountingHeal(merc, 40);
        after = g_Stats[merc][Stat_Healing];
        counted = g_RenownPlayCounted;
        leftOut = g_RenownPlayLeftOut;
        for (RenownStat stat = Stat_Kills; stat < Stat_Count; stat++)
        {
            g_Stats[merc][stat] = 0;
        }
        KickClient(merc, "Renown test");
    }
    g_RenownWaveCountingTest = savedTest;
    g_RenownPlayCounted = savedCounted;
    g_RenownPlayLeftOut = savedLeftOut;

    AssertTrue("a test merc joined", merc > 0);
    AssertEq("a heal in setup is not counted", setup, 0);
    AssertEq("a heal in the wave is counted", wave, 40);
    AssertEq("a heal after the clear is not counted", after, 40);
    AssertEq("contracts saw the wave's heal only", counted, 1);
    AssertEq("setup and after the clear were left out", leftOut, 2);
    AssertTrue("nothing stays left out after the event", !g_RenownEventUncounted);
}
#endif
