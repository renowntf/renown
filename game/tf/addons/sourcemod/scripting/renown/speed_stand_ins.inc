#if !defined RENOWN_SPEED_TEST || defined _RENOWN_SPEED_STAND_INS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPEED_STAND_INS_INCLUDED

// Who is a stand-in merc in the speed measurement (tests/renown_speed.sp, #1182).
// Only a build with RENOWN_SPEED_TEST=1 has this: the live build stops at the
// first line of this file. The measured plugin is the live code, with one
// difference: a stand-in counts as a person, with a SteamID. Without that the
// plugin would skip the HUD texts, the saves, the reports and the other work it
// does for each merc.

bool g_SpeedMerc[MAXPLAYERS + 1];
bool g_SpeedOnBefore[MAXPLAYERS + 1];
bool g_SpeedJoining;

bool RenownSpeedIsFake(int client)
{
    if (!IsFakeClient(client))
    {
        return false;
    }
    // While a stand-in joins, the one client that was not there before is it.
    return !g_SpeedMerc[client] && !(g_SpeedJoining && !g_SpeedOnBefore[client]);
}

#define IsFakeClient(%1) RenownSpeedIsFake(%1)

// A SteamID64 below the first one Steam gave out: nobody has it.
bool RenownSpeedAuthId(int client, AuthIdType type, char[] auth, int maxlen, bool validate = true)
{
    if (client >= 1 && client <= MaxClients && g_SpeedMerc[client] && type == AuthId_SteamID64)
    {
        FormatEx(auth, maxlen, "76561197960000%03d", client);
        return true;
    }
    return GetClientAuthId(client, type, auth, maxlen, validate);
}

// Without the brackets: a macro with them takes one argument a place.
#define GetClientAuthId RenownSpeedAuthId
