#if defined _RENOWN_PLAYLIST_MODIFIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_MODIFIERS_INCLUDED

// Playlists: setting modifiers, Big Squad, Low Gravity and x10.
// Included from playlist.inc.

#tryinclude <tf2utils>

// ---- Modifiers ---------------------------------------------------------------

void SetRenownModifiers(int bits, float xpMultiplier)
{
    g_RenownModifierBits = CleanRenownModifierBits(bits);
    g_RenownPlaylistXpMultiplier = xpMultiplier > 0.0 ? xpMultiplier : 1.0;
    RenownTrace("modifiers", "bits=%d xp=%.2f", g_RenownModifierBits, g_RenownPlaylistXpMultiplier);
    if (RenownModifierActive(Modifier_LowGravity))
    {
        ApplyRenownLowGravity();
    }
    else
    {
        RestoreRenownLowGravity();
    }
    if (RenownModifierActive(Modifier_Hardcore))
    {
        RemoveRenownReviveMarkersForHardcore();
    }
    else if (!RenownModifierActive(Modifier_NoRespawn))
    {
        // No Respawns keeps the respawn hold it shares with Hardcore.
        ReleaseRenownHardcoreLock(false);
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (RenownModifierActive(Modifier_X10))
        {
            ApplyRenownX10Loadout(client);
        }
        else
        {
            ClearRenownX10Loadout(client);
        }
    }
    ApplyRenownSquadModifiers();
}

void ClearRenownModifiers()
{
    SetRenownModifiers(0, 1.0);
}

// ---- Big Squad ----------------------------------------------------------------
//
// Ten mercs only ever come from the Big Squad modifier. A server takes TF2's
// stock 6 mercs on RED (fewer if its config asks for fewer), and a window
// with Big Squad takes 10. The queue holds the same line: a party of 7 to 10
// only goes to a Big Squad window.
// A plain Expedition is the one exception (#62, #1104): it is drop-in, so it
// takes every merc it has a place for, up to renown_expedition_max_mercs (32).

int RenownPlaylistSquadCap(int mercs, bool bigSquad)
{
    if (bigSquad)
    {
        return RENOWN_BIG_SQUAD;
    }
    return mercs > RENOWN_STOCK_SQUAD ? RENOWN_STOCK_SQUAD : mercs;
}

// Called by ApplyMvMPlayerLimits and ApplyRenownExpeditionLimits, which run
// again whenever a playlist answer sets the modifiers.
int LimitRenownPlaylistSquad(int mercs)
{
    return RenownPlaylistSquadCap(mercs, RenownModifierActive(Modifier_BigSquad));
}

// The Expeditions playlist, or an Expedition server with no playlist, and no
// objective. A Raid, an Escort and the others are missions for one squad, also
// when their map could not hold the objective.
bool IsRenownOpenExpedition(int playlist, RenownObjective objective)
{
    return objective == RenownObjective_None && (playlist < 0 || StrEqual(g_RenownPlaylistIds[playlist], "expeditions"));
}

int LimitRenownExpeditionSquad(int mercs)
{
    int playlist = g_PlaylistActive ? g_Playlist.playlist : GetConfiguredRenownPlaylist();
    return IsRenownOpenExpedition(playlist, GetRenownConfiguredObjective()) ? mercs : LimitRenownPlaylistSquad(mercs);
}

void ApplyRenownLowGravity()
{
    if (g_CvarGravity == null)
    {
        return;
    }
    if (!g_LowGravityApplied)
    {
        g_LowGravityOriginal = g_CvarGravity.FloatValue;
        if (g_LowGravityOriginal <= 0.0)
        {
            g_LowGravityOriginal = 800.0;
        }
        g_LowGravityApplied = true;
    }
    // Not announced through the cvar notice; the playlist line says it.
    g_CvarGravity.SetFloat(g_LowGravityOriginal * RENOWN_LOW_GRAVITY_SCALE, true, false);
}

void RestoreRenownLowGravity()
{
    if (!g_LowGravityApplied)
    {
        return;
    }
    g_LowGravityApplied = false;
    if (g_CvarGravity != null)
    {
        g_CvarGravity.SetFloat(g_LowGravityOriginal, true, false);
    }
}

// ---- x10 --------------------------------------------------------------------
//
// The community x10 servers in an MvM shape: every credit pays ten times the
// cash at the Upgrade Station, so mercs max out in a couple of waves, and
// every weapon holds ten times the clip and reserve ammo. Renown XP from
// credits is not multiplied: it reads the credit's own value.

// Called for every credit pack picked up. MvM shares a pickup with every
// defender, so each one gets the extra cash.
void ApplyRenownX10Cash(int currency)
{
    if (!RenownModifierActive(Modifier_X10) || currency <= 0)
    {
        return;
    }
    int extra = currency * (RENOWN_X10_SCALE - 1);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (HasRenownMvmCash(client))
        {
            AddRenownExtraCash(client, extra);
        }
    }
}

// A merc's weapons right after spawning, a moment later so they exist.
void QueueRenownX10Loadout(int client)
{
    if (RenownModifierActive(Modifier_X10))
    {
        CreateTimer(0.2, Timer_RenownX10Loadout, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownX10Loadout(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client >= 1 && RenownModifierActive(Modifier_X10))
    {
        g_RenownX10Applied[client] = false;
        ApplyRenownX10Loadout(client);
    }
    return Plugin_Stop;
}

void ApplyRenownX10Loadout(int client)
{
#if defined _tf2attributes_included
    if (g_RenownX10Applied[client] || !LibraryExists("tf2attributes") || !IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != RenownMercTeam() || !IsRenownPlayer(client))
    {
        return;
    }
    // TF2 keeps a merc's attributes and weapons over a respawn, so from the
    // second life on it filled these clips to ten times already.
    bool kept = TF2Attrib_GetByName(client, "clip size bonus") != Address_Null;
    // On the merc, so every weapon they carry inherits it.
    TF2Attrib_SetByName(client, "clip size bonus", float(RENOWN_X10_SCALE));
    TF2Attrib_SetByName(client, "maxammo primary increased", float(RENOWN_X10_SCALE));
    TF2Attrib_SetByName(client, "maxammo secondary increased", float(RENOWN_X10_SCALE));
    TF2Attrib_ClearCache(client);
    g_RenownX10Applied[client] = true;
    for (int slot = 0; slot < 2; slot++)
    {
        int weapon = GetPlayerWeaponSlot(client, slot);
        if (weapon == -1 || !IsValidEntity(weapon))
        {
            continue;
        }
        if (HasEntProp(weapon, Prop_Send, "m_iClip1"))
        {
            int clip = GetEntProp(weapon, Prop_Send, "m_iClip1");
            if (clip > 0)
            {
                SetEntProp(weapon, Prop_Send, "m_iClip1", GetRenownX10Clip(weapon, clip, kept));
            }
        }
        if (HasEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType"))
        {
            int ammoType = GetEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType");
            if (ammoType > 0)
            {
                GivePlayerAmmo(client, 9999, ammoType, true);
            }
        }
    }
#endif
}

// A full clip with x10 on the merc. Without TF2 Utils it is worked out from
// the clip TF2 gave.
int GetRenownX10Clip(int weapon, int clip, bool kept)
{
#if defined __nosoop_tf2_utils_included
    if (GetFeatureStatus(FeatureType_Native, "TF2Util_GetWeaponMaxClip") == FeatureStatus_Available)
    {
        int full = TF2Util_GetWeaponMaxClip(weapon);
        if (full > 0)
        {
            return full;
        }
    }
#endif
    return kept ? clip : clip * RENOWN_X10_SCALE;
}

// From a resupply locker. A merc who changed their loadout away from spawn
// gets it here, and TF2 then takes every attribute off them, x10's too.
void RestoreRenownX10Loadout(int client)
{
#if defined _tf2attributes_included
    if (g_RenownX10Applied[client] && LibraryExists("tf2attributes") && TF2Attrib_GetByName(client, "clip size bonus") == Address_Null)
    {
        QueueRenownX10Loadout(client);
    }
#endif
}

void ClearRenownX10Loadout(int client)
{
    if (!g_RenownX10Applied[client])
    {
        return;
    }
    g_RenownX10Applied[client] = false;
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes") || !IsClientInGame(client))
    {
        return;
    }
    TF2Attrib_RemoveByName(client, "clip size bonus");
    TF2Attrib_RemoveByName(client, "maxammo primary increased");
    TF2Attrib_RemoveByName(client, "maxammo secondary increased");
    TF2Attrib_ClearCache(client);
#endif
}
