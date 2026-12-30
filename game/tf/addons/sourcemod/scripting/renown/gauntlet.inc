#if defined _RENOWN_GAUNTLET_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_INCLUDED

// Gauntlet: the roguelike playlist. One run, three Spare Parts, perks picked
// after every wave. It plays on the Expedition engine (endless waves,
// robots anywhere, charged and Chaos robots, robots roaming the map, regen out
// of combat) as playlist mode "expedition" with objective "gauntlet", and
// differs from an Expedition in this:
//
//   - It is a squad's run: the mercs on RED when its first wave starts begin
//     it, and anyone who joins later joins the squad while it has room (at
//     most six); the mercs ready wave 1 with F4, there is no auto ready. A
//     merc who leaves forfeits their run, with their XP so far paid.
//   - No extraction Teleporter, no haul, no Courier escort.
//   - Charged robots come more often with every cleared wave, and TF2's own
//     endless upgrades make each wave's robots stronger.
//   - No respawns during a wave: only a grave revive brings a merc back. The
//     hold is released when the wave is cleared, so everyone starts the next
//     one (the No Respawns hold, playlist_no_respawn.inc).
//   - Spare Parts: when every merc of the run is down the squad loses one and
//     the wave starts again with everyone back. A wipe with none left starts
//     the wave again too: a lost wave never ends the run (#239,
//     run_outcome.inc, events.inc). Only the whole squad leaving ends it.
//   - Every renown_gauntlet_boss_every-th wave a Halloween boss joins
//     (bosses*.inc); clearing that wave puts an Unusual in the next offer.
//   - After every cleared wave each merc of the run picks one of three
//     perks for this run only, in the MOTD window or a menu, while the next
//     wave waits (gauntlet_picks.inc).
//
//   gauntlet_mission.inc   a generated mission, a new one each run
//   gauntlet_mission_pop.inc  its name, seed and file
//   gauntlet_rules.inc     the pure rules (stars, boss waves, XP)
//   gauntlet_catalog.inc   the perks, mirrored from game-data
//   gauntlet_roll.inc      the seeded offer roll, mirrored from game-data
//   gauntlet_squad.inc     who is in the run, late joiners, leavers
//   gauntlet_late.inc      a late merc's catch-up perks
//   gauntlet_picks.inc     a round of picks and the wave held for it
//   gauntlet_menu.inc      the menu and !perk, the MOTD window's fallback
//   gauntlet_api.inc       the MOTD pick page through the Renown API
//   gauntlet_effects.inc   what a perk does: attributes, health, speed
//   gauntlet_combat.inc    damage, kills, Second Wind, Phoenix
//   gauntlet_rewards.inc   XP at the end, stats, contracts, stars
//   gauntlet_wave_end.inc  a wave that stands still is helped to its end
//   gauntlet_hud.inc       "Gauntlet · Wave 7 · Spare Parts 2"

// Perks offered to each merc after a cleared wave.
#define RENOWN_GAUNTLET_OFFERS 3

ConVar g_CvarGauntletSpareParts;
ConVar g_CvarGauntletPickSeconds;
ConVar g_CvarGauntletBossEvery;
ConVar g_CvarGauntletWaveXp;
ConVar g_CvarGauntletBossXp;

// The squad is locked when the run's first wave starts.
bool g_GauntletLocked;
// Waves the squad cleared this run.
int g_GauntletDepth;
int g_GauntletSpareParts;
// A wave of this run is being played: from its start to its clear or wipe.
bool g_GauntletWaveLive;
// The whole squad left: the run is over, as lost.
bool g_GauntletLost;
// A boss wave was cleared: the next offer has at least one Unusual.
bool g_GauntletUnusualNext;
// The wave just cleared is being credited (SettleRenownGauntletWave).
bool g_GauntletSettling;

void CreateRenownGauntletConVars()
{
    g_CvarGauntletSpareParts = CreateConVar("renown_gauntlet_spare_parts", "3", "Spare Parts a Gauntlet squad starts with; a wipe costs one, a wipe with none left starts the wave again all the same", FCVAR_NOTIFY, true, 0.0, true, 20.0);
    g_CvarGauntletPickSeconds = CreateConVar("renown_gauntlet_pick_seconds", "40", "Seconds each merc has to pick a Gauntlet perk after a cleared wave; then the first offer is taken", FCVAR_NOTIFY, true, 5.0, true, 120.0);
    g_CvarGauntletBossEvery = CreateConVar("renown_gauntlet_boss_every", "5", "Every this many Gauntlet waves a Halloween boss joins", FCVAR_NOTIFY, true, 1.0, true, 50.0);
    g_CvarGauntletWaveXp = CreateConVar("renown_gauntlet_wave_xp", "120", "XP for each Gauntlet wave a merc cleared, paid when their run ends", FCVAR_NOTIFY, true, 0.0, true, 5000.0);
    g_CvarGauntletBossXp = CreateConVar("renown_gauntlet_boss_xp", "400", "XP for each Gauntlet boss wave a merc cleared, paid when their run ends", FCVAR_NOTIFY, true, 0.0, true, 20000.0);
    CreateRenownGauntletMissionConVars();
    CreateRenownGauntletLateConVars();
    CreateRenownGauntletWaveEndConVars();
    // renown_objective can make a run a Gauntlet without a playlist.
    g_CvarObjective.AddChangeHook(OnRenownGauntletObjectiveChanged);
}

// The squad size and the server's name follow the objective.
public void OnRenownGauntletObjectiveChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    ApplyMvMPlayerLimits();
}

void InitRenownGauntlet()
{
    InitRenownGauntletSquad();
    InitRenownGauntletMenu();
    InitRenownGauntletEffects();
}

// True while this run is a Gauntlet: an Expedition with the gauntlet
// objective, from the playlist's answer or renown_objective.
bool IsRenownGauntletRun()
{
    return g_Mode == Mode_Expedition && GetRenownRunObjective() == RenownObjective_Gauntlet;
}

// The wave being played, or the next one: 1 + the waves cleared.
int GetRenownGauntletWave()
{
    return g_GauntletDepth + 1;
}

int GetRenownGauntletDepth()
{
    return g_GauntletDepth;
}

// The run's squad is locked: its first wave has started.
bool IsRenownGauntletSquadLocked()
{
    return g_GauntletLocked;
}

// The wave credit saves and reports every merc's run, before the squad's
// depth counts the wave (OnRenownGauntletWaveCleared). What the board gets
// has it already, or it would stay one wave behind (#695).
void SettleRenownGauntletWave(int wave)
{
    g_GauntletSettling = true;
    SettleRenownWaveCredit(wave);
    g_GauntletSettling = false;
}

int RenownGauntletReportDepth(int depth, bool settling, bool waveLive)
{
    return settling && waveLive ? depth + 1 : depth;
}

int GetRenownGauntletReportDepth()
{
    return RenownGauntletReportDepth(g_GauntletDepth, g_GauntletSettling, IsRenownGauntletWaveLive());
}

int GetRenownGauntletSpareParts()
{
    return g_GauntletSpareParts;
}

bool IsRenownGauntletWaveLive()
{
    return IsRenownGauntletRun() && g_GauntletLocked && g_GauntletWaveLive;
}

bool IsRenownGauntletBossWave(int wave)
{
    return RenownGauntletIsBossWave(wave, GetConVarInt(g_CvarGauntletBossEvery));
}

// The run ended because the whole squad left (gauntlet_squad.inc).
bool IsRenownGauntletRunLost()
{
    return g_GauntletLost && IsRenownGauntletRun();
}

void ResetRenownGauntletRun()
{
    ResetRenownGauntletPicksRun();
    g_GauntletLocked = false;
    g_GauntletDepth = 0;
    g_GauntletSpareParts = g_CvarGauntletSpareParts != null ? GetConVarInt(g_CvarGauntletSpareParts) : 3;
    g_GauntletWaveLive = false;
    g_GauntletLost = false;
    g_GauntletUnusualNext = false;
    ResetRenownGauntletMission();
    ResetRenownGauntletSquad();
    ResetRenownGauntletWaveEnd();
    for (int client = 1; client <= MaxClients; client++)
    {
        ResetRenownGauntletMerc(client);
    }
}

void RenownGauntletMapStart()
{
    ResetRenownGauntletPicksMap();
    PrecacheRenownGauntletCombat();
    ResetRenownGauntletRun();
    RenownGauntletMissionMapStart();
}

// A new run (StartRenownRun): a new squad forms at its first wave, every
// perk is gone and the Spare Parts are back.
void OnRenownGauntletRunStarted()
{
    ResetRenownGauntletRun();
}

// From BeginRenownWave, after the wave credit opened: the run's first wave
// locks the squad; every wave resets the once-per-wave perks.
void OnRenownGauntletWaveStarted()
{
    if (!IsRenownGauntletRun())
    {
        return;
    }
    if (!g_GauntletLocked && !LockRenownGauntletSquad())
    {
        return;
    }
    // A wave can start while picks are still open (an admin's jump): the
    // offers left are taken as they are.
    CloseRenownGauntletPicks(true);
    g_GauntletWaveLive = true;
    ResetRenownGauntletWavePerks();
    ResetRenownGauntletWaveEnd();
    RenownTrace("gauntlet_wave_start", "wave=%d tf_wave=%d parts=%d boss=%d squad=%d", GetRenownGauntletWave(), ReadRenownMvmCurrentWave(), g_GauntletSpareParts, IsRenownGauntletBossWave(GetRenownGauntletWave()), CountRenownGauntletSquad());
}

// From EventMvmWaveComplete, after the wave credit was settled: the squad is
// one wave deeper and picks perks while the next wave waits.
void OnRenownGauntletWaveCleared()
{
    if (!IsRenownGauntletWaveLive())
    {
        return;
    }
    g_GauntletWaveLive = false;
    int wave = GetRenownGauntletWave();
    bool boss = IsRenownGauntletBossWave(wave);
    g_GauntletDepth++;
    if (boss)
    {
        g_GauntletUnusualNext = true;
    }
    RenownTrace("gauntlet_wave_clear", "wave=%d depth=%d boss=%d parts=%d", wave, g_GauntletDepth, boss, g_GauntletSpareParts);
    if (IsRenownGauntletBossWave(wave + 1))
    {
        RenownChatAll("Wave {value}%d{reset} cleared, a {value}Halloween boss{reset} is next", wave);
    }
    else
    {
        RenownChatAll("Wave %d cleared, Spare Parts: {value}%d{reset}", wave, g_GauntletSpareParts);
    }
    if (OpenRenownGauntletPicks(wave, g_GauntletUnusualNext))
    {
        g_GauntletUnusualNext = false;
    }
}

// The wave was lost or the mission was reset (mvm_wave_failed): no wave is
// played until the next one starts, so a merc who dies in the setup comes back
// and no Spare Part is spent there (#949).
void OnRenownGauntletWaveLost()
{
    g_GauntletWaveLive = false;
}

// Every merc of the run is down (playlist_no_respawn.inc): the wave starts
// again with everyone back, and a Spare Part is spent while there is one. A
// wipe never ends the run (#239).
void OnRenownGauntletWipe()
{
    g_GauntletWaveLive = false;
    int wave = GetRenownGauntletWave();
    int left = RenownGauntletPartsAfterWipe(g_GauntletSpareParts);
    bool spent = left < g_GauntletSpareParts;
    g_GauntletSpareParts = left;
    RenownTrace("gauntlet_wipe", "wave=%d parts_left=%d spent=%d", wave, left, spent);
    char announcement[128];
    if (spent)
    {
        RenownChatAll("{error}Squad down{reset}, wave %d restarts, Spare Parts left: {value}%d{reset}", wave, left);
        FormatEx(announcement, sizeof(announcement), "SQUAD DOWN\nOne Spare Part spent\n%d left · Wave %d again", left, wave);
    }
    else
    {
        RenownChatAll("{error}Squad down{reset}, wave %d restarts, no Spare Parts left", wave);
        FormatEx(announcement, sizeof(announcement), "SQUAD DOWN\nNo Spare Parts left\nWave %d again", wave);
    }
    ShowRenownAnnouncement(announcement);
    EndRenownRunAsLoss(spent ? "the Gauntlet squad wiped and spent a Spare Part" : "the Gauntlet squad wiped with no Spare Part left");
}

// The run was closed as lost (the whole squad left). The
// playlist moves on; without one, or with no next map, a new run starts here.
void OnRenownGauntletRunLost()
{
    OnRenownPlaylistRunEnded();
    if (g_PlaylistRotationStage != Rotation_Idle)
    {
        return;
    }
    RenownTrace("gauntlet_new_run", "map=%s", g_CurrentMap);
    StartRenownRun();
}

// The squad gained a Spare Part (the spare_part perk).
void AddRenownGauntletSparePart(int client)
{
    g_GauntletSpareParts++;
    RenownTrace("gauntlet_spare_part", "client=%d parts=%d", client, g_GauntletSpareParts);
    RenownChatAll("{value}%N{reset} found a Spare Part, now {value}%d{reset}", client, g_GauntletSpareParts);
}

// The rules tick (modes_expedition.inc), four times a second.
void TickRenownGauntlet()
{
    if (!IsRenownGauntletRun())
    {
        return;
    }
    TickRenownGauntletMission();
    TickRenownGauntletSquad();
    TickRenownGauntletLate();
    TickRenownGauntletPicks();
    TickRenownGauntletWaveEnd();
}

#include "renown/gauntlet_rules.inc"
#include "renown/gauntlet_catalog.inc"
#include "renown/gauntlet_roll.inc"
#include "renown/gauntlet_squad.inc"
#include "renown/gauntlet_mission_pop.inc"
#include "renown/gauntlet_mission.inc"
// Mission workshop missions a party starts from their page (#360).
#include "renown/player_mission_pop.inc"
#include "renown/player_mission.inc"
#include "renown/player_mission_load.inc"
#include "renown/gauntlet_picks.inc"
#include "renown/gauntlet_menu.inc"
#include "renown/gauntlet_api.inc"
#include "renown/gauntlet_effects.inc"
#include "renown/gauntlet_late.inc"
#include "renown/gauntlet_combat.inc"
#include "renown/gauntlet_rewards.inc"
#include "renown/gauntlet_wave_end.inc"
#include "renown/gauntlet_hud.inc"
