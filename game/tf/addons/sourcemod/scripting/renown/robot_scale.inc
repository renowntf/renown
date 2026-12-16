#if defined _RENOWN_ROBOT_SCALE_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_SCALE_INCLUDED

// Robots scale with the squad and with modifiers that make mercs stronger,
// such as x10 (#123). Six defenders play a mission as designed. Each one more
// gives the robots and Tanks more health and the robots more damage, each one
// fewer takes the same step off, down to a floor:
//
//   squad     1 + step x (defenders - base), at least the floor
//   robots    squad x every active modifier's own factor, at most the cap
//
// TF2's own population multipliers carry it, so a robot spawns with the real
// health and nothing is patched: tf_populator_health_multiplier as a robot or
// Tank spawns, tf_populator_damage_multiplier on every robot hit. A change in
// the middle of a wave therefore reaches the robots that spawn after it.
//
// Every mode that runs TF2's population: Missions, Expeditions with their
// Raid, Escort and Gauntlet, and Attack on Teufort's routes, whose own
// missions are the base. A defender is a merc or a Defender Bot in a merc's
// seat (squad_fill.inc): the bots fill a Mission up to what it was made for.
// In Invasion the mercs are the robots and fight RED's Defender Bots, which
// no population spawns: their hits carry the factors instead
// (ApplyRenownInvasionScale).

#define RENOWN_SCALE_RULE_LENGTH 48
#define RENOWN_SCALE_RULES 16

ConVar g_CvarScale;
ConVar g_CvarScaleBase;
ConVar g_CvarScaleHealthStep;
ConVar g_CvarScaleDamageStep;
ConVar g_CvarScaleFloor;
ConVar g_CvarScaleHealthCap;
ConVar g_CvarScaleDamageCap;
ConVar g_CvarScaleModifiers;
#if defined RENOWN_ROBOT_TEST
// The self-test plays a squad of this many without that many players.
ConVar g_CvarScaleTestSquad;
#endif

int g_RenownScaleSquad;
float g_RenownScaleHealth = 1.0;
float g_RenownScaleDamage = 1.0;
// TF2's multipliers hold Renown's values and go back to 1 when it stops.
bool g_RenownScaleSet;
// What the last chat line said, for the endless runs.
int g_RenownScaleToldHealth = 100;
int g_RenownScaleToldDamage = 100;

void CreateRenownRobotScaleConVars()
{
    g_CvarScale = CreateConVar("renown_robot_scale", "1", "Robots scale with the squad's size and with modifiers such as x10 (0 = off)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarScaleBase = CreateConVar("renown_robot_scale_base", "6", "Defenders a mission is made for: this many meet stock robots", FCVAR_NOTIFY, true, 1.0, true, 32.0);
    g_CvarScaleHealthStep = CreateConVar("renown_robot_scale_health", "0.12", "Robot and Tank health added for each defender over the base and taken off for each one under it (0.12 = 12%)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarScaleDamageStep = CreateConVar("renown_robot_scale_damage", "0.05", "Robot damage added for each defender over the base and taken off for each one under it (0.05 = 5%)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarScaleFloor = CreateConVar("renown_robot_scale_floor", "0.5", "Least share of stock health and damage a small squad's robots keep", FCVAR_NOTIFY, true, 0.1, true, 1.0);
    g_CvarScaleHealthCap = CreateConVar("renown_robot_scale_health_cap", "10", "Most health scaling gives a robot or Tank, as a multiple of stock", FCVAR_NOTIFY, true, 1.0, true, 100.0);
    g_CvarScaleDamageCap = CreateConVar("renown_robot_scale_damage_cap", "2.5", "Most damage scaling gives a robot, as a multiple of stock", FCVAR_NOTIFY, true, 1.0, true, 20.0);
    g_CvarScaleModifiers = CreateConVar("renown_robot_scale_modifiers", "x10:2.5:1.25 wild_magic:1.2:1", "Robots under a modifier, as id:health:damage with spaces between, on top of the squad's size", FCVAR_NOTIFY);
#if defined RENOWN_ROBOT_TEST
    g_CvarScaleTestSquad = CreateConVar("renown_robot_scale_test_squad", "0", "Self-test only: scale the robots for this many defenders (0 = the real count)", 0, true, 0.0, true, 32.0);
#endif
}

// The squad's factor. Nobody there yet: stock robots.
float RenownSquadScale(int squad, int base, float step, float lowest)
{
    if (squad <= 0)
    {
        return 1.0;
    }
    float scale = 1.0 + step * float(squad - base);
    return scale < lowest ? lowest : scale;
}

// One modifier's factors from "id:health:damage ...". False when the list
// does not name it or its numbers are not above 0.
bool ReadRenownModifierScale(const char[] list, const char[] id, float &health, float &damage)
{
    char clean[256];
    strcopy(clean, sizeof(clean), list);
    ReplaceString(clean, sizeof(clean), ",", " ");
    char rules[RENOWN_SCALE_RULES][RENOWN_SCALE_RULE_LENGTH];
    int count = ExplodeString(clean, " ", rules, sizeof(rules), sizeof(rules[]));
    for (int index = 0; index < count; index++)
    {
        char parts[3][RENOWN_SCALE_RULE_LENGTH];
        if (ExplodeString(rules[index], ":", parts, sizeof(parts), sizeof(parts[])) != 3 || !StrEqual(parts[0], id, false))
        {
            continue;
        }
        float first = StringToFloat(parts[1]);
        float second = StringToFloat(parts[2]);
        if (first <= 0.0 || second <= 0.0)
        {
            return false;
        }
        health = first;
        damage = second;
        return true;
    }
    return false;
}

// Every active modifier's factors together. Returns the first one that
// changes the robots, or Modifier_Count.
RenownModifier GetRenownModifierScale(float &health, float &damage)
{
    health = 1.0;
    damage = 1.0;
    RenownModifier named = Modifier_Count;
    // Invasion's mercs are robots: x10 and the spell rules give them nothing.
    if (g_RenownModifierBits == 0 || g_RenownInvasion)
    {
        return named;
    }
    char list[256];
    g_CvarScaleModifiers.GetString(list, sizeof(list));
    for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
    {
        float moreHealth, moreDamage;
        if (!RenownModifierActive(view_as<RenownModifier>(index)) || !ReadRenownModifierScale(list, g_RenownModifierIds[index], moreHealth, moreDamage))
        {
            continue;
        }
        health *= moreHealth;
        damage *= moreDamage;
        if (named == Modifier_Count)
        {
            named = view_as<RenownModifier>(index);
        }
    }
    return named;
}

bool IsRenownRobotScaleOn()
{
    return g_CvarScale.BoolValue && IsRenownMvmRuntime();
}

int CountRenownScaleSquad()
{
#if defined RENOWN_ROBOT_TEST
    if (g_CvarScaleTestSquad.IntValue > 0)
    {
        return g_CvarScaleTestSquad.IntValue;
    }
#endif
    int squad;
    for (int client = 1; client <= MaxClients; client++)
    {
        // In Invasion the bots on the mercs' team are the mission's robots.
        if (IsRenownRobotMerc(client) || (!g_RenownInvasion && IsRenownSquadFillBot(client)))
        {
            squad++;
        }
    }
    return squad;
}

// Works the factors out and gives them to TF2. Every rules tick, so a merc who
// joins, a new modifier and a reset after sv_cheats are all followed.
void TickRenownRobotScale()
{
    if (!IsRenownRobotScaleOn())
    {
        ResetRenownRobotScale();
        return;
    }
    int squad = CountRenownScaleSquad();
    float health, damage;
    GetRenownModifierScale(health, damage);
    health *= RenownSquadScale(squad, g_CvarScaleBase.IntValue, g_CvarScaleHealthStep.FloatValue, g_CvarScaleFloor.FloatValue);
    damage *= RenownSquadScale(squad, g_CvarScaleBase.IntValue, g_CvarScaleDamageStep.FloatValue, g_CvarScaleFloor.FloatValue);
    health = health > g_CvarScaleHealthCap.FloatValue ? g_CvarScaleHealthCap.FloatValue : health;
    damage = damage > g_CvarScaleDamageCap.FloatValue ? g_CvarScaleDamageCap.FloatValue : damage;
    SetRenownPopulatorScale(g_RenownInvasion ? 1.0 : health, g_RenownInvasion ? 1.0 : damage);
    if (squad == g_RenownScaleSquad && health == g_RenownScaleHealth && damage == g_RenownScaleDamage)
    {
        return;
    }
    g_RenownScaleSquad = squad;
    g_RenownScaleHealth = health;
    g_RenownScaleDamage = damage;
    // In whole percent, as the chat line: SourceMod's %.2f cuts 0.76 to 0.75.
    LogMessage("Renown: robots at %d%% health and %d%% damage for a squad of %d", RoundToNearest(health * 100.0), RoundToNearest(damage * 100.0), squad);
    RenownTrace("robot_scale", "squad=%d health=%d damage=%d", squad, RoundToNearest(health * 100.0), RoundToNearest(damage * 100.0));
}

void SetRenownPopulatorScale(float health, float damage)
{
    ConVar healthCvar = FindConVar("tf_populator_health_multiplier");
    ConVar damageCvar = FindConVar("tf_populator_damage_multiplier");
    if (healthCvar != null && healthCvar.FloatValue != health)
    {
        healthCvar.SetFloat(health);
    }
    if (damageCvar != null && damageCvar.FloatValue != damage)
    {
        damageCvar.SetFloat(damage);
    }
    g_RenownScaleSet = true;
}

// Scaling is off here, or the plugin unloads: stock robots again.
void ResetRenownRobotScale()
{
    g_RenownScaleSquad = 0;
    g_RenownScaleHealth = 1.0;
    g_RenownScaleDamage = 1.0;
    if (g_RenownScaleSet)
    {
        SetRenownPopulatorScale(1.0, 1.0);
        g_RenownScaleSet = false;
    }
}

// Invasion: RED's Defender Bots are who the mercs fight. A hit on one counts
// for less (or more, for a small squad) and its own hits do the robots' share.
bool ApplyRenownInvasionScale(int victim, int attacker, float &damage)
{
    if (!g_RenownInvasion || victim == attacker || (g_RenownScaleHealth == 1.0 && g_RenownScaleDamage == 1.0))
    {
        return false;
    }
    int red = view_as<int>(TFTeam_Red);
    if (IsRenownFillBotOnTeam(victim, red))
    {
        damage /= g_RenownScaleHealth;
        return true;
    }
    if (IsRenownFillBotOnTeam(attacker, red))
    {
        damage *= g_RenownScaleDamage;
        return true;
    }
    return false;
}

// A wave starts: one line when the robots are not stock. An endless run has a
// wave start every few seconds, so there only a change is news.
void AnnounceRenownRobotScale()
{
    TickRenownRobotScale();
    int health = RoundToNearest(g_RenownScaleHealth * 100.0);
    int damage = RoundToNearest(g_RenownScaleDamage * 100.0);
    bool changed = health != g_RenownScaleToldHealth || damage != g_RenownScaleToldDamage;
    g_RenownScaleToldHealth = health;
    g_RenownScaleToldDamage = damage;
    if ((health == 100 && damage == 100) || (!changed && IsRenownOneWaveRun()))
    {
        return;
    }
    if (g_RenownInvasion)
    {
        RenownChatAll("RED at {value}%d%%{reset} health, {value}%d%%{reset} damage for a squad of %d", health, damage, g_RenownScaleSquad);
        return;
    }
    float moreHealth, moreDamage;
    RenownModifier modifier = GetRenownModifierScale(moreHealth, moreDamage);
    if (modifier != Modifier_Count)
    {
        RenownChatAll("Robots at {value}%d%%{reset} health, {value}%d%%{reset} damage with %s", health, damage, g_RenownModifierLabels[modifier]);
        return;
    }
    RenownChatAll("Robots at {value}%d%%{reset} health, {value}%d%%{reset} damage for a squad of %d", health, damage, g_RenownScaleSquad);
}
