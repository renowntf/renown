#if defined _RENOWN_NO_RESPAWN_LEAVERS_INCLUDED
    #endinput
#endif
#define _RENOWN_NO_RESPAWN_LEAVERS_INCLUDED

// Mercs who leave RED or the server while a downed merc stays down
// (IsRenownNoRespawnHeld): the squad is counted again without them (#463),
// and leaving is no way back up (#464).
//
// A merc who leaves while down is remembered by Steam account. When they are
// back on RED with a class they stay down, their grave stands where they
// fell, and they are told once. They count as down like anyone else, so a
// squad that is all down still loses the wave, and a lone merc who
// reconnects restarts it instead of waiting for nobody. They are let go by a
// revive, a restarted wave, the end of a Gauntlet wave and the end of the
// run; also when no wave runs and nobody stands, or no grave can be made.
// Hardcore has no graves and keeps nobody here.
// Included from playlist_no_respawn.inc.

// Graves in a row that were gone within RENOWN_LEAVER_GRAVE_SECONDS. After
// that many, TF2 takes no grave for this merc and they stand up.
#define RENOWN_LEAVER_GRAVE_TRIES 3
#define RENOWN_LEAVER_GRAVE_SECONDS 5.0

enum struct RenownLeaver
{
    int account;
    // Where they fell.
    float spot[3];
    // The grave was put up since they came back, when, and how many before
    // it did not last.
    bool placed;
    float placedAt;
    int tries;
    // TF2 spawned them before their grave stood, and they were put down.
    bool putDown;
    bool told;
}

ArrayList g_RenownLeavers;
// The run they left.
char g_RenownLeaversRunId[64];
// The connection of each slot that is down, and where they fell. By user ID,
// so whoever takes the slot next is not down.
int g_RenownDownUserId[MAXPLAYERS + 1];
float g_RenownDownSpot[MAXPLAYERS + 1][3];
// True while a returned merc is put down again: no death of theirs.
bool g_RenownLeaverGoesDown;

// Once, at plugin start (gauntlet_squad.inc).
void InitRenownLeavers()
{
    g_RenownLeavers = new ArrayList(sizeof(RenownLeaver));
    HookEvent("player_team", Event_RenownLeaverTeam, EventHookMode_Post);
}

int FindRenownLeaver(ArrayList leavers, int account)
{
    return leavers == null || account == 0 ? -1 : leavers.FindValue(account, RenownLeaver::account);
}

// A merc leaves while down. One who leaves again before they were back up
// keeps the first spot; their grave goes with them and is put up again.
void AddRenownLeaver(ArrayList leavers, int account, const float spot[3])
{
    if (account == 0)
    {
        return;
    }
    RenownLeaver leaver;
    int index = FindRenownLeaver(leavers, account);
    if (index != -1)
    {
        leavers.GetArray(index, leaver);
        leaver.placed = false;
        leaver.putDown = false;
        leaver.tries = 0;
        leavers.SetArray(index, leaver);
        return;
    }
    leaver.account = account;
    leaver.spot = spot;
    leavers.PushArray(leaver);
}

bool ForgetRenownLeaver(ArrayList leavers, int account)
{
    int index = FindRenownLeaver(leavers, account);
    if (index == -1)
    {
        return false;
    }
    leavers.Erase(index);
    return true;
}

// With no wave to lose and nobody to revive them, a returned merc stands up:
// nothing else would ever bring them back.
bool RenownLeaverMayStand(bool waveRunning, int standing)
{
    return !waveRunning && standing <= 0;
}

// The graves in a row that did not last, now that one is gone after `lived`
// seconds.
int CountRenownLeaverTries(int tries, float lived)
{
    return lived < RENOWN_LEAVER_GRAVE_SECONDS ? tries + 1 : 1;
}

// Everyone is back (a restarted wave), or the hold is over.
void ForgetRenownLeavers()
{
    if (g_RenownLeavers != null && g_RenownLeavers.Length > 0)
    {
        RenownTrace("no_respawn_leavers_free", "mercs=%d", g_RenownLeavers.Length);
        g_RenownLeavers.Clear();
    }
}

bool AreRenownLeaversHeld()
{
    return IsRenownNoRespawnHeld() && !RenownModifierActive(Modifier_Hardcore) && StrEqual(g_RenownLeaversRunId, g_RunId);
}

// The record of a merc who must stay down, or -1.
int GetRenownLeaverIndex(int client)
{
    if (!IsRenownPlayer(client) || !AreRenownLeaversHeld())
    {
        return -1;
    }
    return FindRenownLeaver(g_RenownLeavers, GetSteamAccountID(client, false));
}

// The join tick (exp_public.inc) does not spawn these.
bool IsRenownLeaverHeld(int client)
{
    return GetRenownLeaverIndex(client) != -1;
}

bool IsRenownLeaverGoingDown()
{
    return g_RenownLeaverGoesDown;
}

// TF2 keeps the class a merc picked apart from the one they spawned with.
bool HasRenownPickedClass(int client)
{
    return TF2_GetPlayerClass(client) != TFClass_Unknown || GetEntProp(client, Prop_Send, "m_iDesiredPlayerClass") > 0;
}

// From OnRenownNoRespawnDeath.
void NoteRenownMercDown(int client)
{
    g_RenownDownUserId[client] = GetClientUserId(client);
    GetClientAbsOrigin(client, g_RenownDownSpot[client]);
    g_RenownDownSpot[client][2] += 8.0;
    ForgetRenownLeaver(g_RenownLeavers, GetSteamAccountID(client, false));
}

public void Event_RenownLeaverTeam(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (event.GetBool("disconnect") || !IsRenownPlayer(client) || !IsRenownNoRespawnHeld())
    {
        return;
    }
    int team = event.GetInt("team");
    int oldTeam = event.GetInt("oldteam");
    if (oldTeam == RenownMercTeam() && team != oldTeam)
    {
        OnRenownMercLeavesRed(client);
    }
    else if (team == RenownMercTeam() && oldTeam == view_as<int>(TFTeam_Spectator) && !IsRenownLeaverHeld(client))
    {
        // Moved to spectator while standing (AFK): they spawn again.
        RespawnRenownExpeditionJoin(client);
    }
}

// From OnClientDisconnect (gauntlet_squad.inc), with the merc still in game.
void OnRenownLeaverDisconnect(int client)
{
    if (IsRenownNoRespawnHeld() && IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam())
    {
        OnRenownMercLeavesRed(client);
    }
    g_RenownDownUserId[client] = 0;
}

void OnRenownMercLeavesRed(int client)
{
    bool down = g_RenownDownUserId[client] == GetClientUserId(client);
    g_RenownDownUserId[client] = 0;
    if (down || IsRenownLeaverHeld(client))
    {
        KeepRenownLeaver(client);
    }
    // The mercs who are left may all be down.
    StartRenownNoRespawnCheck();
}

void KeepRenownLeaver(int client)
{
    if (g_RenownLeavers == null || RenownModifierActive(Modifier_Hardcore))
    {
        return;
    }
    if (!StrEqual(g_RenownLeaversRunId, g_RunId))
    {
        ForgetRenownLeavers();
        strcopy(g_RenownLeaversRunId, sizeof(g_RenownLeaversRunId), g_RunId);
    }
    float spot[3];
    spot = g_RenownDownSpot[client];
    // TF2's grave of a merc who fell in the air lies on the ground.
    int marker = FindReviveMarkerForOwner(client);
    if (marker != -1)
    {
        GetEntPropVector(marker, Prop_Send, "m_vecOrigin", spot);
    }
    AddRenownLeaver(g_RenownLeavers, GetSteamAccountID(client, false), spot);
    RenownTrace("no_respawn_leaver", "client=%d mercs=%d", client, g_RenownLeavers.Length);
}

// Every rules tick, in every mode (playlist_effects.inc).
void TickRenownLeavers()
{
    if (g_RenownLeavers == null || g_RenownLeavers.Length == 0)
    {
        return;
    }
    if (!AreRenownLeaversHeld())
    {
        ForgetRenownLeavers();
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        int index = GetRenownLeaverIndex(client);
        if (index == -1 || GetClientTeam(client) != RenownMercTeam() || IsPlayerAlive(client) || !HasRenownPickedClass(client))
        {
            continue;
        }
        int mercs;
        if (RenownLeaverMayStand(IsRenownMvmWaveRunning(), CountRenownStandingMercs(mercs)))
        {
            StandRenownLeaverUp(client, "nobody_stands");
            continue;
        }
        KeepRenownLeaverGrave(client, index);
    }
}

void StandRenownLeaverUp(int client, const char[] reason)
{
    RenownTrace("no_respawn_leaver_up", "client=%d reason=%s", client, reason);
    ForgetRenownLeaver(g_RenownLeavers, GetSteamAccountID(client, false));
    TF2_RespawnPlayer(client);
}

// A returned merc's grave, where they fell: their way back.
void KeepRenownLeaverGrave(int client, int index)
{
    RenownLeaver leaver;
    g_RenownLeavers.GetArray(index, leaver);
    int marker = FindReviveMarkerForOwner(client);
    if (leaver.placed && marker != -1)
    {
        return;
    }
    if (leaver.placed)
    {
        leaver.tries = CountRenownLeaverTries(leaver.tries, GetGameTime() - leaver.placedAt);
    }
    if (marker == -1 && leaver.tries < RENOWN_LEAVER_GRAVE_TRIES)
    {
        CreateReviveMarker(client);
        marker = FindReviveMarkerForOwner(client);
    }
    if (marker == -1)
    {
        StandRenownLeaverUp(client, "no_grave");
        return;
    }
    TeleportEntity(marker, leaver.spot, NULL_VECTOR, NULL_VECTOR);
    leaver.placed = true;
    leaver.placedAt = GetGameTime();
    bool tell = !leaver.told;
    leaver.told = true;
    g_RenownLeavers.SetArray(index, leaver);
    RenownTrace("no_respawn_leaver_grave", "client=%d tries=%d", client, leaver.tries);
    if (tell)
    {
        RenownChat(client, "You left while down, so you are {value}still down{reset}. A revive at your grave brings you back");
        PrintHintText(client, "Still down\nOnly a revive at your grave brings you back");
    }
    // Back with nobody standing: the wave is lost, and starts again.
    StartRenownNoRespawnCheck();
}

// From EventPlayerSpawn. A spawn after the grave stood is a revive. TF2 can
// also spawn a new connection by itself as they pick a class: that merc goes
// down again, once.
void OnRenownLeaverSpawn(int client)
{
    if (!IsPlayerAlive(client) || GetClientTeam(client) != RenownMercTeam())
    {
        return;
    }
    g_RenownDownUserId[client] = 0;
    int index = GetRenownLeaverIndex(client);
    if (index == -1)
    {
        return;
    }
    RenownLeaver leaver;
    g_RenownLeavers.GetArray(index, leaver);
    if (leaver.placed || leaver.putDown)
    {
        g_RenownLeavers.Erase(index);
        return;
    }
    leaver.putDown = true;
    g_RenownLeavers.SetArray(index, leaver);
    RequestFrame(Frame_RenownLeaverDown, GetClientUserId(client));
}

public void Frame_RenownLeaverDown(any userId)
{
    int client = GetClientOfUserId(userId);
    // A restarted wave has let them go by now.
    if (client < 1 || !IsRenownLeaverHeld(client) || !IsPlayerAlive(client) || GetClientTeam(client) != RenownMercTeam())
    {
        return;
    }
    int mercs;
    // Without this merc, who stands right now.
    if (!RenownLeaverMayStand(IsRenownMvmWaveRunning(), CountRenownStandingMercs(mercs) - 1))
    {
        RenownTrace("no_respawn_leaver_down", "client=%d", client);
        g_RenownLeaverGoesDown = true;
        ForcePlayerSuicide(client);
        g_RenownLeaverGoesDown = false;
    }
    if (IsPlayerAlive(client))
    {
        ForgetRenownLeaver(g_RenownLeavers, GetSteamAccountID(client, false));
    }
}

#include "renown/no_respawn_leavers_tests.inc"
