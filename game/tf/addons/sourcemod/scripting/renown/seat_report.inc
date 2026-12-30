#if defined _RENOWN_SEAT_REPORT_INCLUDED
    #endinput
#endif
#define _RENOWN_SEAT_REPORT_INCLUDED

// Held and open seats as the heartbeat and sm_renown_seats report them.
// Included from shorthanded.inc.

// The seats of a squad run still open, for the heartbeat: opened this run,
// and no more than are really empty.
int GetRenownOpenRedSlots()
{
    if (!IsRenownSquadRun() || g_SeatsOpened <= 0)
    {
        return 0;
    }
    int capacity = GetRenownSeatCapacity();
    int taken = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownCrewHuman(client))
        {
            taken++;
        }
    }
    // A held merc in spectator is one of the humans above (#508).
    for (int index = 0; index < g_SeatCount; index++)
    {
        if (FindRenownSeatClient(g_SeatSteamIds[index]) == 0)
        {
            taken++;
        }
    }
    int empty = capacity - taken;
    int open = empty < g_SeatsOpened ? empty : g_SeatsOpened;
    if (open < 0)
    {
        return 0;
    }
    return open > 10 ? 10 : open;
}

// The run id as the API takes it: lower case letters, digits, '_' and '-'.
// The match's id: a mission started over goes on under it, so a merc who left
// before and comes back after is still forgiven (RestartRenownRun).
void GetRenownApiRunId(char[] runId, int maxlen)
{
    strcopy(runId, maxlen, g_RenownMatchRunId[0] != '\0' ? g_RenownMatchRunId : g_RunId);
    int length = strlen(runId);
    for (int i = 0; i < length; i++)
    {
        int c = CharToLower(runId[i]);
        runId[i] = ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-') ? c : '-';
    }
    if (length > 64)
    {
        runId[64] = '\0';
    }
}

public Action CommandRenownSeats(int client, int args)
{
    if (g_SeatCount == 0)
    {
        RenownReply(client, "No seats held, {value}%d{reset} open this run", GetRenownOpenRedSlots());
        return Plugin_Handled;
    }
    int now = GetTime();
    for (int index = 0; index < g_SeatCount; index++)
    {
        RenownConsole(client, "%s (%s): held %d s more", g_SeatNames[index], g_SeatSteamIds[index], GetRenownSeatHoldEnd(index) - now);
    }
    if (GetCmdReplySource() == SM_REPLY_TO_CHAT)
    {
        RenownReply(client, "Sent to your console");
    }
    return Plugin_Handled;
}

#if defined _ripext_included_
// Adds the held seats to a heartbeat's held list. Answers when the last one
// opens, 0 when none was added.
int AddRenownSeatsHeld(JSONArray held)
{
    int last = 0;
    for (int index = 0; index < g_SeatCount; index++)
    {
        if (!IsRenownSeatTaken(g_SeatSteamIds[index]) && !IsRenownCrewHeldFor(g_SeatSteamIds[index]) && held.Length < RENOWN_SEAT_MAX)
        {
            held.PushString(g_SeatSteamIds[index]);
            int end = GetRenownSeatHoldEnd(index);
            last = end > last ? end : last;
        }
    }
    return last;
}

// The run a heartbeat reports: in progress or not, its wave, and the open
// seats of a squad run that the queue may fill.
void AddRenownRunFields(JSONObject payload)
{
    payload.SetBool("runInProgress", g_RunActive);
    if (!g_RunActive)
    {
        return;
    }
    payload.SetInt("wave", g_Wave < 0 ? 0 : (g_Wave > 10000 ? 10000 : g_Wave));
    payload.SetInt("waves", g_TotalWaves < 0 ? 0 : (g_TotalWaves > 10000 ? 10000 : g_TotalWaves));
    payload.SetInt("openRedSlots", GetRenownOpenRedSlots());
}
#endif
