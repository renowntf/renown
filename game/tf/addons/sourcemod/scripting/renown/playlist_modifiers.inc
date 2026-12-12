#if defined _RENOWN_PLAYLIST_MODIFIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_MODIFIERS_INCLUDED

// Playlists: setting modifiers, Big Squad, Low Gravity and x10.
// Included from playlist.inc.

// ---- Modifiers ---------------------------------------------------------------

void SetRenownModifiers(int bits, float xpMultiplier)
{
    g_RenownModifierBits = bits;
    g_RenownPlaylistXpMultiplier = xpMultiplier > 0.0 ? xpMultiplier : 1.0;
    RenownTrace("modifiers", "bits=%d xp=%.2f", bits, g_RenownPlaylistXpMultiplier);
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
}

void ClearRenownModifiers()
{
    SetRenownModifiers(0, 1.0);
}

// ---- Big Squad ----------------------------------------------------------------
//
// The queue only sends a party of 7 to 10 to a window with Big Squad. The
// server holds the same line: a playlist window without it takes TF2's stock
// 6 mercs on RED. The server configs ask for 6 too, so Big Squad raises the
// team to at least 10 (an Expedition config that allows more keeps it).
// Without a playlist the config alone decides.

int RenownPlaylistSquadCap(int mercs, bool playlistActive, bool bigSquad)
{
    if (bigSquad)
    {
        return mercs < RENOWN_BIG_SQUAD ? RENOWN_BIG_SQUAD : mercs;
    }
    return playlistActive && mercs > RENOWN_STOCK_SQUAD ? RENOWN_STOCK_SQUAD : mercs;
}

// Called by ApplyMvMPlayerLimits and ApplyRenownExpeditionLimits, which run
// again whenever a playlist answer sets the modifiers.
int LimitRenownPlaylistSquad(int mercs)
{
    return RenownPlaylistSquadCap(mercs, g_PlaylistActive, RenownModifierActive(Modifier_BigSquad));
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
        if (!IsClientInGame(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || !HasEntProp(client, Prop_Send, "m_nCurrency"))
        {
            continue;
        }
        int cash = GetEntProp(client, Prop_Send, "m_nCurrency") + extra;
        SetEntProp(client, Prop_Send, "m_nCurrency", cash > 30000 ? 30000 : cash);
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
    if (g_RenownX10Applied[client] || !LibraryExists("tf2attributes") || !IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || !IsRenownPlayer(client))
    {
        return;
    }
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
                SetEntProp(weapon, Prop_Send, "m_iClip1", clip * RENOWN_X10_SCALE);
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
