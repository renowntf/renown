#if defined _RENOWN_INVASION_PROGRESS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_PROGRESS_INCLUDED

// Invasion progression: the robots earn Renown XP, stats and contracts the
// way mercs do in every other playlist. Two deeds are Invasion's own:
//
//   bombsDeployed        stat, and contract event "renown_bomb_deployed"
//   defendersDestroyed   stat, and contract event "renown_defender_destroyed"
//                        (a RED bot destroyed; filter "giant" 1 or 0)
// Both go through AdvanceRenownPluginEventContracts (contracts_match.inc).
//
// A won wave counts for the contracts that ask for mvm_wave_complete (and
// the last one for mvm_mission_complete), since TF2 sends those only for a
// wave RED clears, which Invasion counts as lost.

void InitRenownInvasionProgress()
{
    HookEventEx("player_death", Event_RenownInvasionDeath, EventHookMode_Post);
    HookEventEx("object_destroyed", Event_RenownInvasionObjectDestroyed, EventHookMode_Post);
}

// The bomb went off with a robot player carrying it.
void RecordRenownInvasionDeploy(int deployer)
{
    if (!IsRenownInvasionRobotPlayer(deployer))
    {
        return;
    }
    AddStat(deployer, Stat_BombsDeployed, 1);
    AddStat(deployer, Stat_Captures, 1);
    AdvanceRenownPluginEventContracts(deployer, "renown_bomb_deployed", 1, "giant=0");
    RenownTrace("invasion_bomb_deployed", "client=%d total=%d", deployer, g_Stats[deployer][Stat_BombsDeployed]);
}

// A won wave counts for the wave contracts TF2 never sends it for.
void AdvanceRenownInvasionWaveContracts(bool last)
{
    FireRenownInvasionContractEvent("mvm_wave_complete");
    if (last)
    {
        FireRenownInvasionContractEvent("mvm_mission_complete");
    }
}

void FireRenownInvasionContractEvent(const char[] name)
{
    Event event = CreateEvent(name, true);
    if (event == null)
    {
        return;
    }
    AdvanceContractsFromEvent(event, name);
    event.Cancel();
}

bool IsRenownInvasionDefender(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsFakeClient(client) && !IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red);
}

public void Event_RenownInvasionDeath(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_RenownInvasion)
    {
        return;
    }
    int victim = GetClientOfUserId(event.GetInt("userid"));
    int attacker = GetClientOfUserId(event.GetInt("attacker"));
    if (IsRenownInvasionDefender(victim) && attacker != victim && IsRenownInvasionBluPlayer(attacker))
    {
        // A Dead Ringer feign is not a kill.
        if ((event.GetInt("death_flags") & RENOWN_DEATHFLAG_DEADRINGER) != 0)
        {
            return;
        }
        int giant = IsRenownGiantRobot(victim) ? 1 : 0;
        AddStat(attacker, Stat_DefendersDestroyed, 1);
        AddStat(attacker, Stat_Kills, 1);
        int assister = GetClientOfUserId(event.GetInt("assister"));
        if (IsRenownInvasionBluPlayer(assister) && assister != attacker)
        {
            AddStat(assister, Stat_Assists, 1);
        }
        char filters[16];
        FormatEx(filters, sizeof(filters), "giant=%d", giant);
        AdvanceRenownPluginEventContracts(attacker, "renown_defender_destroyed", 1, filters);
        PayRenownInvasionDefenderKill(victim, attacker);
        RenownTrace("invasion_defender_destroyed", "client=%d victim=%d giant=%d total=%d", attacker, victim, giant, g_Stats[attacker][Stat_DefendersDestroyed]);
    }
    OnRenownInvasionPlayerDeath(victim);
}

public void Event_RenownInvasionObjectDestroyed(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_RenownInvasion)
    {
        return;
    }
    int attacker = GetClientOfUserId(event.GetInt("attacker"));
    int building = event.GetInt("index");
    if (!IsRenownInvasionBluPlayer(attacker) || building <= MaxClients || !IsValidEntity(building) || GetEntProp(building, Prop_Send, "m_iTeamNum") != view_as<int>(TFTeam_Red))
    {
        return;
    }
    PayRenownInvasionBuildingKill(attacker, event.GetInt("objecttype"));
}
