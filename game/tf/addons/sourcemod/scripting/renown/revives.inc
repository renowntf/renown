#if defined _RENOWN_REVIVES_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_INCLUDED

void SetupNativeReviveSupport()
{
    EnsureRenownReviveNative();
}

public void RenownReviveMapStart()
{
    PrecacheScriptSound("WeaponMedigun.HealingTarget");
    PrecacheSound("weapons/medigun_heal.wav", true);
}

// TF2 exposes the real MvM revive implementation through CTFReviveMarker.
// The signature is supplied by the bundled tf2.allclassrevivemarker gamedata.
#define RENOWN_REVIVE_GAMEDATA "tf2.allclassrevivemarker"
#define RENOWN_REVIVE_ADD_HEALTH "CTFReviveMarker::AddMarkerHealth()"

Handle g_RenownReviveAddMarkerHealth = null;
bool g_RenownReviveNativeAttempted;
int g_RenownReviveMarkerReviverOffset = -1;
bool g_RenownReviveNativeWarningLogged;
bool g_RenownRevivePrompted[MAXPLAYERS + 1];

public void HandleRenownEntityCreated(int entity, const char[] classname)
{
    if (entity > MaxClients && StrEqual(classname, "entity_revive_marker", false))
    {
        SDKHook(entity, SDKHook_SpawnPost, OnReviveMarkerSpawnPost);
    }
}

public void OnReviveMarkerSpawnPost(int entity)
{
    if (!IsValidEntity(entity))
    {
        return;
    }
    if (RenownModifierActive(Modifier_Hardcore))
    {
        // Hardcore has no revives, including TF2's own Medic revive marker.
        // Removed on the next frame, outside the spawn callback.
        RequestFrame(Frame_KillRenownReviveMarker, EntIndexToEntRef(entity));
        return;
    }
    RegisterReviveMarker(entity, -1);
}

void RegisterExistingReviveMarkers()
{
    int marker = -1;
    while ((marker = FindEntityByClassname(marker, "entity_revive_marker")) != -1)
    {
        RegisterReviveMarker(marker, -1);
    }
}

public Action OnReviveMarkerStartTouch(int entity, int other)
{
    // Timer_ReviveMarkers counts all living mercs at this same marker.
    return Plugin_Continue;
}

public Action OnReviveMarkerEndTouch(int entity, int other)
{
    return Plugin_Continue;
}

void RegisterReviveMarker(int marker, int owner)
{
    if (g_ReviveMarkers == null || !IsValidEntity(marker))
    {
        return;
    }

    EnsureRenownReviveNative();
    int record = FindReviveMarkerRecord(marker);
    if (record == -1)
    {
        record = g_ReviveMarkers.Push(EntIndexToEntRef(marker));
        g_ReviveMarkers.Set(record, owner, 1);
        g_ReviveMarkers.Set(record, view_as<int>(0.0), 2);
        g_ReviveMarkers.Set(record, -1, 3);
        SDKHook(marker, SDKHook_StartTouch, OnReviveMarkerStartTouch);
        SDKHook(marker, SDKHook_EndTouch, OnReviveMarkerEndTouch);
    }
    else if (owner > 0)
    {
        g_ReviveMarkers.Set(record, owner, 1);
    }

    int propOwner = GetReviveMarkerOwner(marker);
    if (propOwner > 0)
    {
        g_ReviveMarkers.Set(record, propOwner, 1);
        g_RenownRevivePrompted[propOwner] = false;
    }
}

public Action Timer_ReviveMarkers(Handle timer)
{
    if (RenownModifierActive(Modifier_Hardcore))
    {
        // Markers made before Hardcore came on are removed with the list.
        for (int record = g_ReviveMarkers.Length - 1; record >= 0; record--)
        {
            int marker = EntRefToEntIndex(g_ReviveMarkers.Get(record, 0));
            StopReviveBeam(record);
            g_ReviveMarkers.Erase(record);
            if (marker != INVALID_ENT_REFERENCE && IsValidEntity(marker))
            {
                AcceptEntityInput(marker, "Kill");
            }
        }
        return Plugin_Continue;
    }
    EnsureRenownReviveNative();
    for (int record = g_ReviveMarkers.Length - 1; record >= 0; record--)
    {
        int marker = EntRefToEntIndex(g_ReviveMarkers.Get(record, 0));
        if (marker == INVALID_ENT_REFERENCE || !IsValidEntity(marker))
        {
            StopReviveBeam(record);
            g_ReviveMarkers.Erase(record);
            continue;
        }

        int owner = g_ReviveMarkers.Get(record, 1);
        int propOwner = GetReviveMarkerOwner(marker);
        if (propOwner > 0)
        {
            owner = propOwner;
            g_ReviveMarkers.Set(record, owner, 1);
        }
        if (!IsRenownPlayer(owner) || IsPlayerAlive(owner))
        {
            StopReviveBeam(record);
            g_ReviveMarkers.Erase(record);
            continue;
        }

        float origin[3];
        GetEntPropVector(marker, Prop_Send, "m_vecOrigin", origin);
        int helpers[MAXPLAYERS + 1];
        int helperCount = CollectReviveHelpers(owner, origin, helpers, sizeof(helpers));
        if (helperCount == 0)
        {
            StopRenownRevivePrompt(owner);
            continue;
        }

        PromptRenownRevive(owner, marker);
        StartReviveBeam(record, marker, helpers[0]);

        float required = GetConVarFloat(g_CvarReviveSeconds);
        if (required < RENOWN_HEALTH_TICK)
        {
            required = RENOWN_HEALTH_TICK;
        }

        // Every helper contributes one native MvM marker-heal tick. This is the
        // same CTFReviveMarker path used by a Medic's medigun, so Valve owns the
        // marker health, screen fade, revive sound, teleport, and completion event.
        if (CanUseRenownReviveNative())
        {
            float markerMaxHealth = float(GetReviveMarkerMaxHealth(marker));
            if (markerMaxHealth > 0.0)
            {
                float healPerHelper = markerMaxHealth * RENOWN_HEALTH_TICK / required;
                int nativeReviver = -1;
                bool nativeCompleted = false;

                for (int index = 0; index < helperCount; index++)
                {
                    int helper = helpers[index];
                    if (!IsRenownPlayer(helper) || !IsPlayerAlive(helper))
                    {
                        continue;
                    }

                    SetReviveMarkerReviver(marker, helper);
                    SetReviveObserverTarget(owner, helper);
                    SDKCall(g_RenownReviveAddMarkerHealth, marker, healPerHelper);
                    nativeReviver = helper;

                    if (IsPlayerAlive(owner))
                    {
                        nativeCompleted = true;
                        break;
                    }
                }

                if (nativeCompleted)
                {
                    // Valve emitted one completion event for the final native
                    // reviver. Emit the same event for the other helpers so the
                    // shared-marker interaction keeps individual attribution.
                    for (int index = 0; index < helperCount; index++)
                    {
                        if (helpers[index] != nativeReviver)
                        {
                            EmitReviveCompleteEvent(helpers[index]);
                        }
                    }
                    StopReviveBeam(record);
                    g_ReviveMarkers.Erase(record);
                    CleanupReviveMarker(owner, marker, false);
                    OnRenownHaulRevived(owner);
                    NotifyRenownRevive(owner, helpers, helperCount);
                }
                continue;
            }
        }

        // Safe fallback for servers without the bundled native signature:
        // advance the networked marker health and use the existing respawn path.
        float progress = view_as<float>(g_ReviveMarkers.Get(record, 2));
        int markerMax = GetReviveMarkerMaxHealth(marker);
        int markerHealth = GetReviveMarkerHealth(marker);
        if (markerMax <= 0)
        {
            markerMax = GetFallbackReviveMaxHealth(owner);
            SetReviveMarkerMaxHealth(marker, markerMax);
        }
        if (progress < float(markerHealth))
        {
            progress = float(markerHealth);
        }
        progress += float(markerMax) * RENOWN_HEALTH_TICK * float(helperCount) / required;
        if (progress >= float(markerMax))
        {
            SetReviveMarkerHealth(marker, markerMax);
            StopReviveBeam(record);
            g_ReviveMarkers.Erase(record);
            RevivePlayerAtMarker(owner, marker, helpers, helperCount);
            continue;
        }

        g_ReviveMarkers.Set(record, view_as<int>(progress), 2);
        SetReviveMarkerHealth(marker, RoundToFloor(progress));
    }
    return Plugin_Continue;
}

public Action Timer_EnsureReviveMarker(Handle timer, any userid)
{
    int client = GetClientOfUserId(userid);
    if (!RenownModifierActive(Modifier_Hardcore) && IsRenownPlayer(client) && !IsPlayerAlive(client) && FindReviveMarkerForOwner(client) == -1)
    {
        CreateReviveMarker(client);
    }
    return Plugin_Stop;
}

public Action Timer_TeleportSpawnToGrave(Handle timer, any userid)
{
    int client = GetClientOfUserId(userid);
    if (g_Mode != Mode_Expedition || !IsRenownPlayer(client) || !IsPlayerAlive(client) || !g_RespawnAtGrave[client])
    {
        return Plugin_Stop;
    }
    TeleportEntity(client, g_GraveOrigins[client], NULL_VECTOR, NULL_VECTOR);
    g_RespawnAtGrave[client] = false;
    PrintHintText(client, "Expedition respawn: back to your grave");
    return Plugin_Stop;
}

void CreateReviveMarker(int owner)
{
    if (FindReviveMarkerForOwner(owner) != -1)
    {
        return;
    }

    int marker = CreateEntityByName("entity_revive_marker");
    if (marker == -1)
    {
        LogError("Renown could not create entity_revive_marker for client %d", owner);
        return;
    }
    DispatchKeyValue(marker, "targetname", "renown_revive_marker");
    if (HasEntProp(marker, Prop_Send, "m_hOwner"))
    {
        SetEntPropEnt(marker, Prop_Send, "m_hOwner", owner);
    }
    if (HasEntProp(marker, Prop_Send, "m_iTeamNum"))
    {
        SetEntProp(marker, Prop_Send, "m_iTeamNum", GetClientTeam(owner));
    }
    if (HasEntProp(marker, Prop_Send, "m_nSolidType"))
    {
        SetEntProp(marker, Prop_Send, "m_nSolidType", 2);
    }
    if (HasEntProp(marker, Prop_Send, "m_usSolidFlags"))
    {
        SetEntProp(marker, Prop_Send, "m_usSolidFlags", 8);
    }
    if (HasEntProp(marker, Prop_Send, "m_CollisionGroup"))
    {
        SetEntProp(marker, Prop_Send, "m_CollisionGroup", 1);
    }
    if (HasEntProp(marker, Prop_Send, "m_fEffects"))
    {
        SetEntProp(marker, Prop_Send, "m_fEffects", 16);
    }
    if (HasEntProp(marker, Prop_Send, "m_bSimulatedEveryTick"))
    {
        SetEntProp(marker, Prop_Send, "m_bSimulatedEveryTick", 1);
    }
    if (HasEntProp(marker, Prop_Send, "m_nBody"))
    {
        int playerClass = view_as<int>(TF2_GetPlayerClass(owner));
        SetEntProp(marker, Prop_Send, "m_nBody", playerClass > 0 ? playerClass - 1 : 0);
    }
    if (HasEntProp(marker, Prop_Send, "m_nSequence"))
    {
        SetEntProp(marker, Prop_Send, "m_nSequence", 1);
    }
    if (HasEntProp(marker, Prop_Send, "m_flPlaybackRate"))
    {
        SetEntPropFloat(marker, Prop_Send, "m_flPlaybackRate", 1.0);
    }
    if (HasEntProp(marker, Prop_Data, "m_iInitialTeamNum"))
    {
        SetEntProp(marker, Prop_Data, "m_iInitialTeamNum", GetClientTeam(owner));
    }
    BindReviveMarkerToOwner(owner, marker);
    if (!DispatchSpawn(marker) || !IsValidEntity(marker))
    {
        if (IsValidEntity(marker))
        {
            AcceptEntityInput(marker, "Kill");
        }
        return;
    }

    float origin[3];
    GetClientAbsOrigin(owner, origin);
    origin[2] += 8.0;
    TeleportEntity(marker, origin, NULL_VECTOR, NULL_VECTOR);
    SetReviveMarkerMaxHealth(marker, GetFallbackReviveMaxHealth(owner));
    SetReviveMarkerHealth(marker, 1);
    RegisterReviveMarker(marker, owner);
}

int FindReviveMarkerRecord(int marker)
{
    if (g_ReviveMarkers == null)
    {
        return -1;
    }
    for (int record = 0; record < g_ReviveMarkers.Length; record++)
    {
        if (EntRefToEntIndex(g_ReviveMarkers.Get(record, 0)) == marker)
        {
            return record;
        }
    }
    return -1;
}

void RemoveReviveMarkerRecord(int marker)
{
    int record = FindReviveMarkerRecord(marker);
    if (record != -1)
    {
        g_ReviveMarkers.Erase(record);
    }
}

int FindReviveMarkerForOwner(int owner)
{
    if (g_ReviveMarkers == null)
    {
        return -1;
    }
    for (int record = 0; record < g_ReviveMarkers.Length; record++)
    {
        int marker = EntRefToEntIndex(g_ReviveMarkers.Get(record, 0));
        if (marker == INVALID_ENT_REFERENCE || !IsValidEntity(marker))
        {
            continue;
        }
        int markerOwner = g_ReviveMarkers.Get(record, 1);
        int propOwner = GetReviveMarkerOwner(marker);
        if (propOwner > 0)
        {
            markerOwner = propOwner;
        }
        if (markerOwner == owner)
        {
            return marker;
        }
    }
    return -1;
}

int GetReviveMarkerOwner(int marker)
{
    if (!IsValidEntity(marker))
    {
        return -1;
    }
    if (HasEntProp(marker, Prop_Send, "m_hOwner"))
    {
        int owner = GetEntPropEnt(marker, Prop_Send, "m_hOwner");
        if (owner > 0)
        {
            return owner;
        }
    }
    if (HasEntProp(marker, Prop_Send, "m_hOwnerEntity"))
    {
        int owner = GetEntPropEnt(marker, Prop_Send, "m_hOwnerEntity");
        if (owner > 0)
        {
            return owner;
        }
    }
    return -1;
}

void EnsureRenownReviveNative()
{
    if (g_RenownReviveNativeAttempted)
    {
        return;
    }
    g_RenownReviveNativeAttempted = true;

    int nRevives = FindSendPropInfo("CTFReviveMarker", "m_nRevives");
    if (nRevives <= 0)
    {
        LogError("Renown native revive unavailable: CTFReviveMarker::m_nRevives was not found; using safe fallback");
        return;
    }

    // CTFReviveMarker layout: m_pReviver immediately precedes m_nRevives.
    g_RenownReviveMarkerReviverOffset = nRevives - 4;
    if (g_RenownReviveMarkerReviverOffset <= 0)
    {
        LogError("Renown native revive unavailable: invalid CTFReviveMarker reviver offset; using safe fallback");
        return;
    }

    GameData gamedata = LoadGameConfigFile(RENOWN_REVIVE_GAMEDATA);
    if (gamedata == null)
    {
        LogError("Renown native revive unavailable: gamedata/%s.txt was not found; using safe fallback", RENOWN_REVIVE_GAMEDATA);
        return;
    }

    StartPrepSDKCall(SDKCall_Entity);
    if (!PrepSDKCall_SetFromConf(gamedata, SDKConf_Signature, RENOWN_REVIVE_ADD_HEALTH))
    {
        delete gamedata;
        LogError("Renown native revive unavailable: %s signature was not found; using safe fallback", RENOWN_REVIVE_ADD_HEALTH);
        return;
    }
    PrepSDKCall_AddParameter(SDKType_Float, SDKPass_Plain);
    g_RenownReviveAddMarkerHealth = EndPrepSDKCall();
    delete gamedata;

    if (g_RenownReviveAddMarkerHealth == null)
    {
        LogError("Renown native revive unavailable: SDKCall setup failed; using safe fallback");
    }
}

bool CanUseRenownReviveNative()
{
    if (g_RenownReviveAddMarkerHealth != null && g_RenownReviveMarkerReviverOffset > 0)
    {
        return true;
    }
    if (!g_RenownReviveNativeWarningLogged)
    {
        g_RenownReviveNativeWarningLogged = true;
        LogMessage("Renown revive is using the safe networked-health fallback; native AddMarkerHealth is unavailable");
    }
    return false;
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

bool SetReviveMarkerReviver(int marker, int helper)
{
    if (g_RenownReviveMarkerReviverOffset <= 0 || !IsValidEntity(marker))
    {
        return false;
    }
    if (helper == -1)
    {
        SetEntData(marker, g_RenownReviveMarkerReviverOffset, 0, 4, false);
    }
    else
    {
        if (!IsRenownPlayer(helper))
        {
            return false;
        }
        SetEntData(marker, g_RenownReviveMarkerReviverOffset, GetEntityAddress(helper), 4, false);
    }
    return true;
}

void SetReviveObserverTarget(int owner, int helper)
{
    if (!IsRenownPlayer(owner) || !IsRenownPlayer(helper) || !HasEntProp(owner, Prop_Send, "m_iObserverMode"))
    {
        return;
    }
    if (GetEntProp(owner, Prop_Send, "m_iObserverMode") <= 2)
    {
        return;
    }
    if (HasEntProp(owner, Prop_Send, "m_hObserverTarget"))
    {
        SetEntPropEnt(owner, Prop_Send, "m_hObserverTarget", helper);
    }
}

int GetFallbackReviveMaxHealth(int owner)
{
    int maxHealth = 100;
    if (IsRenownPlayer(owner))
    {
        if (HasEntProp(owner, Prop_Data, "m_iMaxHealth"))
        {
            maxHealth = GetEntProp(owner, Prop_Data, "m_iMaxHealth");
        }
        else if (HasEntProp(owner, Prop_Send, "m_iMaxHealth"))
        {
            maxHealth = GetEntProp(owner, Prop_Send, "m_iMaxHealth");
        }
    }
    maxHealth = RoundToFloor(float(maxHealth) * 0.5);
    return maxHealth > 0 ? maxHealth : 1;
}

int GetReviveMarkerHealth(int marker)
{
    if (HasEntProp(marker, Prop_Data, "m_iHealth"))
    {
        return GetEntProp(marker, Prop_Data, "m_iHealth");
    }
    if (HasEntProp(marker, Prop_Send, "m_iHealth"))
    {
        return GetEntProp(marker, Prop_Send, "m_iHealth");
    }
    return 0;
}

void SetReviveMarkerHealth(int marker, int health)
{
    if (HasEntProp(marker, Prop_Data, "m_iHealth"))
    {
        SetEntProp(marker, Prop_Data, "m_iHealth", health);
    }
    else if (HasEntProp(marker, Prop_Send, "m_iHealth"))
    {
        SetEntProp(marker, Prop_Send, "m_iHealth", health);
    }
}

int GetReviveMarkerMaxHealth(int marker)
{
    if (HasEntProp(marker, Prop_Data, "m_iMaxHealth"))
    {
        return GetEntProp(marker, Prop_Data, "m_iMaxHealth");
    }
    if (HasEntProp(marker, Prop_Send, "m_iMaxHealth"))
    {
        return GetEntProp(marker, Prop_Send, "m_iMaxHealth");
    }
    return 0;
}

void SetReviveMarkerMaxHealth(int marker, int maxHealth)
{
    if (maxHealth <= 0)
    {
        return;
    }
    if (HasEntProp(marker, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(marker, Prop_Data, "m_iMaxHealth", maxHealth);
    }
    else if (HasEntProp(marker, Prop_Send, "m_iMaxHealth"))
    {
        SetEntProp(marker, Prop_Send, "m_iMaxHealth", maxHealth);
    }
}

void CleanupReviveMarker(int owner, int marker, bool emitStopped)
{
    if (emitStopped && IsRenownPlayer(owner))
    {
        Event stopped = CreateEvent("revive_player_stopped", true);
        if (stopped != null)
        {
            stopped.SetInt("entindex", owner);
            FireEvent(stopped, false);
        }
    }
    if (IsValidEntity(marker))
    {
        SetReviveMarkerReviver(marker, -1);
        AcceptEntityInput(marker, "Kill");
    }
    if (owner >= 1 && owner <= MaxClients)
    {
        g_RenownRevivePrompted[owner] = false;
    }
}

void PromptRenownRevive(int owner, int marker)
{
    if (owner < 1 || owner > MaxClients || g_RenownRevivePrompted[owner])
    {
        return;
    }

    Event notify = CreateEvent("revive_player_notify", true);
    if (notify != null)
    {
        // Valve's PromptOwner() uses the dead player's entindex, not the helper.
        notify.SetInt("entindex", owner);
        notify.SetInt("marker_entindex", marker);
        FireEvent(notify, false);
    }
    g_RenownRevivePrompted[owner] = true;
}

void StopRenownRevivePrompt(int owner)
{
    if (owner < 1 || owner > MaxClients || !g_RenownRevivePrompted[owner])
    {
        return;
    }

    Event stopped = CreateEvent("revive_player_stopped", true);
    if (stopped != null)
    {
        // Valve's ReviveThink() also attributes this event to the dead player.
        stopped.SetInt("entindex", owner);
        FireEvent(stopped, false);
    }
    g_RenownRevivePrompted[owner] = false;
}

int CollectReviveHelpers(int owner, const float origin[3], int helpers[MAXPLAYERS + 1], int maxHelpers)
{
    int count = 0;
    int ownerTeam = GetClientTeam(owner);
    float radius = GetConVarFloat(g_CvarReviveRadius);
    if (radius < 16.0)
    {
        radius = 16.0;
    }
    float maxDistance = radius * radius;

    for (int client = 1; client <= MaxClients && count < maxHelpers; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != ownerTeam)
        {
            continue;
        }
        float playerOrigin[3];
        GetClientAbsOrigin(client, playerOrigin);
        if (GetVectorDistance(playerOrigin, origin, true) <= maxDistance)
        {
            helpers[count++] = client;
        }
    }
    return count;
}

void RevivePlayerAtMarker(int owner, int marker, int helpers[MAXPLAYERS + 1], int helperCount)
{
    if (!IsRenownPlayer(owner) || !IsValidEntity(marker))
    {
        return;
    }

    float origin[3];
    GetEntPropVector(marker, Prop_Send, "m_vecOrigin", origin);
    g_RespawnAtGrave[owner] = false;
    CleanupReviveMarker(owner, marker, false);
    OnRenownHaulRevived(owner);
    TF2_RespawnPlayer(owner);
    TeleportEntity(owner, origin, NULL_VECTOR, NULL_VECTOR);

    int maxHealth = GetClientHealth(owner);
    if (HasEntProp(owner, Prop_Data, "m_iMaxHealth"))
    {
        maxHealth = GetEntProp(owner, Prop_Data, "m_iMaxHealth");
    }
    if (maxHealth > 0)
    {
        SetEntityHealth(owner, maxHealth);
    }

    EmitGameSoundToAll("MVM.PlayerRevived", owner);

    // Emit the normal completion event once per helper so stats/contracts credit every contributor.
    for (int index = 0; index < helperCount; index++)
    {
        EmitReviveCompleteEvent(helpers[index]);
    }
    NotifyRenownRevive(owner, helpers, helperCount);
}

// Tells the revived player who picked them up, and each helper who they
// saved. Runs inside the revive tick, so every index is checked again here.
void NotifyRenownRevive(int owner, const int[] helpers, int helperCount)
{
    if (!IsRenownPlayer(owner) || helperCount < 1)
    {
        return;
    }
    char ownerName[MAX_NAME_LENGTH], helperName[MAX_NAME_LENGTH];
    GetClientName(owner, ownerName, sizeof(ownerName));
    int firstHelper = -1;
    int validHelpers = 0;
    for (int index = 0; index < helperCount; index++)
    {
        int helper = helpers[index];
        if (helper == owner || !IsRenownPlayer(helper))
        {
            continue;
        }
        if (firstHelper == -1)
        {
            firstHelper = helper;
        }
        validHelpers++;
        RenownChat(helper, "You got {value}%s{reset} back up.", ownerName);
    }
    if (firstHelper == -1)
    {
        return;
    }
    GetClientName(firstHelper, helperName, sizeof(helperName));
    if (validHelpers > 1)
    {
        RenownChat(owner, "{value}%s{reset} and %d more got you back up.", helperName, validHelpers - 1);
    }
    else
    {
        RenownChat(owner, "{value}%s{reset} got you back up.", helperName);
    }
}

void EmitReviveCompleteEvent(int helper)
{
    Event complete = CreateEvent("revive_player_complete", true);
    if (complete == null)
    {
        AddStat(helper, Stat_Revives, 1);
        return;
    }
    complete.SetInt("entindex", helper);
    FireEvent(complete, false);
}

public void HandleRenownEntityDestroyed(int entity)
{
    // RegisterReviveMarker never stores the same marker twice, so one lookup
    // is enough. RemoveReviveMarkerRecord handles a null list.
    if (g_ReviveMarkers != null)
    {
        RemoveReviveMarkerRecord(entity);
    }
}
