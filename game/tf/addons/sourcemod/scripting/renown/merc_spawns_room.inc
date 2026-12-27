#if defined _RENOWN_MERC_SPAWNS_ROOM_INCLUDED
    #endinput
#endif
#define _RENOWN_MERC_SPAWNS_ROOM_INCLUDED

// The spawn room is no hiding place while a wave runs (#98). The rules are at
// the top of merc_spawns.inc, which includes this file.

// The pure rule: the seconds in the room go up inside it and down outside,
// never under 0, so a step out of the door does not start a new visit.
float RenownSpawnRoomSpent(float spent, bool inside, float passed)
{
    if (inside)
    {
        return spent + passed;
    }
    return spent > passed ? spent - passed : 0.0;
}

// The pure rule: the seconds a merc has for this visit; 0 for no limit.
float RenownSpawnRoomLimit(float limit, float station, bool usedStation)
{
    if (limit <= 0.0)
    {
        return 0.0;
    }
    return usedStation && station > limit ? station : limit;
}

// Expedition rules tick (exp_hud.inc), about once a second.
void TickRenownMercSpawnRoom()
{
    float now = GetGameTime();
    if (now < g_MercRoomNextAt)
    {
        return;
    }
    g_MercRoomNextAt = now + RENOWN_MERC_ROOM_EVERY;
    if (!IsRenownMercSpawnRun())
    {
        return;
    }
    bool wave = IsRenownMvmWaveRunning();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownMercSpawnPlayer(client))
        {
            TickRenownMercInRoom(client, wave);
        }
    }
}

void TickRenownMercInRoom(int client, bool wave)
{
    bool inside = IsRenownMercHome(client);
    g_MercAtHome[client] = inside;
    if (!wave)
    {
        ClearRenownMercRoomClock(client);
        return;
    }
    g_MercRoomSpent[client] = RenownSpawnRoomSpent(g_MercRoomSpent[client], inside, RENOWN_MERC_ROOM_EVERY);
    if (g_MercRoomSpent[client] <= 0.0)
    {
        g_MercRoomStation[client] = false;
    }
    if (!inside)
    {
        return;
    }
    if (HasEntProp(client, Prop_Send, "m_bInUpgradeZone") && GetEntProp(client, Prop_Send, "m_bInUpgradeZone") != 0)
    {
        g_MercRoomStation[client] = true;
    }
    float limit = RenownSpawnRoomLimit(g_CvarSpawnRoomLimit.FloatValue, g_CvarSpawnRoomStation.FloatValue, g_MercRoomStation[client]);
    if (limit <= 0.0)
    {
        return;
    }
    float left = limit - g_MercRoomSpent[client];
    if (left <= 0.0)
    {
        MoveRenownMercOutOfRoom(client, limit);
    }
    else if (left <= g_CvarSpawnRoomWarn.FloatValue)
    {
        PrintHintText(client, "The spawn room is no shelter during a wave\nYou are moved out in %d", RoundToCeil(left));
    }
}

// Out to a random spot, else beside a merc who is out there. With neither
// they stay, and are warned and tried again.
void MoveRenownMercOutOfRoom(int client, float limit)
{
    // Back in the room at once, they have only the warning's time.
    float again = limit - g_CvarSpawnRoomWarn.FloatValue;
    g_MercRoomSpent[client] = again > 0.0 ? again : 0.0;
    if (!MoveRenownMercToRandomSpot(client))
    {
        float spot[3];
        if (!FindRenownPlayerSpot(spot, view_as<TFTeam>(RenownMercTeam())))
        {
            LogMessage("Renown merc spawns on %s: a merc stayed too long in the spawn room, no safe spot to move them to", g_CurrentMap);
            return;
        }
        PutRenownMercAt(client, spot);
    }
    LogMessage("Renown merc spawns on %s: a merc stayed %.0f s in the spawn room during a wave and was moved out", g_CurrentMap, limit);
    PrintHintText(client, "You were moved out of the spawn room");
}
