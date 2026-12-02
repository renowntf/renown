#if defined _RENOWN_PROGRESSION_INCLUDED
    #endinput
#endif
#define _RENOWN_PROGRESSION_INCLUDED

void AddStat(int client, RenownStat stat, int amount)
{
    if (!IsRenownPlayer(client) || stat < Stat_Kills || stat >= Stat_Count || amount <= 0)
    {
        return;
    }
    g_Stats[client][stat] = SaturatingAdd(g_Stats[client][stat], amount);
}

void AddPlayerXp(int client, int credits)
{
    if (!IsRenownPlayer(client) || credits <= 0)
    {
        return;
    }
    EnsureWeeklyBoostPeriod(client);
    int careerRankBefore = GetCareerRank(client);
    int seasonLevelBefore = GetSeasonLevel(client);
    int remaining = GetCookieInt(client, g_CookieWeeklyBoostUnlocked) == 1 ? RENOWN_WEEKLY_BOOST_CAP - g_WeeklyBoostConsumed[client] : 0;
    if (remaining < 0)
    {
        remaining = 0;
    }
    int boosted = credits < remaining ? credits : remaining;
    g_WeeklyBoostConsumed[client] = SaturatingAdd(g_WeeklyBoostConsumed[client], boosted);
    int eventBonus = 0;
    if (g_RandomEventMultiplier > 1 && GetGameTime() < g_RandomEventEndsAt)
    {
        eventBonus = SaturatingAdd(0, credits * (g_RandomEventMultiplier - 1));
    }
    int earned = SaturatingAdd(SaturatingAdd(credits, boosted), eventBonus);
    AddCookieInt(client, g_CookieCareerXp, earned);
    int seasonXpCap = GetCasualXpRequiredForLevel(100);
    int seasonXp = GetCookieInt(client, g_CookieSeasonXp);
    int nextSeasonXp = SaturatingAdd(seasonXp, earned);
    if (nextSeasonXp > seasonXpCap)
    {
        nextSeasonXp = seasonXpCap;
    }
    SetCookieInt(client, g_CookieSeasonXp, nextSeasonXp);
    int careerLevelsGained = GetCareerRank(client) - careerRankBefore;
    int seasonLevelsGained = GetSeasonLevel(client) - seasonLevelBefore;
    int shardReward = SaturatingAdd(careerLevelsGained * 5, seasonLevelsGained * 10);
    if (shardReward > 0)
    {
        GrantSpellShards(client, shardReward, "level-up reward", false);
        AnnounceRenownLevelUp(client, careerLevelsGained > 0, seasonLevelsGained > 0, shardReward);
    }
    QueueRenownXpNotice(client, earned, boosted, eventBonus);
}

// One line and one sound per level-up. The shards were already granted by
// AddPlayerXp; this only tells the player.
void AnnounceRenownLevelUp(int client, bool career, bool season, int shards)
{
    if (career && season)
    {
        RenownChat(client, "Career level {value}%d{reset}, season level {value}%d{reset}. {value}+%d Spell Shards{reset}, %d total.", GetCareerLevel(client), GetSeasonLevel(client), shards, GetRenownSpellShards(client));
    }
    else if (career)
    {
        RenownChat(client, "Career level {value}%d{reset}. {value}+%d Spell Shards{reset}, %d total.", GetCareerLevel(client), shards, GetRenownSpellShards(client));
    }
    else
    {
        RenownChat(client, "Season level {value}%d{reset}. {value}+%d Spell Shards{reset}, %d total.", GetSeasonLevel(client), shards, GetRenownSpellShards(client));
    }
    RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
}

// Credit XP arrives in bursts (every pack is its own event), so the hint is
// batched: the first pickup shows at once, the rest of the burst is added up
// and shown at most once every RENOWN_XP_NOTICE_INTERVAL seconds.
#define RENOWN_XP_NOTICE_INTERVAL 3.0

int g_RenownXpNoticeEarned[MAXPLAYERS + 1];
int g_RenownXpNoticeBoosted[MAXPLAYERS + 1];
int g_RenownXpNoticeEvent[MAXPLAYERS + 1];
int g_RenownXpNoticeUserId[MAXPLAYERS + 1];
float g_RenownXpNoticeShownAt[MAXPLAYERS + 1];

void ResetRenownXpNotice(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownXpNoticeEarned[client] = 0;
    g_RenownXpNoticeBoosted[client] = 0;
    g_RenownXpNoticeEvent[client] = 0;
    g_RenownXpNoticeUserId[client] = 0;
    g_RenownXpNoticeShownAt[client] = 0.0;
}

void QueueRenownXpNotice(int client, int earned, int boosted, int eventBonus)
{
    if (!IsRenownPlayer(client) || earned <= 0)
    {
        return;
    }
    g_RenownXpNoticeEarned[client] = SaturatingAdd(g_RenownXpNoticeEarned[client], earned);
    g_RenownXpNoticeBoosted[client] = SaturatingAdd(g_RenownXpNoticeBoosted[client], boosted);
    g_RenownXpNoticeEvent[client] = SaturatingAdd(g_RenownXpNoticeEvent[client], eventBonus);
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
    g_RenownXpNoticeEarned[client] = 0;
    g_RenownXpNoticeBoosted[client] = 0;
    g_RenownXpNoticeEvent[client] = 0;
    if (!IsRenownPlayer(client) || earned <= 0)
    {
        return;
    }
    g_RenownXpNoticeShownAt[client] = GetGameTime();
    if (boosted > 0 && eventBonus > 0)
    {
        PrintHintText(client, "+%d XP from credits\n%d from the 2x bank, %d from Credit Surge", earned, boosted, eventBonus);
    }
    else if (boosted > 0)
    {
        PrintHintText(client, "+%d XP from credits\n%d from the 2x bank", earned, boosted);
    }
    else if (eventBonus > 0)
    {
        PrintHintText(client, "+%d XP from credits\n%d from Credit Surge", earned, eventBonus);
    }
    else
    {
        PrintHintText(client, "+%d XP from credits", earned);
    }
}

void AddTeamSupportXp(int client, int credits)
{
    if (!IsRenownPlayer(client) || credits <= 0)
    {
        return;
    }
    AddCookieInt(client, g_CookieTeamSupportXp, credits);
    AddCookieInt(client, g_CookieTeamSupportSeasonXp, credits);
}

void EnsureWeeklyBoostPeriod(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int period = GetTime() / 604800;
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
    if (!IsRenownPlayer(client))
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
        RenownChat(client, "Three dailies done this week. The {value}2x XP bank{reset} is open for the next %d credit XP.", RENOWN_WEEKLY_BOOST_CAP);
        // This is one player's streak, so it is told to that player only. The
        // old shared announcement told the whole server their bank was open.
        PrintHintText(client, "Weekly streak complete\n2x XP bank unlocked");
    }
}

void TickRenownTimePlayed()
{
    if (!g_RunActive)
    {
        return;
    }
    float now = GetGameTime();
    if (g_LastTimeSample <= 0.0)
    {
        g_LastTimeSample = now;
        return;
    }
    if (now - g_LastTimeSample < 1.0)
    {
        return;
    }
    int seconds = RoundToFloor(now - g_LastTimeSample);
    if (seconds < 1)
    {
        return;
    }
    g_LastTimeSample += float(seconds);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && g_StateLoaded[client])
        {
            AddStat(client, Stat_TimePlayedSeconds, seconds);
            if (g_Wave > g_Stats[client][Stat_BestWave])
            {
                g_Stats[client][Stat_BestWave] = g_Wave;
            }
        }
    }
}

int GetCareerLevel(int client)
{
    int xp = GetCookieInt(client, g_CookieCareerXp);
    return GetCasualLevelForXp(xp);
}

int GetSeasonLevel(int client)
{
    int xp = GetCookieInt(client, g_CookieSeasonXp);
    int level = GetCasualLevelForXp(xp);
    return level > 100 ? 100 : level;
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
    int tierXp = xp % GetCasualXpRequiredForLevel(150);
    if (tierXp == 0 && xp > 0) tierXp = GetCasualXpRequiredForLevel(150);
    int level = 1;
    for (int current = 2; current <= 150; current++)
    {
        if (tierXp >= GetCasualXpRequiredForLevel(current)) level = current;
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

int GetCareerTier(int client)
{
    return GetCasualTierForXp(GetCookieInt(client, g_CookieCareerXp));
}

int GetCareerRank(int client)
{
    return GetCasualRankForXp(GetCookieInt(client, g_CookieCareerXp));
}

int GetSeasonTier(int client)
{
    return GetCasualTierForXp(GetCookieInt(client, g_CookieSeasonXp));
}
