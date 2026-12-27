#if defined _RENOWN_PLAYLIST_RANDOMIZER_UPGRADES_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_RANDOMIZER_UPGRADES_INCLUDED

// Randomizer (#195): upgrades belong to weapons a merc no longer holds after
// the next roll, so every set of rolled weapons comes with a full refund at the
// Upgrade Station's own terms. Canteens stay: they are in no weapon slot.
// Included from playlist_randomizer.inc.

// TF2's own refund of every upgrade, on the merc's entity (under 128 characters).
#define RENOWN_RANDOMIZER_RESPEC "self.GrantOrRemoveAllUpgrades(true,true)"
// TF2's cap on a merc's credits.
#define RENOWN_MAX_CREDITS 30000
// The canteen's loadout slot in an upgrade command.
#define RENOWN_CANTEEN_SLOT 9

// The credits in a merc's upgrades: now, and at the last cleared wave, which
// TF2 goes back to when a wave is lost.
int g_RandomizerSpent[MAXPLAYERS + 1];
int g_RandomizerSpentAtClear[MAXPLAYERS + 1];

void ForgetRenownRandomizerSpend(int client)
{
    g_RandomizerSpent[client] = 0;
    g_RandomizerSpentAtClear[client] = 0;
}

// The credits after a refund: what TF2 says, and never less than what the merc
// had plus what the upgrades cost him.
int RenownRandomizerRefund(int cashBefore, int spent, int cashAfter)
{
    int least = cashBefore + (spent > 0 ? spent : 0);
    int cash = cashAfter > least ? cashAfter : least;
    return cash > RENOWN_MAX_CREDITS && cashAfter <= RENOWN_MAX_CREDITS ? RENOWN_MAX_CREDITS : cash;
}

// Every upgrade back to credits. The credits it gave back.
int RefundRenownRandomizerUpgrades(int client)
{
    int before = GetEntProp(client, Prop_Send, "m_nCurrency");
    SetVariantString(RENOWN_RANDOMIZER_RESPEC);
    AcceptEntityInput(client, "RunScriptCode");
    int cash = RenownRandomizerRefund(before, g_RandomizerSpent[client], GetEntProp(client, Prop_Send, "m_nCurrency"));
    SetEntProp(client, Prop_Send, "m_nCurrency", cash);
    // TF2 forgets them for the last cleared wave too.
    ForgetRenownRandomizerSpend(client);
    return cash - before;
}

// After an MVM_Upgrade command (mvm_stats.inc): positive for a purchase,
// negative for an upgrade sold back.
void NoteRenownRandomizerSpend(int client, KeyValues kv, int spent)
{
    if (!RenownModifierActive(Modifier_Randomizer) || spent == 0 || IsRenownCanteenPurchase(kv))
    {
        return;
    }
    g_RandomizerSpent[client] += spent;
    if (g_RandomizerSpent[client] < 0)
    {
        g_RandomizerSpent[client] = 0;
    }
}

// Whether the command buys for the canteen. TF2 never refunds those.
bool IsRenownCanteenPurchase(KeyValues kv)
{
    bool canteen = false;
    if (kv.GotoFirstSubKey())
    {
        do
        {
            canteen = canteen || kv.GetNum("itemslot", -1) == RENOWN_CANTEEN_SLOT;
        }
        while (kv.GotoNextKey());
        kv.GoBack();
    }
    return canteen;
}

// The station's own Refund button (mvm_stats.inc).
void NoteRenownRandomizerRespec(int client, KeyValues kv)
{
    char command[32];
    kv.GetSectionName(command, sizeof(command));
    if (StrEqual(command, "MVM_Respec", false))
    {
        g_RandomizerSpent[client] = 0;
    }
}

void OnRenownRandomizerWaveCleared()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_RandomizerSpentAtClear[client] = g_RandomizerSpent[client];
    }
}

void OnRenownRandomizerWaveLost()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_RandomizerSpent[client] = g_RandomizerSpentAtClear[client];
    }
}

// The whole mission starts again, without upgrades.
void OnRenownRandomizerMissionReset()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        ForgetRenownRandomizerSpend(client);
    }
}
