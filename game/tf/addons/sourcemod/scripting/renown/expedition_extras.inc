#if defined _RENOWN_EXPEDITION_EXTRAS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXPEDITION_EXTRAS_INCLUDED

// Extras on top of TF2's own MvM work in Expeditions only (Raid and Escort
// are Expeditions too): Halloween spells bought with Australium bars.
// Missions, Blitz and Elite Ops keep timed records, so a clear there must
// never depend on a fireball, and Attack on Teufort plays stock as well.
// This sets them for the mode once the cfg files have run and again whenever
// the mode changes, as a playlist answer can do mid-map.
//
// No mode has dropped weapons (#215). Renown ships no weapon-drop plugin, and
// the weapon TF2 itself drops when a player dies (AOT's normal maps) lasts 0
// seconds and goes the frame after it spawns. tf_dropped_weapon_lifetime is a
// cheat cvar, so no cfg file can set it; the plugin does, with every mode.

bool AreRenownExtrasAllowedIn(RenownMode mode)
{
    return mode == Mode_Expedition;
}

bool AreRenownExtrasAllowed()
{
    return AreRenownExtrasAllowedIn(g_Mode);
}

void SetRenownExtraSwitch(const char[] name, bool on)
{
    ConVar convar = FindConVar(name);
    if (convar != null && convar.BoolValue != on)
    {
        convar.SetInt(on ? 1 : 0);
    }
}

void ApplyRenownExtras()
{
    // Every mode change: the browser's tags, Game column and name follow
    // at once (server_browser.inc).
    ApplyRenownServerBrowser();
    StopRenownDroppedWeapons();
    bool on = AreRenownExtrasAllowed();
    SetRenownExtraSwitch("tf_spells_enabled", on);
    if (!on)
    {
        StopRenownSpells();
        return;
    }
    // TF2 hands out the spell books as tf_spells_enabled turns on.
    CreateTimer(0.5, Timer_RefreshAllRenownSpellBooks, _, TIMER_FLAG_NO_MAPCHANGE);
}

void StopRenownDroppedWeapons()
{
    ConVar lifetime = FindConVar("tf_dropped_weapon_lifetime");
    if (lifetime != null && lifetime.FloatValue != 0.0)
    {
        lifetime.SetFloat(0.0);
    }
}

void HandleRenownDroppedWeaponCreated(int entity, const char[] classname)
{
    if (StrEqual(classname, "tf_dropped_weapon"))
    {
        RequestFrame(Frame_RemoveRenownDroppedWeapon, EntIndexToEntRef(entity));
    }
}

public void Frame_RemoveRenownDroppedWeapon(int ref)
{
    int entity = EntRefToEntIndex(ref);
    if (entity != INVALID_ENT_REFERENCE)
    {
        RemoveEntity(entity);
    }
}

public Action Timer_RefreshAllRenownSpellBooks(Handle timer)
{
    RefreshAllRenownSpellBooks();
    return Plugin_Stop;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_ExpeditionExtras()
{
    AssertTrue("extras work in Expeditions", AreRenownExtrasAllowedIn(Mode_Expedition));
    AssertFalse("no extras in Missions, Blitz or Elite Ops", AreRenownExtrasAllowedIn(Mode_Rift));
    AssertFalse("no extras in Attack on Teufort", AreRenownExtrasAllowedIn(Mode_Aot));
    StopRenownDroppedWeapons();
    ConVar lifetime = FindConVar("tf_dropped_weapon_lifetime");
    AssertTrue("TF2 has the dropped weapon lifetime", lifetime != null);
    AssertTrue("dropped weapons last 0 seconds", lifetime != null && lifetime.FloatValue == 0.0);
    AssertFalse("no weapon-drop command", CommandExists("sm_dropweapon"));
    AssertFalse("no weapon pickup command", CommandExists("sm_pickupweapon"));
}
#endif
