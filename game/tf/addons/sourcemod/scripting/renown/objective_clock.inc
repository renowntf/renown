#if defined _RENOWN_OBJECTIVE_CLOCK_INCLUDED
    #endinput
#endif
#define _RENOWN_OBJECTIVE_CLOCK_INCLUDED

// The clock of a timed objective (Raid, the Escort playlist's Civilian) and
// the objective's line on the HUD. Only one objective runs at a time, so one
// clock serves both. It starts with the objective, never pauses, and warns
// everyone at one minute and at ten seconds.

#define RENOWN_OBJECTIVE_HUD_Y 0.15
#define RENOWN_OBJECTIVE_SOUND_MINUTE "vo/announcer_ends_60sec.mp3"
#define RENOWN_OBJECTIVE_SOUND_TEN "vo/announcer_ends_10sec.mp3"

float g_ObjectiveClockEndsAt;
bool g_ObjectiveClockRunning;
bool g_ObjectiveClockWarnedMinute;
bool g_ObjectiveClockWarnedTen;

void PrecacheRenownObjectiveClock()
{
    PrecacheSound(RENOWN_OBJECTIVE_SOUND_MINUTE, true);
    PrecacheSound(RENOWN_OBJECTIVE_SOUND_TEN, true);
}

void StartRenownObjectiveClock(int seconds)
{
    g_ObjectiveClockEndsAt = GetGameTime() + float(seconds);
    g_ObjectiveClockRunning = true;
    // A clock shorter than a warning skips it.
    g_ObjectiveClockWarnedMinute = seconds <= 60;
    g_ObjectiveClockWarnedTen = seconds <= 10;
}

void StopRenownObjectiveClock()
{
    g_ObjectiveClockRunning = false;
}

int GetRenownObjectiveSecondsLeft()
{
    if (!g_ObjectiveClockRunning)
    {
        return 0;
    }
    float left = g_ObjectiveClockEndsAt - GetGameTime();
    return left > 0.0 ? RoundToCeil(left) : 0;
}

// "7:42".
void FormatRenownObjectiveClock(char[] buffer, int maxlen)
{
    int left = GetRenownObjectiveSecondsLeft();
    FormatEx(buffer, maxlen, "%d:%02d", left / 60, left % 60);
}

// Plays the warnings when they are due. True once the time is up.
bool TickRenownObjectiveClock(const char[] objective)
{
    if (!g_ObjectiveClockRunning)
    {
        return false;
    }
    int left = GetRenownObjectiveSecondsLeft();
    if (!g_ObjectiveClockWarnedMinute && left <= 60)
    {
        g_ObjectiveClockWarnedMinute = true;
        EmitSoundToAll(RENOWN_OBJECTIVE_SOUND_MINUTE);
        RenownChatAll("{error}One minute left{reset} on the %s clock.", objective);
    }
    if (!g_ObjectiveClockWarnedTen && left <= 10)
    {
        g_ObjectiveClockWarnedTen = true;
        EmitSoundToAll(RENOWN_OBJECTIVE_SOUND_TEN);
        RenownChatAll("{error}Ten seconds left{reset} on the %s clock.", objective);
    }
    return left <= 0;
}

// One line under the run timer, on its own HUD channel, for every merc on
// RED. hold is how long it stays without the next update.
void ShowRenownObjectiveHud(Handle sync, int red, int green, int blue, float hold, const char[] text)
{
    SetHudTextParams(-1.0, RENOWN_OBJECTIVE_HUD_Y, hold, red, green, blue, 255, 0, 0.0, 0.0, 0.0);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red))
        {
            ShowSyncHudText(client, sync, "%s", text);
        }
    }
}

void ClearRenownObjectiveHud(Handle sync)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            ClearSyncHud(client, sync);
        }
    }
}
