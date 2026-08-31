#if defined _RENOWN_TOPDOWN_INCLUDED
    #endinput
#endif
#define _RENOWN_TOPDOWN_INCLUDED

void ResetRenownTopdownCamera(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return;
    }
    SetClientViewEntity(client, client);
    if (IsPlayerAlive(client))
    {
        SetEntityMoveType(client, MOVETYPE_WALK);
    }
    SetVariantInt(0);
    AcceptEntityInput(client, "SetForcedTauntCam");
    int camera = EntRefToEntIndex(g_TopdownCamera[client]);
    if (camera != INVALID_ENT_REFERENCE && IsValidEntity(camera))
    {
        AcceptEntityInput(camera, "Kill");
    }
    g_TopdownCamera[client] = INVALID_ENT_REFERENCE;
}

void EnsureRenownTopdownCamera(int client)
{
    if (g_TopdownCamera[client] != INVALID_ENT_REFERENCE)
    {
        int existing = EntRefToEntIndex(g_TopdownCamera[client]);
        if (existing != INVALID_ENT_REFERENCE && IsValidEntity(existing))
        {
            return;
        }
    }
    int camera = CreateEntityByName("info_target");
    if (camera == -1 || !DispatchSpawn(camera) || !IsValidEntity(camera))
    {
        if (IsValidEntity(camera))
        {
            AcceptEntityInput(camera, "Kill");
        }
        return;
    }
    DispatchKeyValue(camera, "targetname", "renown_topdown_camera");
    SetEntityMoveType(camera, MOVETYPE_NOCLIP);
    SetEntityRenderMode(camera, RENDER_NONE);
    g_TopdownCamera[client] = EntIndexToEntRef(camera);
}

void TickRenownTopdownCamera()
{
    if (g_CvarTopdownCamera == null)
    {
        return;
    }
    if (!GetConVarBool(g_CvarTopdownCamera))
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            ResetRenownTopdownCamera(client);
        }
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsClientInGame(client))
        {
            continue;
        }
        if (!IsPlayerAlive(client))
        {
            ResetRenownTopdownCamera(client);
            continue;
        }
        EnsureRenownTopdownCamera(client);
        int camera = EntRefToEntIndex(g_TopdownCamera[client]);
        if (camera == INVALID_ENT_REFERENCE || !IsValidEntity(camera))
        {
            continue;
        }
        float playerOrigin[3], eyeAngles[3], cameraOrigin[3], cameraAngles[3];
        GetClientAbsOrigin(client, playerOrigin);
        GetClientEyeAngles(client, eyeAngles);
        float yaw = eyeAngles[1] + 45.0;
        float yawRadians = yaw * 3.14159265 / 180.0;
        cameraOrigin[0] = playerOrigin[0] - Cosine(yawRadians) * 260.0;
        cameraOrigin[1] = playerOrigin[1] - Sine(yawRadians) * 260.0;
        cameraOrigin[2] = playerOrigin[2] + 350.0;
        cameraAngles[0] = 54.0;
        cameraAngles[1] = yaw;
        cameraAngles[2] = 0.0;
        TeleportEntity(camera, cameraOrigin, cameraAngles, NULL_VECTOR);
        SetClientViewEntity(client, camera);
        SetEntityMoveType(client, MOVETYPE_WALK);
        SetVariantInt(1);
        AcceptEntityInput(client, "SetForcedTauntCam");
    }
}
