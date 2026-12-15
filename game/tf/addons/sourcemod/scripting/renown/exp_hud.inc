#if defined _RENOWN_EXP_HUD_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_HUD_INCLUDED

// Expeditions: what players read. No threat level and no robots-at-once
// count (#118): the announcements and the menu say "Wave N" as in every
// mode, and only a Gauntlet keeps a HUD line (gauntlet_hud.inc).

#define RENOWN_EXP_HUD_HOLD 1.2
#define RENOWN_EXP_HUD_EVERY 1.0

Handle g_ExpHudSync;
float g_ExpHudNextAt;

// "WAVE 3": the word the announcements use for where the run stands. A
// Gauntlet counts its depth.
void FormatRenownProgressLabel(char[] buffer, int maxlen, bool upper)
{
    int wave = IsRenownGauntletRun() ? GetRenownGauntletDepth() : g_Wave;
    FormatEx(buffer, maxlen, "%s %d", upper ? "WAVE" : "Wave", wave);
}

// The Gauntlet's HUD line, a second at a time, from the rules tick.
void TickRenownExpeditionHud()
{
    if (!IsRenownGauntletRun() || !g_RunActive)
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
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && !IsFakeClient(client))
        {
            ShowRenownGauntletHud(client, g_ExpHudSync, RENOWN_EXP_HUD_HOLD);
        }
    }
}

// The rules tick's Expedition part (modes_expedition.inc).
void TickRenownExpedition()
{
    // Robots at once follow the mercs present.
    OnRenownThreatMercsChanged();
    TickRenownExpeditionJoins();
    TickRenownSessions();
    TickRenownExpeditionHud();
    TickRenownExpeditionTanks();
}
