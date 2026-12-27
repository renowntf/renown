#if defined _RENOWN_CHARGE_INCLUDED
    #endinput
#endif
#define _RENOWN_CHARGE_INCLUDED

// Charged robots, like mo.co's Overcharged, Megacharged and Chaos monsters.
// In Expeditions only, a robot the mission spawns can roll a charge class:
// bigger, tougher, harder hitting and better paid. Sentry Busters and bosses
// never do. Tables in common.inc, the look, chat lines and bounty in
// charge_look.inc, Chaos traits in chaos.inc.
//
//   Overcharged  size 1.3x, health 2x, damage 1.3x, fires 10% faster
//   Megacharged  size 1.65x, health 4.5x, damage 1.75x, fires 30% faster,
//                moves 15% faster
//   Chaos        Megacharged, plus two different Chaos traits
//
// Nothing here is sold or bought: it is combat for robots only.

// Caps on a charged robot's size, and on a giant's health and damage factor.
#define RENOWN_TIER_MAX_SCALE 1.9
#define RENOWN_TIER_MAX_GIANT_SCALE 2.2
#define RENOWN_TIER_MAX_GIANT_HEALTH 3.0
#define RENOWN_TIER_MAX_GIANT_DAMAGE 1.5
// Charged robots per thousand: at wave 1, more each wave after, and at most.
#define RENOWN_CHARGE_PER_MILLE_START 110
#define RENOWN_CHARGE_PER_MILLE_STEP 9
#define RENOWN_CHARGE_PER_MILLE_CAP 280
// Of the charged robots, in percent: Overcharged, Megacharged; the rest Chaos.
#define RENOWN_CHARGE_OVER_SHARE 85
#define RENOWN_CHARGE_MEGA_SHARE 12
#define RENOWN_THREAT_NOTICE_INTERVAL 10.0
// The Australium bars a Chaos robot's crystal pays (game-data robot-charge.ts
// "bars"); the API sets the amount, this is what the crystal shows.
#define RENOWN_CHAOS_KILL_BARS 2

// What this plugin added to each robot (extra max health, a move speed
// factor), so the next robot the same bot plays does not inherit it.
int g_RenownTierHealthAdded[MAXPLAYERS + 1];
float g_RenownTierSpeedFactor[MAXPLAYERS + 1];
// Without tf2attributes: the charged maximum, answered to TF2 through the
// GetMaxHealth hook so the extra health is real health, not overheal that
// drains away. 0 = not charged.
int g_RenownTierMaxHealth[MAXPLAYERS + 1];
// The charged maximum either way (Regenerating and Vampiric heal up to it).
int g_RenownChargeMaxHealth[MAXPLAYERS + 1];

// Whether this run rolls charge classes: Expeditions only, the one untimed
// mode. Missions, Blitz and Elite Ops are timed and ranked, and a bigger,
// tougher robot there would change the clear time by luck.
bool RenownRareGradesActive()
{
    return g_Mode == Mode_Expedition;
}

public Action Timer_ApplyThreatTier(Handle timer, any userid)
{
    int bot = GetClientOfUserId(userid);
    if (!g_RunActive || bot < 1 || !IsClientInGame(bot) || !IsPlayerAlive(bot) || GetClientTeam(bot) != RenownRobotTeam())
    {
        return Plugin_Stop;
    }
    // Sentry Busters and boss robots keep what their mission gave them: a
    // bigger Buster still blows up the same, and a boss has its own fight.
    if (IsRenownTierExempt(bot) || !RenownRareGradesActive())
    {
        return Plugin_Stop;
    }
    RenownTier tier = ApplyRenownEliteSurge(GetRandomTier());
    if (tier == Tier_Civilian)
    {
        return Plugin_Stop;
    }
    ApplyThreatVariant(bot, tier);
    AnnounceRenownChargedRobot(bot, tier);
    return Plugin_Stop;
}

bool IsRenownTierExempt(int bot)
{
    bool bossBar = HasEntProp(bot, Prop_Send, "m_bUseBossHealthBar") && GetEntProp(bot, Prop_Send, "m_bUseBossHealthBar") != 0;
    char icon[64];
    if (HasEntProp(bot, Prop_Send, "m_iszClassIcon"))
    {
        GetEntPropString(bot, Prop_Send, "m_iszClassIcon", icon, sizeof(icon));
    }
    return IsRenownTierExemptRobot(icon, bossBar);
}

// The rule itself: a boss (it has the boss health bar) and a Sentry Buster
// (known by its wave bar icon) are never charged.
bool IsRenownTierExemptRobot(const char[] icon, bool bossBar)
{
    return bossBar || StrContains(icon, "sentry_buster", false) != -1;
}

bool IsRenownGiantRobot(int bot)
{
    return HasEntProp(bot, Prop_Send, "m_bIsMiniBoss") && GetEntProp(bot, Prop_Send, "m_bIsMiniBoss") != 0;
}

// Most robots are stock. At wave 1 about 1 robot in 9 is charged, each wave
// adds a little, up to about 1 in 3.6 from wave 20. A Gauntlet rolls
// by its own wave, every other Expedition as wave 1 (exp_endless.inc). Of the charged ones 85%
// are Overcharged, 12% Megacharged and 3% Chaos.
// An Overcharge Storm (surges.inc) makes them 3x as common and stronger.
RenownTier GetRandomTier()
{
    int perMille = GetRenownChargePerMille(GetRenownDifficultyWave());
    bool storm = IsRenownStormActive();
    if (storm)
    {
        perMille = GetRenownStormChargePerMille(perMille);
    }
    if (GetRandomInt(1, 1000) > perMille)
    {
        return Tier_Civilian;
    }
    int roll = GetRandomInt(1, 100);
    return storm ? GetRenownStormChargeForRoll(roll) : GetRenownChargeForRoll(roll);
}

int GetRenownChargePerMille(int wave)
{
    int perMille = RENOWN_CHARGE_PER_MILLE_START + (wave > 1 ? (wave - 1) * RENOWN_CHARGE_PER_MILLE_STEP : 0);
    return perMille > RENOWN_CHARGE_PER_MILLE_CAP ? RENOWN_CHARGE_PER_MILLE_CAP : perMille;
}

// roll is 1 to 100.
RenownTier GetRenownChargeForRoll(int roll)
{
    if (roll <= RENOWN_CHARGE_OVER_SHARE)
    {
        return Tier_Overcharged;
    }
    if (roll <= RENOWN_CHARGE_OVER_SHARE + RENOWN_CHARGE_MEGA_SHARE)
    {
        return Tier_Megacharged;
    }
    return Tier_Chaos;
}

// One class higher, Chaos at most (the Elite Surge modifier, playlist.inc).
RenownTier RaiseRenownCharge(RenownTier tier, int classes)
{
    int raised = view_as<int>(tier) + classes;
    if (raised > view_as<int>(Tier_Chaos))
    {
        raised = view_as<int>(Tier_Chaos);
    }
    return view_as<RenownTier>(raised < 0 ? 0 : raised);
}

float GetRenownChargeDamageFactor(RenownTier tier, bool giant)
{
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return 1.0;
    }
    float factor = g_TierDamage[tier];
    return giant && factor > RENOWN_TIER_MAX_GIANT_DAMAGE ? RENOWN_TIER_MAX_GIANT_DAMAGE : factor;
}

float GetRenownChargeHealthFactor(RenownTier tier, bool giant)
{
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return 1.0;
    }
    float factor = g_TierHealth[tier];
    return giant && factor > RENOWN_TIER_MAX_GIANT_HEALTH ? RENOWN_TIER_MAX_GIANT_HEALTH : factor;
}

// On top of what the mission gave (a giant is already 1.75x), with a cap so a
// charged giant still fits through the map's doors. A robot the mission made
// bigger than the cap keeps its own size.
float GetRenownChargeScale(float current, RenownTier tier, bool giant)
{
    if (current <= 0.0)
    {
        current = 1.0;
    }
    if (tier < Tier_Civilian || tier >= Tier_Count)
    {
        return current;
    }
    float scale = current * g_TierScale[tier];
    float maxScale = giant ? RENOWN_TIER_MAX_GIANT_SCALE : RENOWN_TIER_MAX_SCALE;
    if (maxScale < current)
    {
        maxScale = current;
    }
    return scale > maxScale ? maxScale : scale;
}

// A charged robot hits mercs harder. Called from OnTakeDamage on every client.
bool ApplyRenownTierDamage(int victim, int attacker, float &damage)
{
    if (attacker < 1 || attacker > MaxClients || victim == attacker || !IsThreatClient(attacker))
    {
        return false;
    }
    if (victim < 1 || victim > MaxClients || !IsClientInGame(victim) || GetClientTeam(victim) != RenownMercTeam())
    {
        return false;
    }
    RenownTier tier = GetThreatTier(attacker);
    if (tier <= Tier_Civilian)
    {
        return false;
    }
    damage *= GetRenownChargeDamageFactor(tier, IsRenownGiantRobot(attacker));
    return true;
}

public Action OnRenownTierMaxHealth(int entity, int &maxhealth)
{
    if (entity < 1 || entity > MaxClients || g_RenownTierMaxHealth[entity] <= 0)
    {
        return Plugin_Continue;
    }
    maxhealth = g_RenownTierMaxHealth[entity];
    return Plugin_Changed;
}

int GetRenownChargeMaxHealth(int client)
{
    if (g_RenownChargeMaxHealth[client] > 0)
    {
        return g_RenownChargeMaxHealth[client];
    }
    int maxHealth = HasEntProp(client, Prop_Data, "m_iMaxHealth") ? GetEntProp(client, Prop_Data, "m_iMaxHealth") : 0;
    return maxHealth > 0 ? maxHealth : 100;
}

void ApplyThreatVariant(int client, RenownTier tier)
{
    if (tier < Tier_Civilian || tier >= Tier_Count || !IsClientInGame(client) || !IsFakeClient(client))
    {
        return;
    }
    g_BotTier[client] = view_as<int>(tier);
    bool giant = IsRenownGiantRobot(client);

    // The input, not the netprop alone: it also grows the collision hull.
    float current = HasEntProp(client, Prop_Send, "m_flModelScale") ? GetEntPropFloat(client, Prop_Send, "m_flModelScale") : 1.0;
    char scaleText[32];
    FormatEx(scaleText, sizeof(scaleText), "%.3f 0", GetRenownChargeScale(current, tier, giant));
    SetVariantString(scaleText);
    AcceptEntityInput(client, "SetModelScale");

    // Health: this life's own maximum (read fresh, a bot is reused for many
    // robots), times the class, capped lower for giants. m_iMaxHealth is the
    // class's stock maximum; the robot spawned with what its popfile and
    // TF2's tf_populator_health_multiplier (squad scaling, x10) gave it, so
    // the larger of the two keeps a charged robot above a plain one (#123).
    int maxHealth = HasEntProp(client, Prop_Data, "m_iMaxHealth") ? GetEntProp(client, Prop_Data, "m_iMaxHealth") : 0;
    int spawnHealth = GetClientHealth(client);
    if (spawnHealth > maxHealth)
    {
        maxHealth = spawnHealth;
    }
    if (maxHealth < 1)
    {
        maxHealth = 100;
    }
    g_BotBaseHealth[client] = maxHealth;
    int health = RoundToFloor(float(maxHealth) * GetRenownChargeHealthFactor(tier, giant));
    if (health < 1)
    {
        health = 1;
    }
    g_RenownChargeMaxHealth[client] = health;
    AddRenownTierHealth(client, health - maxHealth);
    if (g_RenownTierHealthAdded[client] == 0 && health > maxHealth)
    {
        // No tf2attributes: raise the maximum through the hook instead.
        g_RenownTierMaxHealth[client] = health;
        SDKUnhook(client, SDKHook_GetMaxHealth, OnRenownTierMaxHealth);
        SDKHook(client, SDKHook_GetMaxHealth, OnRenownTierMaxHealth);
    }
    SetEntProp(client, Prop_Data, "m_iHealth", health);
    SetEntProp(client, Prop_Send, "m_iHealth", health);

    ApplyRenownChargeLook(client, tier);
    ApplyThreatCombatAttributes(client, tier);
    ApplyRenownChaosTraits(client, tier);
    UpdateRenownRobotLabel(client);
}

void AddRenownTierHealth(int client, int extra)
{
#if defined _tf2attributes_included
    if (extra <= 0 || !LibraryExists("tf2attributes"))
    {
        g_RenownTierHealthAdded[client] = 0;
        return;
    }
    float current = 0.0;
    Address attribute = TF2Attrib_GetByName(client, "max health additive bonus");
    if (attribute != Address_Null)
    {
        current = TF2Attrib_GetValue(attribute);
    }
    TF2Attrib_SetByName(client, "max health additive bonus", current + float(extra));
    g_RenownTierHealthAdded[client] = extra;
#else
    g_RenownTierHealthAdded[client] = 0;
#endif
}

// Every bot spawn: the robot this bot plays now starts stock.
void ClearRenownTierBonus(int client)
{
    g_RenownTierMaxHealth[client] = 0;
    g_RenownChargeMaxHealth[client] = 0;
    ClearRenownChargeLook(client);
    ClearRenownChaosTraits(client);
#if defined _tf2attributes_included
    float speed = g_RenownTierSpeedFactor[client];
    g_RenownTierSpeedFactor[client] = 0.0;
    if (speed > 0.0 && LibraryExists("tf2attributes"))
    {
        DivideRenownAttribute(client, "move speed bonus", speed);
    }
    int added = g_RenownTierHealthAdded[client];
    g_RenownTierHealthAdded[client] = 0;
    if (added <= 0 || !LibraryExists("tf2attributes"))
    {
        return;
    }
    Address attribute = TF2Attrib_GetByName(client, "max health additive bonus");
    if (attribute == Address_Null)
    {
        return;
    }
    // If TF2 already cleared the bot's attributes, there is nothing of ours left.
    float left = TF2Attrib_GetValue(attribute) - float(added);
    if (left <= 0.0)
    {
        TF2Attrib_RemoveByName(client, "max health additive bonus");
    }
    else
    {
        TF2Attrib_SetByName(client, "max health additive bonus", left);
    }
#else
    g_RenownTierHealthAdded[client] = 0;
    g_RenownTierSpeedFactor[client] = 0.0;
#endif
}

// Faster fire and, from Megacharged, faster movement, on top of what the
// mission's attributes already set (a Burst Fire Demo keeps its burst).
// Needs tf2attributes; without it a charged robot keeps its stock pace.
void ApplyThreatCombatAttributes(int client, RenownTier tier)
{
#if defined _tf2attributes_included
    if (!LibraryExists("tf2attributes") || tier <= Tier_Civilian)
    {
        return;
    }
    float fireRate = 1.0 / g_TierFireRate[tier];
    for (int slot = 0; slot < 3; slot++)
    {
        int weapon = GetPlayerWeaponSlot(client, slot);
        if (weapon != -1 && IsValidEntity(weapon))
        {
            MultiplyRenownAttribute(weapon, "fire rate bonus", fireRate);
        }
    }
    float moveSpeed = g_TierMoveSpeed[tier];
    if (moveSpeed != 1.0)
    {
        MultiplyRenownAttribute(client, "move speed bonus", moveSpeed);
        g_RenownTierSpeedFactor[client] = moveSpeed;
    }
#endif
}

#if defined _tf2attributes_included
void MultiplyRenownAttribute(int entity, const char[] name, float factor)
{
    float current = 1.0;
    Address attribute = TF2Attrib_GetByName(entity, name);
    if (attribute != Address_Null)
    {
        current = TF2Attrib_GetValue(attribute);
    }
    TF2Attrib_SetByName(entity, name, current * factor);
}

void DivideRenownAttribute(int entity, const char[] name, float factor)
{
    Address attribute = TF2Attrib_GetByName(entity, name);
    if (attribute == Address_Null)
    {
        return;
    }
    float rest = TF2Attrib_GetValue(attribute) / factor;
    if (rest > 0.999 && rest < 1.001)
    {
        TF2Attrib_RemoveByName(entity, name);
    }
    else
    {
        TF2Attrib_SetByName(entity, name, rest);
    }
}
#endif
