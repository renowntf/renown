#if defined _RENOWN_GAUNTLET_PICKS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_PICKS_INCLUDED

// Gauntlet: a round of perk picks. After every cleared wave each merc of the
// run, standing or down, is offered three different perks (gauntlet_roll.inc)
// and takes one: on the MOTD pick page (gauntlet_api.inc) or in a menu
// (gauntlet_menu.inc). After renown_gauntlet_pick_seconds the first offer is
// taken for anyone who has not picked.
//
// The next wave waits for the picks. TF2's endless MvM has no break between
// waves (its round keeps running and the next wave's robots come by
// themselves), so there is no ready-up to hold. Instead the population
// manager's spawning is paused with TF2's own point_populator_interface
// input (PauseBotSpawning), the way a map pauses it, and let go when every
// merc has picked or the time is up. The next wave then starts as it always
// does, and Renown sees it start with its first robot (events_waves.inc).
// Included from gauntlet.inc.

int g_GauntletOffers[MAXPLAYERS + 1][RENOWN_GAUNTLET_OFFERS];
int g_GauntletOfferCount[MAXPLAYERS + 1];
// The connection a pick is open for, 0 when none.
int g_GauntletPickUserId[MAXPLAYERS + 1];
// The offer taken, -1 while the merc is picking.
int g_GauntletPickTaken[MAXPLAYERS + 1];
// The pick page is open in the merc's MOTD window.
bool g_GauntletPickWindow[MAXPLAYERS + 1];
bool g_GauntletHolding;
float g_GauntletPickEndsAt;
// Rounds of picks this run, from 1, and the wave the round is for.
int g_GauntletPickRound;
int g_GauntletPickWave;
int g_GauntletPopulator = INVALID_ENT_REFERENCE;
bool g_GauntletLeakNoted;

void ResetRenownGauntletPicksMap()
{
    // The map change removed the entity and the population manager with it.
    g_GauntletPopulator = INVALID_ENT_REFERENCE;
    g_GauntletHolding = false;
}

// A new run: its rounds count from 1 again.
void ResetRenownGauntletPicksRun()
{
    CloseRenownGauntletPicks(false);
    g_GauntletPickRound = 0;
}

bool IsRenownGauntletHolding()
{
    return g_GauntletHolding;
}

bool HasRenownGauntletPick(int client)
{
    return client >= 1 && client <= MaxClients && g_GauntletHolding && g_GauntletPickUserId[client] != 0
        && IsClientInGame(client) && g_GauntletPickUserId[client] == GetClientUserId(client) && g_GauntletPickTaken[client] == -1;
}

int GetRenownGauntletPickSecondsLeft()
{
    int left = RoundToCeil(g_GauntletPickEndsAt - GetGameTime());
    return left > 0 ? left : 0;
}

// Pauses or lets go of TF2's robot spawning. The map's own interface entity
// is used when it has one.
void PauseRenownGauntletSpawns(bool paused)
{
    if (!IsRenownMvmRuntime())
    {
        return;
    }
    int populator = EntRefToEntIndex(g_GauntletPopulator);
    if (populator == INVALID_ENT_REFERENCE || populator <= 0)
    {
        populator = FindEntityByClassname(-1, "point_populator_interface");
        if (populator == -1)
        {
            populator = CreateEntityByName("point_populator_interface");
            if (populator == -1 || !DispatchSpawn(populator))
            {
                LogError("Renown Gauntlet cannot make a point_populator_interface on %s; the next wave does not wait for perk picks", g_CurrentMap);
                return;
            }
        }
        g_GauntletPopulator = EntIndexToEntRef(populator);
    }
    AcceptEntityInput(populator, paused ? "PauseBotSpawning" : "UnpauseBotSpawning");
}

// A wave was cleared: every merc of the run gets their offers. False when
// nobody could be offered anything (the next wave then just comes).
bool OpenRenownGauntletPicks(int wave, bool unusual)
{
    CloseRenownGauntletPicks(true);
    g_GauntletPickWave = wave;
    g_GauntletPickEndsAt = GetGameTime() + float(GetConVarInt(g_CvarGauntletPickSeconds));
    int open = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        g_GauntletPickUserId[client] = 0;
        g_GauntletPickWindow[client] = false;
        if (!IsRenownGauntletSquad(client))
        {
            continue;
        }
        int count = RollRenownGauntletPerks(client, wave, unusual, g_GauntletOffers[client]);
        if (count <= 0)
        {
            continue;
        }
        g_GauntletOfferCount[client] = count;
        g_GauntletPickUserId[client] = GetClientUserId(client);
        g_GauntletPickTaken[client] = -1;
        open++;
        char offers[96];
        FormatRenownGauntletOfferIds(client, offers, sizeof(offers));
        RenownTrace("gauntlet_offer", "client=%d wave=%d offers=%s", client, wave, offers);
    }
    if (open == 0)
    {
        return false;
    }
    g_GauntletPickRound++;
    g_GauntletHolding = true;
    g_GauntletLeakNoted = false;
    PauseRenownGauntletSpawns(true);
    RenownTrace("gauntlet_picks_open", "wave=%d round=%d mercs=%d seconds=%d unusual=%d", wave, g_GauntletPickRound, open, GetRenownGauntletPickSecondsLeft(), unusual);
    DeliverRenownGauntletPicks();
    return true;
}

// "rapid_fire,steady_aim,phoenix"
void FormatRenownGauntletOfferIds(int client, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    for (int slot = 0; slot < g_GauntletOfferCount[client]; slot++)
    {
        if (slot > 0)
        {
            StrCat(buffer, maxlen, ",");
        }
        StrCat(buffer, maxlen, g_RenownPerkIds[g_GauntletOffers[client][slot]]);
    }
}

// The merc takes offer `slot`. `via` says how: motd, menu, command or
// timeout. False when they had no open pick or the slot is not an offer.
bool TakeRenownGauntletOffer(int client, int slot, const char[] via)
{
    if (!HasRenownGauntletPick(client) || slot < 0 || slot >= g_GauntletOfferCount[client])
    {
        return false;
    }
    g_GauntletPickTaken[client] = slot;
    RenownPerk perk = view_as<RenownPerk>(g_GauntletOffers[client][slot]);
    int level = GainRenownGauntletPerk(client, perk);
    OnRenownGauntletPerkPicked(client, perk, level);
    char title[64];
    FormatRenownPerkTitle(perk, level, title, sizeof(title));
    RenownTrace("gauntlet_pick", "client=%d perk=%s level=%d via=%s wave=%d", client, g_RenownPerkIds[perk], level, via, g_GauntletPickWave);
    if (StrEqual(via, "timeout"))
    {
        RenownChat(client, "Time is up. Perk taken: {value}%s{reset}", title);
    }
    else
    {
        RenownChat(client, "Perk taken: {value}%s{reset}", title);
    }
    ReportRenownGauntletChoice(client, g_RenownPerkIds[perk], via);
    CloseRenownGauntletPickWindow(client);
    return true;
}

void CloseRenownGauntletPickWindow(int client)
{
    if (!g_GauntletPickWindow[client])
    {
        return;
    }
    g_GauntletPickWindow[client] = false;
    if (IsClientInGame(client) && !IsFakeClient(client))
    {
        ShowVGUIPanel(client, "info", null, false);
    }
}

int CountRenownGauntletPicksLeft()
{
    int left = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (HasRenownGauntletPick(client))
        {
            left++;
        }
    }
    return left;
}

// Every merc who has not picked gets their first offer.
void TakeRenownGauntletFirstOffers()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (HasRenownGauntletPick(client))
        {
            TakeRenownGauntletOffer(client, 0, "timeout");
        }
    }
}

// The rules tick: the time runs out, or everyone has picked.
void TickRenownGauntletPicks()
{
    if (!g_GauntletHolding)
    {
        return;
    }
    // TF2 can start a wave's spawning over on its own: hold it again.
    PauseRenownGauntletSpawns(true);
    if (!g_GauntletLeakNoted && CountRenownLiveRobots() > 0)
    {
        g_GauntletLeakNoted = true;
        RenownTrace("gauntlet_hold_leak", "robots=%d", CountRenownLiveRobots());
    }
    TickRenownGauntletPickApi();
    if (GetGameTime() >= g_GauntletPickEndsAt)
    {
        TakeRenownGauntletFirstOffers();
    }
    if (CountRenownGauntletPicksLeft() == 0)
    {
        CloseRenownGauntletPicks(false);
    }
}

int CountRenownLiveRobots()
{
    int robots = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotClient(client) && IsPlayerAlive(client))
        {
            robots++;
        }
    }
    return robots;
}

// Ends the round of picks and lets the next wave come. `takeRest` gives the
// first offer to anyone still picking.
void CloseRenownGauntletPicks(bool takeRest)
{
    if (!g_GauntletHolding)
    {
        return;
    }
    if (takeRest)
    {
        TakeRenownGauntletFirstOffers();
    }
    g_GauntletHolding = false;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_GauntletPickUserId[client] != 0 && IsClientInGame(client) && g_GauntletPickUserId[client] == GetClientUserId(client))
        {
            CloseRenownGauntletPickWindow(client);
        }
        g_GauntletPickUserId[client] = 0;
        g_GauntletPickWindow[client] = false;
    }
    PauseRenownGauntletSpawns(false);
    StopRenownGauntletPickApi();
    RenownTrace("gauntlet_picks_closed", "wave=%d round=%d", g_GauntletPickWave, g_GauntletPickRound);
    RenownChatAll("Perks are in. Wave {value}%d{reset} is coming.", GetRenownGauntletWave());
}
