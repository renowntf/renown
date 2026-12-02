#if defined _RENOWN_CONTRACTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_INCLUDED

void LoadContracts()
{
    LoadContractsFromDatabase();
    if (g_ContractCount == 0)
    {
        SeedContractsIfEmpty();
    }
    // Supplemental mission contracts use INSERT OR IGNORE so an admin's
    // server-side edits remain authoritative while new catalog IDs migrate
    // onto existing SQLite installations.
    SeedMissingMvmContracts();
    LoadContractsFromDatabase();
    LogMessage("Renown loaded %d server-side event-driven contracts", g_ContractCount);
}

void LoadContractsFromDatabase()
{
    g_ContractCount = 0;
    if (g_Database == null)
    {
        return;
    }
    DBResultSet result = SQL_Query(g_Database, "SELECT id, display_name, cadence, mode, map, mission, event, actor_field, actor_type, amount_field, target, reward_cosmetic, filter_1_field, filter_1_value, filter_2_field, filter_2_value, filter_3_field, filter_3_value, filter_4_field, filter_4_value, parent, points FROM contract_definitions ORDER BY id ASC;");
    if (result == null)
    {
        return;
    }
    while (SQL_FetchRow(result) && g_ContractCount < RENOWN_MAX_CONTRACTS)
    {
        ReadContractRow(result, g_ContractCount);
        if (IsContractDefinitionValid(g_ContractCount))
        {
            g_ContractCount++;
        }
    }
    delete result;
    ResolveContractParents();
}

// Finds each bonus objective's contract. Objectives are one level deep: a
// row that names a missing contract, itself, or another objective never
// counts, so a typing error cannot turn a bonus into a contract of its own.
void ResolveContractParents()
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        g_ContractParent[contract] = RENOWN_CONTRACT_NO_PARENT;
        if (g_ContractParentIds[contract][0] == '\0')
        {
            continue;
        }
        int parent = FindContractIndex(g_ContractParentIds[contract]);
        if (parent == -1 || parent == contract || g_ContractParentIds[parent][0] != '\0')
        {
            g_ContractParent[contract] = RENOWN_CONTRACT_ORPHAN;
            LogError("Renown bonus objective %s names contract %s, which is missing or is an objective itself; it will not count", g_ContractIds[contract], g_ContractParentIds[contract]);
            continue;
        }
        g_ContractParent[contract] = parent;
    }
}

// The bonus objectives of a contract, in list order. Returns how many.
int GetContractObjectives(int contract, int[] objectives, int maxObjectives)
{
    int count = 0;
    for (int other = 0; other < g_ContractCount && count < maxObjectives; other++)
    {
        if (g_ContractParent[other] == contract)
        {
            objectives[count++] = other;
        }
    }
    return count;
}

void ReadContractRow(DBResultSet result, int contract)
{
    SQL_FetchString(result, 0, g_ContractIds[contract], sizeof(g_ContractIds[]));
    SQL_FetchString(result, 1, g_ContractDisplayNames[contract], sizeof(g_ContractDisplayNames[]));
    SQL_FetchString(result, 2, g_ContractCadence[contract], sizeof(g_ContractCadence[]));
    SQL_FetchString(result, 3, g_ContractMode[contract], sizeof(g_ContractMode[]));
    SQL_FetchString(result, 4, g_ContractMap[contract], sizeof(g_ContractMap[]));
    SQL_FetchString(result, 5, g_ContractMission[contract], sizeof(g_ContractMission[]));
    SQL_FetchString(result, 6, g_ContractEvent[contract], sizeof(g_ContractEvent[]));
    SQL_FetchString(result, 7, g_ContractActorField[contract], sizeof(g_ContractActorField[]));
    SQL_FetchString(result, 8, g_ContractActorType[contract], sizeof(g_ContractActorType[]));
    SQL_FetchString(result, 9, g_ContractAmountField[contract], sizeof(g_ContractAmountField[]));
    g_ContractTarget[contract] = SQL_FetchInt(result, 10);
    SQL_FetchString(result, 11, g_ContractRewardCosmetic[contract], sizeof(g_ContractRewardCosmetic[]));
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        int fieldColumn = 12 + filter * 2;
        SQL_FetchString(result, fieldColumn, g_ContractFilterFields[contract][filter], sizeof(g_ContractFilterFields[][]));
        SQL_FetchString(result, fieldColumn + 1, g_ContractFilterValues[contract][filter], sizeof(g_ContractFilterValues[][]));
    }
    SQL_FetchString(result, 20, g_ContractParentIds[contract], sizeof(g_ContractParentIds[]));
    g_ContractPoints[contract] = SQL_FetchInt(result, 21);
    g_ContractParent[contract] = RENOWN_CONTRACT_NO_PARENT;
}

bool IsContractDefinitionValid(int contract)
{
    if (!IsSafeIdentifier(g_ContractIds[contract]) || !IsSafeIdentifier(g_ContractEvent[contract]) || g_ContractTarget[contract] <= 0)
    {
        return false;
    }
    if (g_ContractParentIds[contract][0] != '\0' && !IsSafeIdentifier(g_ContractParentIds[contract]))
    {
        return false;
    }
    if (g_ContractPoints[contract] < 1)
    {
        g_ContractPoints[contract] = 1;
    }
    else if (g_ContractPoints[contract] > RENOWN_CONTRACT_POINTS_MAX)
    {
        g_ContractPoints[contract] = RENOWN_CONTRACT_POINTS_MAX;
    }
    if (g_ContractDisplayNames[contract][0] == '\0')
    {
        strcopy(g_ContractDisplayNames[contract], sizeof(g_ContractDisplayNames[]), g_ContractIds[contract]);
    }
    return true;
}

void SeedContractsIfEmpty()
{
    if (g_Database == null)
    {
        return;
    }
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), "configs/renown_contracts.seed.cfg");
    KeyValues config = new KeyValues("RenownContracts");
    if (!config.ImportFromFile(path))
    {
        LogError("Renown contract seed could not be loaded: %s", path);
        delete config;
        return;
    }
    if (config.GotoFirstSubKey())
    {
        do
        {
            char id[64];
            config.GetSectionName(id, sizeof(id));
            InsertContractFromKeyValues(config, id, true);
        }
        while (config.GotoNextKey());
    }
    delete config;
}

void SeedMissingMvmContracts()
{
    if (g_Database == null)
    {
        return;
    }
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), "configs/renown_mvm_contracts.seed.cfg");
    KeyValues config = new KeyValues("RenownContracts");
    if (!config.ImportFromFile(path))
    {
        LogError("Renown MvM contract catalog could not be loaded: %s", path);
        delete config;
        return;
    }
    if (config.GotoFirstSubKey())
    {
        do
        {
            char id[64];
            config.GetSectionName(id, sizeof(id));
            InsertContractFromKeyValues(config, id, false);
        }
        while (config.GotoNextKey());
    }
    delete config;
}

void InsertContractFromKeyValues(KeyValues config, const char[] id, bool replaceExisting)
{
    char displayName[96], cadence[16], mode[24], map[PLATFORM_MAX_PATH], mission[96], eventName[64], actorField[32], actorType[16], amountField[32], rewardCosmetic[96];
    config.GetString("display_name", displayName, sizeof(displayName), id);
    config.GetString("cadence", cadence, sizeof(cadence), "season");
    config.GetString("mode", mode, sizeof(mode), "any");
    config.GetString("map", map, sizeof(map), "any");
    config.GetString("mission", mission, sizeof(mission), "any");
    config.GetString("event", eventName, sizeof(eventName));
    config.GetString("actor_field", actorField, sizeof(actorField), "all");
    config.GetString("actor_type", actorType, sizeof(actorType), "auto");
    config.GetString("amount_field", amountField, sizeof(amountField));
    config.GetString("reward_cosmetic", rewardCosmetic, sizeof(rewardCosmetic));
    char parent[64], escapedParent[129];
    config.GetString("parent", parent, sizeof(parent));
    SQL_EscapeString(g_Database, parent, escapedParent, sizeof(escapedParent));
    int points = config.GetNum("points", 1);

    char escaped[11][PLATFORM_MAX_PATH];
    SQL_EscapeString(g_Database, id, escaped[0], sizeof(escaped[]));
    SQL_EscapeString(g_Database, displayName, escaped[1], sizeof(escaped[]));
    SQL_EscapeString(g_Database, cadence, escaped[2], sizeof(escaped[]));
    SQL_EscapeString(g_Database, mode, escaped[3], sizeof(escaped[]));
    SQL_EscapeString(g_Database, map, escaped[4], sizeof(escaped[]));
    SQL_EscapeString(g_Database, mission, escaped[5], sizeof(escaped[]));
    SQL_EscapeString(g_Database, eventName, escaped[6], sizeof(escaped[]));
    SQL_EscapeString(g_Database, actorField, escaped[7], sizeof(escaped[]));
    SQL_EscapeString(g_Database, actorType, escaped[8], sizeof(escaped[]));
    SQL_EscapeString(g_Database, amountField, escaped[9], sizeof(escaped[]));
    SQL_EscapeString(g_Database, rewardCosmetic, escaped[10], sizeof(escaped[]));

    char filterFields[RENOWN_MAX_CONTRACT_FILTERS][64];
    char filterValues[RENOWN_MAX_CONTRACT_FILTERS][RENOWN_CONTRACT_FILTER_VALUE_LENGTH];
    char escapedFilterFields[RENOWN_MAX_CONTRACT_FILTERS][128];
    char escapedFilterValues[RENOWN_MAX_CONTRACT_FILTERS][RENOWN_CONTRACT_FILTER_VALUE_LENGTH * 2 + 1];
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        char fieldKey[32], valueKey[32];
        FormatEx(fieldKey, sizeof(fieldKey), "filter_%d_field", filter + 1);
        FormatEx(valueKey, sizeof(valueKey), "filter_%d_value", filter + 1);
        config.GetString(fieldKey, filterFields[filter], sizeof(filterFields[]));
        config.GetString(valueKey, filterValues[filter], sizeof(filterValues[]));
        SQL_EscapeString(g_Database, filterFields[filter], escapedFilterFields[filter], sizeof(escapedFilterFields[]));
        SQL_EscapeString(g_Database, filterValues[filter], escapedFilterValues[filter], sizeof(escapedFilterValues[]));
    }

    char operation[8];
    if (replaceExisting)
    {
        strcopy(operation, sizeof(operation), "REPLACE");
    }
    else
    {
        strcopy(operation, sizeof(operation), "IGNORE");
    }
    char query[4096];
    FormatEx(query, sizeof(query), "INSERT OR %s INTO contract_definitions (id, display_name, cadence, mode, map, mission, event, actor_field, actor_type, amount_field, target, reward_cosmetic, filter_1_field, filter_1_value, filter_2_field, filter_2_value, filter_3_field, filter_3_value, filter_4_field, filter_4_value, parent, points) VALUES ('%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', %d, '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', %d);", operation, escaped[0], escaped[1], escaped[2], escaped[3], escaped[4], escaped[5], escaped[6], escaped[7], escaped[8], escaped[9], config.GetNum("target"), escaped[10], escapedFilterFields[0], escapedFilterValues[0], escapedFilterFields[1], escapedFilterValues[1], escapedFilterFields[2], escapedFilterValues[2], escapedFilterFields[3], escapedFilterValues[3], escapedParent, points);
    SQL_FastQuery(g_Database, query);
}

void RegisterContractEventHooks()
{
    for (int index = 0; index < sizeof(g_CoreContractEvents); index++)
    {
        HookContractEvent(g_CoreContractEvents[index]);
    }
    for (int index = 0; index < g_ContractCount; index++)
    {
        HookContractEvent(g_ContractEvent[index]);
    }
}

void HookContractEvent(const char[] eventName)
{
    if (eventName[0] == '\0')
    {
        return;
    }
    // These are raised by the plugin itself, not by the game.
    if (StrEqual(eventName, "renown_team_objective", false) || StrEqual(eventName, "renown_extraction", false) || StrEqual(eventName, "renown_robot_destroyed", false) || StrEqual(eventName, "renown_robot_seen", false))
    {
        return;
    }
    for (int index = 0; index < g_HookedEventCount; index++)
    {
        if (StrEqual(g_HookedEvents[index], eventName))
        {
            return;
        }
    }
    if (g_HookedEventCount >= RENOWN_MAX_HOOKED_EVENTS)
    {
        LogError("Renown event hook limit reached; cannot hook %s", eventName);
        return;
    }
    if (!HookEventEx(eventName, Event_RenownGameEvent, EventHookMode_Post))
    {
        LogError("Renown could not hook event %s; contracts using it will not progress", eventName);
        return;
    }
    strcopy(g_HookedEvents[g_HookedEventCount], sizeof(g_HookedEvents[]), eventName);
    g_HookedEventCount++;
}

void AdvanceTeamObjectiveContracts(const char[] objective, int amount)
{
    if (amount <= 0)
    {
        return;
    }
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (!StrEqual(g_ContractEvent[contract], "renown_team_objective", false) || !MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
        {
            continue;
        }
        bool matches = false;
        for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
        {
            if (StrEqual(g_ContractFilterFields[contract][filter], "objective", false))
            {
                matches = MatchesText(objective, g_ContractFilterValues[contract][filter]);
                break;
            }
        }
        if (!matches)
        {
            continue;
        }
        if (StrEqual(g_ContractCadence[contract], "loop", false))
        {
            bool loopComplete = false;
            for (int client = 1; client <= MaxClients; client++)
            {
                if (IsRenownPlayer(client) && g_ContractCompleted[client][contract])
                {
                    loopComplete = true;
                    break;
                }
            }
            if (loopComplete)
            {
                for (int client = 1; client <= MaxClients; client++)
                {
                    if (IsRenownPlayer(client))
                    {
                        g_ContractProgress[client][contract] = 0;
                        g_ContractCompleted[client][contract] = false;
                    }
                }
                ShowRenownSharedMessage("TEAM CONTRACT COMPLETE\nNew Engineer escort loop\nProtect the next defenders");
            }
        }
        int actors[MAXPLAYERS + 1];
        int actorCount = FillAllRenownPlayers(actors, sizeof(actors));
        for (int actor = 0; actor < actorCount; actor++)
        {
            ApplyContractProgress(actors[actor], contract, amount);
        }
        SendSharedContractHint(contract, objective);
    }
}

public void Event_RenownGameEvent(Event event, const char[] name, bool dontBroadcast)
{
    HandleRenownGameEvent(event, name);
    AdvanceContractsFromEvent(event, name);
}

void AdvanceContractsFromEvent(Event event, const char[] eventName)
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (!MatchesContractContext(contract, event, eventName))
        {
            continue;
        }
        int amount = GetContractEventAmount(contract, event);
        if (amount <= 0)
        {
            continue;
        }
        int actors[MAXPLAYERS + 1];
        int actorCount = ResolveContractActors(contract, event, actors, sizeof(actors));
        for (int actor = 0; actor < actorCount; actor++)
        {
            if (RenownContractFitsMercClass(contract, actors[actor]))
            {
                ApplyContractProgress(actors[actor], contract, amount);
            }
        }
    }
}

bool MatchesContractContext(int contract, Event event, const char[] eventName)
{
    if (!MatchesText(eventName, g_ContractEvent[contract]) || !MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
    {
        return false;
    }
    if (g_ContractMission[contract][0] != '\0' && !MatchesText(g_ContractMission[contract], "any"))
    {
        char mission[96];
        bool eventMissionMatches = GetEventText(event, "mission", mission, sizeof(mission)) && MatchesText(mission, g_ContractMission[contract]);
        if (!eventMissionMatches && !MatchesText(g_CurrentMission, g_ContractMission[contract]))
        {
            return false;
        }
    }
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        if (g_ContractFilterFields[contract][filter][0] == '\0' || IsRenownMercClassFilter(g_ContractFilterFields[contract][filter]))
        {
            continue;
        }
        char actual[96];
        bool eventFieldMatches = GetEventText(event, g_ContractFilterFields[contract][filter], actual, sizeof(actual)) && MatchesText(actual, g_ContractFilterValues[contract][filter]);
        bool waveFieldMatches = false;
        if (StrEqual(g_ContractFilterFields[contract][filter], "wave", false) || StrEqual(g_ContractFilterFields[contract][filter], "wave_index", false))
        {
            IntToString(g_Wave, actual, sizeof(actual));
            waveFieldMatches = MatchesText(actual, g_ContractFilterValues[contract][filter]);
        }
        if (!eventFieldMatches && !waveFieldMatches)
        {
            return false;
        }
    }
    return true;
}

int GetContractEventAmount(int contract, Event event)
{
    if (g_ContractAmountField[contract][0] == '\0')
    {
        return 1;
    }
    char amountText[32];
    if (!GetEventText(event, g_ContractAmountField[contract], amountText, sizeof(amountText)))
    {
        return 0;
    }
    return StringToInt(amountText);
}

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

// The class ids contracts use, by TFClassType.
char g_RenownClassIds[][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer" };

// "player_class" (and the robot log's "attacker_class") is about the merc the
// event credits, not the event: "destroy 100 robots as Pyro". It is checked
// for each credited merc, never against an event field.
bool IsRenownMercClassFilter(const char[] field)
{
    return StrEqual(field, "player_class", false) || StrEqual(field, "attacker_class", false);
}

bool RenownContractFitsMercClass(int contract, int client)
{
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        if (!IsRenownMercClassFilter(g_ContractFilterFields[contract][filter]))
        {
            continue;
        }
        int classIndex = client >= 1 && client <= MaxClients && IsClientInGame(client) ? view_as<int>(TF2_GetPlayerClass(client)) : 0;
        if (classIndex < 1 || classIndex > 9 || g_ContractFilterValues[contract][filter][0] == '\0' || !MatchesText(g_RenownClassIds[classIndex], g_ContractFilterValues[contract][filter]))
        {
            return false;
        }
    }
    return true;
}

// One matching event, counted "amount" times. A contract of its own gets its
// points for each. A bonus objective counts up to its own target, and pays
// its points into its contract for each count.
void ApplyContractProgress(int client, int contract, int amount)
{
#if defined RENOWN_ROBOT_TEST
    // A test build counts for the defenders' bots too (see robots.inc).
    if (!IsRenownRobotMerc(client) || amount <= 0)
#else
    if (!IsRenownPlayer(client) || !g_StateLoaded[client] || amount <= 0)
#endif
    {
        return;
    }
    int parent = g_ContractParent[contract];
    if (parent == RENOWN_CONTRACT_NO_PARENT)
    {
        AddContractPoints(client, contract, ScaleContractPoints(amount, g_ContractPoints[contract]), "");
        return;
    }
    if (parent < 0 || parent >= g_ContractCount)
    {
        return;
    }
    EnsureContractPeriod(client, contract);
    if (g_ContractCompleted[client][contract])
    {
        return;
    }
    int remaining = g_ContractTarget[contract] - g_ContractProgress[client][contract];
    if (amount > remaining)
    {
        amount = remaining;
    }
    if (amount <= 0)
    {
        return;
    }
    g_ContractProgress[client][contract] += amount;
    bool done = g_ContractProgress[client][contract] >= g_ContractTarget[contract];
    if (done)
    {
        g_ContractProgress[client][contract] = g_ContractTarget[contract];
        g_ContractCompleted[client][contract] = true;
    }
    EnsureContractPeriod(client, parent);
    if (g_ContractCompleted[client][parent])
    {
        // The contract is done; the bonus still counts toward its own star.
        PrintHintText(client, "Bonus: %s\n%d / %d", g_ContractDisplayNames[contract], g_ContractProgress[client][contract], g_ContractTarget[contract]);
    }
    else
    {
        AddContractPoints(client, parent, ScaleContractPoints(amount, g_ContractPoints[contract]), g_ContractDisplayNames[contract]);
    }
    if (done)
    {
        SavePlayerState(client);
        RenownChat(client, "Bonus objective complete: {value}%s{reset} ({value}%s{reset}).", g_ContractDisplayNames[contract], g_ContractDisplayNames[parent]);
    }
}

int ScaleContractPoints(int amount, int points)
{
    if (points <= 1)
    {
        return amount;
    }
    // Far above any target, and safe to multiply.
    if (amount > 1000000)
    {
        amount = 1000000;
    }
    return amount * points;
}

// Adds points to a contract of its own. "objective" names the bonus
// objective the points came from, or is empty.
void AddContractPoints(int client, int contract, int amount, const char[] objective)
{
    EnsureContractPeriod(client, contract);
    if (g_ContractCompleted[client][contract])
    {
        return;
    }
    int remaining = g_ContractTarget[contract] - g_ContractProgress[client][contract];
    if (amount > remaining)
    {
        amount = remaining;
    }
    if (amount <= 0)
    {
        return;
    }
    g_ContractProgress[client][contract] += amount;
    if (g_ContractProgress[client][contract] >= g_ContractTarget[contract])
    {
        g_ContractProgress[client][contract] = g_ContractTarget[contract];
        g_ContractCompleted[client][contract] = true;
        if (StrEqual(g_ContractCadence[contract], "daily", false))
        {
            OnDailyContractCompleted(client);
        }
        GrantContractRewards(client, contract);
        SavePlayerState(client);
        RenownChat(client, "Contract complete: {value}%s{reset}.", g_ContractDisplayNames[contract]);
    }
    else if (objective[0] != '\0')
    {
        PrintHintText(client, "Contract: %s\n+%d CP  %s\n%d / %d CP", g_ContractDisplayNames[contract], amount, objective, g_ContractProgress[client][contract], g_ContractTarget[contract]);
    }
    else
    {
        PrintHintText(client, "Contract: %s\n%d / %d", g_ContractDisplayNames[contract], g_ContractProgress[client][contract], g_ContractTarget[contract]);
    }
}

void SendSharedContractHint(int contract, const char[] objective)
{
    int progress = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client))
        {
            progress = g_ContractProgress[client][contract];
            break;
        }
    }
    char text[256];
    FormatEx(text, sizeof(text), "TEAM CONTRACT\n%s\n%s\n%d / %d", g_ContractDisplayNames[contract], objective, progress, g_ContractTarget[contract]);
    ShowRenownSharedMessage(text);
    if (g_KeyHintTextMessage < 0)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client))
        {
            continue;
        }
        Handle message = StartMessageOne("KeyHintText", client);
        if (message == null)
        {
            continue;
        }
        if (GetFeatureStatus(FeatureType_Native, "GetUserMessageType") == FeatureStatus_Available && GetUserMessageType() == UM_Protobuf)
        {
            PbAddString(message, "hints", text);
        }
        else
        {
            BfWriteByte(message, 1);
            BfWriteString(message, text);
        }
        EndMessage();
    }
}

void ShowRenownSharedMessage(const char[] text)
{
    int gameText = CreateEntityByName("game_text_tf");
    if (gameText == -1)
    {
        return;
    }
    DispatchKeyValue(gameText, "message", text);
    DispatchKeyValue(gameText, "channel", "5");
    DispatchKeyValue(gameText, "x", "-1");
    DispatchKeyValue(gameText, "y", "0.16");
    DispatchKeyValue(gameText, "effect", "0");
    DispatchKeyValue(gameText, "color", "255 210 90");
    DispatchKeyValue(gameText, "fadein", "0.05");
    DispatchKeyValue(gameText, "fadeout", "0.25");
    DispatchKeyValue(gameText, "holdtime", "4.0");
    if (!DispatchSpawn(gameText) || !IsValidEntity(gameText))
    {
        if (IsValidEntity(gameText))
        {
            AcceptEntityInput(gameText, "Kill");
        }
        return;
    }
    AcceptEntityInput(gameText, "Display");
    CreateTimer(4.5, Timer_RemoveEntity, EntIndexToEntRef(gameText), TIMER_FLAG_NO_MAPCHANGE);
}

void GrantContractRewards(int client, int contract)
{
    PlayRenownContractCompleteSound(client);
    // Contract completion unlocks cosmetics/badges only. MvM credits remain
    // the sole XP source and tokens are earned from play, not a paid pass.
    if (g_ContractRewardCosmetic[contract][0] != '\0')
    {
        RenownChat(client, "Unlocked {value}%s{reset}.", g_ContractRewardCosmetic[contract]);
    }
}

void EnsureContractPeriod(int client, int contract)
{
    int period = GetContractPeriod(contract);
    if (g_ContractPeriod[client][contract] != period)
    {
        g_ContractPeriod[client][contract] = period;
        g_ContractProgress[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
    }
}

int GetContractPeriod(int contract)
{
    int now = GetTime();
    if (StrEqual(g_ContractCadence[contract], "daily", false))
    {
        return now / 86400;
    }
    if (StrEqual(g_ContractCadence[contract], "weekly", false))
    {
        return now / 604800;
    }
    if (StrEqual(g_ContractCadence[contract], "season", false))
    {
        return 0;
    }
    return 0;
}

int FindContractIndex(const char[] contractId)
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (StrEqual(contractId, g_ContractIds[contract]))
        {
            return contract;
        }
    }
    return -1;
}

bool IsSafeIdentifier(const char[] value)
{
    if (value[0] == '\0')
    {
        return false;
    }
    for (int index = 0; value[index] != '\0'; index++)
    {
        char current = value[index];
        if ((current < 'a' || current > 'z') && (current < 'A' || current > 'Z') && (current < '0' || current > '9') && current != '_' && current != '-')
        {
            return false;
        }
    }
    return true;
}

#if defined _ripext_included_
void ApplyServerContracts(JSON contractData)
{
    JSONArray contracts = view_as<JSONArray>(contractData);
    if (contracts == null || contracts.Length <= 0 || g_Database == null)
    {
        return;
    }
    SQL_FastQuery(g_Database, "DELETE FROM contract_definitions;");
    for (int index = 0; index < contracts.Length; index++)
    {
        JSON raw = contracts.Get(index);
        if (raw == null)
        {
            continue;
        }
        JSONObject contract = view_as<JSONObject>(raw);
        InsertContractFromJson(contract);
        delete raw;
    }
    LoadContracts();
    RegisterContractEventHooks();
    LogMessage("Renown applied %d server-side contracts from the backend", g_ContractCount);
}

void InsertContractFromJson(JSONObject contract)
{
    char id[64], displayName[96], cadence[16], mode[24], map[PLATFORM_MAX_PATH], mission[96], eventName[64], actorField[32], actorType[16], amountField[32];
    if (!contract.GetString("id", id, sizeof(id)) || !IsSafeIdentifier(id) || !contract.GetString("displayName", displayName, sizeof(displayName)) || !contract.GetString("event", eventName, sizeof(eventName)) || !IsSafeIdentifier(eventName))
    {
        return;
    }
    JsonStringOrDefault(contract, "cadence", cadence, sizeof(cadence), "season");
    JsonStringOrDefault(contract, "mode", mode, sizeof(mode), "any");
    JsonStringOrDefault(contract, "map", map, sizeof(map), "any");
    JsonStringOrDefault(contract, "mission", mission, sizeof(mission), "any");
    JsonStringOrDefault(contract, "actorField", actorField, sizeof(actorField), "all");
    JsonStringOrDefault(contract, "actorType", actorType, sizeof(actorType), "auto");
    JsonStringOrDefault(contract, "amountField", amountField, sizeof(amountField), "");

    int target = JsonIntOrDefault(contract, "target", 0);
    if (target <= 0)
    {
        return;
    }
    // An API from before contract points sends neither key.
    char parent[64], escapedParent[129];
    JsonStringOrDefault(contract, "parent", parent, sizeof(parent), "");
    SQL_EscapeString(g_Database, parent, escapedParent, sizeof(escapedParent));
    int points = JsonIntOrDefault(contract, "points", 1);
    char rewardCosmetic[96];
    rewardCosmetic[0] = '\0';
    if (contract.HasKey("rewards"))
    {
        JSONObject rewardObject = view_as<JSONObject>(contract.Get("rewards"));
        JsonStringOrDefault(rewardObject, "cosmetic", rewardCosmetic, sizeof(rewardCosmetic), "");
        delete rewardObject;
    }
    char escaped[11][PLATFORM_MAX_PATH];
    SQL_EscapeString(g_Database, id, escaped[0], sizeof(escaped[]));
    SQL_EscapeString(g_Database, displayName, escaped[1], sizeof(escaped[]));
    SQL_EscapeString(g_Database, cadence, escaped[2], sizeof(escaped[]));
    SQL_EscapeString(g_Database, mode, escaped[3], sizeof(escaped[]));
    SQL_EscapeString(g_Database, map, escaped[4], sizeof(escaped[]));
    SQL_EscapeString(g_Database, mission, escaped[5], sizeof(escaped[]));
    SQL_EscapeString(g_Database, eventName, escaped[6], sizeof(escaped[]));
    SQL_EscapeString(g_Database, actorField, escaped[7], sizeof(escaped[]));
    SQL_EscapeString(g_Database, actorType, escaped[8], sizeof(escaped[]));
    SQL_EscapeString(g_Database, amountField, escaped[9], sizeof(escaped[]));
    SQL_EscapeString(g_Database, rewardCosmetic, escaped[10], sizeof(escaped[]));

    char filterFields[RENOWN_MAX_CONTRACT_FILTERS][64];
    char filterValues[RENOWN_MAX_CONTRACT_FILTERS][RENOWN_CONTRACT_FILTER_VALUE_LENGTH];
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        filterFields[filter][0] = '\0';
        filterValues[filter][0] = '\0';
    }
    if (contract.HasKey("filters"))
    {
        JSONObject filters = view_as<JSONObject>(contract.Get("filters"));
        JSONObjectKeys keys = filters.Keys();
        char key[64];
        int filter = 0;
        while (filter < RENOWN_MAX_CONTRACT_FILTERS && keys.ReadKey(key, sizeof(key)))
        {
            strcopy(filterFields[filter], sizeof(filterFields[]), key);
            filters.GetString(key, filterValues[filter], sizeof(filterValues[]));
            filter++;
        }
        delete keys;
        delete filters;
    }
    char escapedFilterFields[RENOWN_MAX_CONTRACT_FILTERS][128];
    char escapedFilterValues[RENOWN_MAX_CONTRACT_FILTERS][RENOWN_CONTRACT_FILTER_VALUE_LENGTH * 2 + 1];
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        SQL_EscapeString(g_Database, filterFields[filter], escapedFilterFields[filter], sizeof(escapedFilterFields[]));
        SQL_EscapeString(g_Database, filterValues[filter], escapedFilterValues[filter], sizeof(escapedFilterValues[]));
    }

    char query[4096];
    FormatEx(query, sizeof(query), "INSERT OR REPLACE INTO contract_definitions (id, display_name, cadence, mode, map, mission, event, actor_field, actor_type, amount_field, target, reward_cosmetic, filter_1_field, filter_1_value, filter_2_field, filter_2_value, filter_3_field, filter_3_value, filter_4_field, filter_4_value, parent, points) VALUES ('%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', %d, '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', %d);", escaped[0], escaped[1], escaped[2], escaped[3], escaped[4], escaped[5], escaped[6], escaped[7], escaped[8], escaped[9], target, escaped[10], escapedFilterFields[0], escapedFilterValues[0], escapedFilterFields[1], escapedFilterValues[1], escapedFilterFields[2], escapedFilterValues[2], escapedFilterFields[3], escapedFilterValues[3], escapedParent, points);
    SQL_FastQuery(g_Database, query);
}

void JsonStringOrDefault(JSONObject jsonObject, const char[] key, char[] value, int maxlen, const char[] fallback)
{
    if (!jsonObject.GetString(key, value, maxlen))
    {
        strcopy(value, maxlen, fallback);
    }
}

int JsonIntOrDefault(JSONObject jsonObject, const char[] key, int fallback)
{
    return jsonObject.HasKey(key) ? jsonObject.GetInt(key) : fallback;
}
#endif
