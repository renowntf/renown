#if defined _RENOWN_EXTRA_CASH_INCLUDED
    #endinput
#endif
#define _RENOWN_EXTRA_CASH_INCLUDED

// Cash that Renown adds on top of TF2's own (#990): x10 Cash and the steady
// Expedition cash. TF2 does not know about it. At every round start and at the
// Upgrade Station's Refund it sets a merc's cash again from its own count
// (credits collected + starting cash - spent), and the extra was gone. So
// Renown counts the extra for each merc and adds it again right after.
//
// - A lost wave goes back to the extra of the last cleared wave, as TF2 does
//   with its own credits. In endless MvM the squad keeps its credits, so it
//   keeps the extra too (lost_wave.inc).
// - A mission that starts again on wave 1 starts without any.
// Included from playlist.inc.

// Set just before a Refund. No merc has it, so it shows whether TF2 did one.
#define RENOWN_REFUND_MARK -12345

int g_ExtraCash[MAXPLAYERS + 1];
int g_ExtraCashAtClear[MAXPLAYERS + 1];
// What a merc had before the Refund, while one is asked for.
int g_ExtraCashBeforeRefund[MAXPLAYERS + 1];
bool g_ExtraCashRefundAsked[MAXPLAYERS + 1];
bool g_ExtraCashFramePending;

void InitRenownExtraCash()
{
    HookEventEx("teamplay_round_start", Event_RenownExtraCashRound, EventHookMode_PostNoCopy);
}

void ForgetRenownExtraCash(int client)
{
    g_ExtraCash[client] = 0;
    g_ExtraCashAtClear[client] = 0;
    g_ExtraCashRefundAsked[client] = false;
}

bool HasRenownMvmCash(int client)
{
    return IsClientInGame(client) && GetClientTeam(client) == RenownMercTeam() && HasEntProp(client, Prop_Send, "m_nCurrency");
}

// Adds cash to one merc and counts what fitted under TF2's cap.
void AddRenownExtraCash(int client, int pay)
{
    int cash = GetEntProp(client, Prop_Send, "m_nCurrency");
    int next = RenownCashRegenNext(cash, pay);
    SetEntProp(client, Prop_Send, "m_nCurrency", next);
    g_ExtraCash[client] += next - cash;
    if (!g_LiveWaveRunning)
    {
        // The last wave is cleared already: this is part of it.
        g_ExtraCashAtClear[client] += next - cash;
    }
}

// The pure rule: TF2's own count with the extra on top. Never below 0, and
// never over the cap unless TF2 is.
int RenownCashWithExtra(int cash, int extra)
{
    int next = cash + extra;
    if (next > RENOWN_CASH_REGEN_CAP)
    {
        next = cash > RENOWN_CASH_REGEN_CAP ? cash : RENOWN_CASH_REGEN_CAP;
    }
    return next < 0 ? 0 : next;
}

void GiveRenownExtraCashBack(int client)
{
    if (g_ExtraCash[client] > 0)
    {
        SetEntProp(client, Prop_Send, "m_nCurrency", RenownCashWithExtra(GetEntProp(client, Prop_Send, "m_nCurrency"), g_ExtraCash[client]));
    }
}

// The pure rule for the extra when TF2 starts a wave again. wave is the one
// TF2 goes to, counted from 1.
int RenownExtraCashAfterReset(int extra, int atClear, int wave, bool lost, bool endless)
{
    if (wave <= 1)
    {
        return 0;
    }
    return lost && !endless ? atClear : extra;
}

void OnRenownExtraCashWaveCleared()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_ExtraCashAtClear[client] = g_ExtraCash[client];
    }
}

// From mvm_wave_failed (events.inc). TF2 sends it for a lost wave and for
// every reset of the mission, before it starts the round and sets the cash.
void OnRenownExtraCashReset(bool lost)
{
    // TF2's own number: an Expedition's held HUD shows the old wave.
    int objective = FindRenownObjectiveResource();
    int wave = objective != -1 && HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount") ? GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount") : 0;
    bool endless = g_CvarMvmEndless != null && g_CvarMvmEndless.BoolValue;
    for (int client = 1; client <= MaxClients; client++)
    {
        g_ExtraCash[client] = RenownExtraCashAfterReset(g_ExtraCash[client], g_ExtraCashAtClear[client], wave, lost, endless);
        if (wave <= 1)
        {
            g_ExtraCashAtClear[client] = 0;
        }
    }
}

// A jump to a wave sets the cash twice in one frame, and a kept wave jumps
// twice, so the extra comes once, on the next frame.
public void Event_RenownExtraCashRound(Event event, const char[] name, bool dontBroadcast)
{
    if (IsRenownMvmRuntime() && !g_ExtraCashFramePending)
    {
        g_ExtraCashFramePending = true;
        RequestFrame(Frame_RenownExtraCash);
    }
}

public void Frame_RenownExtraCash()
{
    g_ExtraCashFramePending = false;
    int mercs, total;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_ExtraCash[client] > 0 && HasRenownMvmCash(client))
        {
            GiveRenownExtraCashBack(client);
            mercs++;
            total += g_ExtraCash[client];
        }
    }
    if (mercs > 0)
    {
        LogMessage("Renown gave %d mercs their extra cash back after a round start: %d in all", mercs, total);
    }
}

// ---- The station's Refund (mvm_stats.inc) --------------------------------------

// Before TF2 reads the command. TF2 ignores it away from the station and
// without a refund to use, and says nothing.
void HoldRenownRefundCash(int client, const char[] command)
{
    g_ExtraCashRefundAsked[client] = false;
    if (g_ExtraCash[client] <= 0 || !StrEqual(command, "MVM_Respec", false) || !HasRenownMvmCash(client))
    {
        return;
    }
    g_ExtraCashRefundAsked[client] = true;
    g_ExtraCashBeforeRefund[client] = GetEntProp(client, Prop_Send, "m_nCurrency");
    SetEntProp(client, Prop_Send, "m_nCurrency", RENOWN_REFUND_MARK);
}

// Right after it.
void SettleRenownRefundCash(int client)
{
    if (!g_ExtraCashRefundAsked[client])
    {
        return;
    }
    g_ExtraCashRefundAsked[client] = false;
    if (!IsClientInGame(client))
    {
        return;
    }
    if (GetEntProp(client, Prop_Send, "m_nCurrency") == RENOWN_REFUND_MARK)
    {
        SetEntProp(client, Prop_Send, "m_nCurrency", g_ExtraCashBeforeRefund[client]);
        return;
    }
    GiveRenownExtraCashBack(client);
}
