#if defined _RENOWN_REVIVES_NATIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_NATIVE_INCLUDED

// Revives: the native revive hooks and the beam.
// Included from revives.inc.

void EnsureRenownReviveNative()
{
    if (g_RenownReviveNativeAttempted)
    {
        return;
    }
    g_RenownReviveNativeAttempted = true;

    char reason[192];
    if (SetupRenownReviveNative(reason, sizeof(reason)))
    {
        LogMessage("Renown revives use TF2's native marker heal (gamedata/%s.txt, m_hReviver handle at %d)",
            RENOWN_REVIVE_GAMEDATA, g_RenownReviveMarkerReviverOffset);
    }
    else
    {
        DisableRenownReviveNative(reason);
    }
}

// Never an error: revives keep working through the plugin's own fallback.
bool SetupRenownReviveNative(char[] reason, int maxlen)
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), "gamedata/%s.txt", RENOWN_REVIVE_GAMEDATA);
    if (!FileExists(path))
    {
        // Checked first so SourceMod does not log its own parse error too.
        FormatEx(reason, maxlen, "gamedata/%s.txt is missing (ship it with renown.smx)", RENOWN_REVIVE_GAMEDATA);
        return false;
    }
    GameData gamedata = new GameData(RENOWN_REVIVE_GAMEDATA);
    if (gamedata == null)
    {
        FormatEx(reason, maxlen, "gamedata/%s.txt could not be read", RENOWN_REVIVE_GAMEDATA);
        return false;
    }
    StartPrepSDKCall(SDKCall_Entity);
    bool found = PrepSDKCall_SetFromConf(gamedata, SDKConf_Signature, RENOWN_REVIVE_ADD_HEALTH);
    delete gamedata;
    if (!found)
    {
        FormatEx(reason, maxlen, "%s signature does not match this TF2 build", RENOWN_REVIVE_ADD_HEALTH);
        return false;
    }
    PrepSDKCall_AddParameter(SDKType_Float, SDKPass_Plain);
    g_RenownReviveAddMarkerHealth = EndPrepSDKCall();
    if (g_RenownReviveAddMarkerHealth == null)
    {
        FormatEx(reason, maxlen, "the %s SDKCall could not be set up", RENOWN_REVIVE_ADD_HEALTH);
        return false;
    }

    // The live TF2 build keeps the reviver as an entity handle, not the raw
    // CTFPlayer* of the 2013 source: AddMarkerHealth looks it up in the entity
    // list and returns at once when it does not resolve. It sits between the
    // networked m_hOwner and m_nRevives (32-bit 1220/1224/1228, 64-bit
    // 1560/1564/1568). A TF2 update that moves them fails this check instead
    // of a bad write.
    int owner = FindSendPropInfo("CTFReviveMarker", "m_hOwner");
    int nRevives = FindSendPropInfo("CTFReviveMarker", "m_nRevives");
    if (owner <= 0 || nRevives != owner + 8)
    {
        FormatEx(reason, maxlen, "CTFReviveMarker layout changed (m_hOwner %d + 8 != m_nRevives %d)", owner, nRevives);
        return false;
    }
    g_RenownReviveMarkerReviverOffset = owner + 4;
    g_RenownReviveNativeStalls = 0;
    return true;
}

void DisableRenownReviveNative(const char[] reason)
{
    if (g_RenownReviveAddMarkerHealth != null)
    {
        delete g_RenownReviveAddMarkerHealth;
    }
    g_RenownReviveMarkerReviverOffset = -1;
    LogMessage("Renown revives use the plugin fallback, not TF2's native marker heal: %s", reason);
}

bool CanUseRenownReviveNative()
{
    return g_RenownReviveAddMarkerHealth != null && g_RenownReviveMarkerReviverOffset > 0;
}

void StartReviveBeam(int record, int marker, int helper)
{
    if (record < 0 || !IsRenownPlayer(helper) || !IsValidEntity(marker))
    {
        return;
    }
    int existing = EntRefToEntIndex(g_ReviveMarkers.Get(record, 3));
    if (existing != INVALID_ENT_REFERENCE && IsValidEntity(existing) && g_ReviveMarkers.Get(record, 4) == helper)
    {
        return;
    }
    // The helper it was on stepped away, or TF2 removed the beam.
    StopReviveBeam(record);
    int beam = CreateEntityByName("info_particle_system");
    if (beam == -1)
    {
        return;
    }
    char effect[64];
    FormatEx(effect, sizeof(effect), GetClientTeam(helper) == view_as<int>(TFTeam_Red) ? "medicgun_beam_red_targeted" : "medicgun_beam_blue_targeted");
    DispatchKeyValue(beam, "effect_name", effect);
    if (!DispatchSpawn(beam) || !IsValidEntity(beam))
    {
        if (IsValidEntity(beam))
        {
            AcceptEntityInput(beam, "Kill");
        }
        return;
    }
    float origin[3];
    GetClientAbsOrigin(helper, origin);
    TeleportEntity(beam, origin, NULL_VECTOR, NULL_VECTOR);
    SetVariantString("!activator");
    AcceptEntityInput(beam, "SetParent", helper);
    if (HasEntProp(beam, Prop_Send, "m_hControlPointEnts"))
    {
        SetEntPropEnt(beam, Prop_Send, "m_hControlPointEnts", marker, 0);
    }
    if (HasEntProp(beam, Prop_Send, "m_iControlPointParents"))
    {
        SetEntProp(beam, Prop_Send, "m_iControlPointParents", marker, 4, 0);
    }
    ActivateEntity(beam);
    AcceptEntityInput(beam, "Start");
    // A channel of its own, so the stop does not cut the helper's own sounds.
    if (!IsReviveHealSoundOn(helper))
    {
        EmitSoundToAll(RENOWN_REVIVE_HEAL_SOUND, helper, SNDCHAN_STATIC);
    }
    g_ReviveMarkers.Set(record, EntIndexToEntRef(beam), 3);
    g_ReviveMarkers.Set(record, helper, 4);
}

// One helper can stand at two markers: they share one heal sound.
bool IsReviveHealSoundOn(int helper)
{
    return g_ReviveMarkers.FindValue(helper, 4) != -1;
}

void StopReviveBeam(int record)
{
    if (record < 0 || g_ReviveMarkers == null || record >= g_ReviveMarkers.Length)
    {
        return;
    }
    int beam = EntRefToEntIndex(g_ReviveMarkers.Get(record, 3));
    if (beam != INVALID_ENT_REFERENCE && IsValidEntity(beam))
    {
        AcceptEntityInput(beam, "Stop");
        if (HasEntProp(beam, Prop_Send, "m_hControlPointEnts"))
        {
            SetEntPropEnt(beam, Prop_Send, "m_hControlPointEnts", -1, 0);
        }
        if (HasEntProp(beam, Prop_Send, "m_iControlPointParents"))
        {
            SetEntProp(beam, Prop_Send, "m_iControlPointParents", -1, 4, 0);
        }
        AcceptEntityInput(beam, "Kill");
    }
    g_ReviveMarkers.Set(record, -1, 3);
    int helper = g_ReviveMarkers.Get(record, 4);
    g_ReviveMarkers.Set(record, 0, 4);
    if (helper > 0 && !IsReviveHealSoundOn(helper))
    {
        StopSound(helper, SNDCHAN_STATIC, RENOWN_REVIVE_HEAL_SOUND);
    }
}


bool BindReviveMarkerToOwner(int owner, int marker)
{
    if (!IsRenownPlayer(owner) || !IsValidEntity(marker))
    {
        return false;
    }

    int forcedSkinOffset = FindSendPropInfo("CTFPlayer", "m_nForcedSkin");
    if (forcedSkinOffset <= 0)
    {
        LogError("Renown could not bind native revive marker %d: CTFPlayer::m_nForcedSkin was not found", marker);
        return false;
    }

    // TF2 stores CTFPlayer::m_hReviveMarker four bytes after m_nForcedSkin.
    SetEntDataEnt2(owner, forcedSkinOffset + 4, marker, true);
    return GetEntDataEnt2(owner, forcedSkinOffset + 4) == marker;
}

// Writes CTFReviveMarker's reviver handle, the player AddMarkerHealth credits.
// -1 clears it.
bool SetReviveMarkerReviver(int marker, int helper)
{
    if (g_RenownReviveMarkerReviverOffset <= 0 || !IsValidEntity(marker))
    {
        return false;
    }
    if (helper != -1 && !IsRenownPlayer(helper))
    {
        return false;
    }
    SetEntDataEnt2(marker, g_RenownReviveMarkerReviverOffset, helper, false);
    return GetEntDataEnt2(marker, g_RenownReviveMarkerReviverOffset) == helper;
}
