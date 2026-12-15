#if defined _RENOWN_CHARGE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CHARGE_TESTS_INCLUDED

// Tests of charge.inc and chaos.inc, in a test build only (renown.sp
// includes this after tests.inc). Suites that need stand-in robots note every
// check first, kick the stand-ins, then assert: a failed check ends a suite
// at once and would leave them on the server.

#define RENOWN_CHARGE_TEST_MAX_CHECKS 64

char g_RenownChargeTestNames[RENOWN_CHARGE_TEST_MAX_CHECKS][96];
bool g_RenownChargeTestOks[RENOWN_CHARGE_TEST_MAX_CHECKS];
int g_RenownChargeTestCount;

void NoteChargeCheck(const char[] name, bool ok)
{
    if (g_RenownChargeTestCount < RENOWN_CHARGE_TEST_MAX_CHECKS)
    {
        strcopy(g_RenownChargeTestNames[g_RenownChargeTestCount], sizeof(g_RenownChargeTestNames[]), name);
        g_RenownChargeTestOks[g_RenownChargeTestCount] = ok;
    }
    g_RenownChargeTestCount++;
}

void AssertChargeChecks(int expected)
{
    int count = g_RenownChargeTestCount;
    g_RenownChargeTestCount = 0;
    for (int index = 0; index < count && index < RENOWN_CHARGE_TEST_MAX_CHECKS; index++)
    {
        AssertTrue(g_RenownChargeTestNames[index], g_RenownChargeTestOks[index]);
    }
    AssertEq("every check ran", count, expected);
}

bool ChargeNear(float value, float expected)
{
    return FloatAbs(value - expected) < 0.001;
}

// What the Chaos blast handed TF2 for the merc stand-in, seen by a hook the
// chaos traits suite adds around the blast.
float g_RenownChaosTestBlastDamage;
int g_RenownChaosTestBlastType;

public Action OnRenownChaosTestMercDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    g_RenownChaosTestBlastDamage = damage;
    g_RenownChaosTestBlastType = damagetype;
    return Plugin_Continue;
}

// A merc stand-in: a fake client on RED, as a Soldier. Not named like the
// self-test merc, so it is never paid.
int CreateRenownTestChargeMerc()
{
    int merc = CreateFakeClient("Renown Test Charge Merc");
    if (merc <= 0)
    {
        return 0;
    }
    ChangeClientTeam(merc, view_as<int>(TFTeam_Red));
    TF2_SetPlayerClass(merc, TFClass_Soldier);
    TF2_RespawnPlayer(merc);
    return merc;
}

void KickRenownChargeTestClient(int client)
{
    if (client > 0 && IsClientInGame(client))
    {
        ClearRenownTierBonus(client);
        g_BotTier[client] = -1;
        KickClient(client, "Renown test");
    }
}

// A tf_glow whose target is the robot (none is made any more). -1 if none.
int FindRenownChargeTestOutline(int client)
{
    char name[48];
    FormatEx(name, sizeof(name), "renown_charge_%d", GetClientUserId(client));
    char target[48];
    int glow = -1;
    while ((glow = FindEntityByClassname(glow, "tf_glow")) != -1)
    {
        GetEntPropString(glow, Prop_Data, "m_target", target, sizeof(target));
        if (StrEqual(target, name))
        {
            return glow;
        }
    }
    return -1;
}

bool IsRenownChargeTestEntity(int ref, const char[] classname)
{
    int entity = ref == 0 ? -1 : EntRefToEntIndex(ref);
    if (entity <= MaxClients || !IsValidEntity(entity))
    {
        return false;
    }
    char found[64];
    GetEntityClassname(entity, found, sizeof(found));
    return StrEqual(found, classname);
}

// The numbers of each class, the caps and the pay.
public void RenownTest_ChargeClasses()
{
    AssertEq("three charge classes and stock", view_as<int>(Tier_Count), 4);
    AssertStrEq("label 1", g_RenownTierLabels[Tier_Overcharged], "Overcharged");
    AssertStrEq("label 2", g_RenownTierLabels[Tier_Megacharged], "Megacharged");
    AssertStrEq("label 3", g_RenownTierLabels[Tier_Chaos], "Chaos");

    AssertTrue("Overcharged size 1.3x", ChargeNear(g_TierScale[Tier_Overcharged], 1.3));
    AssertTrue("Overcharged health 2x", ChargeNear(g_TierHealth[Tier_Overcharged], 2.0));
    AssertTrue("Overcharged damage 1.3x", ChargeNear(g_TierDamage[Tier_Overcharged], 1.3));
    AssertTrue("Overcharged fires 10% faster", ChargeNear(g_TierFireRate[Tier_Overcharged], 1.1));
    AssertTrue("Overcharged moves as stock", ChargeNear(g_TierMoveSpeed[Tier_Overcharged], 1.0));
    AssertTrue("Megacharged size 1.65x", ChargeNear(g_TierScale[Tier_Megacharged], 1.65));
    AssertTrue("Megacharged health 4.5x", ChargeNear(g_TierHealth[Tier_Megacharged], 4.5));
    AssertTrue("Megacharged damage 1.75x", ChargeNear(g_TierDamage[Tier_Megacharged], 1.75));
    AssertTrue("Megacharged fires 30% faster", ChargeNear(g_TierFireRate[Tier_Megacharged], 1.3));
    AssertTrue("Megacharged moves 15% faster", ChargeNear(g_TierMoveSpeed[Tier_Megacharged], 1.15));
    for (int field = 0; field < 5; field++)
    {
        float mega = field == 0 ? g_TierScale[Tier_Megacharged] : field == 1 ? g_TierHealth[Tier_Megacharged] : field == 2 ? g_TierDamage[Tier_Megacharged] : field == 3 ? g_TierFireRate[Tier_Megacharged] : g_TierMoveSpeed[Tier_Megacharged];
        float chaos = field == 0 ? g_TierScale[Tier_Chaos] : field == 1 ? g_TierHealth[Tier_Chaos] : field == 2 ? g_TierDamage[Tier_Chaos] : field == 3 ? g_TierFireRate[Tier_Chaos] : g_TierMoveSpeed[Tier_Chaos];
        AssertTrue("Chaos has Megacharged stats", ChargeNear(mega, chaos));
    }
    AssertTrue("stock is 1x", ChargeNear(g_TierScale[Tier_Civilian], 1.0) && ChargeNear(g_TierHealth[Tier_Civilian], 1.0) && ChargeNear(g_TierDamage[Tier_Civilian], 1.0));

    AssertEq("Overcharged XP", g_RenownTierXp[Tier_Overcharged], 25);
    AssertEq("Megacharged XP", g_RenownTierXp[Tier_Megacharged], 150);
    AssertEq("Chaos XP", g_RenownTierXp[Tier_Chaos], 400);
    AssertEq("Overcharged drop chance", g_RenownTierDropChance[Tier_Overcharged], 40);
    AssertEq("Megacharged drop chance", g_RenownTierDropChance[Tier_Megacharged], 100);
    AssertEq("Chaos drop chance", g_RenownTierDropChance[Tier_Chaos], 100);
    AssertEq("Chaos kill shards", RENOWN_CHAOS_KILL_SHARDS, 10);
    AssertEq("Overcharged glow is TF2 electric blue", PackRenownTierColor(Tier_Overcharged), 0x5E98D9);

    // Caps: 1.9x size, a giant 2.2x, a giant's health 3x and damage 1.5x.
    AssertTrue("robot: 1.0 Overcharged is 1.3", ChargeNear(GetRenownChargeScale(1.0, Tier_Overcharged, false), 1.3));
    AssertTrue("robot: 1.0 Megacharged is 1.65", ChargeNear(GetRenownChargeScale(1.0, Tier_Megacharged, false), 1.65));
    AssertTrue("robot: 1.5 Megacharged caps at 1.9", ChargeNear(GetRenownChargeScale(1.5, Tier_Megacharged, false), 1.9));
    AssertTrue("giant: 1.75 Chaos caps at 2.2", ChargeNear(GetRenownChargeScale(1.75, Tier_Chaos, true), 2.2));
    AssertTrue("giant: a 2.5 giant is not shrunk", ChargeNear(GetRenownChargeScale(2.5, Tier_Overcharged, true), 2.5));
    AssertTrue("stock keeps its size", ChargeNear(GetRenownChargeScale(1.2, Tier_Civilian, false), 1.2));
    AssertTrue("giant Megacharged health caps at 3x", ChargeNear(GetRenownChargeHealthFactor(Tier_Megacharged, true), 3.0));
    AssertTrue("giant Overcharged health stays 2x", ChargeNear(GetRenownChargeHealthFactor(Tier_Overcharged, true), 2.0));
    AssertTrue("giant Megacharged damage caps at 1.5x", ChargeNear(GetRenownChargeDamageFactor(Tier_Megacharged, true), 1.5));
    AssertTrue("giant Overcharged damage stays 1.3x", ChargeNear(GetRenownChargeDamageFactor(Tier_Overcharged, true), 1.3));
    AssertTrue("robot Chaos damage 1.75x", ChargeNear(GetRenownChargeDamageFactor(Tier_Chaos, false), 1.75));
    AssertTrue("stock deals stock damage", ChargeNear(GetRenownChargeDamageFactor(Tier_Civilian, false), 1.0));
}

// The odds, Charge Surge and the Expeditions-only rule.
public void RenownTest_ChargeRoll()
{
    AssertEq("wave 1: 110 in 1000 charged", GetRenownChargePerMille(1), 110);
    AssertEq("wave 2: 119 in 1000", GetRenownChargePerMille(2), 119);
    AssertEq("wave 20: 280 in 1000 (the cap)", GetRenownChargePerMille(20), 280);
    AssertEq("wave 60: still the cap", GetRenownChargePerMille(60), 280);
    AssertEq("roll 1 is Overcharged", view_as<int>(GetRenownChargeForRoll(1)), view_as<int>(Tier_Overcharged));
    AssertEq("roll 85 is Overcharged", view_as<int>(GetRenownChargeForRoll(85)), view_as<int>(Tier_Overcharged));
    AssertEq("roll 86 is Megacharged", view_as<int>(GetRenownChargeForRoll(86)), view_as<int>(Tier_Megacharged));
    AssertEq("roll 97 is Megacharged", view_as<int>(GetRenownChargeForRoll(97)), view_as<int>(Tier_Megacharged));
    AssertEq("roll 98 is Chaos", view_as<int>(GetRenownChargeForRoll(98)), view_as<int>(Tier_Chaos));
    AssertEq("roll 100 is Chaos", view_as<int>(GetRenownChargeForRoll(100)), view_as<int>(Tier_Chaos));

    int savedWave = g_Wave;
    g_Wave = 1;
    int charged = 0;
    for (int roll = 0; roll < 20000; roll++)
    {
        if (GetRandomTier() != Tier_Civilian)
        {
            charged++;
        }
    }
    g_Wave = savedWave;
    AssertTrue("wave 1: about 1 robot in 9 is charged", charged > 1800 && charged < 2600);

    AssertEq("surge: stock goes Overcharged", view_as<int>(RaiseRenownCharge(Tier_Civilian, RENOWN_ELITE_SURGE_GRADES)), view_as<int>(Tier_Overcharged));
    AssertEq("surge: Overcharged goes Megacharged", view_as<int>(RaiseRenownCharge(Tier_Overcharged, RENOWN_ELITE_SURGE_GRADES)), view_as<int>(Tier_Megacharged));
    AssertEq("surge: Megacharged goes Chaos", view_as<int>(RaiseRenownCharge(Tier_Megacharged, RENOWN_ELITE_SURGE_GRADES)), view_as<int>(Tier_Chaos));
    AssertEq("surge: Chaos stays Chaos", view_as<int>(RaiseRenownCharge(Tier_Chaos, RENOWN_ELITE_SURGE_GRADES)), view_as<int>(Tier_Chaos));
    int savedBits = g_RenownModifierBits;
    g_RenownModifierBits = 0;
    RenownTier plain = ApplyRenownEliteSurge(Tier_Overcharged);
    g_RenownModifierBits = 1 << view_as<int>(Modifier_EliteSurge);
    RenownTier surged = ApplyRenownEliteSurge(Tier_Overcharged);
    g_RenownModifierBits = savedBits;
    AssertEq("no surge: the roll stands", view_as<int>(plain), view_as<int>(Tier_Overcharged));
    AssertEq("surge on: one class higher", view_as<int>(surged), view_as<int>(Tier_Megacharged));
    AssertStrEq("the modifier is called Charge Surge", g_RenownModifierLabels[Modifier_EliteSurge], "Charge Surge");

    RenownMode savedMode = g_Mode;
    g_Mode = Mode_Rift;
    bool rift = RenownRareGradesActive();
    g_Mode = Mode_Aot;
    bool aot = RenownRareGradesActive();
    g_Mode = Mode_Expedition;
    bool expedition = RenownRareGradesActive();
    g_Mode = savedMode;
    AssertFalse("Missions, Blitz and Elite Ops roll no charge", rift);
    AssertFalse("AOT rolls no charge", aot);
    AssertTrue("Expeditions roll charges", expedition);

    // The spawn timer itself: never in a Mission, always with Surge on in an
    // Expedition (stock goes Overcharged at least).
    int bot = CreateRenownTestRobot("Renown Test Charge Roll", false, 1.0);
    bool savedRun = g_RunActive;
    g_RunActive = true;
    int missionTier = -2;
    int surgeTier = -2;
    if (bot > 0)
    {
        g_Mode = Mode_Rift;
        g_BotTier[bot] = view_as<int>(Tier_Civilian);
        for (int roll = 0; roll < 200; roll++)
        {
            Timer_ApplyThreatTier(null, GetClientUserId(bot));
        }
        missionTier = g_BotTier[bot];
        g_Mode = Mode_Expedition;
        g_RenownModifierBits = 1 << view_as<int>(Modifier_EliteSurge);
        Timer_ApplyThreatTier(null, GetClientUserId(bot));
        surgeTier = g_BotTier[bot];
    }
    g_RunActive = savedRun;
    g_Mode = savedMode;
    g_RenownModifierBits = savedBits;
    KickRenownChargeTestClient(bot);
    AssertTrue("a robot stand-in joined", bot > 0);
    AssertEq("a Mission robot is never charged", missionTier, view_as<int>(Tier_Civilian));
    AssertTrue("Surge in an Expedition: at least Overcharged", surgeTier >= view_as<int>(Tier_Overcharged));
}

// Look, health and damage on a stand-in, and what the next robot keeps.
public void RenownTest_ChargeLook()
{
    int bot = CreateRenownTestRobot("Renown Test Charge Look", false, 1.0);
    int merc = CreateRenownTestChargeMerc();
    NoteChargeCheck("a robot and a merc stand-in joined", bot > 0 && merc > 0 && GetClientTeam(merc) == view_as<int>(TFTeam_Red));
    if (bot > 0 && merc > 0)
    {
        ApplyThreatVariant(bot, Tier_Megacharged);
        int expected = RoundToFloor(float(g_BotBaseHealth[bot]) * 4.5);
        NoteChargeCheck("Megacharged: health 4.5x", GetClientHealth(bot) == expected);
        NoteChargeCheck("Megacharged: the charged maximum is kept", g_RenownChargeMaxHealth[bot] == expected);
        int answered = 0;
        Action hook = OnRenownTierMaxHealth(bot, answered);
        NoteChargeCheck("GetMaxHealth answers the charged maximum (or tf2attributes holds it)", (hook == Plugin_Changed && answered == expected) || g_RenownTierHealthAdded[bot] == expected - g_BotBaseHealth[bot]);
        NoteChargeCheck("Megacharged: size 1.65", ChargeNear(GetRenownTestScale(bot), 1.65));
        NoteChargeCheck("Megacharged: no outline", FindRenownChargeTestOutline(bot) == -1);
        NoteChargeCheck("Megacharged: an Unusual particle", IsRenownChargeTestEntity(g_RenownChargeParticle[bot], "info_particle_system"));
        int r, g, b, a;
        GetEntityRenderColor(bot, r, g, b, a);
        NoteChargeCheck("Megacharged: gold tint", r == 255 && g == 215 && b == 0);

        float damage = 100.0;
        bool changed = ApplyRenownTierDamage(merc, bot, damage);
        NoteChargeCheck("Megacharged hits a merc 1.75x", changed && ChargeNear(damage, 175.0));
        SetEntProp(bot, Prop_Send, "m_bIsMiniBoss", 1);
        damage = 100.0;
        ApplyRenownTierDamage(merc, bot, damage);
        NoteChargeCheck("a Megacharged giant hits 1.5x (cap)", ChargeNear(damage, 150.0));
        SetEntProp(bot, Prop_Send, "m_bIsMiniBoss", 0);
        damage = 100.0;
        ApplyRenownTierDamage(bot, merc, damage);
        NoteChargeCheck("a merc's damage to a robot is not scaled", ChargeNear(damage, 100.0));

        ApplyThreatVariant(bot, Tier_Overcharged);
        damage = 100.0;
        ApplyRenownTierDamage(merc, bot, damage);
        NoteChargeCheck("Overcharged hits a merc 1.3x", ChargeNear(damage, 130.0));
        NoteChargeCheck("re-charged: still one particle", IsRenownChargeTestEntity(g_RenownChargeParticle[bot], "info_particle_system"));
        NoteChargeCheck("re-charged: still no outline", FindRenownChargeTestOutline(bot) == -1);

        // What HandleExistingBotSpawn does when the bot plays its next robot.
        ClearRenownTierBonus(bot);
        g_BotTier[bot] = view_as<int>(Tier_Civilian);
        GetEntityRenderColor(bot, r, g, b, a);
        NoteChargeCheck("next robot: no tint", r == 255 && g == 255 && b == 255);
        NoteChargeCheck("next robot: no particle", g_RenownChargeParticle[bot] == 0);
        NoteChargeCheck("next robot: no charged maximum", g_RenownTierMaxHealth[bot] == 0 && g_RenownChargeMaxHealth[bot] == 0 && g_RenownTierHealthAdded[bot] == 0);
        answered = 0;
        NoteChargeCheck("next robot: GetMaxHealth is TF2's own", OnRenownTierMaxHealth(bot, answered) == Plugin_Continue);
        damage = 100.0;
        NoteChargeCheck("next robot: stock damage", !ApplyRenownTierDamage(merc, bot, damage) && ChargeNear(damage, 100.0));
    }
    KickRenownChargeTestClient(bot);
    KickRenownChargeTestClient(merc);
    AssertChargeChecks(bot > 0 && merc > 0 ? 19 : 1);
}

// A Chaos kill leaves its Spell Shards on the floor as one of the moonbase
// crystals Titan used, remembered as a shard drop worth all ten.
public void RenownTest_ShardCrystal()
{
    float origin[3];
    AssertEq("no crystal for no shards", CreateRenownShardCrystal(origin, 0), -1);
    int crystal = CreateRenownShardCrystal(origin, RENOWN_CHAOS_KILL_SHARDS);
    AssertTrue("a crystal pickup was made", crystal > 0 && IsValidEntity(crystal));
    if (crystal <= 0 || !IsValidEntity(crystal))
    {
        return;
    }
    char name[64], model[PLATFORM_MAX_PATH];
    GetEntPropString(crystal, Prop_Data, "m_iName", name, sizeof(name));
    GetEntPropString(crystal, Prop_Data, "m_ModelName", model, sizeof(model));
    AssertTrue("named as a shard drop", StrEqual(name, "renown_shard_drop"));
    AssertTrue("wears a moonbase crystal", StrEqual(model, MDL_SHARD_CRYSTALS[0]) || StrEqual(model, MDL_SHARD_CRYSTALS[1]));
    int record = FindDropRecord(crystal);
    AssertTrue("remembered as a drop", record != -1);
    if (record != -1)
    {
        AssertEq("pays Spell Shards", g_Drops.Get(record, 1), view_as<int>(Drop_SpellShards));
        AssertEq("pays all ten", g_Drops.Get(record, 4), RENOWN_CHAOS_KILL_SHARDS);
    }
    AssertRenownDropIsNoFlag("a crystal", crystal);
    RemoveDropRecord(crystal);
    AcceptEntityInput(crystal, "Kill");

    int token = CreateRenownBonusPack(origin, Drop_ClassToken, TokenTier_Freelance, 0);
    AssertTrue("a token pickup was made", token > 0 && IsValidEntity(token));
    if (token > 0 && IsValidEntity(token))
    {
        AssertRenownDropIsNoFlag("a token", token);
        RemoveDropRecord(token);
        AcceptEntityInput(token, "Kill");
    }
}

// Every flag on the map is an intelligence icon on everyone's MvM HUD.
void AssertRenownDropIsNoFlag(const char[] what, int drop)
{
    char classname[64], line[96];
    GetEntityClassname(drop, classname, sizeof(classname));
    FormatEx(line, sizeof(line), "%s is TF2's plain pickup, not a flag", what);
    AssertTrue(line, StrEqual(classname, RENOWN_DROP_CLASS));
    FormatEx(line, sizeof(line), "%s is left to Renown: TF2's own pickup never runs", what);
    AssertTrue(line, OnBonusDropTouch(drop, 1) == Plugin_Handled);
}

// Each trait sets its state and clears it again; the roll is two distinct.
public void RenownTest_ChaosTraits()
{
    bool distinct = true;
    int seen = 0;
    for (int roll = 0; roll < 500; roll++)
    {
        int traits = RollRenownChaosTraits();
        int bits = 0;
        for (int trait = 0; trait < view_as<int>(Chaos_Count); trait++)
        {
            bits += (traits >> trait) & 1;
        }
        distinct = distinct && bits == 2 && traits < (1 << view_as<int>(Chaos_Count));
        seen |= traits;
    }
    AssertTrue("every roll is two different traits", distinct);
    AssertEq("all eight traits come up", seen, (1 << view_as<int>(Chaos_Count)) - 1);
    AssertTrue("blast: 150 at the centre", ChargeNear(GetRenownChaosBlastDamage(0.0), 150.0));
    AssertTrue("blast: 75 at the edge", ChargeNear(GetRenownChaosBlastDamage(RENOWN_CHAOS_VOLATILE_RADIUS), 75.0));
    AssertTrue("blast: nothing past the edge", ChargeNear(GetRenownChaosBlastDamage(RENOWN_CHAOS_VOLATILE_RADIUS + 1.0), 0.0));
    AssertTrue("blast: the world covers a merc", RenownChaosBlastCover(0, MASK_SOLID_BRUSHONLY));
    AssertFalse("blast: a player's body never covers", RenownChaosBlastCover(1, MASK_SOLID_BRUSHONLY));

    int bot = CreateRenownTestRobot("Renown Test Chaos Robot", false, 1.0);
    int merc = CreateRenownTestChargeMerc();
    bool ready = bot > 0 && merc > 0 && GetClientTeam(merc) == view_as<int>(TFTeam_Red);
    NoteChargeCheck("a robot and a merc stand-in joined", ready);
    if (ready)
    {
        ApplyThreatVariant(bot, Tier_Chaos);
        int maxHealth = g_RenownChargeMaxHealth[bot];
        NoteChargeCheck("Chaos: Megacharged health", maxHealth == RoundToFloor(float(g_BotBaseHealth[bot]) * 4.5));
        NoteChargeCheck("Chaos: two traits rolled", g_RenownChaosTraits[bot] != 0 && IsRenownChaosRobot(bot));
        char names[96];
        SetRenownChaosTraits(bot, (1 << view_as<int>(Chaos_Vampiric)) | (1 << view_as<int>(Chaos_Ironclad)));
        FormatRenownChaosTraits(bot, names, sizeof(names));
        NoteChargeCheck("the traits read Vampiric and Ironclad", StrEqual(names, "Vampiric and Ironclad"));

        // Vampiric: half of a hit heals it.
        SetRenownChaosTraits(bot, 1 << view_as<int>(Chaos_Vampiric));
        SetEntityHealth(bot, 100);
        float damage = 80.0;
        int type = DMG_BULLET;
        ApplyRenownChaosDamage(merc, bot, damage, type);
        NoteChargeCheck("Vampiric heals 50% of its hit", GetClientHealth(bot) == 140);
        NoteChargeCheck("not Hexed: the merc is not marked", !TF2_IsPlayerInCondition(merc, TFCond_MarkedForDeath));

        // Regenerating: 2% of its maximum a second.
        SetRenownChaosTraits(bot, 1 << view_as<int>(Chaos_Regenerating));
        SetEntityHealth(bot, 100);
        TickRenownChaosRobot(bot, GetGameTime());
        NoteChargeCheck("Regenerating heals 2% a second", GetClientHealth(bot) == 100 + RoundToCeil(float(maxHealth) * 0.02));

        // Ironclad: 35% less and no knockback.
        SetRenownChaosTraits(bot, 1 << view_as<int>(Chaos_Ironclad));
        damage = 100.0;
        type = DMG_BULLET;
        bool changed = ApplyRenownChaosDamage(bot, merc, damage, type);
        NoteChargeCheck("Ironclad takes 35% less", changed && ChargeNear(damage, 65.0));
        NoteChargeCheck("Ironclad is not knocked back", (type & DMG_PREVENT_PHYSICS_FORCE) != 0);

        // Haste, Uber Pulse and Kritz Bursts are TF2 conditions.
        SetRenownChaosTraits(bot, (1 << view_as<int>(Chaos_Haste)) | (1 << view_as<int>(Chaos_UberPulse)) | (1 << view_as<int>(Chaos_Kritz)));
        NoteChargeCheck("Haste: speed boost on", TF2_IsPlayerInCondition(bot, TFCond_SpeedBuffAlly));
        NoteChargeCheck("Uber Pulse: not before 15 s", !TF2_IsPlayerInCondition(bot, TFCond_Ubercharged));
        TickRenownChaosRobot(bot, GetGameTime() + RENOWN_CHAOS_PULSE_EVERY + 1.0);
        NoteChargeCheck("Uber Pulse: uber after 15 s", TF2_IsPlayerInCondition(bot, TFCond_Ubercharged));
        NoteChargeCheck("Kritz Bursts: crits after 10 s", TF2_IsPlayerInCondition(bot, TFCond_Kritzkrieged));
        ClearRenownTierBonus(bot);
        NoteChargeCheck("cleared: no speed boost", !TF2_IsPlayerInCondition(bot, TFCond_SpeedBuffAlly));
        NoteChargeCheck("cleared: no uber", !TF2_IsPlayerInCondition(bot, TFCond_Ubercharged));
        NoteChargeCheck("cleared: no crits", !TF2_IsPlayerInCondition(bot, TFCond_Kritzkrieged));
        NoteChargeCheck("cleared: no traits", g_RenownChaosTraits[bot] == 0 && !IsRenownChaosRobot(bot));

        // Hexed: the merc it hits is Marked for Death.
        ApplyThreatVariant(bot, Tier_Chaos);
        SetRenownChaosTraits(bot, 1 << view_as<int>(Chaos_Hexed));
        damage = 10.0;
        type = DMG_BULLET;
        ApplyRenownChaosDamage(merc, bot, damage, type);
        NoteChargeCheck("Hexed marks the merc for death", TF2_IsPlayerInCondition(merc, TFCond_MarkedForDeath));
        TF2_RemoveCondition(merc, TFCond_MarkedForDeath);

        // Volatile: the trait is cleared at death; the blast hurts a merc.
        SetRenownChaosTraits(bot, 1 << view_as<int>(Chaos_Volatile));
        NoteChargeCheck("Volatile set", HasRenownChaosTrait(bot, Chaos_Volatile));
        ForgetRenownChaosTraits(bot);
        NoteChargeCheck("Volatile cleared", !HasRenownChaosTrait(bot, Chaos_Volatile));
        // The blast is checked twice: what it hands TF2 (a hook on the merc
        // sees the damage before TF2 applies it) and the health TF2 leaves.
        StripRenownTestShields(merc, RENOWN_TEST_TAG);
        SetEntityHealth(merc, 300);
        float origin[3];
        GetClientAbsOrigin(merc, origin);
        origin[2] += 40.0;
        g_RenownChaosTestBlastDamage = 0.0;
        g_RenownChaosTestBlastType = 0;
        SDKHook(merc, SDKHook_OnTakeDamage, OnRenownChaosTestMercDamage);
        int hit = RenownChaosBlast(origin);
        SDKUnhook(merc, SDKHook_OnTakeDamage, OnRenownChaosTestMercDamage);
        int left = GetClientHealth(merc);
        // The blast point is inside the merc's own body: a body never covers.
        NoteChargeCheck("the blast reaches the merc at its centre", hit >= 1);
        char handCheck[96];
        FormatEx(handCheck, sizeof(handCheck), "the blast hands TF2 150 blast damage (got %.1f, type %d)", g_RenownChaosTestBlastDamage, g_RenownChaosTestBlastType);
        NoteChargeCheck(handCheck, ChargeNear(g_RenownChaosTestBlastDamage, RENOWN_CHAOS_VOLATILE_DAMAGE) && (g_RenownChaosTestBlastType & DMG_BLAST) != 0);
        char blastCheck[96];
        FormatEx(blastCheck, sizeof(blastCheck), "the merc loses about 150 health (left %d of 300, alive %d)", left, IsPlayerAlive(merc));
        NoteChargeCheck(blastCheck, left >= 140 && left <= 160);

        // A Chaos robot of a bot that is a stock robot now keeps nothing.
        ApplyThreatVariant(bot, Tier_Chaos);
        ClearRenownTierBonus(bot);
        g_BotTier[bot] = view_as<int>(Tier_Civilian);
        NoteChargeCheck("next robot: no Chaos traits", g_RenownChaosTraits[bot] == 0);
        NoteChargeCheck("next robot: no look", g_RenownChargeParticle[bot] == 0 && !g_RenownChargeTinted[bot]);
    }
    KickRenownChargeTestClient(bot);
    KickRenownChargeTestClient(merc);
    AssertChargeChecks(ready ? 25 : 1);
}
