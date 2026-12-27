#if defined _RENOWN_GAUNTLET_LATE_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_LATE_INCLUDED

// Gauntlet: what a merc gets who joins a run after its first wave
// (renowntf/renown#242), between waves, after a lost wave or mid-wave. TF2
// itself gives them the credits the squad has earned so far. Renown gives them
// catch-up perks, so they do not stand next to a squad ten perks ahead: one
// for each wave the squad has cleared, the latest
// renown_gauntlet_late_perks of them.
//
// A catch-up perk is the first offer of that wave's own seeded roll
// (gauntlet_roll.inc), as when a pick's time runs out. So a merc who leaves
// and comes back never gets a better build out of it. Spare Part is never one
// (the squad would gain a part with every reconnect), and catch-up perks count
// for no stat and no contract: they were not picked.
//
// They are given once the merc is on RED with a class, as the roll depends on
// the class. Included from gauntlet.inc.

ConVar g_CvarGauntletLatePerks;
// This merc joined late and has not had their catch-up perks yet, and the
// waves the squad had cleared when they joined.
bool g_GauntletLatePending[MAXPLAYERS + 1];
int g_GauntletLateWaves[MAXPLAYERS + 1];

void CreateRenownGauntletLateConVars()
{
    g_CvarGauntletLatePerks = CreateConVar("renown_gauntlet_late_perks", "10", "Most catch-up perks a merc gets who joins a Gauntlet late, one per wave the squad has cleared (0 = none)", FCVAR_NOTIFY, true, 0.0, true, 50.0);
}

// From ResetRenownGauntletMerc: the slot changes hands or the run starts over.
void ResetRenownGauntletLate(int client)
{
    g_GauntletLatePending[client] = false;
    g_GauntletLateWaves[client] = 0;
}

// The merc joined the squad of a run that is going (gauntlet_squad.inc).
void QueueRenownGauntletLatePerks(int client)
{
    g_GauntletLatePending[client] = true;
    g_GauntletLateWaves[client] = GetRenownGauntletDepth();
}

// Adds the catch-up perks for `cleared` waves to `levels`, at most `most` of
// them, and returns how many. Pure, so the tests check it without players.
int RollRenownGauntletLatePerks(const char[] runId, int cleared, int most, int accountId, const char[] classId, int bossEvery, const bool[] excluded, int[] levels)
{
    int given = 0;
    int offers[RENOWN_GAUNTLET_OFFERS];
    for (int wave = cleared > most ? cleared - most + 1 : 1; wave <= cleared; wave++)
    {
        if (RenownGauntletRollOffer(runId, wave, accountId, levels, classId, RenownGauntletIsBossWave(wave, bossEvery), excluded, offers) > 0)
        {
            levels[offers[0]]++;
            given++;
        }
    }
    return given;
}

int GiveRenownGauntletLatePerks(int client, const char[] classId)
{
    int levels[Perk_Count];
    bool excluded[Perk_Count];
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        levels[perk] = GetRenownPerkLevel(client, view_as<RenownPerk>(perk));
        excluded[perk] = perk == view_as<int>(Perk_SparePart) || !IsRenownPerkUsable(view_as<RenownPerk>(perk));
    }
    int given = RollRenownGauntletLatePerks(g_RunId, g_GauntletLateWaves[client], GetConVarInt(g_CvarGauntletLatePerks), GetSteamAccountID(client, false), classId, GetConVarInt(g_CvarGauntletBossEvery), excluded, levels);
    if (given == 0)
    {
        return 0;
    }
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        g_GauntletPerkLevel[client][perk] = levels[perk];
    }
    // As at a spawn: their health is filled to the new maximum.
    ApplyRenownGauntletPerks(client, true);
    char build[160];
    FormatRenownGauntletBuild(client, build, sizeof(build));
    RenownChat(client, "Catch-up perks: {value}%s{reset}", build);
    return given;
}

// From the Gauntlet tick: a merc who joined late is on RED with a class now.
void TickRenownGauntletLate()
{
    char classId[16];
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_GauntletLatePending[client] || !IsRenownGauntletSquad(client) || GetClientTeam(client) != RenownMercTeam()
            || !GetRenownClassId(client, classId, sizeof(classId)))
        {
            continue;
        }
        g_GauntletLatePending[client] = false;
        int given = GiveRenownGauntletLatePerks(client, classId);
        RenownTrace("gauntlet_late", "client=%d cleared=%d perks=%d", client, g_GauntletLateWaves[client], given);
        LogMessage("Renown Gauntlet on %s: a merc joined at wave %d with %d catch-up perks, squad of %d", g_CurrentMap, GetRenownGauntletWave(), given, CountRenownGauntletSquad());
    }
}
