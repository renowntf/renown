#if defined _RENOWN_CHEATS_GUARD_INCLUDED
    #endinput
#endif
#define _RENOWN_CHEATS_GUARD_INCLUDED

// No progress counts on a server with sv_cheats on: with cheats an admin can
// hand out credits, kill robots with a command and jump waves. From the
// moment cheats go on until a map starts with them off, nothing a merc earns
// is kept: no XP, stats, contracts, robot or weapon counts, drops, records,
// surge bonus or sync. What was earned before is saved first. A map change
// loads each merc's saved progress again (renown.sp OnClientPutInServer), so
// what the paused map added in memory goes with it.
// A map a party's Mission workshop mission plays on is paused the same way
// (player_mission.inc): anyone can make an easy mission.
// Included from modes.inc.

ConVar g_CvarRenownCheats;
bool g_RenownProgressPaused;
// The merc (user id) told of the pause on this map, per slot.
int g_RenownPauseToldUserId[MAXPLAYERS + 1];

void InitRenownCheatsGuard()
{
    g_CvarRenownCheats = FindConVar("sv_cheats");
    if (g_CvarRenownCheats == null)
    {
        return;
    }
    g_CvarRenownCheats.AddChangeHook(OnRenownCheatsChanged);
    // A plugin loaded on a map with cheats on.
    g_RenownProgressPaused = g_CvarRenownCheats.BoolValue;
}

// Whether progress is paused once sv_cheats reads `cheatsOn`. A pause holds
// until the map ends, even when cheats go off; a new map starts from
// sv_cheats alone.
bool RenownProgressPausedAfter(bool paused, bool cheatsOn, bool mapStart)
{
    return cheatsOn || (paused && !mapStart);
}

// Whether what `client` earns now is thrown away. Client 0 is the
// server's rule, for reports that are not one merc's.
bool IsRenownProgressPaused(int client)
{
#if defined RENOWN_TESTS
    // The self-test turns sv_cheats on to jump waves and still checks the XP,
    // robots and hauls its stand-in merc earns (tests.inc).
    if (client > 0 && IsRenownTestMerc(client))
    {
        return false;
    }
#else
    #pragma unused client
#endif
    return g_RenownProgressPaused;
}

void RenownCheatsMapStart()
{
    // First, so nothing on a workshop mission's map can count.
    RenownPlayerMissionMapStart();
    bool cheatsOn = g_CvarRenownCheats != null && g_CvarRenownCheats.BoolValue;
    g_RenownProgressPaused = RenownProgressPausedAfter(g_RenownProgressPaused, cheatsOn, true) || IsRenownPlayerMissionMap();
    for (int client = 0; client <= MaxClients; client++)
    {
        g_RenownPauseToldUserId[client] = 0;
    }
}

public void OnRenownCheatsChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    bool cheatsOn = StringToFloat(newValue) != 0.0;
    if (cheatsOn == (StringToFloat(oldValue) != 0.0))
    {
        return;
    }
    if (!cheatsOn)
    {
        if (g_RenownProgressPaused)
        {
            RenownChatAll("sv_cheats is off. Progress counts again next map");
        }
        return;
    }
    if (!g_RenownProgressPaused)
    {
        // What every merc earned before cheats went on is kept.
        FlushAllPlayers();
        LogMessage("Renown: sv_cheats is on; no progress counts until a map starts with it off");
    }
    g_RenownProgressPaused = true;
    for (int client = 1; client <= MaxClients; client++)
    {
        TellRenownProgressPaused(client);
    }
}

// Each merc hears it once a map; a merc who joins later hears it at the next
// regular sync (sync.inc).
void TellRenownProgressPaused(int client)
{
    if (!g_RenownProgressPaused || !IsClientInGame(client) || IsFakeClient(client))
    {
        return;
    }
    int userId = GetClientUserId(client);
    if (g_RenownPauseToldUserId[client] == userId)
    {
        return;
    }
    g_RenownPauseToldUserId[client] = userId;
    if (IsRenownPlayerMissionMap())
    {
        RenownChat(client, "This is a {value}Mission workshop{reset} mission: no XP, drops, contracts, stars or records count");
        return;
    }
    RenownChat(client, "{error}sv_cheats is on:{reset} no XP, stats, drops or records count");
    RenownChat(client, "It counts again once a map starts with cheats off");
}

#if defined RENOWN_TESTS
public void RenownTest_CheatsGuard()
{
    AssertFalse("cheats off counts", RenownProgressPausedAfter(false, false, false));
    AssertTrue("cheats on pauses", RenownProgressPausedAfter(false, true, false));
    AssertTrue("cheats off again keeps the map paused", RenownProgressPausedAfter(true, false, false));
    AssertFalse("a map that starts with cheats off counts", RenownProgressPausedAfter(true, false, true));
    AssertTrue("a map that starts with cheats on is paused", RenownProgressPausedAfter(false, true, true));
    AssertTrue("cheats on through a map change stay paused", RenownProgressPausedAfter(true, true, true));

    bool saved = g_RenownProgressPaused;
    g_RenownProgressPaused = true;
    AssertTrue("the server rule reads the pause", IsRenownProgressPaused(0));
    AssertFalse("no weapon mastery counts while paused", IsRenownWeaponMasteryActive());
    g_RenownProgressPaused = false;
    AssertFalse("the server rule reads no pause", IsRenownProgressPaused(0));
    g_RenownProgressPaused = saved;
}
#endif
