#if defined _RENOWN_GAUNTLET_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_HUD_INCLUDED

// Gauntlet: the HUD line at the top of the screen (exp_hud.inc ticks it):
//   Gauntlet · Wave 7 · Spare Parts 2
// with a second line while the merc has a perk to pick, before the run's
// first wave (with the seed of a generated mission), and for a merc outside
// the squad.
// Included from gauntlet.inc.

#define RENOWN_GAUNTLET_HUD_X -1.0
#define RENOWN_GAUNTLET_HUD_Y 0.15

void FormatRenownGauntletHudLine(char[] buffer, int maxlen)
{
    FormatEx(buffer, maxlen, "Gauntlet · Wave %d · Spare Parts %d", GetRenownGauntletWave(), GetRenownGauntletSpareParts());
}

// True when this is a Gauntlet and the line was shown.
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
        char seed[16];
        if (GetRenownGauntletNextSeed(seed, sizeof(seed)))
        {
            ShowSyncHudText(client, sync, "%s\nSeed %s · Up to %d mercs, join any time", line, seed, RENOWN_GAUNTLET_SQUAD_MAX);
        }
        else
        {
            ShowSyncHudText(client, sync, "%s\nUp to %d mercs, join any time", line, RENOWN_GAUNTLET_SQUAD_MAX);
        }
    }
    else if (!IsRenownGauntletSquad(client))
    {
        ShowSyncHudText(client, sync, "%s\n%s", line, HasRenownGauntletRoom() ? "The squad has room: join RED" : "The squad is full, you join the next run");
    }
    else
    {
        ShowSyncHudText(client, sync, "%s", line);
    }
    return true;
}
