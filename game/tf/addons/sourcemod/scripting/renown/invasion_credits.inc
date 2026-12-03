#if defined _RENOWN_INVASION_CREDITS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_CREDITS_INCLUDED

// Invasion credits: MvM's own currency (m_nCurrency) for the robots, which
// the upgrade stations read and charge. Be With Robots writes a robot's
// drop value into m_nCurrency at every spawn, and TF2 restores RED's cash at
// each round start, so Renown keeps the robots' money in its own ledger and
// mirrors it into m_nCurrency. What the station takes or refunds is read
// back when TF2 reports the upgrade.
//
// Credits come from destroying RED's bots and buildings and from every won
// wave, shared by the whole robot team like MvM's credits. The one who
// earned them gets the XP, as for a picked-up credit (AwardRenownCredits).
//
// BLU has no MvM money panel (CCurrencyStatusPanel draws for RED only), so
// the amount is shown on the HUD next to health, refreshed on every change.

// What the robots start a run with, and what each deed pays. One table.
#define RENOWN_INVASION_START_CREDITS 400
#define RENOWN_INVASION_PAY_DEFENDER 25
#define RENOWN_INVASION_PAY_GIANT_DEFENDER 50
#define RENOWN_INVASION_PAY_SENTRY 25
#define RENOWN_INVASION_PAY_BUILDING 15
#define RENOWN_INVASION_PAY_WAVE 100
#define RENOWN_INVASION_PAY_WAVE_STEP 25
#define RENOWN_INVASION_MAX_CREDITS 30000

#define RENOWN_INVASION_HUD_X 0.17
#define RENOWN_INVASION_HUD_Y 0.86
#define RENOWN_INVASION_HUD_HOLD 2.5

int g_RenownInvasionCredits[MAXPLAYERS + 1];
Handle g_RenownInvasionCreditHud;

void InitRenownInvasionCredits()
{
    g_RenownInvasionCreditHud = CreateHudSynchronizer();
    HookEventEx("player_upgraded", Event_RenownInvasionUpgraded, EventHookMode_Post);
}

void ResetRenownInvasionCreditClient(int client)
{
    g_RenownInvasionCredits[client] = RENOWN_INVASION_START_CREDITS;
}

// A new run: every robot starts from the starting purse again.
void ResetRenownInvasionCreditsAll()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        ResetRenownInvasionCreditClient(client);
        MirrorRenownInvasionCredits(client);
    }
}

int GetRenownInvasionCredits(int client)
{
    return g_RenownInvasionCredits[client];
}

// The ledger into MvM's currency, and onto the HUD.
void MirrorRenownInvasionCredits(int client)
{
    if (!IsRenownInvasionRobotPlayer(client))
    {
        return;
    }
    SetEntProp(client, Prop_Send, "m_nCurrency", g_RenownInvasionCredits[client]);
    ShowRenownInvasionCredits(client);
}

// What TF2 left in m_nCurrency after a purchase, a sale or a refund.
void ReadRenownInvasionCreditsBack(int client)
{
    if (IsRenownInvasionRobotPlayer(client))
    {
        g_RenownInvasionCredits[client] = GetEntProp(client, Prop_Send, "m_nCurrency");
        ShowRenownInvasionCredits(client);
    }
}

void SetRenownInvasionCredits(int client, int amount)
{
    g_RenownInvasionCredits[client] = amount < 0 ? 0 : (amount > RENOWN_INVASION_MAX_CREDITS ? RENOWN_INVASION_MAX_CREDITS : amount);
    MirrorRenownInvasionCredits(client);
}

// False when the robot cannot pay.
bool SpendRenownInvasionCredits(int client, int amount)
{
    if (g_RenownInvasionCredits[client] < amount)
    {
        return false;
    }
    SetRenownInvasionCredits(client, g_RenownInvasionCredits[client] - amount);
    return true;
}

// Pays every robot on BLU, as MvM shares credits. The earner, if any, gets
// the XP of a picked-up credit and the team its support share.
void PayRenownInvasionTeam(int amount, int earner, const char[] reason)
{
    if (amount <= 0)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownInvasionBluPlayer(client))
        {
            SetRenownInvasionCredits(client, g_RenownInvasionCredits[client] + amount);
        }
    }
    if (earner > 0)
    {
        AwardRenownCredits(earner, amount);
    }
    RenownTrace("invasion_credits", "amount=%d earner=%d reason=%s", amount, earner, reason);
}

// The won wave's pay grows with the wave.
int GetRenownInvasionWavePay(int wave)
{
    return RENOWN_INVASION_PAY_WAVE + RENOWN_INVASION_PAY_WAVE_STEP * (wave > 1 ? wave - 1 : 0);
}

// TF2 has charged or refunded someone at a station. The event names
// nobody, and only the buyer's m_nCurrency moved off the ledger.
public void Event_RenownInvasionUpgraded(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_RenownInvasion)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownInvasionBluPlayer(client) && GetEntProp(client, Prop_Send, "m_nCurrency") != g_RenownInvasionCredits[client])
        {
            ReadRenownInvasionCreditsBack(client);
            RenownTrace("invasion_upgrade_paid", "client=%d credits=%d", client, g_RenownInvasionCredits[client]);
        }
    }
}

// After Be With Robots has written its drop value at the spawn.
public Action Timer_RenownInvasionMirrorCredits(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0)
    {
        MirrorRenownInvasionCredits(client);
    }
    return Plugin_Stop;
}

// The credits next to health, in MvM's money green. Called on every change
// and by the Invasion tick, so the text never runs out.
void ShowRenownInvasionCredits(int client)
{
    if (g_RenownInvasionCreditHud == null || !IsRenownInvasionBluPlayer(client) || IsFakeClient(client))
    {
        return;
    }
    SetHudTextParams(RENOWN_INVASION_HUD_X, RENOWN_INVASION_HUD_Y, RENOWN_INVASION_HUD_HOLD, 128, 255, 96, 255, 0, 0.0, 0.0, 0.0);
    ShowSyncHudText(client, g_RenownInvasionCreditHud, "$%d", g_RenownInvasionCredits[client]);
}

// ---- What pays ----------------------------------------------------------------

// A RED bot went down to a robot player.
void PayRenownInvasionDefenderKill(int victim, int attacker)
{
    PayRenownInvasionTeam(IsRenownGiantRobot(victim) ? RENOWN_INVASION_PAY_GIANT_DEFENDER : RENOWN_INVASION_PAY_DEFENDER, attacker, "defender");
}

// A RED building went down to a robot player.
void PayRenownInvasionBuildingKill(int attacker, int objectType)
{
    PayRenownInvasionTeam(objectType == view_as<int>(TFObject_Sentry) ? RENOWN_INVASION_PAY_SENTRY : RENOWN_INVASION_PAY_BUILDING, attacker, "building");
}
