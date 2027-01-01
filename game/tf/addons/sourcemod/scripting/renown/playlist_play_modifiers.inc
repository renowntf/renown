#if defined _RENOWN_PLAYLIST_PLAY_MODIFIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_PLAY_MODIFIERS_INCLUDED

// Randomizer (#195), Grappling Hooks, Mannpower and Odd Jobs (#196): their
// settings, one shared tick, and the one place that puts them on and off.
// playlist_squad_modifiers.inc calls in here from its own on, off, spawn and
// disconnect, so these four follow the same rules as the others.
// Included from playlist.inc.

#include "renown/playlist_randomizer.inc"
#include "renown/playlist_grapple.inc"
#include "renown/playlist_powerups.inc"
#include "renown/playlist_odd_jobs.inc"

#define RENOWN_PLAY_TICK 0.25

Handle g_RenownPlayTimer;

void CreateRenownPlayModifierConVars()
{
    CreateRenownRandomizerConVars();
    CreateRenownGrappleConVars();
    CreateRenownPowerupConVars();
    CreateRenownOddJobConVars();
}

void InitRenownPlayModifiers()
{
    HookEventEx("post_inventory_application", Event_RenownPlayInventory, EventHookMode_Post);
}

bool IsRenownPlayTickWanted()
{
    return RenownModifierActive(Modifier_GrapplingHooks) || RenownModifierActive(Modifier_Mannpower) || RenownModifierActive(Modifier_OddJobs);
}

// These wait for a moment after each spawn.
bool IsRenownPlayModifierOn()
{
    return IsRenownPlayTickWanted() || RenownModifierActive(Modifier_Randomizer);
}

// From ApplyRenownSquadModifiers, with the new set in g_RenownModifierBits. It
// can run twice for one set.
void ApplyRenownPlayModifiers()
{
    if (!RenownModifierActive(Modifier_Randomizer))
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            ClearRenownRandomizer(client);
        }
    }
    if (RenownModifierActive(Modifier_GrapplingHooks))
    {
        ApplyRenownGrapple();
    }
    else
    {
        ClearRenownGrapple(true);
    }
    if (RenownModifierActive(Modifier_Mannpower))
    {
        ApplyRenownPowerups();
    }
    else
    {
        ClearRenownPowerups();
    }
    if (RenownModifierActive(Modifier_OddJobs))
    {
        ApplyRenownOddJobs();
    }
    else
    {
        ClearRenownOddJobs();
    }
    if (IsRenownPlayTickWanted() && g_RenownPlayTimer == null)
    {
        g_RenownPlayTimer = CreateTimer(RENOWN_PLAY_TICK, Timer_RenownPlayTick, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownPlayTick(Handle timer)
{
    if (!IsRenownPlayTickWanted())
    {
        g_RenownPlayTimer = null;
        return Plugin_Stop;
    }
    if (RenownModifierActive(Modifier_GrapplingHooks))
    {
        TickRenownGrapple();
    }
    if (RenownModifierActive(Modifier_Mannpower))
    {
        TickRenownPowerups();
    }
    if (RenownModifierActive(Modifier_OddJobs))
    {
        TickRenownOddJobs();
    }
    return Plugin_Continue;
}

// The map starts or ends: only the server's own setting is put back.
void ForgetRenownPlayModifiers()
{
    // SourceMod closes TIMER_FLAG_NO_MAPCHANGE timers on map change.
    g_RenownPlayTimer = null;
    ClearRenownGrapple(false);
    ForgetRenownPowerups();
    ForgetRenownOddJobs();
    ForgetRenownLeftExtraCash();
}

void ForgetRenownPlayClient(int client)
{
    ForgetRenownRandomizerClient(client);
    ForgetRenownExtraCash(client);
    ForgetRenownGrappleClient(client);
    ForgetRenownPowerupClient(client);
    ForgetRenownOddJobClient(client);
}

// ---- A merc's spawn ------------------------------------------------------------------

// The spawn event. The weapons follow in ApplyRenownPlayModifiersToMerc.
void OnRenownPlayMercSpawn(int client)
{
    ForgetRenownGrappleLife(client);
}

// TF2 handed out the merc's own loadout: at a spawn, and at a resupply locker.
public void Event_RenownPlayInventory(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (!IsRenownRobotMerc(client))
    {
        return;
    }
    RestoreRenownX10Loadout(client);
    RestoreRenownFastHands(client);
    if (!IsRenownPlayModifierOn())
    {
        return;
    }
    g_RandomizerHeld[client] = false;
    QueueRenownMercModifiers(client);
}

// A moment after both. True when Randomizer spawned the merc again: this runs
// once more for that spawn.
bool ApplyRenownPlayModifiersToMerc(int client)
{
    if (ApplyRenownRandomizer(client))
    {
        return true;
    }
    if (RenownModifierActive(Modifier_GrapplingHooks))
    {
        GiveRenownGrapple(client);
    }
    if (RenownModifierActive(Modifier_OddJobs))
    {
        GiveRenownOddJobs(client);
    }
    return false;
}

// ---- Waves (mvm_stats.inc) -------------------------------------------------------------

void OnRenownPlayWaveCleared()
{
    OnRenownRandomizerWaveCleared();
    OnRenownExtraCashWaveCleared();
    OnRenownOddJobsWaveCleared();
}

// Map start (drops.inc).
void PrecacheRenownPlayModifiers()
{
    PrecacheRenownPowerups();
    PrecacheScriptSound(RENOWN_RANDOMIZER_LOCKER_SOUND);
}
