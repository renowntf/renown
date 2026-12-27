#if defined _RENOWN_PLAYLIST_RANDOMIZER_WEAPONS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_RANDOMIZER_WEAPONS_INCLUDED

// Randomizer (#195): what a merc can roll. Stock weapons and unlocks, each
// under the entity class TF2 gives it on that merc. A row is
// "<TFClassType> <slot> <item definition index> <entity class> <name>".
//
// Left out: reskins, what does no damage to a robot (the jumpers), what is
// worn and not held (Gunboats, shields, the Razorback), and the Gunslinger,
// which changes what an Engineer builds. A Spy keeps his own sapper, watch and
// disguise kit, an Engineer his own toolbox and PDAs.
// Included from playlist_randomizer.inc.

#define RENOWN_RANDOMIZER_SLOTS 3
#define RENOWN_RANDOMIZER_NAME 48
// The Beggar's Bazooka starts empty: a full clip would go off at once.
#define RENOWN_BEGGARS_BAZOOKA 730

enum struct RenownRandomizerWeapon
{
    int classIndex;
    int slot;
    int defindex;
    char classname[48];
    char name[RENOWN_RANDOMIZER_NAME];
}

char g_RenownRandomizerWeapons[][] =
{
    // Scout
    "1 0 13 tf_weapon_scattergun Scattergun",
    "1 0 45 tf_weapon_scattergun Force-A-Nature",
    "1 0 1103 tf_weapon_scattergun Back Scatter",
    "1 0 220 tf_weapon_handgun_scout_primary Shortstop",
    "1 0 448 tf_weapon_soda_popper Soda Popper",
    "1 0 772 tf_weapon_pep_brawler_blaster Baby Face's Blaster",
    "1 1 23 tf_weapon_pistol_scout Pistol",
    "1 1 449 tf_weapon_handgun_scout_secondary Winger",
    "1 1 773 tf_weapon_handgun_scout_secondary Pretty Boy's Pocket Pistol",
    "1 1 46 tf_weapon_lunchbox_drink Bonk! Atomic Punch",
    "1 1 163 tf_weapon_lunchbox_drink Crit-a-Cola",
    "1 1 222 tf_weapon_jar_milk Mad Milk",
    "1 1 812 tf_weapon_cleaver Flying Guillotine",
    "1 2 0 tf_weapon_bat Bat",
    "1 2 317 tf_weapon_bat Candy Cane",
    "1 2 325 tf_weapon_bat Boston Basher",
    "1 2 349 tf_weapon_bat Sun-on-a-Stick",
    "1 2 355 tf_weapon_bat Fan O'War",
    "1 2 450 tf_weapon_bat Atomizer",
    "1 2 452 tf_weapon_bat Three-Rune Blade",
    "1 2 44 tf_weapon_bat_wood Sandman",
    "1 2 221 tf_weapon_bat_fish Holy Mackerel",
    "1 2 648 tf_weapon_bat_giftwrap Wrap Assassin",
    // Sniper
    "2 0 14 tf_weapon_sniperrifle Sniper Rifle",
    "2 0 230 tf_weapon_sniperrifle Sydney Sleeper",
    "2 0 526 tf_weapon_sniperrifle Machina",
    "2 0 752 tf_weapon_sniperrifle Hitman's Heatmaker",
    "2 0 402 tf_weapon_sniperrifle_decap Bazaar Bargain",
    "2 0 1098 tf_weapon_sniperrifle_classic Classic",
    "2 0 56 tf_weapon_compound_bow Huntsman",
    "2 1 16 tf_weapon_smg SMG",
    "2 1 751 tf_weapon_charged_smg Cleaner's Carbine",
    "2 1 58 tf_weapon_jar Jarate",
    "2 2 3 tf_weapon_club Kukri",
    "2 2 171 tf_weapon_club Tribalman's Shiv",
    "2 2 232 tf_weapon_club Bushwacka",
    "2 2 401 tf_weapon_club Shahanshah",
    // Soldier
    "3 0 18 tf_weapon_rocketlauncher Rocket Launcher",
    "3 0 228 tf_weapon_rocketlauncher Black Box",
    "3 0 414 tf_weapon_rocketlauncher Liberty Launcher",
    "3 0 513 tf_weapon_rocketlauncher Original",
    "3 0 730 tf_weapon_rocketlauncher Beggar's Bazooka",
    "3 0 127 tf_weapon_rocketlauncher_directhit Direct Hit",
    "3 0 1104 tf_weapon_rocketlauncher_airstrike Air Strike",
    "3 0 441 tf_weapon_particle_cannon Cow Mangler 5000",
    "3 1 10 tf_weapon_shotgun_soldier Shotgun",
    "3 1 415 tf_weapon_shotgun_soldier Reserve Shooter",
    "3 1 1153 tf_weapon_shotgun_soldier Panic Attack",
    "3 1 129 tf_weapon_buff_item Buff Banner",
    "3 1 226 tf_weapon_buff_item Battalion's Backup",
    "3 1 354 tf_weapon_buff_item Concheror",
    "3 1 442 tf_weapon_raygun Righteous Bison",
    "3 2 6 tf_weapon_shovel Shovel",
    "3 2 128 tf_weapon_shovel Equalizer",
    "3 2 154 tf_weapon_shovel Pain Train",
    "3 2 416 tf_weapon_shovel Market Gardener",
    "3 2 775 tf_weapon_shovel Escape Plan",
    "3 2 357 tf_weapon_katana Half-Zatoichi",
    // Demoman
    "4 0 19 tf_weapon_grenadelauncher Grenade Launcher",
    "4 0 308 tf_weapon_grenadelauncher Loch-n-Load",
    "4 0 1151 tf_weapon_grenadelauncher Iron Bomber",
    "4 0 996 tf_weapon_cannon Loose Cannon",
    "4 1 20 tf_weapon_pipebomblauncher Stickybomb Launcher",
    "4 1 130 tf_weapon_pipebomblauncher Scottish Resistance",
    "4 1 1150 tf_weapon_pipebomblauncher Quickiebomb Launcher",
    "4 2 1 tf_weapon_bottle Bottle",
    "4 2 154 tf_weapon_bottle Pain Train",
    "4 2 609 tf_weapon_bottle Scottish Handshake",
    "4 2 132 tf_weapon_sword Eyelander",
    "4 2 172 tf_weapon_sword Scotsman's Skullcutter",
    "4 2 327 tf_weapon_sword Claidheamh Mor",
    "4 2 404 tf_weapon_sword Persian Persuader",
    "4 2 307 tf_weapon_stickbomb Ullapool Caber",
    "4 2 357 tf_weapon_katana Half-Zatoichi",
    // Medic
    "5 0 17 tf_weapon_syringegun_medic Syringe Gun",
    "5 0 36 tf_weapon_syringegun_medic Blutsauger",
    "5 0 412 tf_weapon_syringegun_medic Overdose",
    "5 0 305 tf_weapon_crossbow Crusader's Crossbow",
    "5 1 29 tf_weapon_medigun Medi Gun",
    "5 1 35 tf_weapon_medigun Kritzkrieg",
    "5 1 411 tf_weapon_medigun Quick-Fix",
    "5 1 998 tf_weapon_medigun Vaccinator",
    "5 2 8 tf_weapon_bonesaw Bonesaw",
    "5 2 37 tf_weapon_bonesaw Ubersaw",
    "5 2 173 tf_weapon_bonesaw Vita-Saw",
    "5 2 304 tf_weapon_bonesaw Amputator",
    "5 2 413 tf_weapon_bonesaw Solemn Vow",
    // Heavy
    "6 0 15 tf_weapon_minigun Minigun",
    "6 0 41 tf_weapon_minigun Natascha",
    "6 0 312 tf_weapon_minigun Brass Beast",
    "6 0 424 tf_weapon_minigun Tomislav",
    "6 0 811 tf_weapon_minigun Huo-Long Heater",
    "6 1 11 tf_weapon_shotgun_hwg Shotgun",
    "6 1 425 tf_weapon_shotgun_hwg Family Business",
    "6 1 1153 tf_weapon_shotgun_hwg Panic Attack",
    "6 1 42 tf_weapon_lunchbox Sandvich",
    "6 1 159 tf_weapon_lunchbox Dalokohs Bar",
    "6 1 311 tf_weapon_lunchbox Buffalo Steak Sandvich",
    "6 2 5 tf_weapon_fists Fists",
    "6 2 43 tf_weapon_fists Killing Gloves of Boxing",
    "6 2 239 tf_weapon_fists Gloves of Running Urgently",
    "6 2 310 tf_weapon_fists Warrior's Spirit",
    "6 2 331 tf_weapon_fists Fists of Steel",
    "6 2 426 tf_weapon_fists Eviction Notice",
    "6 2 656 tf_weapon_fists Holiday Punch",
    // Pyro
    "7 0 21 tf_weapon_flamethrower Flame Thrower",
    "7 0 40 tf_weapon_flamethrower Backburner",
    "7 0 215 tf_weapon_flamethrower Degreaser",
    "7 0 594 tf_weapon_flamethrower Phlogistinator",
    "7 0 1178 tf_weapon_rocketlauncher_fireball Dragon's Fury",
    "7 1 12 tf_weapon_shotgun_pyro Shotgun",
    "7 1 415 tf_weapon_shotgun_pyro Reserve Shooter",
    "7 1 1153 tf_weapon_shotgun_pyro Panic Attack",
    "7 1 39 tf_weapon_flaregun Flare Gun",
    "7 1 351 tf_weapon_flaregun Detonator",
    "7 1 740 tf_weapon_flaregun Scorch Shot",
    "7 1 595 tf_weapon_flaregun_revenge Manmelter",
    "7 2 2 tf_weapon_fireaxe Fire Axe",
    "7 2 38 tf_weapon_fireaxe Axtinguisher",
    "7 2 153 tf_weapon_fireaxe Homewrecker",
    "7 2 214 tf_weapon_fireaxe Powerjack",
    "7 2 326 tf_weapon_fireaxe Back Scratcher",
    "7 2 348 tf_weapon_fireaxe Sharpened Volcano Fragment",
    "7 2 593 tf_weapon_fireaxe Third Degree",
    "7 2 813 tf_weapon_breakable_sign Neon Annihilator",
    "7 2 1181 tf_weapon_slap Hot Hand",
    // Spy
    "8 0 24 tf_weapon_revolver Revolver",
    "8 0 61 tf_weapon_revolver Ambassador",
    "8 0 224 tf_weapon_revolver L'Etranger",
    "8 0 460 tf_weapon_revolver Enforcer",
    "8 0 525 tf_weapon_revolver Diamondback",
    "8 2 4 tf_weapon_knife Knife",
    "8 2 225 tf_weapon_knife Your Eternal Reward",
    "8 2 356 tf_weapon_knife Conniver's Kunai",
    "8 2 461 tf_weapon_knife Big Earner",
    "8 2 649 tf_weapon_knife Spy-cicle",
    // Engineer
    "9 0 9 tf_weapon_shotgun_primary Shotgun",
    "9 0 527 tf_weapon_shotgun_primary Widowmaker",
    "9 0 1153 tf_weapon_shotgun_primary Panic Attack",
    "9 0 141 tf_weapon_sentry_revenge Frontier Justice",
    "9 0 588 tf_weapon_drg_pomson Pomson 6000",
    "9 0 997 tf_weapon_shotgun_building_rescue Rescue Ranger",
    "9 1 22 tf_weapon_pistol Pistol",
    "9 1 140 tf_weapon_laser_pointer Wrangler",
    "9 1 528 tf_weapon_mechanical_arm Short Circuit",
    "9 2 7 tf_weapon_wrench Wrench",
    "9 2 155 tf_weapon_wrench Southern Hospitality",
    "9 2 329 tf_weapon_wrench Jag",
    "9 2 589 tf_weapon_wrench Eureka Effect",
};

// Worn weapons of a merc's own loadout. They fill a slot without being in it,
// so they come off when the rolled weapons go on.
int g_RenownWornWeapons[] = { 57, 131, 133, 231, 405, 406, 444, 608, 642, 1099, 1144 };

void ReadRenownRandomizerWeapon(int row, RenownRandomizerWeapon weapon)
{
    char part[48];
    int at = 0;
    at += SplitString(g_RenownRandomizerWeapons[row][at], " ", part, sizeof(part));
    weapon.classIndex = StringToInt(part);
    at += SplitString(g_RenownRandomizerWeapons[row][at], " ", part, sizeof(part));
    weapon.slot = StringToInt(part);
    at += SplitString(g_RenownRandomizerWeapons[row][at], " ", part, sizeof(part));
    weapon.defindex = StringToInt(part);
    at += SplitString(g_RenownRandomizerWeapons[row][at], " ", weapon.classname, sizeof(weapon.classname));
    strcopy(weapon.name, sizeof(weapon.name), g_RenownRandomizerWeapons[row][at]);
}

// A random row for the class and slot, -1 when the merc keeps his own there
// (a Spy's sapper).
int PickRenownRandomizerWeapon(int classIndex, int slot)
{
    int found = -1;
    int seen = 0;
    RenownRandomizerWeapon weapon;
    for (int row = 0; row < sizeof(g_RenownRandomizerWeapons); row++)
    {
        ReadRenownRandomizerWeapon(row, weapon);
        if (weapon.classIndex != classIndex || weapon.slot != slot)
        {
            continue;
        }
        // Each row has the same chance, in one pass.
        seen++;
        if (GetRandomInt(1, seen) == 1)
        {
            found = row;
        }
    }
    return found;
}

bool IsRenownWornWeapon(int defindex)
{
    for (int index = 0; index < sizeof(g_RenownWornWeapons); index++)
    {
        if (g_RenownWornWeapons[index] == defindex)
        {
            return true;
        }
    }
    return false;
}
