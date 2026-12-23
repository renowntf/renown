#if defined _RENOWN_SMISSMAS_FESTIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_SMISSMAS_FESTIVE_INCLUDED

// Smissmas Festive weapons for the robots (smissmas.inc): which stock
// weapon becomes which Festive copy, the swap, and the popfile check that
// keeps stock weapons where the popfile could change attributes mid-wave.

// Whether the mission's popfile can change a robot's attributes after it
// spawns (EventChangeAttributes). Those match weapons by their definition
// index, so a Festive weapon would miss them: that mission keeps stock ones.
char g_RenownFestivePopfile[PLATFORM_MAX_PATH];
bool g_RenownFestivePopfileSafe;

// Weapon -> its Festive copy, from TF2's item schema
// (scripts/items/items_game.txt; game-data tf2-weapons.generated.ts lists the
// Festive copies among each weapon's variants). In each pair, with prefabs
// applied, both items have the same item class and the same gameplay
// attributes; the Festive copy adds only cosmetic ones ("limited quantity
// item", a viewmodel offset, Strange counter types). A weapon and its
// Upgradeable copy (the one in a backpack) both map to the Festive one.
// Reskins (Botkiller, Australium, war paints, promo copies such as the Postal
// Pummeler or the Headtaker) have no pair and stay as they are.
int g_RenownFestivePairs[][2] =
{
    {0, 660},    // Bat 0 / 190 -> Festive Bat 660
    {190, 660},
    {13, 669},   // Scattergun 13 / 200 -> Festive Scattergun 669
    {200, 669},
    {18, 658},   // Rocket Launcher 18 / 205 -> Festive Rocket Launcher 658
    {205, 658},
    {21, 659},   // Flame Thrower 21 / 208 -> Festive Flame Thrower 659
    {208, 659},
    {19, 1007},  // Grenade Launcher 19 / 206 -> Festive Grenade Launcher 1007
    {206, 1007},
    {20, 661},   // Stickybomb Launcher 20 / 207 -> Festive Stickybomb Launcher 661
    {207, 661},
    {15, 654},   // Minigun 15 / 202 -> Festive Minigun 654
    {202, 654},
    {9, 1141},   // Shotgun 9 / 10 / 11 / 12 / 199 -> Festive Shotgun 1141 (*)
    {10, 1141},
    {11, 1141},
    {12, 1141},
    {199, 1141},
    {7, 662},    // Wrench 7 / 197 -> Festive Wrench 662
    {197, 662},
    {29, 663},   // Medi Gun 29 / 211 -> Festive Medi Gun 663
    {211, 663},
    {8, 1143},   // Bonesaw 8 / 198 -> Festive Bonesaw 1143
    {198, 1143},
    {14, 664},   // Sniper Rifle 14 / 201 -> Festive Sniper Rifle 664
    {201, 664},
    {16, 1149},  // SMG 16 / 203 -> Festive SMG 1149
    {203, 1149},
    {4, 665},    // Knife 4 / 194 -> Festive Knife 665 (*)
    {194, 665},
    {24, 1142},  // Revolver 24 / 210 -> Festive Revolver 1142
    {210, 1142},
    {221, 999},  // Holy Mackerel 221 -> Festive Holy Mackerel 999
    {38, 1000},  // Axtinguisher 38 -> Festive Axtinguisher 1000
    {129, 1001}, // Buff Banner 129 -> Festive Buff Banner 1001
    {37, 1003},  // Ubersaw 37 -> Festive Ubersaw 1003
    {141, 1004}, // Frontier Justice 141 -> Festive Frontier Justice 1004
    {61, 1006},  // Ambassador 61 -> Festive Ambassador 1006
    {45, 1078},  // Force-a-Nature 45 -> Festive Force-a-Nature 1078
    {39, 1081},  // Flare Gun 39 -> Festive Flare Gun 1081
    {132, 1082}, // Eyelander 132 -> Festive Eyelander 1082
    {239, 1084}, // Gloves of Running Urgently 239 -> Festive GRU 1084
    {228, 1085}, // Black Box 228 -> Festive Black Box 1085
    {140, 1086}, // Wrangler 140 -> Festive Wrangler 1086
    {131, 1144}, // Chargin' Targe 131 -> Festive Targe 1144 (a worn shield)
    {46, 1145},  // Bonk! Atomic Punch 46 -> Festive Bonk 1145
    {40, 1146},  // Backburner 40 -> Festive Backburner 1146
};
// (*) The one difference is "special taunt", which picks the taunt a copy of
// the weapon plays: the class Shotguns lack it and the Festive Shotgun has it
// (as the Upgradeable Shotgun 199 every merc carries does); Knife 194 has it
// and the Festive Knife not (as Knife 4 does not). No Shotgun taunt is a
// taunt kill, and the Spy's knife taunts are the same on all three.
//
// Left stock on purpose (each Festive copy differs in a gameplay attribute or
// in its item class):
// - Sandvich 42 -> 1002: "lunchbox adds minicrits" (the lunchbox mode) 4.
// - Huntsman 56 -> 1005: "override projectile type" 19 (a Festive arrow).
// - Crusader's Crossbow 305 -> 1079: "override projectile type" 23.
// - Jarate 58 -> 1083: "override projectile type" 22.
// - Sapper 735 / 736 -> 1080: item class tf_weapon_sapper, the stock one is
//   tf_weapon_builder.
// - Every weapon without a Festive copy (Direct Hit, Natascha...): no pair.

// The Festive models clients draw: the string lights attached to the stock
// model, or a model of its own (g_RenownFestiveOwnModels). A client can only
// draw a model the server has precached.
char g_RenownFestiveModels[][] =
{
    "models/weapons/c_models/c_bat/c_bat_xmas.mdl",
    "models/weapons/c_models/c_scattergun/c_scattergun_xmas.mdl",
    "models/weapons/c_models/c_rocketlauncher/c_rocketlauncher_xmas.mdl",
    "models/weapons/c_models/c_flamethrower/c_flamethrower_xmas.mdl",
    "models/weapons/c_models/c_flamethrower/c_flamethrower_pilotlight.mdl",
    "models/weapons/c_models/c_grenadelauncher/c_grenadelauncher_xmas.mdl",
    "models/weapons/c_models/c_stickybomb_launcher/c_stickybomb_launcher_xmas.mdl",
    "models/weapons/c_models/c_minigun/c_minigun_xmas.mdl",
    "models/weapons/c_models/c_shotgun/c_shotgun_xmas.mdl",
    "models/weapons/c_models/c_wrench/c_wrench_xmas.mdl",
    "models/weapons/c_models/c_medigun/c_medigun_xmas.mdl",
    "models/weapons/c_models/c_bonesaw/c_bonesaw_xmas.mdl",
    "models/weapons/c_models/c_sniperrifle/c_sniperrifle_xmas.mdl",
    "models/weapons/c_models/c_smg/c_smg_xmas.mdl",
    "models/weapons/c_models/c_knife/c_knife_xmas.mdl",
    "models/weapons/c_models/c_revolver/c_revolver_xmas.mdl",
    "models/workshop/weapons/c_models/c_holymackerel/c_holymackerel_xmas.mdl",
    "models/weapons/c_models/c_fireaxe_pyro/c_fireaxe_pyro_xmas.mdl",
    "models/weapons/c_models/c_ubersaw/c_ubersaw_xmas.mdl",
    "models/weapons/c_models/c_frontierjustice/c_frontierjustice_xmas.mdl",
    "models/weapons/c_models/c_ambassador/c_ambassador_xmas.mdl",
    "models/weapons/c_models/c_xms_double_barrel.mdl",
    "models/weapons/c_models/c_xms_flaregun/c_xms_flaregun.mdl",
    "models/weapons/c_models/c_claymore/c_claymore_xmas.mdl",
    "models/weapons/c_models/c_boxing_gloves/c_boxing_gloves_xmas.mdl",
    "models/workshop/weapons/c_models/c_blackbox/c_blackbox_xmas.mdl",
    "models/weapons/c_models/c_wrangler_xmas.mdl",
    "models/weapons/c_models/c_targe/c_targe_xmas.mdl",
    "models/weapons/c_models/c_xms_energy_drink/c_xms_energy_drink.mdl",
    "models/weapons/c_models/c_flamethrower/c_backburner_xmas.mdl",
};

// The Festive copies whose world model is their own, not lights on the stock
// one: Festive item -> its model (the schema's model_player). The Festive
// Buff Banner keeps the stock bugle model, so it is not here.
int g_RenownFestiveOwnModelItems[] =
{
    1007, 1142, 1143, 999, 1000, 1003, 1004, 1006, 1078, 1081, 1082, 1084, 1085, 1086, 1144, 1145, 1146,
};
char g_RenownFestiveOwnModels[][] =
{
    "models/weapons/c_models/c_grenadelauncher/c_grenadelauncher_xmas.mdl",
    "models/weapons/c_models/c_revolver/c_revolver_xmas.mdl",
    "models/weapons/c_models/c_bonesaw/c_bonesaw_xmas.mdl",
    "models/workshop/weapons/c_models/c_holymackerel/c_holymackerel_xmas.mdl",
    "models/weapons/c_models/c_fireaxe_pyro/c_fireaxe_pyro_xmas.mdl",
    "models/weapons/c_models/c_ubersaw/c_ubersaw_xmas.mdl",
    "models/weapons/c_models/c_frontierjustice/c_frontierjustice_xmas.mdl",
    "models/weapons/c_models/c_ambassador/c_ambassador_xmas.mdl",
    "models/weapons/c_models/c_xms_double_barrel.mdl",
    "models/weapons/c_models/c_xms_flaregun/c_xms_flaregun.mdl",
    "models/weapons/c_models/c_claymore/c_claymore_xmas.mdl",
    "models/weapons/c_models/c_boxing_gloves/c_boxing_gloves_xmas.mdl",
    "models/workshop/weapons/c_models/c_blackbox/c_blackbox_xmas.mdl",
    "models/weapons/c_models/c_wrangler_xmas.mdl",
    "models/weapons/c_models/c_targe/c_targe_xmas.mdl",
    "models/weapons/c_models/c_xms_energy_drink/c_xms_energy_drink.mdl",
    "models/weapons/c_models/c_flamethrower/c_backburner_xmas.mdl",
};

// The Festive copy of a stock weapon, or -1 when it stays as it is.
int GetRenownFestiveDefindex(int defindex)
{
    for (int pair = 0; pair < sizeof(g_RenownFestivePairs); pair++)
    {
        if (g_RenownFestivePairs[pair][0] == defindex)
        {
            return g_RenownFestivePairs[pair][1];
        }
    }
    return -1;
}

// Sets one weapon to its Festive copy. True when it changed.
bool SetRenownFestiveWeapon(int weapon)
{
    if (weapon <= MaxClients || !IsValidEntity(weapon) || !HasEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex"))
    {
        return false;
    }
    int festive = GetRenownFestiveDefindex(GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex"));
    if (festive == -1)
    {
        return false;
    }
    SetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex", festive);
    for (int own = 0; own < sizeof(g_RenownFestiveOwnModelItems); own++)
    {
        if (g_RenownFestiveOwnModelItems[own] == festive)
        {
            int modelIndex = PrecacheModel(g_RenownFestiveOwnModels[own], true);
            SetEntProp(weapon, Prop_Send, "m_nModelIndex", modelIndex);
            if (HasEntProp(weapon, Prop_Send, "m_iWorldModelIndex"))
            {
                SetEntProp(weapon, Prop_Send, "m_iWorldModelIndex", modelIndex);
            }
        }
    }
    return true;
}

// Primary, secondary and melee, and a Demoman's shield, which is worn and in
// no weapon slot. The Spy's sapper (slot 3 and up) stays.
int DressRenownFestiveWeapons(int client)
{
    int changed = 0;
    for (int slot = 0; slot <= 2; slot++)
    {
        if (SetRenownFestiveWeapon(GetPlayerWeaponSlot(client, slot)))
        {
            changed++;
        }
    }
    int shield = -1;
    while ((shield = FindEntityByClassname(shield, "tf_wearable_demoshield")) != -1)
    {
        if (GetEntPropEnt(shield, Prop_Send, "m_hOwnerEntity") == client && SetRenownFestiveWeapon(shield))
        {
            changed++;
        }
    }
    return changed;
}

bool IsRenownFestiveMissionSafe()
{
    char popfile[PLATFORM_MAX_PATH];
    if (!ReadRenownMvmPopfile(popfile, sizeof(popfile)))
    {
        return false;
    }
    if (!StrEqual(popfile, g_RenownFestivePopfile))
    {
        strcopy(g_RenownFestivePopfile, sizeof(g_RenownFestivePopfile), popfile);
        char file[RENOWN_MAX_RUN_MISSION];
        GetRenownMissionFile(popfile, file, sizeof(file));
        g_RenownFestivePopfileSafe = !RenownPopfileChangesBotAttributes(file, 0);
        if (!g_RenownFestivePopfileSafe)
        {
            LogMessage("Renown: %s can change robot attributes mid-wave, its robots keep stock weapons this Smissmas", popfile);
        }
    }
    return g_RenownFestivePopfileSafe;
}

// True when a popfile or one of its #base files has an EventChangeAttributes
// block, or cannot be read.
bool RenownPopfileChangesBotAttributes(const char[] popfile, int depth)
{
    char path[PLATFORM_MAX_PATH];
    int length = strlen(popfile);
    if (length > 4 && StrEqual(popfile[length - 4], ".pop", false))
    {
        FormatEx(path, sizeof(path), "scripts/population/%s", popfile);
    }
    else
    {
        FormatEx(path, sizeof(path), "scripts/population/%s.pop", popfile);
    }
    File file = OpenFile(path, "r", true, NULL_STRING);
    if (file == null)
    {
        return true;
    }
    bool changes = false;
    char line[512];
    while (!changes && !file.EndOfFile() && file.ReadLine(line, sizeof(line)))
    {
        if (StrContains(line, "EventChangeAttributes", false) != -1)
        {
            changes = true;
            break;
        }
        TrimString(line);
        if (strncmp(line, "#base", 5, false) != 0)
        {
            continue;
        }
        char base[PLATFORM_MAX_PATH];
        strcopy(base, sizeof(base), line[5]);
        int comment = StrContains(base, "//");
        if (comment != -1)
        {
            base[comment] = '\0';
        }
        TrimString(base);
        StripQuotes(base);
        TrimString(base);
        if (base[0] != '\0')
        {
            changes = depth >= RENOWN_POPFILE_BASE_DEPTH || RenownPopfileChangesBotAttributes(base, depth + 1);
        }
    }
    delete file;
    return changes;
}
