#if defined _RENOWN_PROGRESSION_INCLUDED
    #endinput
#endif
#define _RENOWN_PROGRESSION_INCLUDED

void AddStat(int client, RenownStat stat, int amount)
{
    // Play outside a wave is no record (wave_counting.inc).
    if (!IsRenownPlayer(client) || stat < Stat_Kills || stat >= Stat_Count || amount <= 0 || g_RenownEventUncounted)
    {
        return;
    }
    g_Stats[client][stat] = SaturatingAdd(g_Stats[client][stat], amount);
}

// Raw XP from play: credits, kills, assists and time (play_xp.inc). The only
// place that puts boosts on XP.
void AddPlayerXp(int client, int credits)
{
    if (!IsRenownPlayer(client) || credits <= 0)
    {
        return;
    }
    // Nothing counts with sv_cheats on (cheats_guard.inc).
    if (IsRenownProgressPaused(client))
    {
        return;
    }
    EnsureWeeklyBoostPeriod(client);
    int remaining = GetCookieInt(client, g_CookieWeeklyBoostUnlocked) == 1 ? RENOWN_WEEKLY_BOOST_CAP - g_WeeklyBoostConsumed[client] : 0;
    if (remaining < 0)
    {
        remaining = 0;
    }
    int boosted = credits < remaining ? credits : remaining;
    g_WeeklyBoostConsumed[client] = SaturatingAdd(g_WeeklyBoostConsumed[client], boosted);
    // A Double XP Rush (surges.inc) is one more 1x of the raw credits. The API
    // pays it after the sync, so it is reported here and not added to earned.
    int rushBonus = ReportRenownRushBonus(client, credits);
    // Playlist XP (Blitz, Elite Ops, double_xp) is one more bonus on the raw
    // credits, next to the 2x bank, so stacked boosts add up instead of
    // multiplying each other.
    int playlistBonus = GetRenownPlaylistXpBonus(client, credits);
    // The birthday boost (birthdays.inc) is one more bonus on the raw credits.
    int birthdayBonus = GetRenownBirthdayBonus(client, credits);
    // So is the daily duty double XP (daily_duty.inc), never with the birthday one.
    int dutyBonus = GetRenownDutyBonus(client, credits);
    int earned = SaturatingAdd(SaturatingAdd(SaturatingAdd(SaturatingAdd(credits, boosted), playlistBonus), birthdayBonus), dutyBonus);
    // And the small bonus of today's honours (honors.inc).
    earned = SaturatingAdd(earned, GetRenownHonorBonus(client, credits));
    if (earned < 0)
    {
        earned = 0;
    }
    GrantRenownXp(client, earned);
    QueueRenownXpNotice(client, earned, boosted, rushBonus, playlistBonus, birthdayBonus, dutyBonus);
}

// Adds XP that is already final to the career and the season, with the
// level-up rewards. No bank, Rush or playlist bonus is put on top, so an
// extracted haul goes through here as it is.
void GrantRenownXp(int client, int earned)
{
    if (!IsRenownPlayer(client) || earned <= 0 || IsRenownProgressPaused(client))
    {
        return;
    }
    RenownTrace("xp", "client=%d earned=%d", client, earned);
    int careerRankBefore = GetCareerRank(client);
    int seasonLevelBefore = GetSeasonLevel(client);
    AddCookieInt(client, g_CookieCareerXp, earned);
    // Season XP stays capped at level 100 (the API checks it against the
    // Casual curve); the part past the cap is kept as overtime (levels.inc).
    int seasonOvertime = 0;
    int nextSeasonXp = SplitRenownSeasonXp(GetCookieInt(client, g_CookieSeasonXp), earned, GetCasualXpRequiredForLevel(100), seasonOvertime);
    SetCookieInt(client, g_CookieSeasonXp, nextSeasonXp);
    AddRenownSeasonOvertimeXp(client, seasonOvertime);
    // Class XP is added here only: every XP passes here once (AddPlayerXp
    // calls this), so adding it there too would count it twice.
    AddRenownClassXp(client, earned);
    // Each career rank and season level reached is one bar grant, which the
    // API pays once (bars.inc). The levels are judged on the total with the
    // share from other servers; the levels the share itself crosses are asked
    // for as it arrives (TakeRenownXpShare).
    int careerRank = GetCareerRank(client);
    int seasonLevel = GetSeasonLevel(client);
    bool career = careerRank > careerRankBefore;
    bool season = seasonLevel > seasonLevelBefore;
    if (!career && !season)
    {
        return;
    }
    if (career)
    {
        QueueRenownLevelBarGrants(client, BarGrant_CareerLevel, careerRankBefore, careerRank);
    }
    if (season)
    {
        QueueRenownLevelBarGrants(client, BarGrant_SeasonLevel, seasonLevelBefore, seasonLevel);
    }
    AnnounceRenownLevelUp(client, career, season);
#if defined _ripext_included_
    SendRenownBarGrants(client);
#endif
}

// One line and one sound per level-up. The bars are announced when the API
// pays them (AnnounceRenownBarsPaid).
void AnnounceRenownLevelUp(int client, bool career, bool season)
{
    if (career && season)
    {
        RenownChat(client, "You reached career level {value}%d{reset}, season level {value}%d{reset}", GetCareerLevel(client), GetSeasonLevel(client));
    }
    else if (career)
    {
        RenownChat(client, "You reached career level {value}%d{reset}", GetCareerLevel(client));
    }
    else
    {
        RenownChat(client, "You reached season level {value}%d{reset}", GetSeasonLevel(client));
    }
    RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
}

// XP arrives in bursts (every pack of credits is its own event), so the hint is
// batched: the first pickup shows at once, the rest of the burst is added up
// and shown at most once every RENOWN_XP_NOTICE_INTERVAL seconds.
#define RENOWN_XP_NOTICE_INTERVAL 3.0

int g_RenownXpNoticeEarned[MAXPLAYERS + 1];
int g_RenownXpNoticeBoosted[MAXPLAYERS + 1];
int g_RenownXpNoticeEvent[MAXPLAYERS + 1];
int g_RenownXpNoticePlaylist[MAXPLAYERS + 1];
int g_RenownXpNoticeBirthday[MAXPLAYERS + 1];
int g_RenownXpNoticeDuty[MAXPLAYERS + 1];
// From kills, assists and time (play_xp.inc), as it was before boosts.
int g_RenownXpNoticePlay[MAXPLAYERS + 1];
int g_RenownXpNoticeUserId[MAXPLAYERS + 1];
float g_RenownXpNoticeShownAt[MAXPLAYERS + 1];
// The parts of an XP small pickups still owe a merc: of a teammate's credits
// in ten-thousandths, and of the playlist bonus in thousandths.
int g_RenownSupportParts[MAXPLAYERS + 1];
int g_RenownPlaylistBonusParts[MAXPLAYERS + 1];

void ResetRenownXpNotice(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownXpNoticeEarned[client] = 0;
    g_RenownXpNoticeBoosted[client] = 0;
    g_RenownXpNoticeEvent[client] = 0;
    g_RenownXpNoticePlaylist[client] = 0;
    g_RenownXpNoticeBirthday[client] = 0;
    g_RenownXpNoticeDuty[client] = 0;
    g_RenownXpNoticePlay[client] = 0;
    g_RenownXpNoticeUserId[client] = 0;
    g_RenownXpNoticeShownAt[client] = 0.0;
    g_RenownSupportParts[client] = 0;
    g_RenownPlaylistBonusParts[client] = 0;
    ResetRenownPlayXp(client);
}

void QueueRenownXpNotice(int client, int earned, int boosted, int eventBonus, int playlistBonus, int birthdayBonus = 0, int dutyBonus = 0)
{
    if (!IsRenownPlayer(client) || earned <= 0)
    {
        return;
    }
    g_RenownXpNoticeEarned[client] = SaturatingAdd(g_RenownXpNoticeEarned[client], earned);
    g_RenownXpNoticeBoosted[client] = SaturatingAdd(g_RenownXpNoticeBoosted[client], boosted);
    g_RenownXpNoticeEvent[client] = SaturatingAdd(g_RenownXpNoticeEvent[client], eventBonus);
    g_RenownXpNoticePlaylist[client] = SaturatingAdd(g_RenownXpNoticePlaylist[client], playlistBonus);
    g_RenownXpNoticeBirthday[client] = SaturatingAdd(g_RenownXpNoticeBirthday[client], birthdayBonus);
    g_RenownXpNoticeDuty[client] = SaturatingAdd(g_RenownXpNoticeDuty[client], dutyBonus);
    int userId = GetClientUserId(client);
    if (g_RenownXpNoticeUserId[client] == userId)
    {
        // A flush is already scheduled and will include this pickup.
        return;
    }
    float now = GetGameTime();
    float wait = g_RenownXpNoticeShownAt[client] + RENOWN_XP_NOTICE_INTERVAL - now;
    if (wait <= 0.0 || wait > RENOWN_XP_NOTICE_INTERVAL)
    {
        FlushRenownXpNotice(client);
        return;
    }
    if (wait < 0.1)
    {
        wait = 0.1;
    }
    g_RenownXpNoticeUserId[client] = userId;
    CreateTimer(wait, Timer_RenownXpNotice, userId, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownXpNotice(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || client > MaxClients || g_RenownXpNoticeUserId[client] != userId)
    {
        return Plugin_Stop;
    }
    g_RenownXpNoticeUserId[client] = 0;
    FlushRenownXpNotice(client);
    return Plugin_Stop;
}

void FlushRenownXpNotice(int client)
{
    int earned = g_RenownXpNoticeEarned[client];
    int boosted = g_RenownXpNoticeBoosted[client];
    int eventBonus = g_RenownXpNoticeEvent[client];
    int playlistBonus = g_RenownXpNoticePlaylist[client];
    int birthdayBonus = g_RenownXpNoticeBirthday[client];
    int dutyBonus = g_RenownXpNoticeDuty[client];
    int playXp = g_RenownXpNoticePlay[client];
    g_RenownXpNoticeEarned[client] = 0;
    g_RenownXpNoticeBoosted[client] = 0;
    g_RenownXpNoticeEvent[client] = 0;
    g_RenownXpNoticePlaylist[client] = 0;
    g_RenownXpNoticeBirthday[client] = 0;
    g_RenownXpNoticeDuty[client] = 0;
    g_RenownXpNoticePlay[client] = 0;
    if (!IsRenownPlayer(client) || earned <= 0)
    {
        return;
    }
    g_RenownXpNoticeShownAt[client] = GetGameTime();
    char breakdown[256], part[48];
    breakdown[0] = '\0';
    if (boosted > 0)
    {
        FormatEx(part, sizeof(part), "%d from the 2x bank", boosted);
        StrCat(breakdown, sizeof(breakdown), part);
    }
    if (eventBonus > 0)
    {
        FormatEx(part, sizeof(part), "%s+%d Double XP Rush at the next sync", breakdown[0] != '\0' ? ", " : "", eventBonus);
        StrCat(breakdown, sizeof(breakdown), part);
    }
    if (playlistBonus > 0)
    {
        FormatEx(part, sizeof(part), "%s%d from the playlist", breakdown[0] != '\0' ? ", " : "", playlistBonus);
        StrCat(breakdown, sizeof(breakdown), part);
    }
    if (birthdayBonus > 0)
    {
        FormatEx(part, sizeof(part), "%s%d from your Birthday Boost", breakdown[0] != '\0' ? ", " : "", birthdayBonus);
        StrCat(breakdown, sizeof(breakdown), part);
    }
    if (dutyBonus > 0)
    {
        FormatEx(part, sizeof(part), "%s%d from daily duty", breakdown[0] != '\0' ? ", " : "", dutyBonus);
        StrCat(breakdown, sizeof(breakdown), part);
    }
    int honorBonus = TakeRenownHonorNotice(client);
    if (honorBonus > 0)
    {
        FormatEx(part, sizeof(part), "%s%d from your honours", breakdown[0] != '\0' ? ", " : "", honorBonus);
        StrCat(breakdown, sizeof(breakdown), part);
    }
    if (playXp > 0)
    {
        FormatEx(part, sizeof(part), "%s%d from kills and playtime", breakdown[0] != '\0' ? ", " : "", playXp);
        StrCat(breakdown, sizeof(breakdown), part);
    }
    // In an Expedition the hint also says what the merc is carrying.
    char haul[96];
    if (FormatRenownHaulLine(client, haul, sizeof(haul)))
    {
        if (breakdown[0] != '\0')
        {
            StrCat(breakdown, sizeof(breakdown), "\n");
        }
        StrCat(breakdown, sizeof(breakdown), haul);
    }
    // And how long the mercs still have for a Halloween boss.
    char boss[96];
    if (FormatRenownBossLine(boss, sizeof(boss)))
    {
        if (breakdown[0] != '\0')
        {
            StrCat(breakdown, sizeof(breakdown), "\n");
        }
        StrCat(breakdown, sizeof(breakdown), boss);
    }
    if (breakdown[0] != '\0')
    {
        PrintHintText(client, "+%d XP\n%s", earned, breakdown);
    }
    else
    {
        PrintHintText(client, "+%d XP", earned);
    }
}

// A teammate's pickup: 10% of its credits, times the playlist's XP. Most
// packs are under 10 credits, so the part of an XP that is over waits for the
// next one. Real XP like any other, so it fills the career, the season and the
// season pass. The two support counters only keep the record of how much of it
// came from teammates.
void AddTeamSupportXp(int client, int credits)
{
    if (!IsRenownPlayer(client) || credits <= 0 || IsRenownProgressPaused(client))
    {
        return;
    }
    int parts = g_RenownSupportParts[client] + credits * RoundToNearest(g_RenownPlaylistXpMultiplier * 1000.0);
    g_RenownSupportParts[client] = parts % 10000;
    int xp = parts / 10000;
    if (xp <= 0)
    {
        return;
    }
    AddCookieInt(client, g_CookieTeamSupportXp, xp);
    AddCookieInt(client, g_CookieTeamSupportSeasonXp, xp);
    GrantRenownXp(client, xp);
}

void EnsureWeeklyBoostPeriod(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    // The same Tuesday-to-Monday week as weekly contracts (contracts_progress.inc).
    int period = GetRenownWeekNumber(GetTime());
    if (g_WeeklyBoostPeriod[client] != period)
    {
        g_WeeklyBoostPeriod[client] = period;
        g_WeeklyBoostConsumed[client] = 0;
        char value[32];
        IntToString(period, value, sizeof(value));
        SetClientCookie(client, g_CookieWeeklyBoostPeriod, value);
        SetClientCookie(client, g_CookieWeeklyBoostConsumed, "0");
        SetClientCookie(client, g_CookieWeeklyDailyStreak, "0");
        SetClientCookie(client, g_CookieWeeklyBoostUnlocked, "0");
    }
}

void OnDailyContractCompleted(int client)
{
    if (!IsRenownPlayer(client) || IsRenownProgressPaused(client))
    {
        return;
    }
    EnsureWeeklyBoostPeriod(client);
    int streak = GetCookieInt(client, g_CookieWeeklyDailyStreak);
    if (streak < RENOWN_WEEKLY_STREAK_GOAL)
    {
        streak++;
        SetCookieInt(client, g_CookieWeeklyDailyStreak, streak);
    }
    if (streak >= RENOWN_WEEKLY_STREAK_GOAL && GetCookieInt(client, g_CookieWeeklyBoostUnlocked) != 1)
    {
        SetCookieInt(client, g_CookieWeeklyBoostUnlocked, 1);
        RenownChat(client, "{xp}2x XP bank{reset} open for your next %d XP", RENOWN_WEEKLY_BOOST_CAP);
        // This is one player's streak, so it is told to that player only. The
        // old shared announcement told the whole server their bank was open.
        PrintHintText(client, "Weekly streak complete\n2x XP bank unlocked");
    }
}

// The whole seconds of a run since they were last taken. Nothing counts between
// two runs, and game time starts again with every map: a time from the last map
// is ahead of this one's, and would stop the count for as long as that map ran.
int TakeRenownPlayedSeconds(float now, bool running)
{
    if (!running)
    {
        g_LastTimeSample = 0.0;
        return 0;
    }
    if (g_LastTimeSample <= 0.0 || now < g_LastTimeSample)
    {
        g_LastTimeSample = now;
        return 0;
    }
    int seconds = RoundToFloor(now - g_LastTimeSample);
    g_LastTimeSample += float(seconds);
    return seconds;
}

void TickRenownTimePlayed()
{
    int seconds = TakeRenownPlayedSeconds(GetGameTime(), g_RunActive);
    if (seconds < 1)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client])
        {
            AddStat(client, Stat_TimePlayedSeconds, seconds);
            // And to the class the merc is playing (levels.inc).
            AddRenownClassSeconds(client, seconds);
            // Time XP, less for a merc who is AFK (play_xp.inc).
            TickRenownPlayXp(client, seconds);
            int mercWave = GetRenownMercWave(client);
            if (mercWave > g_Stats[client][Stat_BestWave])
            {
                g_Stats[client][Stat_BestWave] = mercWave;
            }
        }
    }
}

// The levels a merc sees and levels up by: XP from every Renown server
// (xp_share.inc). The sync payload has its own, GetRenownOwnXpFigures.
int GetCareerLevel(int client)
{
    return GetCasualLevelForXp(GetRenownCareerXp(client));
}

int GetSeasonLevel(int client)
{
    return GetRenownSeasonLevelForXp(GetRenownSeasonXp(client));
}

int GetCasualXpStepForLevel(int level)
{
    if (level <= 26) return 750;
    if (level <= 51) return 1250;
    if (level <= 76) return 2000;
    if (level <= 101) return 3000;
    if (level <= 126) return 4500;
    return 7000;
}

int GetCasualXpRequiredForLevel(int level)
{
    if (level < 1) return 0;
    if (level > 150) level = 150;
    int total = 0;
    for (int current = 2; current <= level; current++)
    {
        total += GetCasualXpStepForLevel(current);
    }
    return total;
}

int GetCasualLevelForXp(int xp)
{
    if (xp < 0) xp = 0;
    // XP inside the tier. Past the eighth and last one it stays full, as in
    // game-data getCasualProgression: the API refuses a sync that differs.
    int perTier = GetCasualXpRequiredForLevel(150);
    int tierXp = xp - (GetCasualTierForXp(xp) - 1) * perTier;
    if (tierXp > perTier) tierXp = perTier;
    // One running sum: a new sum for every level was 11,000 steps, and a cash
    // pack asks several times for each merc (9 ms a pack with 32 mercs, #1182).
    int level = 1;
    int needed = 0;
    for (int current = 2; current <= 150; current++)
    {
        needed += GetCasualXpStepForLevel(current);
        if (tierXp < needed) break;
        level = current;
    }
    return level;
}

int GetCasualTierForXp(int xp)
{
    if (xp <= 0) return 1;
    int tier = ((xp - 1) / GetCasualXpRequiredForLevel(150)) + 1;
    return tier > 8 ? 8 : tier;
}

int GetCasualRankForXp(int xp)
{
    return ((GetCasualTierForXp(xp) - 1) * 150) + GetCasualLevelForXp(xp);
}

void GetCasualGradeForLevel(int level, char[] buffer, int maxlen)
{
    if (level <= 25) strcopy(buffer, maxlen, "Civilian");
    else if (level <= 50) strcopy(buffer, maxlen, "Freelance");
    else if (level <= 75) strcopy(buffer, maxlen, "Mercenary");
    else if (level <= 100) strcopy(buffer, maxlen, "Commando");
    else if (level <= 125) strcopy(buffer, maxlen, "Assassin");
    else strcopy(buffer, maxlen, "Elite");
}

int GetCareerRank(int client)
{
    return GetCasualRankForXp(GetRenownCareerXp(client));
}

#include "renown/xp_share.inc"
#include "renown/play_xp.inc"
