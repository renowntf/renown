#if defined _RENOWN_CONTRACT_ROTATION_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACT_ROTATION_INCLUDED

// Daily orders and weekly operations (rules in game-data
// contract-rotation.ts, API in contract-rotation-store.ts).
//
// - The API counts them from the stats every sync already sends, so this
//   plugin tracks nothing for them and every server counts the same orders,
//   rerolls included. The sync answer's "rotation" object is the merc's board
//   right now: today's orders, this week's operations, progress and the
//   weekly star. It is kept here for the Contracts menu.
// - A finished order is paid like any contract: it comes in the sync
//   answer's "contractXp" list with a "kind" ("daily", "weekly" or "star"),
//   and PayRenownContractXp pays the XP and says so in chat. The metal goes
//   to the merc's Mann Co. wallet on the API.
// - At 00:00 UTC everybody hears that new orders are up, and on Tuesday that
//   new operations are too. Until the merc's next sync the menu says the new
//   board is on its way.
// - Rerolls are made on renown.tf; the next sync brings the new order here.

#define RENOWN_ROTATION_DAILY 0
#define RENOWN_ROTATION_WEEKLY 1
// game-data parses at most 5 orders and 10 operations; so does this.
#define RENOWN_ROTATION_DAILY_MAX 5
#define RENOWN_ROTATION_WEEKLY_MAX 10
#define RENOWN_ROTATION_SLOTS 15
#define RENOWN_ROTATION_TITLE_LENGTH 64
#define RENOWN_ROTATION_TEXT_LENGTH 128
// The most a contract shows it pays; game-data's weekly star is 5000 XP.
#define RENOWN_ROTATION_XP_CAP 5000
#define RENOWN_ROTATION_SCRAP_CAP 900
// Tuesday, as (day number + 4) % 7 counts it: 1 January 1970 was a Thursday.
#define RENOWN_ROTATION_WEEKLY_RESET_DAY 2

bool g_RenownRotationKnown[MAXPLAYERS + 1];
int g_RenownRotationCount[MAXPLAYERS + 1][2];
int g_RenownRotationResetsAt[MAXPLAYERS + 1][2];
char g_RenownRotationTitle[MAXPLAYERS + 1][RENOWN_ROTATION_SLOTS][RENOWN_ROTATION_TITLE_LENGTH];
char g_RenownRotationText[MAXPLAYERS + 1][RENOWN_ROTATION_SLOTS][RENOWN_ROTATION_TEXT_LENGTH];
int g_RenownRotationProgress[MAXPLAYERS + 1][RENOWN_ROTATION_SLOTS];
int g_RenownRotationGoal[MAXPLAYERS + 1][RENOWN_ROTATION_SLOTS];
int g_RenownRotationXp[MAXPLAYERS + 1][RENOWN_ROTATION_SLOTS];
int g_RenownRotationScrap[MAXPLAYERS + 1][RENOWN_ROTATION_SLOTS];
bool g_RenownRotationDone[MAXPLAYERS + 1][RENOWN_ROTATION_SLOTS];
bool g_RenownRotationStarDone[MAXPLAYERS + 1];
int g_RenownRotationStarXp[MAXPLAYERS + 1];
int g_RenownRotationStarScrap[MAXPLAYERS + 1];
// The UTC day number the reset check last saw, or -1 before the first look.
int g_RenownRotationDay = -1;

void InitRenownRotation()
{
    g_RenownRotationDay = GetTime() / 86400;
    CreateTimer(15.0, Timer_RenownRotationReset, 0, TIMER_REPEAT);
}

void ResetRenownRotationClient(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownRotationKnown[client] = false;
    g_RenownRotationCount[client][RENOWN_ROTATION_DAILY] = 0;
    g_RenownRotationCount[client][RENOWN_ROTATION_WEEKLY] = 0;
    g_RenownRotationResetsAt[client][RENOWN_ROTATION_DAILY] = 0;
    g_RenownRotationResetsAt[client][RENOWN_ROTATION_WEEKLY] = 0;
    g_RenownRotationStarDone[client] = false;
}

int GetRenownRotationSlotBase(int kind)
{
    return kind == RENOWN_ROTATION_DAILY ? 0 : RENOWN_ROTATION_DAILY_MAX;
}

// True while the board the merc has is for the period running now.
bool IsRenownRotationCurrent(int client, int kind)
{
    return g_RenownRotationKnown[client] && g_RenownRotationResetsAt[client][kind] > GetTime();
}

// "5 h 12 m", "3 d 4 h", "12 m", "under a minute".
void FormatRenownRotationTimeLeft(int seconds, char[] buffer, int maxlen)
{
    if (seconds < 60)
    {
        strcopy(buffer, maxlen, "under a minute");
        return;
    }
    int minutes = seconds / 60;
    int days = minutes / 1440;
    int hours = (minutes % 1440) / 60;
    int rest = minutes % 60;
    if (days > 0)
    {
        if (hours > 0)
        {
            FormatEx(buffer, maxlen, "%d d %d h", days, hours);
        }
        else
        {
            FormatEx(buffer, maxlen, "%d d", days);
        }
    }
    else if (hours > 0)
    {
        FormatEx(buffer, maxlen, "%d h %d m", hours, rest);
    }
    else
    {
        FormatEx(buffer, maxlen, "%d m", rest);
    }
}

// Metal in Scrap as TF2 counts it: "1 Refined 2 Scrap". Empty for none.
void FormatRenownRotationMetal(int scrap, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    if (scrap <= 0)
    {
        return;
    }
    int refined = scrap / 9;
    int reclaimed = (scrap % 9) / 3;
    int loose = scrap % 3;
    char part[24];
    if (refined > 0)
    {
        FormatEx(part, sizeof(part), "%d Refined", refined);
        StrCat(buffer, maxlen, part);
    }
    if (reclaimed > 0)
    {
        FormatEx(part, sizeof(part), "%s%d Reclaimed", buffer[0] != '\0' ? " " : "", reclaimed);
        StrCat(buffer, maxlen, part);
    }
    if (loose > 0)
    {
        FormatEx(part, sizeof(part), "%s%d Scrap", buffer[0] != '\0' ? " " : "", loose);
        StrCat(buffer, maxlen, part);
    }
}

// "+650 XP and 1 Scrap".
void FormatRenownRotationPay(int xp, int scrap, char[] buffer, int maxlen)
{
    char metal[64];
    FormatRenownRotationMetal(scrap, metal, sizeof(metal));
    if (metal[0] != '\0')
    {
        FormatEx(buffer, maxlen, "+%d XP and %s", xp, metal);
    }
    else
    {
        FormatEx(buffer, maxlen, "+%d XP", xp);
    }
}

int CountRenownRotationDone(int client, int kind)
{
    int base = GetRenownRotationSlotBase(kind);
    int done = 0;
    for (int index = 0; index < g_RenownRotationCount[client][kind]; index++)
    {
        if (g_RenownRotationDone[client][base + index])
        {
            done++;
        }
    }
    return done;
}

// Every 15 seconds: tells everybody when the day (and on Tuesday the week)
// has turned over.
public Action Timer_RenownRotationReset(Handle timer)
{
    int day = GetTime() / 86400;
    if (g_RenownRotationDay == -1 || day <= g_RenownRotationDay)
    {
        if (g_RenownRotationDay == -1)
        {
            g_RenownRotationDay = day;
        }
        return Plugin_Continue;
    }
    g_RenownRotationDay = day;
    if ((day + 4) % 7 == RENOWN_ROTATION_WEEKLY_RESET_DAY)
    {
        RenownChatAll("New daily orders and weekly operations are posted. Type {value}!renown{reset} and open Contracts to see them.");
    }
    else
    {
        RenownChatAll("New daily orders are posted. Type {value}!renown{reset} and open Contracts to see them.");
    }
    return Plugin_Continue;
}

#include "renown/contract_rotation_news.inc"

#include "renown/contract_rotation_menu.inc"
