#if defined _RENOWN_TEAMMATE_GLOW_INCLUDED
    #endinput
#endif
#define _RENOWN_TEAMMATE_GLOW_INCLUDED

// Teammates glow for the whole match with TF2's own respawn glow (#320).
// Renown draws no teammate outline itself: the cfg files set
//
//   tf_spawn_glows_duration -1   every spawn gives TF_COND_TEAM_GLOWS with no
//                                end, so it lasts until the merc dies
//   tf_spec_xray 1               the game client draws no glow while this is 0
//
// The client only outlines the merc's own team, so robots stay plain. The one
// exception is the spectator team, which sees both teams with tf_spec_xray on:
// those clients are told it is 0, and get the server's value back on a team.
// A player can turn the glow off with tf_enable_glows_after_respawn 0.

ConVar g_RenownSpecXray;

void InitRenownTeammateGlow()
{
    g_RenownSpecXray = FindConVar("tf_spec_xray");
    HookEvent("player_team", Event_RenownTeammateGlowTeam, EventHookMode_Post);
}

// After the cfg files, once per map: logs what the server runs with.
void RenownTeammateGlowConfigsExecuted()
{
    ConVar duration = FindConVar("tf_spawn_glows_duration");
    if (duration == null || g_RenownSpecXray == null)
    {
        LogError("Teammate glow: TF2 no longer has tf_spawn_glows_duration or tf_spec_xray");
        return;
    }
    LogMessage("Teammate glow: tf_spawn_glows_duration %d, tf_spec_xray %d", duration.IntValue, g_RenownSpecXray.IntValue);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client))
        {
            SendRenownSpecXray(client, GetClientTeam(client));
        }
    }
}

public void Event_RenownTeammateGlowTeam(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client > 0 && !event.GetBool("disconnect") && IsClientInGame(client))
    {
        SendRenownSpecXray(client, event.GetInt("team"));
    }
}

void SendRenownSpecXray(int client, int team)
{
    if (g_RenownSpecXray == null || IsFakeClient(client))
    {
        return;
    }
    char value[8];
    IntToString(GetRenownSpecXrayFor(team, g_RenownSpecXray.IntValue), value, sizeof(value));
    g_RenownSpecXray.ReplicateToClient(client, value);
}

int GetRenownSpecXrayFor(int team, int serverValue)
{
    return team == view_as<int>(TFTeam_Spectator) ? 0 : serverValue;
}

#if defined RENOWN_TESTS
// TF_COND_TEAM_GLOWS in TF2's tf_shareddefs.h.
#define RENOWN_TEST_COND_TEAM_GLOWS view_as<TFCond>(114)

public void RenownTest_TeammateGlow()
{
    AssertTrue("a RED merc gets the server's value", GetRenownSpecXrayFor(view_as<int>(TFTeam_Red), 1) == 1);
    AssertTrue("a BLU merc gets the server's value", GetRenownSpecXrayFor(view_as<int>(TFTeam_Blue), 1) == 1);
    AssertTrue("a spectator sees no robot glow", GetRenownSpecXrayFor(view_as<int>(TFTeam_Spectator), 1) == 0);

    // -1 must give the glow on every spawn: TF2 may not read it as "none".
    ConVar duration = FindConVar("tf_spawn_glows_duration");
    AssertTrue("TF2 has tf_spawn_glows_duration", duration != null);
    AssertTrue("TF2 has tf_spec_xray", g_RenownSpecXray != null);
    int merc = duration == null ? 0 : CreateRenownTestChargeMerc();
    if (merc == 0)
    {
        return;
    }
    int before = duration.IntValue;
    duration.IntValue = -1;
    TF2_RespawnPlayer(merc);
    AssertTrue("a respawned merc glows", TF2_IsPlayerInCondition(merc, RENOWN_TEST_COND_TEAM_GLOWS));
    TF2_SetPlayerClass(merc, TFClass_Medic);
    TF2_RespawnPlayer(merc);
    AssertTrue("a merc glows after a class change", TF2_IsPlayerInCondition(merc, RENOWN_TEST_COND_TEAM_GLOWS));
    duration.IntValue = before;
    KickRenownChargeTestClient(merc);
}
#endif
