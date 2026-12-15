#if defined _RENOWN_REVIVES_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_HUD_INCLUDED

// Revives: the progress line a stand revive shows. TF2 shows a revive's
// progress only to a Medic aiming a medigun at the marker, so a merc who
// stands on a grave saw nothing. Every tick each helper gets
//   Reviving Scout  [#####-----] 52%
//   Reviving Scout with 1 other merc  [#####-----] 52%
// and the downed merc, whose TF2 revive dialog names nobody,
//   Heavy is reviving you  52%
//   Heavy and 2 more are reviving you  52%
// The Escort playlist's downed Civilian (escort_vip_down.inc) uses the same
// line: "Getting the Civilian up  [#####-----] 52%".
// The percent is the marker health over its most, so the native heal, the
// plugin fallback and the Gauntlet's Field Medic all show as they fill.
// Lower centre, under TF2's hint box and between health and ammo. The hold
// is a little over one tick: a line nobody refreshes is gone at once, and
// is cleared on the tick a merc steps away anyway.
// Included from revives.inc.

#define RENOWN_REVIVE_HUD_X -1.0
#define RENOWN_REVIVE_HUD_Y 0.82
#define RENOWN_REVIVE_HUD_HOLD 0.5
#define RENOWN_REVIVE_HUD_CELLS 10
#define RENOWN_REVIVE_HUD_GRAVE 0
#define RENOWN_REVIVE_HUD_CIVILIAN 1
#define RENOWN_REVIVE_HUD_SOURCES 2

Handle g_RenownReviveHud;
// Who has a revive line up from each source, and who got one this tick.
bool g_RenownReviveHudOn[RENOWN_REVIVE_HUD_SOURCES][MAXPLAYERS + 1];
bool g_RenownReviveHudSeen[RENOWN_REVIVE_HUD_SOURCES][MAXPLAYERS + 1];

// Whole percent of a revive, rounded down so it reads 100 only when full.
int GetRenownRevivePercent(int health, int maxHealth)
{
    if (maxHealth <= 0 || health <= 0)
    {
        return 0;
    }
    if (health >= maxHealth)
    {
        return 100;
    }
    int percent = health * 100 / maxHealth;
    return percent > 99 ? 99 : percent;
}

// "[#####-----]": one cell for every whole 10%. Plain ASCII, which every
// TF2 HUD font has.
void FormatRenownReviveBar(int percent, char[] buffer, int maxlen)
{
    int filled = percent / (100 / RENOWN_REVIVE_HUD_CELLS);
    if (filled < 0)
    {
        filled = 0;
    }
    if (filled > RENOWN_REVIVE_HUD_CELLS)
    {
        filled = RENOWN_REVIVE_HUD_CELLS;
    }
    int length = 0;
    for (int cell = -1; cell <= RENOWN_REVIVE_HUD_CELLS && length < maxlen - 1; cell++)
    {
        if (cell == -1)
        {
            buffer[length++] = '[';
        }
        else if (cell == RENOWN_REVIVE_HUD_CELLS)
        {
            buffer[length++] = ']';
        }
        else
        {
            buffer[length++] = cell < filled ? '#' : '-';
        }
    }
    buffer[length] = '\0';
}

// A helper's line: action is "Reviving Scout" or "Getting the Civilian up".
void FormatRenownReviveHelperLine(const char[] action, int percent, int otherHelpers, char[] buffer, int maxlen)
{
    char bar[RENOWN_REVIVE_HUD_CELLS + 3];
    FormatRenownReviveBar(percent, bar, sizeof(bar));
    if (otherHelpers == 1)
    {
        FormatEx(buffer, maxlen, "%s with 1 other merc  %s %d%%", action, bar, percent);
    }
    else if (otherHelpers > 1)
    {
        FormatEx(buffer, maxlen, "%s with %d other mercs  %s %d%%", action, otherHelpers, bar, percent);
    }
    else
    {
        FormatEx(buffer, maxlen, "%s  %s %d%%", action, bar, percent);
    }
}

// The downed merc's line. TF2's own dialog already has the bar.
void FormatRenownReviveOwnerLine(const char[] helperName, int otherHelpers, int percent, char[] buffer, int maxlen)
{
    if (otherHelpers > 0)
    {
        FormatEx(buffer, maxlen, "%s and %d more are reviving you  %d%%", helperName, otherHelpers, percent);
    }
    else
    {
        FormatEx(buffer, maxlen, "%s is reviving you  %d%%", helperName, percent);
    }
}

void BeginRenownReviveHud(int source)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_RenownReviveHudSeen[source][client] = false;
    }
}

void ShowRenownReviveHudLine(int source, int client, const char[] line)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || IsFakeClient(client))
    {
        return;
    }
    // A merc at a grave and by the downed Civilian at once sees the grave,
    // so the two never take turns on the one line.
    if (source != RENOWN_REVIVE_HUD_GRAVE && g_RenownReviveHudOn[RENOWN_REVIVE_HUD_GRAVE][client])
    {
        return;
    }
    if (g_RenownReviveHud == null)
    {
        g_RenownReviveHud = CreateHudSynchronizer();
    }
    SetHudTextParams(RENOWN_REVIVE_HUD_X, RENOWN_REVIVE_HUD_Y, RENOWN_REVIVE_HUD_HOLD, 140, 210, 255, 255, 0, 0.0, 0.0, 0.0);
    ShowSyncHudText(client, g_RenownReviveHud, "%s", line);
    g_RenownReviveHudOn[source][client] = true;
    g_RenownReviveHudSeen[source][client] = true;
}

// Clears the line of everyone this source showed it to last tick and not
// this one: they stepped away, the revive finished, the marker is gone or
// the downed merc left.
void EndRenownReviveHud(int source)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!g_RenownReviveHudOn[source][client] || g_RenownReviveHudSeen[source][client])
        {
            continue;
        }
        g_RenownReviveHudOn[source][client] = false;
        bool otherSource = false;
        for (int other = 0; other < RENOWN_REVIVE_HUD_SOURCES; other++)
        {
            if (other != source && g_RenownReviveHudOn[other][client])
            {
                otherSource = true;
            }
        }
        if (!otherSource && g_RenownReviveHud != null && IsClientInGame(client) && !IsFakeClient(client))
        {
            ClearSyncHud(client, g_RenownReviveHud);
        }
    }
}

// Shows a grave revive's progress to its helpers and to the downed merc.
void ShowRenownGraveReviveHud(int owner, const int[] helpers, int helperCount, int health, int maxHealth)
{
    if (!IsRenownPlayer(owner))
    {
        return;
    }
    int percent = GetRenownRevivePercent(health, maxHealth);
    int firstHelper = -1;
    int validHelpers = 0;
    for (int index = 0; index < helperCount; index++)
    {
        int helper = helpers[index];
        if (helper == owner || !IsRenownPlayer(helper) || !IsPlayerAlive(helper))
        {
            continue;
        }
        if (firstHelper == -1)
        {
            firstHelper = helper;
        }
        validHelpers++;
    }
    if (firstHelper == -1)
    {
        return;
    }

    char name[MAX_NAME_LENGTH], action[MAX_NAME_LENGTH + 16], line[192];
    GetClientName(owner, name, sizeof(name));
    FormatEx(action, sizeof(action), "Reviving %s", name);
    FormatRenownReviveHelperLine(action, percent, validHelpers - 1, line, sizeof(line));
    for (int index = 0; index < helperCount; index++)
    {
        int helper = helpers[index];
        if (helper != owner && IsRenownPlayer(helper) && IsPlayerAlive(helper))
        {
            ShowRenownReviveHudLine(RENOWN_REVIVE_HUD_GRAVE, helper, line);
        }
    }
    GetClientName(firstHelper, name, sizeof(name));
    FormatRenownReviveOwnerLine(name, validHelpers - 1, percent, line, sizeof(line));
    ShowRenownReviveHudLine(RENOWN_REVIVE_HUD_GRAVE, owner, line);
}
