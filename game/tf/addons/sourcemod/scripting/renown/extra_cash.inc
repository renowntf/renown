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
// - TF2 sets the cash of a merc who joins the squad too, and still knows what
//   they spent before they left. So the extra of a merc who leaves is kept by
//   account, and comes back with them.
// Included from playlist.inc.

// Set just before a Refund. No merc has it, so it shows whether TF2 did one.
#define RENOWN_REFUND_MARK -12345

enum struct RenownLeftExtraCash
{
    int account;
    int extra;
    int atClear;
}

int g_ExtraCash[MAXPLAYERS + 1];
int g_ExtraCashAtClear[MAXPLAYERS + 1];
// What a merc had before the Refund, while one is asked for.
int g_ExtraCashBeforeRefund[MAXPLAYERS + 1];
bool g_ExtraCashRefundAsked[MAXPLAYERS + 1];
bool g_ExtraCashFramePending;
// The cash of a merc who went to the spectators, until they are back.
int g_ExtraCashAway[MAXPLAYERS + 1];
// The extra of mercs who left the server on this map.
ArrayList g_LeftExtraCash;

void InitRenownExtraCash()
{
    HookEventEx("teamplay_round_start", Event_RenownExtraCashRound, EventHookMode_PostNoCopy);
    HookEvent("player_team", Event_RenownExtraCashTeam, EventHookMode_Post);
    g_LeftExtraCash = new ArrayList(sizeof(RenownLeftExtraCash));
}

void ForgetRenownExtraCash(int client)
{
    g_ExtraCash[client] = 0;
    g_ExtraCashAtClear[client] = 0;
    g_ExtraCashRefundAsked[client] = false;
    g_ExtraCashAway[client] = RENOWN_REFUND_MARK;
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
    ClearRenownLeftExtraCashWave(g_LeftExtraCash);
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
    ResetRenownLeftExtraCash(g_LeftExtraCash, wave, lost, endless);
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

// ---- Mercs who leave and come back ----------------------------------------------

void KeepRenownExtraCash(ArrayList left, int account, int extra, int atClear)
{
    if (left == null || account == 0 || extra <= 0)
    {
        return;
    }
    RenownLeftExtraCash kept;
    kept.account = account;
    kept.extra = extra;
    kept.atClear = atClear;
    int index = left.FindValue(account, RenownLeftExtraCash::account);
    if (index == -1)
    {
        left.PushArray(kept);
        return;
    }
    // They left again before they joined the squad, so nothing was taken yet.
    RenownLeftExtraCash before;
    left.GetArray(index, before);
    kept.extra += before.extra;
    kept.atClear += before.atClear;
    left.SetArray(index, kept);
}

// Only once: the slot counts it from then on.
bool TakeRenownExtraCash(ArrayList left, int account, int &extra, int &atClear)
{
    int index = left == null || account == 0 ? -1 : left.FindValue(account, RenownLeftExtraCash::account);
    if (index == -1)
    {
        return false;
    }
    RenownLeftExtraCash kept;
    left.GetArray(index, kept);
    left.Erase(index);
    extra += kept.extra;
    atClear += kept.atClear;
    return true;
}

void ClearRenownLeftExtraCashWave(ArrayList left)
{
    for (int i = 0; left != null && i < left.Length; i++)
    {
        left.Set(i, left.Get(i, RenownLeftExtraCash::extra), RenownLeftExtraCash::atClear);
    }
}

// The same rule as for the mercs who are here.
void ResetRenownLeftExtraCash(ArrayList left, int wave, bool lost, bool endless)
{
    for (int i = left != null ? left.Length - 1 : -1; i >= 0; i--)
    {
        int extra = RenownExtraCashAfterReset(left.Get(i, RenownLeftExtraCash::extra), left.Get(i, RenownLeftExtraCash::atClear), wave, lost, endless);
        if (extra <= 0)
        {
            left.Erase(i);
            continue;
        }
        left.Set(i, extra, RenownLeftExtraCash::extra);
    }
}

// From OnClientDisconnect, before the slot is emptied.
void KeepRenownExtraCashOfLeaver(int client)
{
    if (g_ExtraCash[client] > 0 && !IsFakeClient(client))
    {
        KeepRenownExtraCash(g_LeftExtraCash, GetSteamAccountID(client, false), g_ExtraCash[client], g_ExtraCashAtClear[client]);
    }
}

// The map starts or ends.
void ForgetRenownLeftExtraCash()
{
    if (g_LeftExtraCash != null)
    {
        g_LeftExtraCash.Clear();
    }
}

// The pure rule: TF2 set the cash of a merc who joins. When it is still what
// they left the squad with, TF2 did not, and nothing is missing.
bool RenownJoinLostExtraCash(int cash, int away, int extra)
{
    return extra > 0 && cash != away;
}

// TF2 sets a joining merc's cash just before it sends this.
public void Event_RenownExtraCashTeam(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    int team = event.GetInt("team");
    int from = event.GetInt("oldteam");
    if (client <= 0 || team == from || event.GetBool("disconnect") || !IsRenownMvmRuntime() || !IsClientInGame(client) || IsFakeClient(client) || !HasEntProp(client, Prop_Send, "m_nCurrency"))
    {
        return;
    }
    int cash = GetEntProp(client, Prop_Send, "m_nCurrency");
    if (from == RenownMercTeam())
    {
        g_ExtraCashAway[client] = cash;
        return;
    }
    if (team != RenownMercTeam())
    {
        return;
    }
    TakeRenownExtraCash(g_LeftExtraCash, GetSteamAccountID(client, false), g_ExtraCash[client], g_ExtraCashAtClear[client]);
    // A round that starts in this frame gives it back itself.
    if (!g_ExtraCashFramePending && RenownJoinLostExtraCash(cash, g_ExtraCashAway[client], g_ExtraCash[client]))
    {
        GiveRenownExtraCashBack(client);
        LogMessage("Renown gave a merc who joined the squad again their extra cash back: %d", g_ExtraCash[client]);
    }
    g_ExtraCashAway[client] = RENOWN_REFUND_MARK;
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
