#if defined _RENOWN_REVIVES_NATIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_NATIVE_INCLUDED

// Revives: the native revive hooks, the beam, and entity pointers.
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
        LogMessage("Renown revives use TF2's native marker heal (gamedata/%s.txt, m_pReviver at %d, %d-byte pointers)",
            RENOWN_REVIVE_GAMEDATA, g_RenownReviveMarkerReviverOffset, g_RenownRevivePointerSize);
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
    int reviver = gamedata.GetOffset(RENOWN_REVIVE_REVIVER);
    int pointerSize = gamedata.GetOffset(RENOWN_REVIVE_POINTER_SIZE);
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

    // m_pReviver is the pointer right before the networked m_nRevives. A TF2
    // update that moves either one fails this check instead of a bad write.
    int nRevives = FindSendPropInfo("CTFReviveMarker", "m_nRevives");
    if (reviver <= 0 || (pointerSize != 4 && pointerSize != 8) || nRevives != reviver + pointerSize)
    {
        FormatEx(reason, maxlen, "CTFReviveMarker layout changed (m_pReviver %d + %d != m_nRevives %d)", reviver, pointerSize, nRevives);
        return false;
    }
    g_RenownReviveMarkerReviverOffset = reviver;
    g_RenownRevivePointerSize = pointerSize;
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
    if (existing != INVALID_ENT_REFERENCE && IsValidEntity(existing))
    {
        return;
    }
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
    EmitSoundToAll(")weapons/medigun_heal.wav", helper);
    g_ReviveMarkers.Set(record, EntIndexToEntRef(beam), 3);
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

// Writes CTFReviveMarker::m_pReviver, a real CTFPlayer pointer that
// AddMarkerHealth calls into. -1 clears it.
bool SetReviveMarkerReviver(int marker, int helper)
{
    if (g_RenownReviveMarkerReviverOffset <= 0 || !IsValidEntity(marker))
    {
        return false;
    }
    int low = 0;
    int high = 0;
    if (helper != -1 && (!IsRenownPlayer(helper) || !GetRenownEntityPointer(helper, low, high)))
    {
        return false;
    }
    SetEntData(marker, g_RenownReviveMarkerReviverOffset, low, 4, false);
    if (g_RenownRevivePointerSize == 8)
    {
        SetEntData(marker, g_RenownReviveMarkerReviverOffset + 4, high, 4, false);
    }
    return true;
}

// A player's CBaseEntity* stays the same while the client is connected.
int g_RenownRevivePointerUserId[MAXPLAYERS + 1];
int g_RenownRevivePointerLow[MAXPLAYERS + 1];
int g_RenownRevivePointerHigh[MAXPLAYERS + 1];

// The real pointer of a client entity, as two 32-bit halves (high is 0 on a
// 32-bit server). SourceMod has no native for it on 64-bit, so SetEntPropEnt
// writes it into env_laser's m_pSprite (a CBaseEntity* datamap field) on a
// scratch entity that is never spawned, and the halves are read back from
// there. Writing them back must give the same entity again, else no pointer.
bool GetRenownEntityPointer(int client, int &low, int &high)
{
    int userid = GetClientUserId(client);
    if (g_RenownRevivePointerUserId[client] == userid && userid != 0)
    {
        low = g_RenownRevivePointerLow[client];
        high = g_RenownRevivePointerHigh[client];
        return true;
    }
    // Set until a read finishes: if SourceMod ever refuses the field and the
    // callback aborts, the next call gives up instead of erroring again.
    static bool trying;
    if (trying)
    {
        return false;
    }
    trying = true;
    int scratch = CreateEntityByName("env_laser");
    if (scratch == -1)
    {
        trying = false;
        return false;
    }
    bool ok = false;
    // FindDataMapInfo reports this FIELD_CLASSPTR as PropField_Unsupported
    // (seen on SourceMod 1.13, 64-bit TF2), but SetEntPropEnt and
    // GetEntPropEnt handle it. The read back below is the real check.
    int field = FindDataMapInfo(scratch, "m_pSprite");
    if (field > 0)
    {
        SetEntPropEnt(scratch, Prop_Data, "m_pSprite", client);
        low = GetEntData(scratch, field, 4);
        high = g_RenownRevivePointerSize == 8 ? GetEntData(scratch, field + 4, 4) : 0;
        SetEntPropEnt(scratch, Prop_Data, "m_pSprite", -1);
        SetEntData(scratch, field, low, 4);
        if (g_RenownRevivePointerSize == 8)
        {
            SetEntData(scratch, field + 4, high, 4);
        }
        ok = (low != 0 || high != 0) && GetEntPropEnt(scratch, Prop_Data, "m_pSprite") == client;
        SetEntPropEnt(scratch, Prop_Data, "m_pSprite", -1);
    }
    RemoveEntity(scratch);
    trying = false;
    if (!ok)
    {
        return false;
    }
    g_RenownRevivePointerUserId[client] = userid;
    g_RenownRevivePointerLow[client] = low;
    g_RenownRevivePointerHigh[client] = high;
    return true;
}
