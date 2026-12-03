#if defined _RENOWN_GAUNTLET_ROLL_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_ROLL_INCLUDED

// Gauntlet: the seeded offer roll, mirrored step by step from
// rollGauntletOffer in packages/game-data/src/gauntlet.ts, so the plugin, the
// API and the site give a merc the same three perks for the same run, wave
// and build. The plugin test rolls 200 cases of game-data's own and checks
// every id ("gauntlet roll matches game-data").
//
// Every step is unsigned 32-bit math on SourcePawn's signed cells: a `*`
// keeps the low 32 bits as Math.imul does, `>>>` is the logical shift, and a
// draw is (state >>> 1) % n, a 31-bit value, so a signed modulo is right.
//   1. state = FNV-1a 32-bit of the run id (bytes, ASCII).
//   2. state ^= wave * 0x9E3779B1; state ^= account id * 0x85EBCA77.
//   3. Murmur3's finalizer; a state of 0 becomes 0x6D2B79F5.
//   4. Each draw: xorshift32, then (state >>> 1) % n.
//   5. Three quality draws of 0-99, one per slot.
//   6. After a boss wave, with no Unusual drawn, the last slot is Unusual.
//   7. Each slot draws among the eligible perks of its quality (catalog
//      order, under max level, fitting the class, not excluded, not offered
//      already); none left: Unique, Strange, Unusual, the first that has
//      any; none at all: no draw and a shorter offer.
// Included from gauntlet.inc.

int RenownGauntletRollSeed(const char[] runId, int wave, int accountId)
{
    int state = 0x811C9DC5;
    for (int index = 0; runId[index] != '\0'; index++)
    {
        state ^= runId[index] & 0xFF;
        state *= 0x01000193;
    }
    state ^= wave * 0x9E3779B1;
    state ^= accountId * 0x85EBCA77;
    state ^= state >>> 16;
    state *= 0x85EBCA6B;
    state ^= state >>> 13;
    state *= 0xC2B2AE35;
    state ^= state >>> 16;
    return state == 0 ? 0x6D2B79F5 : state;
}

// One draw from 0 to count - 1; moves the stream on.
int RenownGauntletDraw(int &state, int count)
{
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 1) % count;
}

// The quality one draw of 0-99 gives after clearing `wave`.
RenownPerkQuality RenownGauntletOfferQuality(int wave, int roll)
{
    if (wave >= 8 && roll < 10)
    {
        return PerkQuality_Unusual;
    }
    if (wave >= 8 ? roll < 35 : (wave >= 4 && roll < 25))
    {
        return PerkQuality_Strange;
    }
    return PerkQuality_Unique;
}

// The perks offered after clearing `wave`, in `offers`; returns how many
// (at most RENOWN_GAUNTLET_OFFERS). `levels` is what the merc holds,
// `classId` their class ("" when not known), `excluded` the perks this
// server cannot run.
int RenownGauntletRollOffer(const char[] runId, int wave, int accountId, const int[] levels, const char[] classId, bool bossCleared, const bool[] excluded, int[] offers)
{
    int state = RenownGauntletRollSeed(runId, wave, accountId);
    RenownPerkQuality qualities[RENOWN_GAUNTLET_OFFERS];
    bool unusual = false;
    for (int slot = 0; slot < RENOWN_GAUNTLET_OFFERS; slot++)
    {
        qualities[slot] = RenownGauntletOfferQuality(wave, RenownGauntletDraw(state, 100));
        unusual = unusual || qualities[slot] == PerkQuality_Unusual;
    }
    if (bossCleared && !unusual)
    {
        qualities[RENOWN_GAUNTLET_OFFERS - 1] = PerkQuality_Unusual;
    }
    int count = 0;
    for (int slot = 0; slot < RENOWN_GAUNTLET_OFFERS; slot++)
    {
        int candidates[Perk_Count];
        int found = CollectRenownGauntletCandidates(levels, classId, excluded, offers, count, qualities[slot], candidates);
        for (int other = 0; found == 0 && other < view_as<int>(PerkQuality_Count); other++)
        {
            found = CollectRenownGauntletCandidates(levels, classId, excluded, offers, count, view_as<RenownPerkQuality>(other), candidates);
        }
        if (found > 0)
        {
            offers[count] = candidates[RenownGauntletDraw(state, found)];
            count++;
        }
    }
    return count;
}

// The eligible perks of one quality, in catalog order.
int CollectRenownGauntletCandidates(const int[] levels, const char[] classId, const bool[] excluded, const int[] offers, int offered, RenownPerkQuality quality, int[] candidates)
{
    int found = 0;
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        if (g_RenownPerkQuality[perk] != quality || levels[perk] >= g_RenownPerkMaxLevel[perk] || excluded[perk]
            || !IsRenownPerkForClass(view_as<RenownPerk>(perk), classId))
        {
            continue;
        }
        bool taken = false;
        for (int index = 0; index < offered && !taken; index++)
        {
            taken = offers[index] == perk;
        }
        if (!taken)
        {
            candidates[found++] = perk;
        }
    }
    return found;
}

// One merc's offer after clearing `wave` of this run: their build, class
// and Steam account, without the perks this server cannot run.
int RollRenownGauntletPerks(int client, int wave, bool bossCleared, int offers[RENOWN_GAUNTLET_OFFERS])
{
    int levels[Perk_Count];
    bool excluded[Perk_Count];
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        levels[perk] = GetRenownPerkLevel(client, view_as<RenownPerk>(perk));
        excluded[perk] = !IsRenownPerkUsable(view_as<RenownPerk>(perk));
    }
    char classId[16];
    if (!GetRenownClassId(client, classId, sizeof(classId)))
    {
        classId[0] = '\0';
    }
    return RenownGauntletRollOffer(g_RunId, wave, GetSteamAccountID(client, false), levels, classId, bossCleared, excluded, offers);
}
