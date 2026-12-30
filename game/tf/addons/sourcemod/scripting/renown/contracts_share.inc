#if defined _RENOWN_CONTRACTS_SHARE_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_SHARE_INCLUDED

// One contract count per merc, on every game server. Each server keeps its
// own count; a sync answer's "contractShare" lists the contracts the merc's
// other servers are ahead on (contract-share.ts in the API). This server's
// count then goes on from that one, plus what the merc earned here since
// their count last came from elsewhere (g_ContractShareBase). Only the same
// period is raised, never a team loop contract, and a count raised to its
// goal is done without a second reward: the other server already paid it,
// and the API pays a contract once a period. Included from contracts.inc.

// Most shared counts read from one answer, as many as the API sends.
#define RENOWN_CONTRACT_SHARE_MAX 128

// Raises one contract to a count shared from another server. True when the
// count went up.
bool RaiseRenownSharedContract(int client, int contract, int period, int shared)
{
    if (client < 1 || client > MaxClients || contract < 0 || contract >= g_ContractCount || shared <= 0)
    {
        return false;
    }
    if (StrEqual(g_ContractCadence[contract], "loop", false))
    {
        return false;
    }
    EnsureContractPeriod(client, contract);
    if (g_ContractPeriod[client][contract] != period || g_ContractCompleted[client][contract])
    {
        return false;
    }
    int earned = g_ContractProgress[client][contract] - g_ContractShareBase[client][contract];
    if (earned < 0)
    {
        earned = 0;
    }
    int target = g_ContractTarget[contract];
    int raised = shared + earned;
    if (target > 0 && raised > target)
    {
        raised = target;
    }
    if (raised <= g_ContractProgress[client][contract])
    {
        return false;
    }
    g_ContractProgress[client][contract] = raised;
    g_ContractShareBase[client][contract] = shared;
    if (target > 0 && raised >= target)
    {
        g_ContractCompleted[client][contract] = true;
        // Neither server may have reported it done yet (contracts_done.inc).
        NoteRenownContractDone(client, contract);
    }
    return true;
}

#if defined _ripext_included_
// Reads the "contractShare" list of a sync answer and saves what it raised.
void ApplyRenownContractShare(int client, HTTPResponse response)
{
    if (!IsRenownPlayer(client) || !g_StateLoaded[client])
    {
        return;
    }
    JSONArray shared = GetRenownAnswerList(response, "contractShare");
    if (shared == null)
    {
        return;
    }
    int total = shared.Length;
    int raised = 0;
    for (int index = 0; index < total && index < RENOWN_CONTRACT_SHARE_MAX; index++)
    {
        JSONObject entry = view_as<JSONObject>(shared.Get(index));
        if (entry == null)
        {
            continue;
        }
        char id[RENOWN_CONTRACT_ID_LENGTH];
        GetRenownJsonString(entry, "id", id, sizeof(id));
        int period = GetRenownJsonInt(entry, "period");
        int progress = GetRenownJsonInt(entry, "progress");
        delete entry;
        if (RaiseRenownSharedContract(client, FindContractIndex(id), period, progress))
        {
            raised++;
        }
    }
    delete shared;
    if (raised > 0)
    {
        SavePlayerState(client);
    }
}
#endif
