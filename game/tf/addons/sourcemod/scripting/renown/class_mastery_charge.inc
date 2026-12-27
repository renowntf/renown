#if defined _RENOWN_CLASS_MASTERY_CHARGE_INCLUDED
    #endinput
#endif
#define _RENOWN_CLASS_MASTERY_CHARGE_INCLUDED

// ---- Charged robot mastery --------------------------------------------------
//
// A mastery track for each charged robot tier: Overcharged, Australium and
// Cursed (packages/game-data/src/charge-mastery.ts). The ranks, their order,
// their XP and the Rank V title are class mastery's (class_mastery.inc). A
// tier is only one more track there, after the nine classes: track 10 is
// Overcharged, 11 Australium, 12 Cursed. Its contracts count
// "renown_robot_destroyed" with the filter "charge", for any class.
// Only Expeditions charge robots (charge.inc), so only they count here.

// The track of a tier is this plus the tier; the classes are 1 to 9.
#define RENOWN_MASTERY_CHARGE_BASE 9

// The API's tier ids, in RenownTier order.
char g_RenownChargeIds[Tier_Count][] = { "stock", "overcharged", "megacharged", "chaos" };

// Whether this map's log has a counted robot of the tier yet.
bool g_RenownChargeCountLogged[Tier_Count];

// A new map logs the first counted robot of each tier again.
void ResetRenownChargeMasteryLog()
{
    for (RenownTier tier = Tier_Civilian; tier < Tier_Count; tier++)
    {
        g_RenownChargeCountLogged[tier] = false;
    }
}

// The tier of a robot, also of one that just died: its charge goes after the
// robot log has read it.
RenownTier GetRenownRobotCharge(int robot)
{
    return IsThreatClient(robot) ? GetThreatTier(robot) : Tier_Civilian;
}

// The tier of a mastery track, or Tier_Civilian for a class.
RenownTier GetRenownMasteryTrackTier(int track)
{
    return track > RENOWN_MASTERY_CHARGE_BASE ? view_as<RenownTier>(track - RENOWN_MASTERY_CHARGE_BASE) : Tier_Civilian;
}

// Whether a robot's tier is the one a contract asks for. Tier_Count is an
// event that has no tier: it never matches.
bool MatchesRenownChargeFilter(RenownTier tier, const char[] wanted)
{
    return tier < Tier_Count && wanted[0] != '\0' && MatchesText(g_RenownChargeIds[tier], wanted);
}

// The track of a tier id, "chaos", or 0.
int FindRenownChargeTrack(const char[] tierId)
{
    for (RenownTier tier = Tier_Overcharged; tier < Tier_Count; tier++)
    {
        if (StrEqual(tierId, g_RenownChargeIds[tier]))
        {
            return RENOWN_MASTERY_CHARGE_BASE + view_as<int>(tier);
        }
    }
    return 0;
}

// The id of a track as its contracts have it: "pyro" or "chaos".
void GetRenownMasteryTrackId(int track, char[] id, int maxlen)
{
    RenownTier tier = GetRenownMasteryTrackTier(track);
    if (tier != Tier_Civilian)
    {
        strcopy(id, maxlen, g_RenownChargeIds[tier]);
        return;
    }
    strcopy(id, maxlen, g_RenownClassIds[track]);
}

// The contract of the first rank of a track not behind the merc, with its
// rank, or -1 when every rank is or the contracts are not loaded.
int GetRenownMasteryOpenContract(int client, int track, int &rank)
{
    rank = GetRenownMasteryOpenRank(client, track);
    if (rank == 0)
    {
        return -1;
    }
    char trackId[16], id[RENOWN_CONTRACT_ID_LENGTH];
    GetRenownMasteryTrackId(track, trackId, sizeof(trackId));
    FormatEx(id, sizeof(id), "class-mastery-%s-%d", trackId, rank);
    return FindContractIndex(id);
}

// One log line per tier and map: the first robot of it that counted.
void LogRenownChargedRobotCounted(RenownTier tier, const bool[] credited)
{
    if (tier <= Tier_Civilian || tier >= Tier_Count || g_RenownChargeCountLogged[tier])
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!credited[client])
        {
            continue;
        }
        int rank;
        int contract = GetRenownMasteryOpenContract(client, RENOWN_MASTERY_CHARGE_BASE + view_as<int>(tier), rank);
        if (contract < 0)
        {
            continue;
        }
        g_RenownChargeCountLogged[tier] = true;
        LogMessage("Renown charge mastery: first %s robot of this map counted, a merc is at %d of %d for Rank %s", g_RenownTierLabels[tier], g_ContractProgress[client][contract], g_ContractTarget[contract], g_RenownMasteryNumerals[rank]);
        return;
    }
}

// One log line for a tier rank the API paid. A class rank logs nothing here.
void LogRenownChargeMasteryRank(const char[] trackId, int rank, int xp)
{
    RenownTier tier = GetRenownMasteryTrackTier(FindRenownChargeTrack(trackId));
    if (tier == Tier_Civilian || rank < 1 || rank > RENOWN_MASTERY_RANKS)
    {
        return;
    }
    LogMessage("Renown charge mastery: a merc reached %s Rank %s, +%d XP", g_RenownTierLabels[tier], g_RenownMasteryNumerals[rank], xp);
}
