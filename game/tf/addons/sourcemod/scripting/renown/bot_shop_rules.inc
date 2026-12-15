#if defined _RENOWN_BOT_SHOP_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_BOT_SHOP_RULES_INCLUDED

// Bot shopping (bot_shop.inc): the station's upgrades as TF2 reads them, the
// rules for a bot's canteen and plan, and its bottle. Included from
// bot_shop.inc.

// ------------------------------------------------------------ upgrades file

void ReadRenownBotShopBlock(KeyValues kv, const char[] block, bool player)
{
    if (!kv.JumpToKey(block))
    {
        return;
    }
    if (kv.GotoFirstSubKey())
    {
        do
        {
            if (g_BotShopUpgradeCount >= RENOWN_BOT_SHOP_MAX_UPGRADES)
            {
                break;
            }
            int index = g_BotShopUpgradeCount++;
            kv.GetString("attribute", g_BotShopAttribute[index], RENOWN_BOT_SHOP_ATTRIBUTE, "");
            g_BotShopCost[index] = kv.GetNum("cost", 0);
            g_BotShopPlayerUpgrade[index] = player;
        }
        while (kv.GotoNextKey());
        kv.GoBack();
    }
    kv.GoBack();
}

// TF2 reads ItemUpgrades, then PlayerUpgrades, into one list.
int LoadRenownBotShopUpgrades(const char[] path)
{
    g_BotShopUpgradeCount = 0;
    strcopy(g_BotShopUpgradesFile, sizeof(g_BotShopUpgradesFile), path);
    // TF2's own file is inside its VPK (a map's may be inside the map), which
    // only the game's file system reads: copied to a loose file first.
    char copy[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, copy, sizeof(copy), "data/renown_bot_shop_upgrades.txt");
    File from = OpenFile(path, "r", true, NULL_STRING);
    if (from == null)
    {
        return 0;
    }
    File to = OpenFile(copy, "w");
    if (to == null)
    {
        delete from;
        return 0;
    }
    char line[512];
    while (from.ReadLine(line, sizeof(line)))
    {
        to.WriteString(line, false);
    }
    delete from;
    delete to;
    KeyValues kv = new KeyValues("upgrades");
    if (kv.ImportFromFile(copy))
    {
        ReadRenownBotShopBlock(kv, "ItemUpgrades", false);
        ReadRenownBotShopBlock(kv, "PlayerUpgrades", true);
    }
    delete kv;
    return g_BotShopUpgradeCount;
}

// The upgrades file in use: the map's own when it set one.
bool EnsureRenownBotShopUpgrades()
{
    char path[PLATFORM_MAX_PATH];
    if (FindSendPropInfo("CTFGameRulesProxy", "m_pszCustomUpgradesFile") > 0)
    {
        GameRules_GetPropString("m_pszCustomUpgradesFile", path, sizeof(path));
    }
    if (path[0] == '\0')
    {
        strcopy(path, sizeof(path), "scripts/items/mvm_upgrades.txt");
    }
    if (g_BotShopUpgradeCount == 0 || !StrEqual(path, g_BotShopUpgradesFile, false))
    {
        LoadRenownBotShopUpgrades(path);
    }
    return g_BotShopUpgradeCount > 0;
}

// The nth upgrade (from 0) with this attribute, item or player, or -1.
int FindRenownBotShopUpgrade(const char[] attribute, bool player, int nth)
{
    for (int index = 0; index < g_BotShopUpgradeCount; index++)
    {
        if (g_BotShopPlayerUpgrade[index] == player && StrEqual(g_BotShopAttribute[index], attribute, false) && nth-- == 0)
        {
            return index;
        }
    }
    return -1;
}

int FindRenownBotCanteenUpgrade(int kind)
{
    return kind > BotCanteen_None && kind < BotCanteen_Count ? FindRenownBotShopUpgrade(g_RenownBotCanteenAttributes[kind], false, 0) : -1;
}

int RenownBotCanteenOfUpgrade(int index)
{
    for (int kind = BotCanteen_Crit; kind < BotCanteen_Count; kind++)
    {
        if (index >= 0 && index < g_BotShopUpgradeCount && StrEqual(g_BotShopAttribute[index], g_RenownBotCanteenAttributes[kind], false))
        {
            return kind;
        }
    }
    return BotCanteen_None;
}

// ------------------------------------------------------------ the rules

// The canteen for a class: of the ones that suit it and that the cash pays
// for, the one the fewest teammates carry (held, by canteen), best first.
int ChooseRenownBotCanteen(TFClassType class, const int[] held, const int[] costs, int cash)
{
    int row = view_as<int>(class);
    if (row < 1 || row > 9)
    {
        return BotCanteen_None;
    }
    int best = BotCanteen_None;
    for (int place = 0; place < 3; place++)
    {
        int kind = g_RenownBotClassCanteens[row][place];
        if (kind == BotCanteen_None || costs[kind] <= 0 || costs[kind] > cash)
        {
            continue;
        }
        if (best == BotCanteen_None || held[kind] < held[best])
        {
            best = kind;
        }
    }
    return best;
}

// Charges to buy into an empty bottle: one, and more as the cash grows
// (one per eight canteens' worth), up to the bottle's three.
int RenownBotCanteenCharges(int cash, int cost)
{
    if (cost <= 0 || cash < cost)
    {
        return 0;
    }
    int charges = cash / (cost * 8);
    return charges < 1 ? 1 : (charges > RENOWN_BOT_SHOP_MAX_CHARGES ? RENOWN_BOT_SHOP_MAX_CHARGES : charges);
}

// A credit pack the bot can reach: near it, and not a floor above or below.
bool RenownBotCashInReach(const float bot[3], const float pack[3], float reach)
{
    float dx = pack[0] - bot[0];
    float dy = pack[1] - bot[1];
    float dz = FloatAbs(pack[2] - bot[2]);
    return reach > 0.0 && dz <= RENOWN_BOT_CASH_HEIGHT && dx * dx + dy * dy <= reach * reach;
}

// One plan entry: its slot and attribute. False for a malformed one.
bool ReadRenownBotShopPlanEntry(const char[] entry, int &slot, char[] attribute, int size)
{
    int space = FindCharInString(entry, ' ');
    if (space < 1)
    {
        return false;
    }
    char number[8];
    strcopy(number, space + 1 < sizeof(number) ? space + 1 : sizeof(number), entry);
    slot = StringToInt(number);
    strcopy(attribute, size, entry[space + 1]);
    return attribute[0] != '\0';
}

int SplitRenownBotShopPlan(TFClassType class, char entries[RENOWN_BOT_SHOP_PLAN_SIZE][RENOWN_BOT_SHOP_ATTRIBUTE + 8])
{
    int row = view_as<int>(class);
    if (row < 1 || row > 9)
    {
        return 0;
    }
    return ExplodeString(g_RenownBotShopPlans[row], ";", entries, RENOWN_BOT_SHOP_PLAN_SIZE, RENOWN_BOT_SHOP_ATTRIBUTE + 8);
}

// ------------------------------------------------------------ the bot's bottle

int FindRenownBotBottle(int client)
{
    int bottle = -1;
    while ((bottle = FindEntityByClassname(bottle, "tf_powerup_bottle")) != -1)
    {
        if (GetEntPropEnt(bottle, Prop_Send, "m_hOwnerEntity") == client)
        {
            return bottle;
        }
    }
    return -1;
}

// A bot's canteen, worn. TF2 gives mercs the stock canteen in MvM from their
// loadout, but a bot has none in its loadout: it gets no bottle, and TF2
// takes one given to it away again when it refits the bot (a respawn).
// Without a bottle Defender Bots cannot buy a canteen, so the bot is given
// one, and the charges it had are put back. The bottle, or -1.
int KeepRenownBotBottle(int client)
{
    ResetRenownBotShopClient(client);
    int bottle = FindRenownBotBottle(client);
    if (bottle != -1)
    {
        g_BotShopKept[client] = RenownBotBottleCharges(bottle);
        return bottle;
    }
    if (!CanRenownSellBotCanteens())
    {
        return -1;
    }
    bottle = GiveRenownBotBottle(client);
    int kind = g_BotShopCanteen[client];
    if (bottle == -1 || g_BotShopKept[client] <= 0 || kind == BotCanteen_None)
    {
        return bottle;
    }
    if (!FillRenownBotBottle(bottle, kind, g_BotShopKept[client]))
    {
        g_BotShopKept[client] = 0;
    }
    return bottle;
}

// Renown fills a bot's bottle through TF2Attributes (which Defender Bots
// needs too). Without it, bots get no canteen from Renown and no cash is
// held back for one.
bool CanRenownSellBotCanteens()
{
#if defined _tf2attributes_included
    return LibraryExists("tf2attributes");
#else
    return false;
#endif
}

// Makes the bottle hold charges of a kind, as a purchase at the station
// does. False without TF2Attributes.
bool FillRenownBotBottle(int bottle, int kind, int charges)
{
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        for (int other = BotCanteen_Crit; other < BotCanteen_Count; other++)
        {
            if (other != kind)
            {
                TF2Attrib_RemoveByName(bottle, g_RenownBotCanteenAttributes[other]);
            }
        }
        TF2Attrib_SetByName(bottle, g_RenownBotCanteenAttributes[kind], 1.0);
        SetEntProp(bottle, Prop_Send, "m_usNumCharges", charges);
        return true;
    }
#endif
    return false;
}

// Sells a bot charges of a canteen at the station's price: no more than it
// can pay for or than the bottle holds, and only more of what it holds, as
// TF2 does. The charges sold.
int SellRenownBotCanteen(int client, int kind, int charges)
{
    int index = FindRenownBotCanteenUpgrade(kind);
    int bottle = KeepRenownBotBottle(client);
    if (index == -1 || g_BotShopCost[index] <= 0 || bottle == -1 || charges <= 0)
    {
        return 0;
    }
    int have = RenownBotBottleCharges(bottle);
    if (have > 0 && ReadRenownBotBottle(client, bottle) != kind)
    {
        return 0;
    }
    int cash = GetEntProp(client, Prop_Send, "m_nCurrency");
    int sold = charges;
    sold = sold < RENOWN_BOT_SHOP_MAX_CHARGES - have ? sold : RENOWN_BOT_SHOP_MAX_CHARGES - have;
    sold = sold < cash / g_BotShopCost[index] ? sold : cash / g_BotShopCost[index];
    if (sold <= 0 || !FillRenownBotBottle(bottle, kind, have + sold))
    {
        return 0;
    }
    SetEntProp(client, Prop_Send, "m_nCurrency", cash - sold * g_BotShopCost[index]);
    g_BotShopCanteen[client] = kind;
    g_BotShopKept[client] = have + sold;
    return sold;
}

// TF2's stock Power Up Canteen, worn the way MvM gives it to mercs. The
// bottle, or -1.
int GiveRenownBotBottle(int client)
{
    int bottle = CreateEntityByName("tf_powerup_bottle");
    if (bottle == -1)
    {
        return -1;
    }
    SetEntProp(bottle, Prop_Send, "m_iItemDefinitionIndex", RENOWN_BOT_SHOP_BOTTLE_DEFINDEX);
    SetEntProp(bottle, Prop_Send, "m_bInitialized", 1);
    SetEntProp(bottle, Prop_Send, "m_iEntityLevel", 1);
    // SetEntProp does not take on m_iEntityQuality.
    SetEntData(bottle, FindSendPropInfo("CTFWearable", "m_iEntityQuality"), 6);
    DispatchSpawn(bottle);
    if (!EquipRenownWearable(client, bottle))
    {
        RemoveEntity(bottle);
        return -1;
    }
    return bottle;
}

int RenownBotBottleCharges(int bottle)
{
    return bottle != -1 ? GetEntProp(bottle, Prop_Send, "m_usNumCharges") : 0;
}

// What the bottle holds: read from it with TF2Attributes, else the canteen
// Renown last bought it.
int ReadRenownBotBottle(int client, int bottle)
{
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        for (int kind = BotCanteen_Crit; kind < BotCanteen_Count; kind++)
        {
            if (TF2Attrib_HookValueInt(0, g_RenownBotCanteenHooks[kind], bottle) != 0)
            {
                return kind;
            }
        }
    }
#endif
    return g_BotShopUserId[client] == GetClientUserId(client) ? g_BotShopCanteen[client] : BotCanteen_None;
}
