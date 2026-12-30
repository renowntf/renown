#if defined _RENOWN_XP_SHARE_INCLUDED
    #endinput
#endif
#define _RENOWN_XP_SHARE_INCLUDED

// One level from all XP (#133). Each game server counts only the XP earned
// on it (g_CookieCareerXp, g_CookieSeasonXp). A sync answer's "xpShare" is
// what the merc has on the other game servers, never this server's own
// count, so the two add up without counting anything twice.
//
// Two kinds of figures, and they must not be mixed up:
// - GetRenownCareerXp and GetRenownSeasonXp: own XP plus the share. For every
//   XP number and level a merc sees, and for level-ups.
// - GetRenownOwnXpFigures: own XP only. For the sync payload and nothing
//   else. The API adds up the servers itself, so a share sent back to it
//   would be counted again on every sync and grow without end, and it refuses
//   a sync whose ranks and levels do not match the XP next to them.
//
// The share is kept in cookies, so a merc who joins has the right level
// before their first sync. A share that arrives or grows changes the level
// without a word, but the bars of the levels it crosses are asked for
// (TakeRenownXpShare): each server sees only its own part of a level that two
// servers reached together, so neither may have asked. The API pays a level
// once, however often it is asked for.
// Included from progression.inc.

#define RENOWN_XP_SHARE_CAP 2000000000

Cookie g_CookieCareerXpShare;
Cookie g_CookieSeasonXpShare;
Cookie g_CookieSeasonXpShareNumber;

void CreateRenownXpShareCookies()
{
    g_CookieCareerXpShare = RegClientCookie("renown_career_xp_share", "Career XP earned on the other Renown servers", CookieAccess_Protected);
    g_CookieSeasonXpShare = RegClientCookie("renown_season_xp_share", "Season XP earned on the other Renown servers", CookieAccess_Protected);
    g_CookieSeasonXpShareNumber = RegClientCookie("renown_season_xp_share_number", "The number of the season the shared season XP counts in", CookieAccess_Protected);
}

// Keeps a share. A negative number is a missing or broken field: what is
// kept stays. The season part is only taken together with its season.
void SetRenownXpShare(int client, int careerXp, int seasonXp, int seasonNumber)
{
    if (careerXp >= 0)
    {
        SetCookieInt(client, g_CookieCareerXpShare, careerXp > RENOWN_XP_SHARE_CAP ? RENOWN_XP_SHARE_CAP : careerXp);
    }
    if (seasonXp >= 0 && seasonNumber >= 0)
    {
        SetCookieInt(client, g_CookieSeasonXpShare, seasonXp > RENOWN_XP_SHARE_CAP ? RENOWN_XP_SHARE_CAP : seasonXp);
        SetCookieInt(client, g_CookieSeasonXpShareNumber, seasonNumber);
    }
}

// Asks for the bars of the levels a share crossed, the highest
// RENOWN_BAR_GRANT_MAX of them. A merc's first visit jumps from level 1 to
// their real one, and the servers they played on asked for the rest.
static int QueueRenownShareLevels(int client, RenownBarGrantKind kind, int before, int after)
{
    int from = after - RENOWN_BAR_GRANT_MAX;
    return QueueRenownLevelBarGrants(client, kind, from > before ? from : before, after);
}

// Keeps a share and queues the bar grants of the levels it crossed. Returns
// how many. The same share again crosses nothing.
int TakeRenownXpShare(int client, int careerXp, int seasonXp, int seasonNumber)
{
    int careerBefore = GetCareerRank(client);
    int seasonBefore = GetSeasonLevel(client);
    SetRenownXpShare(client, careerXp, seasonXp, seasonNumber);
    int careerAfter = GetCareerRank(client);
    int seasonAfter = GetSeasonLevel(client);
    int queued = 0;
    if (careerAfter > careerBefore)
    {
        queued += QueueRenownShareLevels(client, BarGrant_CareerLevel, careerBefore, careerAfter);
    }
    if (seasonAfter > seasonBefore)
    {
        queued += QueueRenownShareLevels(client, BarGrant_SeasonLevel, seasonBefore, seasonAfter);
    }
    return queued;
}

// Career XP over every game server.
int GetRenownCareerXp(int client)
{
    return SaturatingAdd(GetCookieInt(client, g_CookieCareerXp), GetCookieInt(client, g_CookieCareerXpShare));
}

// Season XP over every game server, at most level 100. The share counts only
// in the season this server's own season XP is in, so last season's share is
// gone once the merc is in the new season (EnsureRenownPlayerSeason).
int GetRenownSeasonXp(int client)
{
    int xp = GetCookieInt(client, g_CookieSeasonXp);
    if (GetRenownSavedSeason(client, g_CookieSeasonXpShareNumber) == GetRenownSavedSeason(client, g_CookieSeasonNumber))
    {
        xp = SaturatingAdd(xp, GetCookieInt(client, g_CookieSeasonXpShare));
    }
    int cap = GetCasualXpRequiredForLevel(100);
    return xp > cap ? cap : xp;
}

// This server's own XP with the levels that go with it, for the sync payload
// only (see above).
enum struct RenownOwnXp
{
    int career;
    int careerRank;
    int careerTier;
    int careerLevel;
    int season;
    int seasonTier;
    int seasonLevel;
}

void GetRenownOwnXpFigures(int client, RenownOwnXp own)
{
    own.career = GetCookieInt(client, g_CookieCareerXp);
    own.careerRank = GetCasualRankForXp(own.career);
    own.careerTier = GetCasualTierForXp(own.career);
    own.careerLevel = GetCasualLevelForXp(own.career);
    own.season = GetCookieInt(client, g_CookieSeasonXp);
    own.seasonTier = GetCasualTierForXp(own.season);
    own.seasonLevel = GetRenownSeasonLevelForXp(own.season);
}

int GetRenownSeasonLevelForXp(int xp)
{
    int level = GetCasualLevelForXp(xp);
    return level > 100 ? 100 : level;
}

#if defined _ripext_included_
// Reads "xpShare" of a sync answer. An older API does not send it, and then
// nothing changes. Its classXp is not read: the game shows no class level.
void ApplyRenownXpShare(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client) || !g_StateLoaded[client])
    {
        return;
    }
    JSONObject share = GetRenownAnswerObject(response, "xpShare");
    if (share == null)
    {
        return;
    }
    int careerBefore = GetRenownCareerXp(client);
    int seasonBefore = GetRenownSeasonXp(client);
    int queued = TakeRenownXpShare(client, GetRenownJsonInt(share, "careerXp", -1), GetRenownJsonInt(share, "seasonXp", -1), GetRenownJsonInt(share, "seasonNumber", -1));
    delete share;
    int career = GetRenownCareerXp(client);
    int season = GetRenownSeasonXp(client);
    if (career != careerBefore || season != seasonBefore)
    {
        RenownTrace("xp_share", "client=%d career=%d>%d season=%d>%d", client, careerBefore, career, seasonBefore, season);
    }
    if (queued > 0)
    {
        RenownTrace("share_levels", "client=%d grants=%d", client, queued);
        SendRenownBarGrants(client);
    }
}
#endif

#include "renown/xp_share_tests.inc"
