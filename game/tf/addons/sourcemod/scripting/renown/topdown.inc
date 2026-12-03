#if defined _RENOWN_TOPDOWN_INCLUDED
    #endinput
#endif
#define _RENOWN_TOPDOWN_INCLUDED

#define RENOWN_CAMERA_DISTANCE 160.0
#define RENOWN_CAMERA_SHOULDER 44.0
#define RENOWN_CAMERA_HEIGHT 18.0
#define RENOWN_CAMERA_COLLISION_PADDING 8.0

void ResetRenownTopdownCamera(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return;
    }
    SetClientViewEntity(client, client);
    if (HasEntProp(client, Prop_Send, "m_nForceTauntCam"))
    {
        SetEntProp(client, Prop_Send, "m_nForceTauntCam", 0);
    }
    int camera = EntRefToEntIndex(g_TopdownCamera[client]);
    if (camera != INVALID_ENT_REFERENCE && IsValidEntity(camera))
    {
        AcceptEntityInput(camera, "Disable");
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

    int camera = CreateEntityByName("point_viewcontrol");
    if (camera == -1)
    {
        return;
    }
    DispatchKeyValue(camera, "targetname", "renown_shoulder_camera");
    DispatchKeyValue(camera, "spawnflags", "1");
    if (!DispatchSpawn(camera) || !IsValidEntity(camera))
    {
        if (IsValidEntity(camera))
        {
            AcceptEntityInput(camera, "Kill");
        }
        return;
    }
    ActivateEntity(camera);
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
    // Resetting is only needed for a client that still has a camera. A client
    // without one already has their own view, so the reset used to rewrite
    // the view entity and the taunt-cam flag for every client on every frame
    // for nothing.
    if (!GetConVarBool(g_CvarTopdownCamera))
    {
        for (int client = 1; client <= MaxClients; client++)
        {
            if (g_TopdownCamera[client] != INVALID_ENT_REFERENCE)
            {
                ResetRenownTopdownCamera(client);
            }
        }
        return;
    }

    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client))
        {
            continue;
        }
        if (!IsPlayerAlive(client))
        {
            if (g_TopdownCamera[client] != INVALID_ENT_REFERENCE)
            {
                ResetRenownTopdownCamera(client);
            }
            continue;
        }

        EnsureRenownTopdownCamera(client);
        int camera = EntRefToEntIndex(g_TopdownCamera[client]);
        if (camera == INVALID_ENT_REFERENCE || !IsValidEntity(camera))
        {
            continue;
        }

        float eyeOrigin[3], eyeAngles[3], orbitAngles[3];
        float viewForward[3], viewRight[3], desiredOrigin[3], cameraOrigin[3];
        float lookDirection[3], cameraAngles[3];
        GetClientEyePosition(client, eyeOrigin);
        GetClientEyeAngles(client, eyeAngles);
        orbitAngles = eyeAngles;
        orbitAngles[0] = 0.0;
        GetAngleVectors(orbitAngles, viewForward, viewRight, NULL_VECTOR);

        // Positive right-side shoulder offset puts the character on the
        // screen's left, matching the Fortnite-style over-the-shoulder view.
        desiredOrigin[0] = eyeOrigin[0] - viewForward[0] * RENOWN_CAMERA_DISTANCE + viewRight[0] * RENOWN_CAMERA_SHOULDER;
        desiredOrigin[1] = eyeOrigin[1] - viewForward[1] * RENOWN_CAMERA_DISTANCE + viewRight[1] * RENOWN_CAMERA_SHOULDER;
        desiredOrigin[2] = eyeOrigin[2] + RENOWN_CAMERA_HEIGHT;
        ResolveRenownCameraCollision(client, eyeOrigin, desiredOrigin, cameraOrigin);

        MakeVectorFromPoints(cameraOrigin, eyeOrigin, lookDirection);
        GetVectorAngles(lookDirection, cameraAngles);
        cameraAngles[2] = 0.0;
        TeleportEntity(camera, cameraOrigin, cameraAngles, NULL_VECTOR);
        // Enable only while the merc does not look through the camera yet.
        // The game refuses a second Enable and prints "Viewcontrol ... was
        // enabled twice in a row!" each time: once a frame for every merc,
        // which filled the server console (found by the self-test).
        if (GetEntPropEnt(client, Prop_Data, "m_hViewEntity") != camera)
        {
            AcceptEntityInput(camera, "Enable", client);
        }
        SetClientViewEntity(client, camera);
		// Keep the normal camera flag clear: the point_viewcontrol above is the
		// Fortnite-style shoulder camera, not TF2's taunt camera.
		if (HasEntProp(client, Prop_Send, "m_nForceTauntCam"))
		{
			SetEntProp(client, Prop_Send, "m_nForceTauntCam", 0);
		}
    }
}

void ResolveRenownCameraCollision(int client, const float target[3], const float desired[3], float resolved[3])
{
    float cameraMins[3] = { -4.0, -4.0, -4.0 };
    float cameraMaxs[3] = { 4.0, 4.0, 4.0 };
    Handle trace = TR_TraceHullFilterEx(target, desired, cameraMins, cameraMaxs, MASK_SOLID, RenownSpawnTraceFilter, client);
    if (!TR_DidHit(trace))
    {
        resolved = desired;
        delete trace;
        return;
    }

    TR_GetEndPosition(resolved, trace);
    delete trace;
    float direction[3];
    SubtractVectors(desired, target, direction);
    if (GetVectorLength(direction) > 0.01)
    {
        NormalizeVector(direction, direction);
        resolved[0] -= direction[0] * RENOWN_CAMERA_COLLISION_PADDING;
        resolved[1] -= direction[1] * RENOWN_CAMERA_COLLISION_PADDING;
        resolved[2] -= direction[2] * RENOWN_CAMERA_COLLISION_PADDING;
    }
}
