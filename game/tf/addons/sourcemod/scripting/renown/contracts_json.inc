#if defined _RENOWN_CONTRACTS_JSON_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_JSON_INCLUDED

// Contracts: contracts sent by the API.
// Included from contracts.inc.

#if defined _ripext_included_
// The contract list as last applied, as JSON text. The API sends it with every
// config, about every two minutes; a list that did not change is not written
// again (#140).
#define RENOWN_CONTRACTS_JSON_SIZE 524288
static char s_AppliedContracts[RENOWN_CONTRACTS_JSON_SIZE];
static char s_IncomingContracts[RENOWN_CONTRACTS_JSON_SIZE];
static bool s_ContractsTooLongLogged;

void ApplyServerContracts(JSON contractData)
{
    JSONArray contracts = view_as<JSONArray>(contractData);
    if (contracts == null || contracts.Length <= 0 || g_Database == null)
    {
        return;
    }
    // A list too long for the buffer is applied every time, as before.
    bool known = contracts.ToString(s_IncomingContracts, sizeof(s_IncomingContracts)) && strlen(s_IncomingContracts) < sizeof(s_IncomingContracts) - 1;
    if (!known && !s_ContractsTooLongLogged)
    {
        s_ContractsTooLongLogged = true;
        LogError("Renown cannot compare the contract list: it does not fit in %d bytes, so it is written each time", sizeof(s_IncomingContracts));
    }
    if (known && StrEqual(s_IncomingContracts, s_AppliedContracts))
    {
        return;
    }
    float started = GetEngineTime();
    // One transaction: a commit per row took most of the time.
    SQL_FastQuery(g_Database, "BEGIN;");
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
    if (!SQL_FastQuery(g_Database, "COMMIT;"))
    {
        SQL_FastQuery(g_Database, "ROLLBACK;");
        known = false;
    }
    strcopy(s_AppliedContracts, sizeof(s_AppliedContracts), known ? s_IncomingContracts : "");
    LoadContracts();
    RegisterContractEventHooks();
    LogMessage("Renown applied %d server-side contracts from the backend in %.1f ms", g_ContractCount, (GetEngineTime() - started) * 1000.0);
}

void InsertContractFromJson(JSONObject contract)
{
    char id[RENOWN_CONTRACT_ID_LENGTH], displayName[96], cadence[16], mode[24], map[PLATFORM_MAX_PATH], mission[96], eventName[64], actorField[32], actorType[16], amountField[32];
    if (!contract.GetString("id", id, sizeof(id)) || !IsSafeIdentifier(id) || !contract.GetString("displayName", displayName, sizeof(displayName)) || !contract.GetString("event", eventName, sizeof(eventName)) || !IsSafeIdentifier(eventName))
    {
        return;
    }
    GetRenownJsonString(contract, "cadence", cadence, sizeof(cadence), "season");
    GetRenownJsonString(contract, "mode", mode, sizeof(mode), "any");
    GetRenownJsonString(contract, "map", map, sizeof(map), "any");
    GetRenownJsonString(contract, "mission", mission, sizeof(mission), "any");
    GetRenownJsonString(contract, "actorField", actorField, sizeof(actorField), "all");
    GetRenownJsonString(contract, "actorType", actorType, sizeof(actorType), "auto");
    GetRenownJsonString(contract, "amountField", amountField, sizeof(amountField));

    int target = GetRenownJsonInt(contract, "target", 0);
    if (target <= 0)
    {
        return;
    }
    // An API from before contract points sends neither key.
    char parent[RENOWN_CONTRACT_ID_LENGTH], escapedParent[RENOWN_CONTRACT_ID_LENGTH * 2 + 1];
    GetRenownJsonString(contract, "parent", parent, sizeof(parent));
    SQL_EscapeString(g_Database, parent, escapedParent, sizeof(escapedParent));
    int points = GetRenownJsonInt(contract, "points", 1);
    char rewardCosmetic[96];
    rewardCosmetic[0] = '\0';
    if (contract.HasKey("rewards"))
    {
        JSONObject rewardObject = view_as<JSONObject>(contract.Get("rewards"));
        GetRenownJsonString(rewardObject, "cosmetic", rewardCosmetic, sizeof(rewardCosmetic));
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
#endif
