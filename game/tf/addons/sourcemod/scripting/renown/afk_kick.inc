#if defined _RENOWN_AFK_KICK_INCLUDED
    #endinput
#endif
#define _RENOWN_AFK_KICK_INCLUDED

// An AFK merc is moved out so the queue can fill the slot (renowntf/renown#198).
// Included from shorthanded.inc, which owns the seats.
//
// Only seconds of a running wave without input count (the inputs are those of
// wave_afk.inc, chat and voice lines too). Breaks, dead time, the upgrade
// station and an open web window never count, and any input starts again from
// 0. A merc in spectator counts as well: they take a slot too.
//
// renown_afk_warn seconds before the limit the merc is warned, with a
// countdown in the middle of the screen. Then they are disconnected, because
// TF2 has no free slot while they stay connected, spectator or not. In a squad
// run the seat opens at once, without the reconnect grace.
//
// Never moved out: staff (renown_afk_kick_exempt_staff) and the last player on
// the server, whose slot nobody waits for. They get the whole warning once
// that changes.
//
// This replaces TF2's own idle check, which counts breaks and dead time: the
// cfg files set mp_idledealmethod 0.
//
// Log lines, each after "afk: ":
//   <SteamID64> is warned after <n> s without input, wave <n> on <map>
//   <SteamID64> is moved out after <n> s without input, wave <n> on <map>
//   <SteamID64> takes the slot of a merc who was moved out, wave <n> on <map>

// No limit is shorter than this, but 0 is off.
#define RENOWN_AFK_KICK_SHORTEST 60

enum RenownAfkKickStep
{
    RenownAfkKick_None = 0,
    // The warning starts, it goes on, and the merc has to go.
    RenownAfkKick_Warn,
    RenownAfkKick_Count,
    RenownAfkKick_Kick
}

enum struct RenownAfkKickClock
{
    // Seconds that count, since the last input.
    int idle;
    bool warned;

    void Input()
    {
        this.idle = 0;
        this.warned = false;
    }

    // One second that counts, without input. `movable`: not staff, and not
    // alone on the server.
    RenownAfkKickStep Second(bool movable, int limit, int warn)
    {
        if (limit <= 0)
        {
            this.Input();
            return RenownAfkKick_None;
        }
        int start = limit - warn;
        this.idle++;
        if (!movable)
        {
            // Waits just before the warning, so nobody goes without one.
            this.idle = this.idle < start ? this.idle : start - 1;
            this.warned = false;
            return RenownAfkKick_None;
        }
        if (this.idle < start)
        {
            return RenownAfkKick_None;
        }
        if (!this.warned)
        {
            this.warned = true;
            this.idle = start;
            return RenownAfkKick_Warn;
        }
        return this.idle >= limit ? RenownAfkKick_Kick : RenownAfkKick_Count;
    }
}

ConVar g_CvarAfkKick;
ConVar g_CvarAfkKickExpedition;
ConVar g_CvarAfkKickWarn;
ConVar g_CvarAfkKickExemptStaff;
RenownAfkKickClock g_AfkKick[MAXPLAYERS + 1];
// The user id of the merc moved out of each client slot, until the next one.
int g_AfkKickUserId[MAXPLAYERS + 1];
// Slots freed and not taken yet, and when the last one was (engine time).
int g_AfkSlotsFreed;
float g_AfkSlotFreedAt;

void InitRenownAfkKick()
{
    g_CvarAfkKick = CreateConVar("renown_afk_kick", "180", "Seconds of a wave without any input until a merc is moved out and the queue fills the slot, outside Expeditions (0 = off, else at least 60)", _, true, 0.0, true, 3600.0);
    g_CvarAfkKickExpedition = CreateConVar("renown_afk_kick_expedition", "360", "The same in a free-for-all Expedition (0 = off, else at least 60)", _, true, 0.0, true, 3600.0);
    g_CvarAfkKickWarn = CreateConVar("renown_afk_warn", "30", "Seconds before an AFK merc is moved out that they are warned", _, true, 10.0, true, 120.0);
    g_CvarAfkKickExemptStaff = CreateConVar("renown_afk_kick_exempt_staff", "1", "Staff (generic admin, or the override renown_afk_exempt) are never moved out for being AFK", _, true, 0.0, true, 1.0);
    AddCommandListener(OnRenownAfkTalk, "say");
    AddCommandListener(OnRenownAfkTalk, "say_team");
    AddCommandListener(OnRenownAfkTalk, "voicemenu");
}

// A merc who types or calls out is there, but the game sends no keys then.
public Action OnRenownAfkTalk(int client, const char[] command, int argc)
{
    ResetRenownAfkKick(client);
    return Plugin_Continue;
}

void ResetRenownAfkKick(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_AfkKick[client].Input();
    }
}

// The limit a setting means: 0 is off, anything else is a minute or more.
int GetRenownAfkKickLimit(int setting)
{
    if (setting <= 0)
    {
        return 0;
    }
    return setting < RENOWN_AFK_KICK_SHORTEST ? RENOWN_AFK_KICK_SHORTEST : setting;
}

// The warning is at most half of the limit.
int GetRenownAfkKickWarning(int setting, int limit)
{
    return setting > limit / 2 ? limit / 2 : setting;
}

int GetRenownAfkKickSeconds()
{
    // Only a free-for-all Expedition is not a squad mode.
    return GetRenownAfkKickLimit(IsRenownSquadMode() ? g_CvarAfkKick.IntValue : g_CvarAfkKickExpedition.IntValue);
}

// A player who holds a slot without a place in the fight: spectator, or still
// on the team screen.
bool IsRenownAfkBystander(int client)
{
    return IsClientInGame(client) && IsRenownCrewHuman(client) && GetClientTeam(client) <= view_as<int>(TFTeam_Spectator);
}

// At the upgrade station, or a web window is open: they read or shop. The
// window's watch (motd_hud.inc) also ends when it was closed with Escape.
bool IsRenownAfkBusy(int client)
{
    if (HasEntProp(client, Prop_Send, "m_bInUpgradeZone") && GetEntProp(client, Prop_Send, "m_bInUpgradeZone") != 0)
    {
        return true;
    }
    return IsRenownMotdOpen(client) && g_RenownMotdHudWatch[client] == GetClientUserId(client);
}

bool IsRenownAfkKickExempt(int client)
{
    return g_CvarAfkKickExemptStaff.BoolValue && CheckCommandAccess(client, "renown_afk_exempt", ADMFLAG_GENERIC, true);
}

bool IsRenownAfkAlone(int client)
{
    for (int other = 1; other <= MaxClients; other++)
    {
        if (other != client && IsRenownCrewHuman(other) && !IsClientInKickQueue(other))
        {
            return false;
        }
    }
    return true;
}

// Once a second for each merc and bystander, from Timer_RenownWaveAfk.
// `counts`: a wave runs and they are not dead.
void StepRenownAfkKick(int client, bool counts, bool input)
{
    if (IsFakeClient(client) || IsClientInKickQueue(client))
    {
        return;
    }
    if (input)
    {
        g_AfkKick[client].Input();
        return;
    }
    if (!counts || IsRenownAfkBusy(client))
    {
        return;
    }
    int limit = GetRenownAfkKickSeconds();
    int warn = GetRenownAfkKickWarning(g_CvarAfkKickWarn.IntValue, limit);
    // Who may go only matters near the limit.
    bool near = g_AfkKick[client].idle + 1 >= limit - warn;
    bool movable = !near || (!IsRenownAfkKickExempt(client) && !IsRenownAfkAlone(client));
    RenownAfkKickStep step = g_AfkKick[client].Second(movable, limit, warn);
    if (step == RenownAfkKick_None)
    {
        return;
    }
    if (step == RenownAfkKick_Kick)
    {
        MoveOutRenownAfk(client);
        return;
    }
    int left = limit - g_AfkKick[client].idle;
    PrintCenterText(client, "You are AFK. Move, or you lose your slot in %d s", left);
    if (step == RenownAfkKick_Warn)
    {
        RenownChat(client, "You are AFK, move or lose your slot in {value}%d{reset} s", left);
        EmitSoundToClient(client, RENOWN_SOUND_DROP_BEEP);
        LogRenownAfkKick(client, "is warned after", g_AfkKick[client].idle);
    }
}

void LogRenownAfkKick(int client, const char[] what, int seconds)
{
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        strcopy(steamId, sizeof(steamId), "unknown");
    }
    LogMessage("afk: %s %s %d s without input, wave %d on %s", steamId, what, seconds, g_Wave, g_CurrentMap);
}

void MoveOutRenownAfk(int client)
{
    int seconds = g_AfkKick[client].idle;
    LogRenownAfkKick(client, "is moved out after", seconds);
    char steamId[32], name[MAX_NAME_LENGTH];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        steamId[0] = '\0';
    }
    GetClientName(client, name, sizeof(name));
    // A merc in spectator whose seat opened before has none to open again.
    bool seat = steamId[0] != '\0' && IsRenownSquadRun() && (GetClientTeam(client) == RenownMercTeam() || FindRenownSeatHold(steamId) != -1);
    if (!seat)
    {
        RenownChatAll("{value}%N{reset} was AFK, their slot is open", client);
    }
    g_AfkKickUserId[client] = GetClientUserId(client);
    g_AfkSlotsFreed++;
    g_AfkSlotFreedAt = GetEngineTime();
    // The slot is free once they are gone, a moment after the kick.
    DataPack pack;
    CreateDataTimer(1.0, Timer_RenownAfkMovedOut, pack, TIMER_FLAG_NO_MAPCHANGE);
    pack.WriteCell(seat);
    pack.WriteString(steamId);
    pack.WriteString(name);
    KickClient(client, "You were AFK for %d min in a wave, so your slot went to the next merc. Queue again from Play on renown.tf", (seconds + 30) / 60);
}

public Action Timer_RenownAfkMovedOut(Handle timer, DataPack pack)
{
    char steamId[32], name[MAX_NAME_LENGTH];
    pack.Reset();
    bool seat = pack.ReadCell() != 0;
    pack.ReadString(steamId, sizeof(steamId));
    pack.ReadString(name, sizeof(name));
    OpenRenownAfkSlot(steamId, name, seat);
    return Plugin_Stop;
}

// Nothing keeps the slot of the merc who is gone: no crew hold, no seat hold.
void OpenRenownAfkSlot(const char[] steamId, const char[] name, bool seat)
{
    RemoveRenownCrewMember(steamId);
    int held = FindRenownSeatHold(steamId);
    if (held != -1)
    {
        RemoveRenownSeatHold(held);
    }
    if (seat && IsRenownSquadRun())
    {
        OpenRenownSeat(steamId, name, "afk");
        return;
    }
    SyncRenownServerHeartbeat();
}

// Their disconnect holds no seat (Event_RenownSeatDisconnect).
bool WasRenownAfkMovedOut(int client)
{
    return g_AfkKickUserId[client] != 0 && g_AfkKickUserId[client] == GetClientUserId(client);
}

// A player joins the mercs' team (Event_RenownSeatTeam). One who connected
// after the slot came free has taken it.
void NoteRenownAfkSlotTaken(int client)
{
    if (!TakeRenownAfkSlot(GetClientTime(client), GetEngineTime()))
    {
        return;
    }
    char steamId[32];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        strcopy(steamId, sizeof(steamId), "unknown");
    }
    LogMessage("afk: %s takes the slot of a merc who was moved out, wave %d on %s", steamId, g_Wave, g_CurrentMap);
}

bool TakeRenownAfkSlot(float connectedFor, float now)
{
    if (g_AfkSlotsFreed <= 0 || now - connectedFor < g_AfkSlotFreedAt)
    {
        return false;
    }
    g_AfkSlotsFreed--;
    return true;
}
