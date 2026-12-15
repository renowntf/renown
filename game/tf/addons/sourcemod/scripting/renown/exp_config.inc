#if defined _RENOWN_EXP_CONFIG_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_CONFIG_INCLUDED

// Free-for-all Expeditions and the API: threat in the heartbeat and the live
// report, and the admin's Expedition tunables from the server config answer
// (game-data tunables.ts, section "expeditions"). A tunable the admin set
// (listed in "set") overrides its cvar; the rest keep the cvars.

#if defined _ripext_included_
// "threat", "robotsAtOnce": for the server list, the site card and the live
// board. Only in an Expedition.
void AddRenownThreatFields(JSONObject payload)
{
    // Endless survival has no threat: the site shows it as endless.
    if (!IsRenownThreatActive() || IsRenownOneWaveRun())
    {
        return;
    }
    payload.SetInt("threat", g_RenownThreat);
    payload.SetInt("robotsAtOnce", ComputeRenownRobotsAtOnce());
}

bool IsRenownTunableSet(JSONObject tunables, const char[] name)
{
    if (!HasRenownJsonValue(tunables, "set"))
    {
        return false;
    }
    JSONArray set = view_as<JSONArray>(tunables.Get("set"));
    char key[64];
    bool found;
    for (int index = 0; index < set.Length && !found; index++)
    {
        found = set.GetString(index, key, sizeof(key)) && StrEqual(key, name);
    }
    delete set;
    return found;
}

void ApplyRenownExpeditionTunable(JSONObject tunables, const char[] name, ConVar cvar)
{
    if (cvar == null || !IsRenownTunableSet(tunables, name) || !HasRenownJsonValue(tunables, name))
    {
        return;
    }
    int value = tunables.GetInt(name);
    if (value != cvar.IntValue)
    {
        cvar.SetInt(value);
        LogMessage("Renown Expedition: the admin set %s to %d", name, value);
    }
}

// The server config answer (server_config.inc).
void ApplyRenownExpeditionTunables(JSONObject root)
{
    if (root == null || !HasRenownJsonValue(root, "tunables"))
    {
        return;
    }
    JSONObject tunables = view_as<JSONObject>(root.Get("tunables"));
    ApplyRenownExpeditionTunable(tunables, "expeditionsMaxPlayers", g_CvarExpMaxMercs);
    ApplyRenownExpeditionTunable(tunables, "expeditionsRobotCap", g_CvarExpRobotCap);
    ApplyRenownExpeditionTunable(tunables, "expeditionsRobotBase", g_CvarExpRobotBase);
    ApplyRenownExpeditionTunable(tunables, "expeditionsRobotsPerMerc", g_CvarExpRobotsPerMerc);
    ApplyRenownExpeditionTunable(tunables, "expeditionsThreatBase", g_CvarExpThreatBase);
    ApplyRenownExpeditionTunable(tunables, "expeditionsThreatPerMerc", g_CvarExpThreatPerMerc);
    delete tunables;
    if (IsRenownThreatActive())
    {
        ApplyRenownExpeditionLimits();
    }
}
#endif
