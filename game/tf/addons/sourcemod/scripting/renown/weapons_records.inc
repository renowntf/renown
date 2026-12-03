#if defined _RENOWN_WEAPONS_RECORDS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_RECORDS_INCLUDED

// Weapon mastery: per-merc records and their counters.
// Included from weapons.inc.

// ---- Records ----------------------------------------------------------------

bool IsRenownWeaponSlotEmpty(int record, int slot)
{
    for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
    {
        if (g_WeaponMasteryCount[record][slot][counter] != 0 || g_WeaponMasterySent[record][slot][counter] != 0)
        {
            return false;
        }
    }
    return true;
}

bool IsRenownWeaponRecordEmpty(int record)
{
    for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
    {
        if (g_WeaponMasteryDefindex[record][slot] != -1 && !IsRenownWeaponSlotEmpty(record, slot))
        {
            return false;
        }
    }
    return true;
}

// Frees the records of mercs who left and have nothing waiting, and the
// weapons with nothing waiting.
void FreeIdleRenownWeaponRecords()
{
    for (int record = 0; record < RENOWN_WM_RECORDS; record++)
    {
        if (g_WeaponMasterySteamId[record][0] == '\0')
        {
            continue;
        }
        for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
        {
            if (g_WeaponMasteryDefindex[record][slot] != -1 && IsRenownWeaponSlotEmpty(record, slot))
            {
                g_WeaponMasteryDefindex[record][slot] = -1;
            }
        }
        bool here = g_WeaponMasteryUserId[record] != 0 && GetClientOfUserId(g_WeaponMasteryUserId[record]) != 0;
        if (!here && IsRenownWeaponRecordEmpty(record))
        {
            ClearRenownWeaponRecord(record);
        }
    }
}

int FindRenownWeaponRecord(const char[] steamId)
{
    for (int record = 0; record < RENOWN_WM_RECORDS; record++)
    {
        if (g_WeaponMasterySteamId[record][0] != '\0' && StrEqual(g_WeaponMasterySteamId[record], steamId))
        {
            return record;
        }
    }
    return -1;
}

int FindOrAddRenownWeaponRecord(const char[] steamId)
{
    if (steamId[0] == '\0')
    {
        return -1;
    }
    int record = FindRenownWeaponRecord(steamId);
    if (record != -1)
    {
        return record;
    }
    for (int pass = 0; pass < 2; pass++)
    {
        for (record = 0; record < RENOWN_WM_RECORDS; record++)
        {
            if (g_WeaponMasterySteamId[record][0] == '\0')
            {
                ClearRenownWeaponRecord(record);
                strcopy(g_WeaponMasterySteamId[record], sizeof(g_WeaponMasterySteamId[]), steamId);
                return record;
            }
        }
        FreeIdleRenownWeaponRecords();
    }
    if (!g_WeaponMasteryFullLogged)
    {
        g_WeaponMasteryFullLogged = true;
        LogError("Renown weapon mastery has counts waiting for %d mercs; new mercs are not counted until a report goes through", RENOWN_WM_RECORDS);
    }
    return -1;
}

// The record of a merc the robot log counts for, or -1.
int GetRenownWeaponRecord(int client)
{
    if (!IsRenownRobotMerc(client))
    {
        return -1;
    }
    int userId = GetClientUserId(client);
    int record = g_WeaponMasteryRecordOfClient[client];
    if (record != -1 && g_WeaponMasteryUserId[record] == userId && g_WeaponMasterySteamId[record][0] != '\0')
    {
        return record;
    }
    char steamId[RENOWN_WM_STEAMID_LENGTH];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
#if defined RENOWN_TESTS || defined RENOWN_ROBOT_TEST
        // A test build's stand-in bots have no Steam ID.
        if (!IsFakeClient(client))
        {
            return -1;
        }
        FormatEx(steamId, sizeof(steamId), "bot-%d", userId);
#else
        return -1;
#endif
    }
    record = FindOrAddRenownWeaponRecord(steamId);
    if (record != -1)
    {
        g_WeaponMasteryUserId[record] = userId;
    }
    g_WeaponMasteryRecordOfClient[client] = record;
    return record;
}

int FindOrAddRenownWeaponSlot(int record, int defindex)
{
    int free = -1;
    for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
    {
        if (g_WeaponMasteryDefindex[record][slot] == defindex)
        {
            return slot;
        }
        if (free == -1 && (g_WeaponMasteryDefindex[record][slot] == -1 || IsRenownWeaponSlotEmpty(record, slot)))
        {
            free = slot;
        }
    }
    if (free != -1)
    {
        g_WeaponMasteryDefindex[record][free] = defindex;
        for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
        {
            g_WeaponMasteryCount[record][free][counter] = 0;
            g_WeaponMasterySent[record][free][counter] = 0;
        }
    }
    return free;
}

// Adds to one count. Anything that is not a roster weapon is not counted.
void AddRenownWeaponCount(int record, int defindex, int counter, int amount)
{
    if (record < 0 || record >= RENOWN_WM_RECORDS || counter < 0 || counter >= RENOWN_WM_COUNTERS || amount <= 0 || !IsRenownWeaponDefindex(defindex))
    {
        return;
    }
    int slot = FindOrAddRenownWeaponSlot(record, defindex);
    if (slot == -1)
    {
        return;
    }
    // Held to a few reports' worth, so a count cannot grow without end
    // while the API does not answer.
    int hold = g_WeaponMasteryCounterCaps[counter] * RENOWN_WM_HOLD_REPORTS;
    int value = g_WeaponMasteryCount[record][slot][counter];
    g_WeaponMasteryCount[record][slot][counter] = amount >= hold - value ? hold : value + amount;
}

stock int GetRenownWeaponCount(int record, int defindex, int counter, bool sent = false)
{
    if (record < 0 || record >= RENOWN_WM_RECORDS)
    {
        return 0;
    }
    for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
    {
        if (g_WeaponMasteryDefindex[record][slot] == defindex)
        {
            return sent ? g_WeaponMasterySent[record][slot][counter] : g_WeaponMasteryCount[record][slot][counter];
        }
    }
    return 0;
}
