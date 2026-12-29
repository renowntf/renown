#if defined _RENOWN_CONTRACTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_INCLUDED

void LoadContracts()
{
    // Each merc's counts follow their contract by id (contracts_saved.inc).
    RememberRenownContractOrder();
    LoadContractsFromDatabase();
    if (g_ContractCount == 0)
    {
        SeedContractsIfEmpty();
    }
    // Mission contracts and every class and weapon mastery use INSERT OR
    // IGNORE, so an admin's server-side edits remain authoritative while new
    // catalog IDs migrate onto existing SQLite installations, and masteries
    // count even before the API's list arrives.
    SeedMissingMvmContracts();
    LoadContractsFromDatabase();
    MoveRenownContractState();
    LogMessage("Renown loaded %d server-side event-driven contracts", g_ContractCount);
}

void LoadContractsFromDatabase()
{
    g_ContractCount = 0;
    // Empty until the rows are read, so no event finds a contract gone.
    BuildContractIndex();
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
    BuildContractIndex();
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
            char id[RENOWN_CONTRACT_ID_LENGTH];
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
        LogError("Renown contract catalog could not be loaded: %s", path);
        delete config;
        return;
    }
    if (config.GotoFirstSubKey())
    {
        do
        {
            char id[RENOWN_CONTRACT_ID_LENGTH];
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
    char parent[RENOWN_CONTRACT_ID_LENGTH], escapedParent[RENOWN_CONTRACT_ID_LENGTH * 2 + 1];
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

// The class ids contracts use, by TFClassType.
char g_RenownClassIds[][] = { "", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer" };

// Before the files that walk the index.
#include "renown/contracts_index.inc"
#include "renown/contracts_cost.inc"

#include "renown/contracts_events.inc"

#include "renown/contracts_match.inc"

#include "renown/contracts_progress.inc"
#include "renown/contracts_share.inc"

#include "renown/contracts_json.inc"
