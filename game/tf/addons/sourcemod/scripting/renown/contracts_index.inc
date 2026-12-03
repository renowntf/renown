#if defined _RENOWN_CONTRACTS_INDEX_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_INDEX_INCLUDED

// Contracts: merc class filters, and what each contract can match, worked out
// once when the contracts load so an event checks only the contracts that
// can count it. Included from contracts.inc.

// The merc classes a contract counts for, one bit per TFClassType. A contract
// without a class filter counts for every merc, also one without a class.
#define RENOWN_CONTRACT_ANY_CLASS -1

int g_ContractClassMask[RENOWN_MAX_CONTRACTS];

// The contracts on each event name, grouped by name in list order: the
// contracts of slot s are g_EventContracts[g_EventSlotStart[s]] up to
// g_EventSlotStart[s + 1]. A pattern event ("any", "a|b", "contains:")
// has no slot; every event checks those contracts.
StringMap g_ContractEventSlots;
int g_EventSlotCount;
int g_EventSlotStart[RENOWN_MAX_CONTRACTS + 1];
int g_EventContracts[RENOWN_MAX_CONTRACTS];
int g_ContractEventSlot[RENOWN_MAX_CONTRACTS];
int g_PatternEventContracts[RENOWN_MAX_CONTRACTS];
int g_PatternEventContractCount;

// Runs after every load of the contract list.
void BuildContractIndex()
{
    if (g_ContractEventSlots == null)
    {
        g_ContractEventSlots = new StringMap();
    }
    g_ContractEventSlots.Clear();
    g_EventSlotCount = 0;
    g_PatternEventContractCount = 0;
    g_EventSlotStart[0] = 0;
    // Counts each slot's contracts into the start after it.
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        g_ContractClassMask[contract] = GetContractClassMask(contract);
        int slot = -1;
        if (IsPlainContractEvent(g_ContractEvent[contract]))
        {
            slot = AddContractEventSlot(g_ContractEvent[contract]);
            g_EventSlotStart[slot + 1]++;
        }
        else
        {
            g_PatternEventContracts[g_PatternEventContractCount++] = contract;
        }
        g_ContractEventSlot[contract] = slot;
    }
    for (int slot = 1; slot <= g_EventSlotCount; slot++)
    {
        g_EventSlotStart[slot] += g_EventSlotStart[slot - 1];
    }
    // Filling moves each start to the next slot's start; shift them back.
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        int slot = g_ContractEventSlot[contract];
        if (slot != -1)
        {
            g_EventContracts[g_EventSlotStart[slot]++] = contract;
        }
    }
    for (int slot = g_EventSlotCount; slot > 0; slot--)
    {
        g_EventSlotStart[slot] = g_EventSlotStart[slot - 1];
    }
    g_EventSlotStart[0] = 0;
}

// A contract event that names one event, so it can be looked up by name.
bool IsPlainContractEvent(const char[] eventName)
{
    return eventName[0] != '\0' && !StrEqual(eventName, "any", false) && !StrEqual(eventName, "*") && StrContains(eventName, "|") == -1 && StrContains(eventName, "contains:", false) != 0;
}

int AddContractEventSlot(const char[] eventName)
{
    char key[sizeof(g_ContractEvent[])];
    strcopy(key, sizeof(key), eventName);
    LowercaseRenownString(key);
    int slot;
    if (!g_ContractEventSlots.GetValue(key, slot))
    {
        slot = g_EventSlotCount++;
        g_EventSlotStart[slot + 1] = 0;
        g_ContractEventSlots.SetValue(key, slot);
    }
    return slot;
}

// The contracts named for this event, as a range of g_EventContracts. False
// (an empty range) when none is.
bool GetContractEventRange(const char[] eventName, int &first, int &last)
{
    first = 0;
    last = 0;
    char key[sizeof(g_ContractEvent[])];
    strcopy(key, sizeof(key), eventName);
    LowercaseRenownString(key);
    int slot;
    if (g_ContractEventSlots == null || !g_ContractEventSlots.GetValue(key, slot))
    {
        return false;
    }
    first = g_EventSlotStart[slot];
    last = g_EventSlotStart[slot + 1];
    return true;
}

// Every contract an event can match, named or by pattern, in list order.
// Start with cursor { first, last, 0 } from GetContractEventRange; returns -1
// at the end.
int NextContractOnEvent(int cursor[3])
{
    bool named = cursor[0] < cursor[1];
    bool pattern = cursor[2] < g_PatternEventContractCount;
    if (named && (!pattern || g_EventContracts[cursor[0]] < g_PatternEventContracts[cursor[2]]))
    {
        return g_EventContracts[cursor[0]++];
    }
    if (pattern)
    {
        return g_PatternEventContracts[cursor[2]++];
    }
    return -1;
}

// "player_class" (and the robot log's "attacker_class") is about the merc the
// event credits, not the event: "destroy 100 robots as Pyro". It is checked
// for each credited merc, never against an event field.
bool IsRenownMercClassFilter(const char[] field)
{
    return StrEqual(field, "player_class", false) || StrEqual(field, "attacker_class", false);
}

// The classes every merc class filter of the contract accepts.
int GetContractClassMask(int contract)
{
    int mask = RENOWN_CONTRACT_ANY_CLASS;
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        if (IsRenownMercClassFilter(g_ContractFilterFields[contract][filter]))
        {
            mask &= GetRenownClassFilterBits(g_ContractFilterValues[contract][filter]);
        }
    }
    return mask;
}

// The classes one class filter value accepts. An empty value accepts none.
int GetRenownClassFilterBits(const char[] value)
{
    int bits = 0;
    if (value[0] == '\0')
    {
        return bits;
    }
    for (int classIndex = 1; classIndex < sizeof(g_RenownClassIds); classIndex++)
    {
        if (MatchesText(g_RenownClassIds[classIndex], value))
        {
            bits |= 1 << classIndex;
        }
    }
    return bits;
}

// The merc's class bit; bit 0 for a client without a class.
int GetRenownMercClassBit(int client)
{
    int classIndex = client >= 1 && client <= MaxClients && IsClientInGame(client) ? view_as<int>(TF2_GetPlayerClass(client)) : 0;
    if (classIndex < 1 || classIndex >= sizeof(g_RenownClassIds))
    {
        classIndex = 0;
    }
    return 1 << classIndex;
}

// The class bits of the credited mercs; 0 when nobody is credited.
int GetRenownCreditedClassBits(const bool[] credited)
{
    int bits = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (credited[client])
        {
            bits |= GetRenownMercClassBit(client);
        }
    }
    return bits;
}

// A filter checked for each credited merc: a class filter, and in an
// Expedition a wave filter (exp_session.inc).
bool IsRenownMercFilter(const char[] field)
{
    return IsRenownMercClassFilter(field) || IsRenownMercWaveFilter(field);
}

// Whether the contract's merc filters fit this merc: the class, and in an
// Expedition the wave of their own session.
bool RenownContractFitsMerc(int contract, int client)
{
    return (g_ContractClassMask[contract] & GetRenownMercClassBit(client)) != 0 && RenownContractFitsMercWave(contract, client);
}
