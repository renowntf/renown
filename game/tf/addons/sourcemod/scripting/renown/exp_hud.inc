#if defined _RENOWN_EXP_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_HUD_INCLUDED

// Free-for-all Expeditions: what players read. Threat N takes the place of
// "Wave N" in the HUD line, the announcements and the menu; each merc also
// sees their own session.

#define RENOWN_EXP_HUD_X 0.015
#define RENOWN_EXP_HUD_Y 0.30
#define RENOWN_EXP_HUD_HOLD 1.2
#define RENOWN_EXP_HUD_EVERY 1.0

Handle g_ExpHudSync;
float g_ExpHudNextAt;

// "THREAT 7" in an Expedition, "WAVE 3" elsewhere: the word the
// announcements and the menu use for where the run stands.
void FormatRenownProgressLabel(char[] buffer, int maxlen, bool upper)
{
    if (IsRenownThreatActive())
    {
        FormatEx(buffer, maxlen, "%s %d", upper ? "THREAT" : "Threat", g_RenownThreat);
        return;
    }
    FormatEx(buffer, maxlen, "%s %d", upper ? "WAVE" : "Wave", g_Wave);
}

// The HUD line, a second at a time, from the rules tick.
void TickRenownExpeditionHud()
{
    if (!IsRenownThreatActive() || !g_RunActive)
    {
        return;
    }
    float now = GetGameTime();
    if (now < g_ExpHudNextAt)
    {
        return;
    }
    g_ExpHudNextAt = now + RENOWN_EXP_HUD_EVERY;
    if (g_ExpHudSync == null)
    {
        g_ExpHudSync = CreateHudSynchronizer();
    }
    int ceiling = GetRenownThreatCeilingNow();
    // An Expedition's time left to hold out (mission_end.inc).
    char holdOut[32];
    FormatRenownExpeditionMissionLine(holdOut, sizeof(holdOut));
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || IsFakeClient(client))
        {
            continue;
        }
        // A Gauntlet has its own line (gauntlet_hud.inc).
        if (ShowRenownGauntletHud(client, g_ExpHudSync, RENOWN_EXP_HUD_HOLD))
        {
            continue;
        }
        SetHudTextParams(RENOWN_EXP_HUD_X, RENOWN_EXP_HUD_Y, RENOWN_EXP_HUD_HOLD, 255, 196, 64, 255, 0, 0.0, 0.0, 0.0);
        if (HasRenownSession(client) && IsRenownOneWaveRun())
        {
            char played[16];
            FormatRenownOneWaveTime(GetRenownSessionSeconds(client), played, sizeof(played));
            ShowSyncHudText(client, g_ExpHudSync, "THREAT %d / %d\nRobots at once %d\nYou: %s in, %d star%s%s", g_RenownThreat, ceiling, g_RenownRobotsAtOnce, played, GetRenownSessionStars(client), GetRenownSessionStars(client) == 1 ? "" : "s", holdOut);
        }
        else if (HasRenownSession(client))
        {
            ShowSyncHudText(client, g_ExpHudSync, "THREAT %d / %d\nRobots at once %d\nYour session: %d wave%s, %d star%s", g_RenownThreat, ceiling, g_RenownRobotsAtOnce, g_ExpSessionWaves[client], g_ExpSessionWaves[client] == 1 ? "" : "s", GetRenownSessionStars(client), GetRenownSessionStars(client) == 1 ? "" : "s");
        }
        else
        {
            ShowSyncHudText(client, g_ExpHudSync, "THREAT %d / %d\nRobots at once %d%s", g_RenownThreat, ceiling, g_RenownRobotsAtOnce, holdOut);
        }
    }
}

// The rules tick's Expedition part (modes_expedition.inc).
void TickRenownExpedition()
{
    // Robots at once follow the mercs; an empty server is back at threat 1.
    OnRenownThreatMercsChanged();
    TickRenownExpeditionJoins();
    TickRenownSessions();
    // One mission that ends: the Expedition's clock (mission_end.inc).
    TickRenownExpeditionMission();
    TickRenownExpeditionHud();
    TickRenownExpeditionTanks();
}
