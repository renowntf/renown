#if defined _RENOWN_SENTRY_SPAWN_INCLUDED
    #endinput
#endif
#define _RENOWN_SENTRY_SPAWN_INCLUDED

// Sentries carried in the spawn room (#61). In MvM, TF2 itself blows up the
// Sentry Gun of a RED Engineer who touches his own spawn room while he carries
// it (CFuncRespawnRoom::RespawnRoomTouch). Other buildings are left alone. It
// happens near the spawn door, and at once with a Rescue Ranger pickup from
// inside.
//
// - A merc keeps his: TF2's touch is skipped while he carries one. The rest of
//   that touch drops a flag or a powerup, which waits until his hands are free.
// - TF2 counts who is inside in StartTouch and EndTouch, which stay as they are.
// - Nothing can be built in a spawn room, so he has to carry it out again.
// - A sentry is still lost when its Engineer dies, leaves or changes class.
// - Bots, robots and BLU mercs keep TF2's rule (it does nothing to BLU).
// Nothing to put back: the hooks go with the plugin or the map.
// Included from spawn_safety.inc.

// Seconds without such a touch before the log says it again for that merc.
#define RENOWN_SENTRY_SPAWN_LOG_GAP 10.0

ConVar g_CvarSentrySpawnCarry;
float g_RenownSentrySpawnAt[MAXPLAYERS + 1];

void CreateRenownSentrySpawnConVars()
{
    g_CvarSentrySpawnCarry = CreateConVar("renown_sentry_spawn_carry", "1", "A merc keeps the Sentry Gun they carry into the spawn room (0: TF2 blows it up)", _, true, 0.0, true, 1.0);
}

// The rooms that were there before the plugin.
void RenownSentrySpawnMapStart()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RenownSentrySpawnAt[client] = 0.0;
    }
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        HookRenownSentrySpawnRoom(room);
    }
}

// From HandleRenownEntityCreated (revives.inc).
void HandleRenownSentrySpawnEntityCreated(int entity, const char[] classname)
{
    if (entity > MaxClients && StrEqual(classname, "func_respawnroom"))
    {
        HookRenownSentrySpawnRoom(entity);
    }
}

void HookRenownSentrySpawnRoom(int room)
{
    SDKUnhook(room, SDKHook_Touch, OnRenownSentrySpawnTouch);
    SDKHook(room, SDKHook_Touch, OnRenownSentrySpawnTouch);
}

// Every tick for each merc in the room, so the cheap checks come first.
public Action OnRenownSentrySpawnTouch(int room, int client)
{
    if (client < 1 || client > MaxClients || !IsRenownPlayer(client) || !IsRenownSentryAtRisk(client, GetEntProp(room, Prop_Send, "m_iTeamNum")))
    {
        return Plugin_Continue;
    }
    float now = GetGameTime();
    float last = g_RenownSentrySpawnAt[client];
    g_RenownSentrySpawnAt[client] = now;
    if (last <= 0.0 || now - last > RENOWN_SENTRY_SPAWN_LOG_GAP)
    {
        LogMessage("Renown kept a merc's carried Sentry Gun whole in the spawn room");
    }
    return Plugin_Handled;
}

// True when TF2 would blow up what this player carries in a room of this team,
// and the setting says to keep it.
bool IsRenownSentryAtRisk(int client, int roomTeam)
{
    int red = view_as<int>(TFTeam_Red);
    if (roomTeam != red || GetClientTeam(client) != red || !g_CvarSentrySpawnCarry.BoolValue)
    {
        return false;
    }
    if (!HasEntProp(client, Prop_Send, "m_bCarryingObject") || !GetEntProp(client, Prop_Send, "m_bCarryingObject"))
    {
        return false;
    }
    int building = GetEntPropEnt(client, Prop_Send, "m_hCarriedObject");
    char classname[32];
    if (building <= MaxClients || !GetEntityClassname(building, classname, sizeof(classname)) || !StrEqual(classname, "obj_sentrygun"))
    {
        return false;
    }
    return GameRules_GetProp("m_bPlayingMannVsMachine") != 0;
}
