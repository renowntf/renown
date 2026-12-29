#if defined _RENOWN_BOT_SHOP_INCLUDED
    #endinput
#endif
#define _RENOWN_BOT_SHOP_INCLUDED

// Bot shopping: the Defender Bots on the mercs' side (RED) pick up credits
// near them, spend their cash on upgrades that suit their class and carry a
// canteen that suits it too. Included from mvm_stats.inc.
//
// Defender Bots (third_party/defenderbots) shops by itself: at the upgrade
// station it sends MVM_Upgrade one upgrade at a time, picked at random, and
// buys a canteen last with what is left. So little was left that only Recall
// (10 credits) was ever affordable, and a bottle with a charge in it only
// ever gets more of the same. Renown steers that shopping through the same
// commands, without changing the bot plugin:
//   - MvM_UpgradesBegin (it is at the station): the price of its canteen is
//     held back from its cash, so the upgrades cannot spend it.
//   - MVM_Upgrade for an upgrade: becomes the next one on its class's list
//     (RENOWN_BOT_SHOP_PLANS) that it can afford, in turn, so the cash is
//     spread. One TF2 turns down (another weapon's, or at its cap) is skipped
//     for the rest of the visit. With nothing on the list affordable, its own
//     pick goes ahead.
//   - tournament_player_readystate (done upgrading; the canteen is next):
//     the held cash buys its class's canteen, as many charges as it pays
//     for. Renown sells it: TF2 sells canteens only for the one in a merc's
//     loadout, and a bot has none (see KeepRenownBotBottle). Defender Bots
//     reads the bottle when it is done, so it knows what it carries and
//     uses it.
//   - MVM_Upgrade for a canteen (Defender Bots topping up): Renown sells
//     that, more of the same kind only, as TF2 does.
//   - MvM_UpgradesDone: anything still held is given back.
// The canteen part needs TF2Attributes (to set what the bottle holds);
// without it only the upgrades are steered and nothing is held back.
// Credits: a credit pack within renown_bot_cash_reach units of one of these
// bots, in its sight, is moved onto it and picked up (MvM gives every merc
// the credits, as when a merc picks it up).
// The prices and the order of the station's upgrades come from the upgrades
// file TF2 uses (scripts/items/mvm_upgrades.txt, or the map's own).

#define RENOWN_BOT_SHOP_MAX_UPGRADES 96
#define RENOWN_BOT_SHOP_ATTRIBUTE 64
#define RENOWN_BOT_SHOP_PLAN_SIZE 12
#define RENOWN_BOT_SHOP_ACTION_SLOT 9
#define RENOWN_BOT_SHOP_MAX_CHARGES 3
// The Power Up Canteen.
#define RENOWN_BOT_SHOP_BOTTLE_DEFINDEX 489
#define RENOWN_BOT_CASH_HEIGHT 96.0

// Canteens, by what they do (plain ints: they index the arrays below).
enum
{
    BotCanteen_None = 0,
    BotCanteen_Crit,
    BotCanteen_Uber,
    BotCanteen_Ammo,
    BotCanteen_Build,
    BotCanteen_Recall,
    BotCanteen_Count
}

// The station's attribute for each canteen, and the bottle's attribute class.
char g_RenownBotCanteenAttributes[BotCanteen_Count][] = { "", "critboost", "ubercharge", "refill_ammo", "building instant upgrade", "recall" };
char g_RenownBotCanteenHooks[BotCanteen_Count][] = { "", "critboost", "ubercharge", "refill_ammo", "building_instant_upgrade", "recall" };

// Each class's canteens, best first (by TFClassType: Scout, Sniper, Soldier,
// Demoman, Medic, Heavy, Pyro, Spy, Engineer).
int g_RenownBotClassCanteens[10][3] = {
    { BotCanteen_None, BotCanteen_None, BotCanteen_None },
    { BotCanteen_Uber, BotCanteen_Crit, BotCanteen_None },
    { BotCanteen_Crit, BotCanteen_Ammo, BotCanteen_None },
    { BotCanteen_Crit, BotCanteen_Uber, BotCanteen_None },
    { BotCanteen_Crit, BotCanteen_Uber, BotCanteen_None },
    { BotCanteen_Uber, BotCanteen_None, BotCanteen_None },
    { BotCanteen_Crit, BotCanteen_Uber, BotCanteen_Ammo },
    { BotCanteen_Crit, BotCanteen_Uber, BotCanteen_None },
    { BotCanteen_Uber, BotCanteen_None, BotCanteen_None },
    { BotCanteen_Build, BotCanteen_Ammo, BotCanteen_None }
};

// Each class's upgrades, best first: "<slot> <attribute>" apart by ";". The
// slot as the station numbers it: -1 the player, 0 primary, 1 secondary,
// 2 melee, 4 buildings (sapper), 5 PDA.
char g_RenownBotShopPlans[10][] = {
    "",
    "0 damage bonus;0 faster reload rate;0 clip size bonus upgrade;1 effect bar recharge rate increased;-1 health regen;-1 dmg taken from bullets reduced;0 fire rate bonus;-1 move speed bonus",
    "0 SRifle Charge rate increased;0 explosive sniper shot;0 damage bonus;-1 health regen;0 faster reload rate;1 effect bar recharge rate increased;-1 dmg taken from bullets reduced",
    "0 damage bonus;0 clip size upgrade atomic;0 rocket specialist;0 fire rate bonus;-1 health regen;0 faster reload rate;-1 dmg taken from bullets reduced;-1 dmg taken from blast reduced",
    "0 damage bonus;0 clip size upgrade atomic;0 fire rate bonus;1 damage bonus;0 faster reload rate;-1 health regen;-1 dmg taken from bullets reduced;-1 dmg taken from blast reduced",
    "1 ubercharge rate bonus;1 healing mastery;1 overheal expert;1 uber duration bonus;-1 health regen;-1 dmg taken from bullets reduced;1 canteen specialist",
    "0 damage bonus;0 attack projectiles;0 projectile penetration heavy;-1 health regen;0 maxammo primary increased;-1 dmg taken from bullets reduced;0 generate rage on damage;-1 dmg taken from crit reduced",
    "0 damage bonus;0 weapon burn dmg increased;0 maxammo primary increased;-1 health regen;0 airblast pushback scale;-1 dmg taken from bullets reduced;0 explode_on_ignite",
    "2 armor piercing;2 melee attack rate bonus;4 robo sapper;-1 health regen;-1 move speed bonus;-1 dmg taken from bullets reduced",
    "5 engy sentry fire rate increased;4 engy sentry fire rate increased;5 engy building health bonus;4 engy building health bonus;-1 metal regen;5 maxammo metal increased;-1 health regen;-1 dmg taken from bullets reduced"
};

ConVar g_CvarBotShop;
ConVar g_CvarBotCashReach;

// The station's upgrades, in TF2's order (its index in MVM_Upgrade).
char g_BotShopAttribute[RENOWN_BOT_SHOP_MAX_UPGRADES][RENOWN_BOT_SHOP_ATTRIBUTE];
int g_BotShopCost[RENOWN_BOT_SHOP_MAX_UPGRADES];
bool g_BotShopPlayerUpgrade[RENOWN_BOT_SHOP_MAX_UPGRADES];
int g_BotShopUpgradeCount;
char g_BotShopUpgradesFile[PLATFORM_MAX_PATH];

// Per bot, for one visit to the station.
int g_BotShopUserId[MAXPLAYERS + 1];
int g_BotShopHeld[MAXPLAYERS + 1];
int g_BotShopWant[MAXPLAYERS + 1];
int g_BotShopWantCharges[MAXPLAYERS + 1];
// The plan entry tried by the MVM_Upgrade now running, and the cash before.
int g_BotShopTry[MAXPLAYERS + 1] = { -1, ... };
int g_BotShopTryCash[MAXPLAYERS + 1];
int g_BotShopTryUpgrade[MAXPLAYERS + 1];
// Per plan entry, the upgrades (by their place among that attribute's) TF2
// turned down this visit, as bits.
int g_BotShopRefused[MAXPLAYERS + 1][RENOWN_BOT_SHOP_PLAN_SIZE];
// Kept across visits: the plan entry to start from, the canteen bought, and
// the last upgrade bought (the live check reads it).
int g_BotShopNext[MAXPLAYERS + 1];
int g_BotShopCanteen[MAXPLAYERS + 1];
int g_BotShopLastBought[MAXPLAYERS + 1] = { -1, ... };
// The charges in its canteen when last seen, put back when TF2 takes the
// bottle away (bots have no canteen in their loadout, see KeepRenownBotBottle).
int g_BotShopKept[MAXPLAYERS + 1];

void InitRenownBotShop()
{
    g_CvarBotShop = CreateConVar("renown_bot_shop", "1", "Steer Defender Bots' shopping: upgrades that suit their class and a canteen that does too (0 = off)", _, true, 0.0, true, 1.0);
    g_CvarBotCashReach = CreateConVar("renown_bot_cash_reach", "200", "Units within which a Defender Bot on the mercs' side picks up credits it can see (0 = off)", _, true, 0.0, true, 600.0);
    AddCommandListener(Listener_RenownBotShopReady, "tournament_player_readystate");
    CreateTimer(0.25, Timer_RenownBotCash, 0, TIMER_REPEAT);
}

// A Defender Bot on the mercs' side: not a merc, SourceTV, or one of Renown's own bots.
bool IsRenownShopBot(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || !IsFakeClient(client) || IsClientSourceTV(client) || IsClientReplay(client) || g_DefenderBot[client])
    {
        return false;
    }
    if (GetClientTeam(client) != RenownMercTeam())
    {
        return false;
    }
#if defined RENOWN_TESTS
    if (IsRenownTestMerc(client))
    {
        return IsRenownBotShopTestShopper(client);
    }
#endif
    return true;
}

// ------------------------------------------------------------ steering

void ResetRenownBotShopClient(int client)
{
    int userId = GetClientUserId(client);
    if (g_BotShopUserId[client] != userId)
    {
        g_BotShopUserId[client] = userId;
        g_BotShopHeld[client] = 0;
        g_BotShopNext[client] = 0;
        g_BotShopCanteen[client] = BotCanteen_None;
        g_BotShopLastBought[client] = -1;
        g_BotShopKept[client] = 0;
    }
}

void ReturnRenownBotShopHeld(int client)
{
    if (g_BotShopHeld[client] > 0 && g_BotShopUserId[client] == GetClientUserId(client))
    {
        SetEntProp(client, Prop_Send, "m_nCurrency", GetEntProp(client, Prop_Send, "m_nCurrency") + g_BotShopHeld[client]);
    }
    g_BotShopHeld[client] = 0;
}

// At the station: hold back the canteen's price.
void BeginRenownBotShop(int client)
{
    ResetRenownBotShopClient(client);
    ReturnRenownBotShopHeld(client);
    g_BotShopTry[client] = -1;
    g_BotShopWant[client] = BotCanteen_None;
    g_BotShopWantCharges[client] = 0;
    for (int entry = 0; entry < RENOWN_BOT_SHOP_PLAN_SIZE; entry++)
    {
        g_BotShopRefused[client][entry] = 0;
    }
    int bottle = KeepRenownBotBottle(client);
    // Without TF2Attributes the bot gets no canteen, so it keeps its cash.
    if (!EnsureRenownBotShopUpgrades() || bottle == -1 || !CanRenownSellBotCanteens())
    {
        return;
    }
    int costs[BotCanteen_Count];
    for (int kind = BotCanteen_Crit; kind < BotCanteen_Count; kind++)
    {
        int index = FindRenownBotCanteenUpgrade(kind);
        costs[kind] = index != -1 ? g_BotShopCost[index] : 0;
    }
    int cash = GetEntProp(client, Prop_Send, "m_nCurrency");
    int charges = RenownBotBottleCharges(bottle);
    int kind;
    int buy;
    if (charges > 0)
    {
        // More of what it holds (Defender Bots only uses the kind it read
        // after its last purchase, so this also keeps that right).
        kind = ReadRenownBotBottle(client, bottle);
        buy = RENOWN_BOT_SHOP_MAX_CHARGES - charges;
    }
    else
    {
        int held[BotCanteen_Count];
        for (int other = 1; other <= MaxClients; other++)
        {
            if (other != client && IsRenownShopBot(other) && g_BotShopUserId[other] == GetClientUserId(other) && RenownBotBottleCharges(FindRenownBotBottle(other)) > 0)
            {
                held[g_BotShopCanteen[other]]++;
            }
        }
        kind = ChooseRenownBotCanteen(TF2_GetPlayerClass(client), held, costs, cash);
        buy = RenownBotCanteenCharges(cash, costs[kind]);
    }
    if (kind == BotCanteen_None || costs[kind] <= 0)
    {
        return;
    }
    int hold = costs[kind] * (buy > 1 ? buy : 1);
    if (hold > cash)
    {
        hold = cash - cash % costs[kind];
    }
    if (hold <= 0)
    {
        return;
    }
    SetEntProp(client, Prop_Send, "m_nCurrency", cash - hold);
    g_BotShopHeld[client] = hold;
    g_BotShopWant[client] = kind;
    g_BotShopWantCharges[client] = buy > 0 ? buy : 0;
}

// The next affordable upgrade on the bot's plan, from where it left off.
// Gives the station's slot and upgrade, and the plan entry; -1 for none.
int PickRenownBotShopUpgrade(int client, int cash, int &slot, int &upgrade)
{
    char entries[RENOWN_BOT_SHOP_PLAN_SIZE][RENOWN_BOT_SHOP_ATTRIBUTE + 8];
    int count = SplitRenownBotShopPlan(TF2_GetPlayerClass(client), entries);
    for (int step = 0; step < count; step++)
    {
        int entry = (g_BotShopNext[client] + step) % count;
        char attribute[RENOWN_BOT_SHOP_ATTRIBUTE];
        if (!ReadRenownBotShopPlanEntry(entries[entry], slot, attribute, sizeof(attribute)))
        {
            continue;
        }
        if (slot >= 0 && slot <= 2 && GetPlayerWeaponSlot(client, slot) == -1)
        {
            continue;
        }
        for (int nth = 0; nth < 4; nth++)
        {
            upgrade = FindRenownBotShopUpgrade(attribute, slot == -1, nth);
            if (upgrade == -1)
            {
                break;
            }
            if ((g_BotShopRefused[client][entry] & (1 << nth)) == 0 && g_BotShopCost[upgrade] <= cash)
            {
                g_BotShopTryUpgrade[client] = nth;
                return entry;
            }
        }
    }
    return -1;
}

// Before TF2 runs a bot's KeyValues command (OnClientCommandKeyValues).
void SteerRenownBotShop(int client, KeyValues kv)
{
    g_BotShopTry[client] = -1;
    if (!IsRenownShopBot(client) || g_CvarBotShop == null || !g_CvarBotShop.BoolValue)
    {
        return;
    }
    char command[32];
    kv.GetSectionName(command, sizeof(command));
    if (StrEqual(command, "MvM_UpgradesBegin", false))
    {
        BeginRenownBotShop(client);
        return;
    }
    if (StrEqual(command, "MvM_UpgradesDone", false))
    {
        ReturnRenownBotShopHeld(client);
        g_BotShopWant[client] = BotCanteen_None;
        return;
    }
    if (!StrEqual(command, "MVM_Upgrade", false) || !EnsureRenownBotShopUpgrades() || !kv.GotoFirstSubKey())
    {
        return;
    }
    // Defender Bots buys one thing per command.
    int slot = kv.GetNum("itemslot", -1);
    int upgrade = kv.GetNum("upgrade", -1);
    int count = kv.GetNum("count", 0);
    if (slot == RENOWN_BOT_SHOP_ACTION_SLOT && RenownBotCanteenOfUpgrade(upgrade) != BotCanteen_None && CanRenownSellBotCanteens())
    {
        SteerRenownBotCanteen(client, kv);
    }
    else if (count > 0)
    {
        int cash = GetEntProp(client, Prop_Send, "m_nCurrency");
        int entry = PickRenownBotShopUpgrade(client, cash, slot, upgrade);
        if (entry != -1)
        {
            kv.SetNum("itemslot", slot);
            kv.SetNum("upgrade", upgrade);
            kv.SetNum("count", 1);
            g_BotShopTry[client] = entry;
            g_BotShopTryCash[client] = cash;
            g_BotShopLastBought[client] = upgrade;
        }
    }
    kv.GoBack();
}

// TF2 would turn it down (no canteen in the bot's loadout), so Renown sells
// it and TF2 is left nothing to buy.
void SteerRenownBotCanteen(int client, KeyValues kv)
{
    BuyRenownBotCanteen(client);
    SellRenownBotCanteen(client, RenownBotCanteenOfUpgrade(kv.GetNum("upgrade", -1)), kv.GetNum("count", 0));
    kv.SetNum("count", 0);
}

// The canteen held back for, with the held cash.
void BuyRenownBotCanteen(int client)
{
    ReturnRenownBotShopHeld(client);
    if (g_BotShopWant[client] != BotCanteen_None)
    {
        SellRenownBotCanteen(client, g_BotShopWant[client], g_BotShopWantCharges[client]);
        g_BotShopWant[client] = BotCanteen_None;
    }
}

// After TF2 ran it (OnClientCommandKeyValues_Post): an upgrade the cash did
// not drop for was turned down, so the visit skips it from now on.
void NoteRenownBotShopResult(int client)
{
    int entry = g_BotShopTry[client];
    g_BotShopTry[client] = -1;
    if (entry < 0 || !IsClientInGame(client))
    {
        return;
    }
    if (GetEntProp(client, Prop_Send, "m_nCurrency") < g_BotShopTryCash[client])
    {
        g_BotShopNext[client] = entry + 1;
        return;
    }
    g_BotShopRefused[client][entry] |= 1 << g_BotShopTryUpgrade[client];
    g_BotShopLastBought[client] = -1;
}

// Done upgrading: the held cash buys the canteen.
public Action Listener_RenownBotShopReady(int client, const char[] command, int argc)
{
    if (IsRenownShopBot(client) && g_CvarBotShop.BoolValue)
    {
        ResetRenownBotShopClient(client);
        BuyRenownBotCanteen(client);
        // Defender Bots looks for the bottle straight after.
        KeepRenownBotBottle(client);
    }
    return Plugin_Continue;
}

// ------------------------------------------------------------ credits

public Action Timer_RenownBotCash(Handle timer, any value)
{
    if (!IsMvMMap())
    {
        return Plugin_Continue;
    }
    for (int client = 1; client <= MaxClients && g_CvarBotShop.BoolValue; client++)
    {
        if (IsRenownShopBot(client) && IsPlayerAlive(client))
        {
            KeepRenownBotBottle(client);
        }
    }
    float reach = g_CvarBotCashReach.FloatValue;
    if (reach <= 0.0)
    {
        return Plugin_Continue;
    }
    int pack = -1;
    while ((pack = FindEntityByClassname(pack, "item_currencypack_*")) != -1)
    {
        float at[3];
        GetEntPropVector(pack, Prop_Data, "m_vecAbsOrigin", at);
        int bot = FindRenownCashBot(at, reach);
        if (bot > 0)
        {
            float to[3];
            GetClientAbsOrigin(bot, to);
            to[2] += 16.0;
            float still[3];
            TeleportEntity(pack, to, NULL_VECTOR, still);
        }
    }
    return Plugin_Continue;
}

// A trace for a bot's view: players (the bot's own box among them) do not
// block it.
public bool TraceRenownBotShopSight(int entity, int contentsMask, any data)
{
    return entity == 0 || entity > MaxClients;
}

// The nearest living bot that has the pack in reach and in sight, or 0.
int FindRenownCashBot(const float pack[3], float reach)
{
    int best;
    float bestDistance;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownShopBot(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        float origin[3];
        GetClientAbsOrigin(client, origin);
        if (!RenownBotCashInReach(origin, pack, reach))
        {
            continue;
        }
        float eye[3], target[3];
        GetClientEyePosition(client, eye);
        target = pack;
        target[2] += 8.0;
        TR_TraceRayFilter(eye, target, MASK_SOLID_BRUSHONLY, RayType_EndPoint, TraceRenownBotShopSight);
        if (TR_DidHit())
        {
            continue;
        }
        float distance = GetVectorDistance(origin, pack);
        if (best == 0 || distance < bestDistance)
        {
            best = client;
            bestDistance = distance;
        }
    }
    return best;
}

#include "renown/bot_shop_rules.inc"
