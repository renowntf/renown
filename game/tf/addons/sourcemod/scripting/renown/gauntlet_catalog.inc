#if defined _RENOWN_GAUNTLET_CATALOG_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_CATALOG_INCLUDED

// Gauntlet: the perk catalog, mirrored from GAUNTLET_PERKS in
// packages/game-data/src/gauntlet.ts in the same order (the offer roll walks
// it by index). The plugin test checks every field against game-data
// ("gauntlet perks match game-data", tools/plugin-test-fixtures.ts), so the
// two cannot drift apart without a failing test.
//
// Lines are "up:text" or "down:text" parts joined by "|", as the item
// tooltip shows them: upsides blue, downsides red.

enum RenownPerk
{
    Perk_QuickHands,
    Perk_SandbagPlating,
    Perk_SteadyAim,
    Perk_FleetFoot,
    Perk_DeepPockets,
    Perk_FieldMedic,
    Perk_ThickSkin,
    Perk_ScrapCollector,
    Perk_Bloodthirst,
    Perk_RapidFire,
    Perk_SecondWind,
    Perk_GiantSlayer,
    Perk_Overheal,
    Perk_Scavenger,
    Perk_GlassCannon,
    Perk_SparePart,
    Perk_KillingSpree,
    Perk_Phoenix,
    Perk_Count,
};

enum RenownPerkQuality
{
    PerkQuality_Unique,
    PerkQuality_Strange,
    PerkQuality_Unusual,
    PerkQuality_Count,
};

char g_RenownPerkQualityIds[PerkQuality_Count][] = { "unique", "strange", "unusual" };
char g_RenownPerkQualityNames[PerkQuality_Count][] = { "Unique", "Strange", "Unusual" };

char g_RenownPerkIds[Perk_Count][] =
{
    "quick_hands",
    "sandbag_plating",
    "steady_aim",
    "fleet_foot",
    "deep_pockets",
    "field_medic",
    "thick_skin",
    "scrap_collector",
    "bloodthirst",
    "rapid_fire",
    "second_wind",
    "giant_slayer",
    "overheal",
    "scavenger",
    "glass_cannon",
    "spare_part",
    "killing_spree",
    "phoenix",
};

char g_RenownPerkNames[Perk_Count][] =
{
    "Quick Hands",
    "Sandbag Plating",
    "Steady Aim",
    "Fleet Foot",
    "Deep Pockets",
    "Field Medic",
    "Thick Skin",
    "Scrap Collector",
    "Bloodthirst",
    "Rapid Fire",
    "Second Wind",
    "Giant Slayer",
    "Overheal",
    "Scavenger",
    "Glass Cannon",
    "Spare Part",
    "Killing Spree",
    "Phoenix",
};

RenownPerkQuality g_RenownPerkQuality[Perk_Count] =
{
    PerkQuality_Unique, PerkQuality_Unique, PerkQuality_Unique, PerkQuality_Unique,
    PerkQuality_Unique, PerkQuality_Unique, PerkQuality_Unique, PerkQuality_Unique,
    PerkQuality_Strange, PerkQuality_Strange, PerkQuality_Strange, PerkQuality_Strange,
    PerkQuality_Strange, PerkQuality_Strange,
    PerkQuality_Unusual, PerkQuality_Unusual, PerkQuality_Unusual, PerkQuality_Unusual,
};

int g_RenownPerkMaxLevel[Perk_Count] =
{
    3, 3, 3, 3, 3, 3, 3, 3,
    2, 2, 2, 2, 2, 2,
    1, 1, 1, 1,
};

// The classes a perk is for, "scout,medic", or "" for every class.
char g_RenownPerkClasses[Perk_Count][] =
{
    "", "", "", "", "", "", "", "",
    "", "", "", "", "", "",
    "", "", "", "",
};

#if defined RENOWN_TESTS
// File names under apps/web/public/assets/renown/upgrades, without .webp.
// Only the site draws them (the API sends them with the pick page), so only
// the test build keeps them, for the parity check.
char g_RenownPerkIcons[Perk_Count][] =
{
    "tf_demoman_kill_x_with_directpipe",
    "tf_heavy_heal_medikits",
    "tf_sniper_headshot_post_invuln",
    "tf_scout_long_distance_runner",
    "upgrade_metalcapacity",
    "tf_medic_assist_demoman",
    "upgrade_resistance_bullet",
    "tf_engineer_dispenser_heal_grind",
    "tf_demoman_charge_kill",
    "upgrade_attackspeed",
    "tf_heavy_survive_crocket",
    "tf_demoman_kill_x_heavies_fullhp_onedet",
    "upgrade_medigun_duration",
    "tf_sniper_jarate_extinguish",
    "tf_soldier_kill_sniper_while_dead",
    "w_builder",
    "tf_soldier_shoot_mult_crits",
    "upgrade_burn_duration",
};

#endif

char g_RenownPerkLines[Perk_Count][] =
{
    "up:+15% faster reload",
    "up:+25 max health",
    "up:+8% damage",
    "up:+7% move speed",
    "up:+25% clip and reserve ammo",
    "up:Grave revives 30% faster",
    "up:-7% damage taken",
    "up:+20% XP from credits",
    "up:+12 health per robot kill",
    "up:+10% fire rate",
    "up:Once per wave, lethal damage leaves you at 1 HP|up:2 s of invulnerability after it",
    "up:+20% damage to giants and Tanks",
    "up:+40% more overheal from Medics and dispensers",
    "up:Robot kills drop a small ammo pack 30% of the time",
    "up:+35% damage|down:-30% max health",
    "up:The squad gains 1 Spare Part",
    "up:3 kills within 5 s give 5 s of mini-crits",
    "up:Once per wave, going down makes a 250 damage explosion around you|up:You revive 10 s later at half health",
};

// The numbers of one level, in the order of the lines (percent, health,
// seconds, damage): what the effects apply (gauntlet_effects.inc,
// gauntlet_combat.inc).
#define RENOWN_PERK_NUMBERS 3
int g_RenownPerkNumbers[Perk_Count][RENOWN_PERK_NUMBERS] =
{
    { 15, 0, 0 },
    { 25, 0, 0 },
    { 8, 0, 0 },
    { 7, 0, 0 },
    { 25, 0, 0 },
    { 30, 0, 0 },
    { 7, 0, 0 },
    { 20, 0, 0 },
    { 12, 0, 0 },
    { 10, 0, 0 },
    { 1, 2, 0 },
    { 20, 0, 0 },
    { 40, 0, 0 },
    { 30, 0, 0 },
    { 35, 30, 0 },
    { 1, 0, 0 },
    { 3, 5, 5 },
    { 250, 10, 50 },
};
// How many numbers each perk has.
int g_RenownPerkNumberCount[Perk_Count] = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 2, 1, 3, 3 };

int GetRenownPerkNumber(RenownPerk perk, int index)
{
    return index >= 0 && index < g_RenownPerkNumberCount[perk] ? g_RenownPerkNumbers[perk][index] : 0;
}

// A percent number as a share: 15 -> 0.15.
float GetRenownPerkShare(RenownPerk perk, int index)
{
    return float(GetRenownPerkNumber(perk, index)) / 100.0;
}

int FindRenownPerk(const char[] id)
{
    for (int perk = 0; perk < view_as<int>(Perk_Count); perk++)
    {
        if (StrEqual(id, g_RenownPerkIds[perk], false))
        {
            return perk;
        }
    }
    return -1;
}

// "Rapid Fire II": the perk's name at a level. Perks of one level have no
// numeral.
void FormatRenownPerkTitle(RenownPerk perk, int level, char[] buffer, int maxlen)
{
    if (g_RenownPerkMaxLevel[perk] <= 1)
    {
        strcopy(buffer, maxlen, g_RenownPerkNames[perk]);
        return;
    }
    char numeral[8];
    FormatRenownGauntletLevel(level, numeral, sizeof(numeral));
    FormatEx(buffer, maxlen, "%s %s", g_RenownPerkNames[perk], numeral);
}

// The tooltip lines as one plain line for a menu: "+35% damage, -30% max
// health".
void FormatRenownPerkSummary(RenownPerk perk, char[] buffer, int maxlen)
{
    char parts[4][128];
    int count = ExplodeString(g_RenownPerkLines[perk], "|", parts, sizeof(parts), sizeof(parts[]));
    buffer[0] = '\0';
    for (int index = 0; index < count; index++)
    {
        int colon = FindCharInString(parts[index], ':');
        if (index > 0)
        {
            StrCat(buffer, maxlen, ", ");
        }
        StrCat(buffer, maxlen, parts[index][colon + 1]);
    }
}

// Whether a merc of this class ("soldier") may be offered the perk.
bool IsRenownPerkForClass(RenownPerk perk, const char[] classId)
{
    if (g_RenownPerkClasses[perk][0] == '\0')
    {
        return true;
    }
    char classes[16][16];
    int count = ExplodeString(g_RenownPerkClasses[perk], ",", classes, sizeof(classes), sizeof(classes[]));
    for (int index = 0; index < count; index++)
    {
        if (StrEqual(classes[index], classId, false))
        {
            return true;
        }
    }
    return false;
}
