#if defined _RENOWN_GAUNTLET_REWARDS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_REWARDS_INCLUDED

// Gauntlet: what a run pays. A Gauntlet is never won; a merc's run ends when
// the run is closed, when they leave, or when the map ends. At
// that moment they are paid renown_gauntlet_wave_xp for every wave they
// cleared in the run and renown_gauntlet_boss_xp for every boss wave among
// them, with the playlist multiplier, as final XP (GrantRenownXp). One who
// comes back to the same run goes on from there and is paid only for what is
// new (gauntlet_return.inc).
//
// Each merc's run is their Expedition session (exp_session.inc), with the
// squad's run id, so the squad shares one match and one row each on the
// boards (playlistId "gauntlet" from the sync, depth = waves cleared) and
// stars by depth: one per five waves, at most five.
//
//   stats      gauntletRuns, gauntletBestDepth (a high mark), perksPicked
//   contracts  renown_gauntlet_wave  per wave a merc cleared; filters
//                                    "wave" (their depth, exp_session.inc)
//                                    and "boss" (1 on a boss wave, else 0)
//              renown_perk_picked    per perk taken; filters "perk" (its
//                                    id) and "quality" (unique, strange,
//                                    unusual)
// Included from gauntlet.inc.

int g_GauntletMercBossWaves[MAXPLAYERS + 1];

#include "renown/gauntlet_return.inc"

void ResetRenownGauntletRewards(int client)
{
    g_GauntletMercBossWaves[client] = 0;
}

// The merc cleared the wave in play (OnRenownSessionWaveSurvived), after
// their session counted it.
void OnRenownGauntletMercWaveCleared(int client)
{
    if (!IsRenownGauntletWaveLive() || !IsRenownGauntletSquad(client))
    {
        return;
    }
    int wave = GetRenownGauntletWave();
    bool boss = IsRenownGauntletBossWave(wave);
    if (boss)
    {
        g_GauntletMercBossWaves[client]++;
    }
    char filters[32];
    FormatEx(filters, sizeof(filters), "boss=%d", boss ? 1 : 0);
    AdvanceRenownPluginEventContracts(client, "renown_gauntlet_wave", 1, filters);
    RenownTrace("gauntlet_merc_wave", "client=%d wave=%d boss=%d depth=%d", client, wave, boss, GetRenownSessionWaves(client));
}

// The merc took a perk (gauntlet_picks.inc).
void OnRenownGauntletPerkPicked(int client, RenownPerk perk, int level)
{
    AddStat(client, Stat_PerksPicked, 1);
    char filters[96];
    FormatEx(filters, sizeof(filters), "perk=%s;quality=%s;level=%d", g_RenownPerkIds[perk], g_RenownPerkQualityIds[g_RenownPerkQuality[perk]], level);
    AdvanceRenownPluginEventContracts(client, "renown_perk_picked", 1, filters);
}

// The merc's run ends (EndRenownSession, before its last save and sync):
// their XP for the run, and the run on their record. After a return, the XP is
// for the waves since the last time and the run is not counted again.
void SettleRenownGauntletMerc(int client, const char[] why)
{
    if (!IsRenownGauntletRun() || !g_GauntletLocked)
    {
        return;
    }
    int waves = GetRenownSessionWaves(client);
    int bossWaves = g_GauntletMercBossWaves[client];
    int xp = ClaimRenownGauntletXp(client, waves, GetConVarInt(g_CvarGauntletWaveXp), GetConVarInt(g_CvarGauntletBossXp));
    GrantRenownXp(client, xp);
    if (ClaimRenownGauntletRunCount(client))
    {
        AddStat(client, Stat_GauntletRuns, 1);
    }
    if (waves > g_Stats[client][Stat_GauntletBestDepth])
    {
        g_Stats[client][Stat_GauntletBestDepth] = waves;
    }
    RenownTrace("gauntlet_paid", "client=%d waves=%d boss_waves=%d xp=%d why=%s stars=%d", client, waves, bossWaves, xp, why, RenownGauntletStars(waves));
    RenownChat(client, "Gauntlet: waves {value}%d{reset}, boss waves {value}%d{reset}, {xp}+%d XP{reset}", waves, bossWaves, xp);
}

// Stars for a session: Gauntlet depth, or the Expedition's own rule.
int RenownSessionStarsFor(int waves)
{
    return IsRenownGauntletRun() ? RenownGauntletStars(waves) : RenownExpeditionStars(waves);
}
