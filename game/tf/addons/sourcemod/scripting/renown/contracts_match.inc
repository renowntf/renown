#if defined _RENOWN_CONTRACTS_MATCH_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_MATCH_INCLUDED

// Contracts: who an event credits, and text matching.
// Included from contracts.inc.

int ResolveContractActors(int contract, Event event, int actors[MAXPLAYERS + 1], int maxActors)
{
    int count = 0;
    char field[32];
    strcopy(field, sizeof(field), g_ContractActorField[contract]);
    if (StrEqual(field, "all", false))
    {
        return FillAllRenownPlayers(actors, maxActors);
    }
    if (StrEqual(field, "cappers", false))
    {
        char cappers[64];
        event.GetString("cappers", cappers, sizeof(cappers));
        for (int index = 0; cappers[index] != '\0' && count < maxActors; index++)
        {
            int client = cappers[index];
            if (client >= '0' && client <= '9')
            {
                client -= '0';
            }
            AddUniqueActor(client, actors, count, maxActors);
        }
        return count;
    }
    if (StrEqual(g_ContractActorType[contract], "team", false))
    {
        int team = event.GetInt(field, 0);
        for (int client = 1; client <= MaxClients && count < maxActors; client++)
        {
            if (IsRenownPlayer(client) && GetClientTeam(client) == team)
            {
                AddUniqueActor(client, actors, count, maxActors);
            }
        }
        return count;
    }

    int raw = event.GetInt(field, -1);
    int client = raw;
    if (StrEqual(g_ContractActorType[contract], "userid", false))
    {
        client = GetClientOfUserId(raw);
    }
    else if (StrEqual(g_ContractActorType[contract], "auto", false) && (StrEqual(field, "userid", false) || StrEqual(field, "attacker", false) || StrEqual(field, "assister", false) || StrEqual(field, "ownerid", false) || StrEqual(field, "builderid", false)))
    {
        client = GetClientOfUserId(raw);
    }
    AddUniqueActor(client, actors, count, maxActors);
    return count;
}

void AddUniqueActor(int client, int actors[MAXPLAYERS + 1], int &count, int maxActors)
{
#if defined RENOWN_ROBOT_TEST
    // A test build credits the defenders' bots too (see robots.inc).
    if (!IsRenownRobotMerc(client) || count >= maxActors)
#else
    if (!IsRenownPlayer(client) || count >= maxActors)
#endif
    {
        return;
    }
    for (int index = 0; index < count; index++)
    {
        if (actors[index] == client)
        {
            return;
        }
    }
    actors[count++] = client;
}

bool GetEventText(Event event, const char[] field, char[] value, int maxlen)
{
    event.GetString(field, value, maxlen);
    if (value[0] != '\0')
    {
        return true;
    }
    int number = event.GetInt(field, -2147483647);
    if (number == -2147483647)
    {
        return false;
    }
    IntToString(number, value, maxlen);
    return true;
}

// TF2 names a kill by a sentry steered with the Wrangler "wrangler_kill" (or
// "giger_counter"). Puts the name the sentry has on its own in `weapon`, such
// as "obj_sentrygun3"; false for any other kill.
bool ReadRenownSteeredSentry(Event event, char[] weapon, int maxlen)
{
    if (!IsRenownWeaponWrangledKill(weapon))
    {
        return false;
    }
    int sentry = event.GetInt("inflictor_entindex");
    char className[64];
    if (sentry <= MaxClients || !IsValidEntity(sentry) || !GetEntityClassname(sentry, className, sizeof(className)) || !StrEqual(className, "obj_sentrygun"))
    {
        return false;
    }
    int level = GetEntProp(sentry, Prop_Send, "m_iUpgradeLevel");
    if (GetEntProp(sentry, Prop_Send, "m_bMiniBuilding") != 0)
    {
        strcopy(weapon, maxlen, "obj_minisentry");
    }
    else if (level > 1)
    {
        FormatEx(weapon, maxlen, "obj_sentrygun%d", level);
    }
    else
    {
        strcopy(weapon, maxlen, "obj_sentrygun");
    }
    return true;
}

bool MatchesText(const char[] actual, const char[] expected)
{
    if (expected[0] == '\0' || StrEqual(expected, "any", false) || StrEqual(expected, "*"))
    {
        return true;
    }
    // "a|b|c" matches any one of them, such as every flamethrower's kill icon.
    if (StrContains(expected, "|") != -1)
    {
        char options[16][64];
        int count = ExplodeString(expected, "|", options, sizeof(options), sizeof(options[]));
        for (int option = 0; option < count; option++)
        {
            TrimString(options[option]);
            if (options[option][0] != '\0' && MatchesSingleText(actual, options[option]))
            {
                return true;
            }
        }
        return false;
    }
    return MatchesSingleText(actual, expected);
}

bool MatchesSingleText(const char[] actual, const char[] expected)
{
    if (StrContains(expected, "contains:", false) == 0)
    {
        return StrContains(actual, expected[9], false) != -1;
    }
    return StrEqual(actual, expected, false);
}

// ---- The plugin's own events ------------------------------------------------
//
// Contracts on an event the plugin raises itself (renown_robot_destroyed,
// renown_gauntlet_wave, renown_perk_picked, ...), matched by mode, map, mission, the
// merc's class and wave, and the event's own fields. `filters` holds those
// fields as "name=value;name=value"; a contract filter on a field the event
// does not have never matches.
void AdvanceRenownPluginEventContracts(int client, const char[] eventName, int amount, const char[] filters)
{
    int first, last;
    if (!IsRenownPlayer(client) || amount <= 0 || !GetContractEventRange(eventName, first, last))
    {
        return;
    }
    for (int index = first; index < last; index++)
    {
        int contract = g_EventContracts[index];
        if (!MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]) || !MatchesText(g_CurrentMission, g_ContractMission[contract]) || !RenownContractFitsMerc(contract, client))
        {
            continue;
        }
        if (MatchesRenownPluginEventFilters(contract, filters))
        {
            ApplyContractProgress(client, contract, amount);
        }
    }
}

// Class and wave filters are about the merc and checked by
// RenownContractFitsMerc; every other filter must name one of `filters`.
bool MatchesRenownPluginEventFilters(int contract, const char[] filters)
{
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        char field[32];
        strcopy(field, sizeof(field), g_ContractFilterFields[contract][filter]);
        if (field[0] == '\0' || IsRenownMercClassFilter(field) || IsRenownMercWaveFilter(field))
        {
            continue;
        }
        char actual[64];
        if (!ReadRenownPluginEventField(filters, field, actual, sizeof(actual)) || !MatchesText(actual, g_ContractFilterValues[contract][filter]))
        {
            return false;
        }
    }
    return true;
}

// The value of `field` in "name=value;name=value". False when it is not there.
bool ReadRenownPluginEventField(const char[] filters, const char[] field, char[] value, int maxlen)
{
    char pairs[8][64];
    int count = ExplodeString(filters, ";", pairs, sizeof(pairs), sizeof(pairs[]));
    for (int index = 0; index < count; index++)
    {
        int equals = FindCharInString(pairs[index], '=');
        if (equals <= 0)
        {
            continue;
        }
        pairs[index][equals] = '\0';
        if (StrEqual(pairs[index], field, false))
        {
            strcopy(value, maxlen, pairs[index][equals + 1]);
            return true;
        }
    }
    value[0] = '\0';
    return false;
}
