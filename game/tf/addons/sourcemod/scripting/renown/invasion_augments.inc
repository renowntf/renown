#if defined _RENOWN_INVASION_AUGMENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_AUGMENTS_INCLUDED

// Invasion augmentations, in the spirit of Creators.TF's Digital Directive:
// robot upgrades sold for credits (never real money) at the BLU upgrade
// station, as a Renown menu next to MvM's own. Bought once, they last the
// run. One price table, here.
//
//   Homing Rockets  Soldier  rockets turn toward the nearest defender
//   Air Tanks       Pyro     every flamethrower's flames reflect
//                            (stock attribute flame_reflect_on_collision)
//   Silent Scope    Sniper   no laser: the sniper dot is never made
//   Bomb Armor      any      the carrier takes 25% less damage (stock
//                            attribute "dmg taken increased" 0.75 while
//                            carrying)
//   Rapid Deploy    any      the deploy takes half the time
//                            (invasion_bomb.inc)
//
// TF2 has no stock attribute for homing rockets, a hidden sniper laser or
// the deploy time, so those three are Renown's own code; the other two are
// TF2 attributes.

enum RenownAugment
{
    Augment_HomingRockets,
    Augment_AirTanks,
    Augment_SilentScope,
    Augment_BombArmor,
    Augment_RapidDeploy,
    Augment_Count,
};

char g_RenownAugmentIds[Augment_Count][] = { "homing_rockets", "air_tanks", "silent_scope", "bomb_armor", "rapid_deploy" };
char g_RenownAugmentLabels[Augment_Count][] = { "Homing Rockets", "Air Tanks", "Silent Scope", "Bomb Armor", "Rapid Deploy" };
char g_RenownAugmentDescriptions[Augment_Count][] =
{
    "Your rockets turn toward the nearest defender",
    "Every flamethrower's flames reflect projectiles",
    "No laser: the defenders never see your aim",
    "Take 25% less damage while carrying the bomb",
    "Deploy the bomb in half the time",
};
TFClassType g_RenownAugmentClass[Augment_Count] = { TFClass_Soldier, TFClass_Pyro, TFClass_Sniper, TFClass_Unknown, TFClass_Unknown };
int g_RenownAugmentPrices[Augment_Count] = { 500, 400, 300, 350, 600 };

#define RENOWN_BOMB_ARMOR_DAMAGE 0.75

int g_RenownAugmentBits[MAXPLAYERS + 1];

void InitRenownInvasionAugments()
{
    RegConsoleCmd("sm_augments", Command_RenownAugments, "Invasion: buy robot augmentations at the BLU upgrade station");
    RegConsoleCmd("sm_aug", Command_RenownAugments, "Invasion: buy robot augmentations at the BLU upgrade station");
}

bool HasRenownAugment(int client, RenownAugment augment)
{
    return (g_RenownAugmentBits[client] & (1 << view_as<int>(augment))) != 0;
}

void ResetRenownAugmentClient(int client)
{
    g_RenownAugmentBits[client] = 0;
}

void ResetRenownAugmentsAll()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        ResetRenownAugmentClient(client);
    }
}

// MvM's own rule for the station: only inside its zone.
bool IsRenownInUpgradeZone(int client)
{
    return GetEntProp(client, Prop_Send, "m_bInUpgradeZone") != 0;
}

public Action Command_RenownAugments(int client, int args)
{
    if (client > 0 && IsRenownInvasionBluPlayer(client))
    {
        ShowRenownAugmentMenu(client);
    }
    return Plugin_Handled;
}

void ShowRenownAugmentMenu(int client)
{
    Menu menu = new Menu(MenuHandler_RenownAugments);
    menu.SetTitle("Augmentations\nYou have $%d\n ", GetRenownInvasionCredits(client));
    for (int index = 0; index < view_as<int>(Augment_Count); index++)
    {
        RenownAugment augment = view_as<RenownAugment>(index);
        char line[160], info[4];
        char state[24];
        if (HasRenownAugment(client, augment))
        {
            strcopy(state, sizeof(state), "owned");
        }
        else
        {
            FormatEx(state, sizeof(state), "$%d", g_RenownAugmentPrices[augment]);
        }
        FormatEx(line, sizeof(line), "%s (%s)\n  %s", g_RenownAugmentLabels[augment], state, g_RenownAugmentDescriptions[augment]);
        IntToString(index, info, sizeof(info));
        menu.AddItem(info, line, CanBuyRenownAugment(client, augment) ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
    }
    menu.Display(client, 30);
}

bool CanBuyRenownAugment(int client, RenownAugment augment)
{
    if (HasRenownAugment(client, augment) || GetRenownInvasionCredits(client) < g_RenownAugmentPrices[augment])
    {
        return false;
    }
    return g_RenownAugmentClass[augment] == TFClass_Unknown || TF2_GetPlayerClass(client) == g_RenownAugmentClass[augment];
}

public int MenuHandler_RenownAugments(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
    }
    else if (action == MenuAction_Select)
    {
        char info[4];
        menu.GetItem(item, info, sizeof(info));
        BuyRenownAugment(client, view_as<RenownAugment>(StringToInt(info)));
    }
    return 0;
}

// False when the robot is not at the station, cannot use it, or cannot pay.
bool BuyRenownAugment(int client, RenownAugment augment)
{
    if (!IsRenownInvasionBluPlayer(client) || !IsRenownInUpgradeZone(client) || !CanBuyRenownAugment(client, augment))
    {
        RenownChat(client, "{error}Buy augmentations inside the BLU upgrade station, with enough credits.");
        return false;
    }
    if (!SpendRenownInvasionCredits(client, g_RenownAugmentPrices[augment]))
    {
        return false;
    }
    g_RenownAugmentBits[client] |= 1 << view_as<int>(augment);
    ApplyRenownAugments(client);
    EmitGameSoundToClient(client, "MVM.PlayerUpgraded");
    RenownChat(client, "Augmentation {value}%s{reset} installed.", g_RenownAugmentLabels[augment]);
    RenownTrace("invasion_augment", "client=%d augment=%s credits=%d", client, g_RenownAugmentIds[augment], GetRenownInvasionCredits(client));
    return true;
}

// The attributes of what this robot owns, after every spawn and purchase.
void ApplyRenownAugments(int client)
{
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes") || !IsPlayerAlive(client))
    {
        return;
    }
    if (HasRenownAugment(client, Augment_AirTanks))
    {
        int flamethrower = GetPlayerWeaponSlot(client, TFWeaponSlot_Primary);
        if (flamethrower > MaxClients && HasEntProp(flamethrower, Prop_Send, "m_iActiveFlames"))
        {
            TF2Attrib_SetByName(flamethrower, "flame_reflect_on_collision", 1.0);
        }
    }
    if (HasRenownAugment(client, Augment_BombArmor) && GetEntPropEnt(client, Prop_Send, "m_hItem") > MaxClients)
    {
        TF2Attrib_SetByName(client, "dmg taken increased", RENOWN_BOMB_ARMOR_DAMAGE);
    }
#endif
}

void OnRenownInvasionBombPickup(int client)
{
    if (HasRenownAugment(client, Augment_BombArmor))
    {
        ApplyRenownAugments(client);
        RenownTrace("invasion_bomb_armor", "client=%d on=1", client);
    }
}

void OnRenownInvasionBombLost(int client)
{
#if defined _tf2attributes_included
    if (HasRenownAugment(client, Augment_BombArmor) && LibraryExists("tf2attributes"))
    {
        TF2Attrib_RemoveByName(client, "dmg taken increased");
        RenownTrace("invasion_bomb_armor", "client=%d on=0", client);
    }
#endif
}

public Action Timer_RenownInvasionApplyAugments(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0 && IsRenownInvasionBluPlayer(client))
    {
        ApplyRenownAugments(client);
    }
    return Plugin_Stop;
}
