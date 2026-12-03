#if defined _RENOWN_GAUNTLET_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_HUD_INCLUDED

// Gauntlet: the HUD line under the run timer, in place of the Expedition's
// threat line (exp_hud.inc):
//   Gauntlet · Wave 7 · Spare Parts 2 · Threat 9
// with a second line while the merc has a perk to pick, before the run's
// first wave, and for a merc waiting for the next run.
// Included from gauntlet.inc.

#define RENOWN_GAUNTLET_HUD_X -1.0
#define RENOWN_GAUNTLET_HUD_Y 0.15

void FormatRenownGauntletHudLine(char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "Gauntlet · Wave %d · Spare Parts %d · Threat %d", GetRenownGauntletWave(), GetRenownGauntletSpareParts(), GetRenownThreat());
}

// True when the Gauntlet line took the place of the threat line.
bool ShowRenownGauntletHud(int client, Handle sync, float hold)
{
    if (!IsRenownGauntletRun())
    {
        return false;
    }
    char line[128];
    FormatRenownGauntletHudLine(line, sizeof(line));
    SetHudTextParams(RENOWN_GAUNTLET_HUD_X, RENOWN_GAUNTLET_HUD_Y, hold, 56, 243, 171, 255, 0, 0.0, 0.0, 0.0);
    if (HasRenownGauntletPick(client))
    {
        ShowSyncHudText(client, sync, "%s\nPick a perk: !perk · %d s", line, GetRenownGauntletPickSecondsLeft());
    }
    else if (!g_GauntletLocked)
    {
        ShowSyncHudText(client, sync, "%s\nThe mercs on RED when wave 1 starts are the run", line);
    }
    else if (!IsRenownGauntletSquad(client))
    {
        ShowSyncHudText(client, sync, "%s\nYou join the next run", line);
    }
    else
    {
        ShowSyncHudText(client, sync, "%s", line);
    }
    return true;
}
