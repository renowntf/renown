#if defined _RENOWN_EXPEDITION_EXTRAS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXPEDITION_EXTRAS_INCLUDED

// Extras on top of TF2's own MvM work in Expeditions only (Raid and Escort
// are Expeditions too): Halloween spells bought with Spell Shards, the
// double-tap sprint (stamina.smx) and dropping or picking up any weapon
// (tf2dropweapon.smx). Missions, Blitz and Elite Ops keep timed records, so a
// clear there must never depend on a fireball, a sprint or a borrowed weapon,
// and Attack on Teufort plays stock as well.
//
// The other plugins keep their own on/off settings; this sets them for the
// mode once the cfg files have run (their own cfgs turn them on) and again
// whenever the mode changes, as a playlist answer can do mid-map.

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
    // The browser's tags and game name for the mode (server_identity.inc).
    RenownServerIdentity_Apply();
    bool on = AreRenownExtrasAllowed();
    SetRenownExtraSwitch("tf_spells_enabled", on);
    SetRenownExtraSwitch("sm_stamina_enabled", on);
    SetRenownExtraSwitch("sm_tf2dropweapon_enabled", on);
    if (!on)
    {
        StopRenownSpells();
        return;
    }
    // TF2 hands out the spell books as tf_spells_enabled turns on.
    CreateTimer(0.5, Timer_RefreshAllRenownSpellBooks, _, TIMER_FLAG_NO_MAPCHANGE);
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
}
#endif
