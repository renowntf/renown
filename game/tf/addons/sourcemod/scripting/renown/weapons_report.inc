#if defined _RENOWN_WEAPONS_REPORT_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_REPORT_INCLUDED

// Weapon mastery: staging and building the report.
// Included from weapons.inc.

// ---- The report -------------------------------------------------------------

// Counts of health or damage, which are worth a hundredth of a kill.
bool IsRenownWeaponHealthCounter(int counter)
{
    return counter == RENOWN_WM_HEALING || counter == RENOWN_WM_TANK_DAMAGE || counter == RENOWN_WM_BLOCKED || counter == RENOWN_WM_REPAIRED;
}

// How big a weapon's counts are, to pick the 24 that go first. Health and
// damage count by the hundred.
int GetRenownWeaponSlotSize(int record, int slot)
{
    int size = 0;
    bool any = false;
    for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
    {
        int value = g_WeaponMasteryCount[record][slot][counter];
        if (value <= 0)
        {
            continue;
        }
        any = true;
        size += IsRenownWeaponHealthCounter(counter) ? value / 100 : value;
    }
    return any ? size + 1 : 0;
}

// Moves what is not reported yet into a new report: per merc the 24 biggest
// weapons, each count up to its cap. The rest waits for the next report.
// True when a report waits to be sent, also one that was staged before.
bool StageRenownWeaponReport()
{
    if (g_WeaponMasteryReportSerial != 0)
    {
        return true;
    }
    int players = 0;
    for (int record = 0; record < RENOWN_WM_RECORDS && players < RENOWN_WM_REPORT_PLAYERS; record++)
    {
        if (g_WeaponMasterySteamId[record][0] == '\0')
        {
            continue;
        }
        bool chosen[RENOWN_WM_SLOTS];
        int staged = 0;
        while (staged < RENOWN_WM_REPORT_WEAPONS)
        {
            int best = -1;
            int bestSize = 0;
            for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
            {
                if (chosen[slot] || g_WeaponMasteryDefindex[record][slot] == -1)
                {
                    continue;
                }
                int size = GetRenownWeaponSlotSize(record, slot);
                if (size > bestSize)
                {
                    best = slot;
                    bestSize = size;
                }
            }
            if (best == -1)
            {
                break;
            }
            chosen[best] = true;
            for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
            {
                int value = g_WeaponMasteryCount[record][best][counter];
                int part = value > g_WeaponMasteryCounterCaps[counter] ? g_WeaponMasteryCounterCaps[counter] : value;
                g_WeaponMasterySent[record][best][counter] = part;
                g_WeaponMasteryCount[record][best][counter] = value - part;
            }
            staged++;
        }
        if (staged > 0)
        {
            players++;
        }
    }
    if (players == 0)
    {
        return false;
    }
    g_WeaponMasteryReportCounter++;
    g_WeaponMasteryReportSerial = g_WeaponMasteryReportCounter;
    FormatEx(g_WeaponMasteryReportId, sizeof(g_WeaponMasteryReportId), "%d-%d", g_WeaponMasteryBootStamp, g_WeaponMasteryReportSerial);
    g_WeaponMasteryReportTries = 0;
    return true;
}

void ClearRenownWeaponSent()
{
    for (int record = 0; record < RENOWN_WM_RECORDS; record++)
    {
        for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
        {
            for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
            {
                g_WeaponMasterySent[record][slot][counter] = 0;
            }
        }
    }
    g_WeaponMasteryReportSerial = 0;
    g_WeaponMasteryReportSentAt = 0;
    g_WeaponMasteryReportTries = 0;
}

bool HasRenownWeaponCounts()
{
    for (int record = 0; record < RENOWN_WM_RECORDS; record++)
    {
        if (g_WeaponMasterySteamId[record][0] == '\0')
        {
            continue;
        }
        for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
        {
            if (g_WeaponMasteryDefindex[record][slot] != -1 && GetRenownWeaponSlotSize(record, slot) > 0)
            {
                return true;
            }
        }
    }
    return false;
}

// A JSON string: quotes and backslashes escaped, control bytes left out.
int WriteRenownWeaponJsonString(char[] body, int maxlen, int pos, const char[] value)
{
    if (pos < maxlen - 1)
    {
        body[pos++] = '"';
    }
    for (int index = 0; value[index] != '\0' && pos < maxlen - 3; index++)
    {
        int current = value[index] & 0xFF;
        if (current < 0x20)
        {
            continue;
        }
        if (current == '"' || current == '\\')
        {
            body[pos++] = '\\';
        }
        body[pos++] = value[index];
    }
    if (pos < maxlen - 1)
    {
        body[pos++] = '"';
    }
    body[pos] = '\0';
    return pos;
}

// The staged report as JSON:
// { serverId, reportId, counters, players: [{ steamId, weapons: [{ defindex, kills, ... }] }] }
// with only the counts above 0. "counters" is how many this plugin counts. Returns the number of mercs in it.
int BuildRenownWeaponReportBody(const char[] serverId, char[] body, int maxlen)
{
    int pos = FormatEx(body, maxlen, "{\"serverId\":");
    pos = WriteRenownWeaponJsonString(body, maxlen, pos, serverId);
    pos += FormatEx(body[pos], maxlen - pos, ",\"reportId\":");
    pos = WriteRenownWeaponJsonString(body, maxlen, pos, g_WeaponMasteryReportId);
    pos += FormatEx(body[pos], maxlen - pos, ",\"counters\":%d,\"players\":[", RENOWN_WM_COUNTERS);
    int players = 0;
    for (int record = 0; record < RENOWN_WM_RECORDS; record++)
    {
        if (g_WeaponMasterySteamId[record][0] == '\0')
        {
            continue;
        }
        int weapons = 0;
        for (int slot = 0; slot < RENOWN_WM_SLOTS; slot++)
        {
            if (g_WeaponMasteryDefindex[record][slot] == -1)
            {
                continue;
            }
            bool any = false;
            for (int counter = 0; counter < RENOWN_WM_COUNTERS && !any; counter++)
            {
                any = g_WeaponMasterySent[record][slot][counter] > 0;
            }
            if (!any)
            {
                continue;
            }
            if (weapons == 0)
            {
                pos += FormatEx(body[pos], maxlen - pos, "%s{\"steamId\":", players > 0 ? "," : "");
                pos = WriteRenownWeaponJsonString(body, maxlen, pos, g_WeaponMasterySteamId[record]);
                pos += FormatEx(body[pos], maxlen - pos, ",\"weapons\":[");
                players++;
            }
            pos += FormatEx(body[pos], maxlen - pos, "%s{\"defindex\":%d", weapons > 0 ? "," : "", g_WeaponMasteryDefindex[record][slot]);
            for (int counter = 0; counter < RENOWN_WM_COUNTERS; counter++)
            {
                int value = g_WeaponMasterySent[record][slot][counter];
                if (value > 0)
                {
                    pos += FormatEx(body[pos], maxlen - pos, ",\"%s\":%d", g_WeaponMasteryCounterNames[counter], value);
                }
            }
            pos += FormatEx(body[pos], maxlen - pos, "}");
            weapons++;
        }
        if (weapons > 0)
        {
            pos += FormatEx(body[pos], maxlen - pos, "]}");
        }
    }
    FormatEx(body[pos], maxlen - pos, "]}");
    return players;
}

// What an answer to report `serial` does: a 2xx empties the report, a
// refusal (400, 413, 422) drops it, and anything else keeps it to be sent
// again under the same id. Only an answer that can be about the report itself
// counts as one of its RENOWN_WM_MAX_TRIES: it stays while the API is away.
int FinishRenownWeaponReport(int serial, int status)
{
    if (serial == 0 || serial != g_WeaponMasteryReportSerial)
    {
        return RENOWN_WM_ANSWER_STALE;
    }
    g_WeaponMasteryReportSentAt = 0;
    int now = GetTime();
    if (status == 404 || status == 405)
    {
        // An API from before weapon mastery. The counts wait, and the next
        // try is later, without a log line every wave.
        g_WeaponMasteryMutedUntil = now + RENOWN_WM_RETRY_SECONDS;
        LogMessage("Renown API has no weapon mastery endpoint (HTTP %d). Asking again in %d seconds.", status, RENOWN_WM_RETRY_SECONDS);
        return RENOWN_WM_ANSWER_KEPT;
    }
    bool accepted = status >= 200 && status < 300;
    bool refused = status == 400 || status == 413 || status == 422;
    if (!accepted && !refused)
    {
        if (!IsRenownApiLaterStatus(status))
        {
            g_WeaponMasteryReportTries++;
        }
        if (g_WeaponMasteryReportTries < RENOWN_WM_MAX_TRIES)
        {
            if (now - g_WeaponMasteryErrorLoggedAt >= 60)
            {
                g_WeaponMasteryErrorLoggedAt = now;
                LogError("Renown weapon mastery report %s failed with HTTP status %d; it is sent again later", g_WeaponMasteryReportId, status);
            }
            return RENOWN_WM_ANSWER_KEPT;
        }
        LogError("Renown weapon mastery report %s failed %d times (last HTTP %d); it is dropped", g_WeaponMasteryReportId, g_WeaponMasteryReportTries, status);
    }
    else if (refused)
    {
        LogError("Renown weapon mastery report %s was refused with HTTP status %d; it is dropped", g_WeaponMasteryReportId, status);
    }
    ClearRenownWeaponSent();
    FreeIdleRenownWeaponRecords();
    return accepted ? RENOWN_WM_ANSWER_ACCEPTED : RENOWN_WM_ANSWER_DROPPED;
}
