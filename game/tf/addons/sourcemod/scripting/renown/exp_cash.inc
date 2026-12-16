#if defined _RENOWN_EXP_CASH_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_CASH_INCLUDED

// Expedition: steady money (#145). Robot kills were the only cash after the
// start, so a merc who fell behind never caught up. While an Expedition run
// is live on an MvM map, each merc on the defending team, Defender Bots too,
// gets renown_expedition_cash_regen every renown_expedition_cash_regen_every
// seconds. The cash is set straight on the merc, so it is no credit pickup
// and gives no XP. Run from the rules tick (modes_expedition.inc).

// TF2's own cap on a merc's MvM cash.
#define RENOWN_CASH_REGEN_CAP 30000

ConVar g_CvarExpCashRegen;
ConVar g_CvarExpCashRegenEvery;
// Game time of the next payout; 0 while no run is live.
float g_RenownCashRegenAt;

void CreateRenownExpeditionCashConVars()
{
    g_CvarExpCashRegen = CreateConVar("renown_expedition_cash_regen", "25", "Cash each Expedition merc gets every renown_expedition_cash_regen_every seconds of a live run; 0 off", FCVAR_NOTIFY, true, 0.0, true, 1000.0);
    g_CvarExpCashRegenEvery = CreateConVar("renown_expedition_cash_regen_every", "10", "Seconds between two Expedition cash payouts", FCVAR_NOTIFY, true, 1.0, true, 600.0);
}

// Pays only in an Expedition on an MvM map (the one place mercs can spend
// it), while its run is live and a wave runs: never in setup or between two
// waves of a Raid or an Escort.
bool RenownCashRegenLive(bool expedition, bool mvm, bool runActive, bool waveRunning, int pay)
{
    return expedition && mvm && runActive && waveRunning && pay > 0;
}

// A merc's cash after one payout, never past TF2's cap, and never less than
// it had.
int RenownCashRegenNext(int cash, int pay)
{
    if (pay <= 0 || cash >= RENOWN_CASH_REGEN_CAP)
    {
        return cash;
    }
    int next = cash + pay;
    return next > RENOWN_CASH_REGEN_CAP ? RENOWN_CASH_REGEN_CAP : next;
}

// The payout with x10 Cash on: ten times, like every credit.
int RenownCashRegenPay(int pay, bool x10)
{
    return x10 ? pay * RENOWN_X10_SCALE : pay;
}

void TickRenownExpeditionCash()
{
    int pay = GetConVarInt(g_CvarExpCashRegen);
    bool waveRunning = GameRules_GetRoundState() == RoundState_RoundRunning;
    if (!RenownCashRegenLive(g_Mode == Mode_Expedition, IsRenownMvmRuntime(), g_RunActive, waveRunning, pay))
    {
        g_RenownCashRegenAt = 0.0;
        return;
    }
    float now = GetGameTime();
    float every = GetConVarFloat(g_CvarExpCashRegenEvery);
    if (g_RenownCashRegenAt <= 0.0 || g_RenownCashRegenAt > now + every)
    {
        g_RenownCashRegenAt = now + every;
        return;
    }
    if (now < g_RenownCashRegenAt)
    {
        return;
    }
    g_RenownCashRegenAt = now + every;
    PayRenownExpeditionCash(RenownCashRegenPay(pay, RenownModifierActive(Modifier_X10)));
}

void PayRenownExpeditionCash(int pay)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || !HasEntProp(client, Prop_Send, "m_nCurrency"))
        {
            continue;
        }
        int cash = GetEntProp(client, Prop_Send, "m_nCurrency");
        SetEntProp(client, Prop_Send, "m_nCurrency", RenownCashRegenNext(cash, pay));
    }
}
