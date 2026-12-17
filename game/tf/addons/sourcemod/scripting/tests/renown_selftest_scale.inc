#if defined _RENOWN_SELFTEST_SCALE_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_SCALE_INCLUDED

// AOT self-test: robots scale with the squad and with modifiers such as x10
// (an entry with "+squad10"). Renown scales as if that many defenders were
// there, and the rest is read off the game's own robots:
//   - the health a stock robot spawns with, against its class's (a robot
//     the mission names, such as a Steel Gauntlet, has its own health);
//   - what one hit of a robot costs the merc, against the same hit with TF2's
//     damage multiplier at 1;
//   - a Tank's health, as a note.
// Included from renown_selftest_modes.inc.

#define SCALE_HIT 400.0

// The squad the entry plays, 0 for the real one.
int g_EntrySquad;
// Renown's last robot_scale trace, in percent.
int g_ScaleSquad;
int g_ScaleHealth;
int g_ScaleDamage;
// Of this wave: the least spawn health over its class's among the stock
// robots, the robots seen and the stock ones, and the hit.
float g_ScaleLeast;
int g_ScaleRobots;
int g_ScaleStock;
int g_ScaleHitScaled;
int g_ScaleHitStock;
// The Tank whose health is noted: the same mission at two squad sizes shows
// what scaling does to it.
int g_ScaleTankRef = INVALID_ENT_REFERENCE;

// "squad10" among the entry's parts.
void ParseEntrySquad()
{
    char parts[8][32];
    int count = ExplodeString(g_EntryMods, ",", parts, sizeof(parts), sizeof(parts[]));
    g_EntrySquad = 0;
    for (int index = 0; index < count; index++)
    {
        if (strncmp(parts[index], "squad", 5) == 0)
        {
            g_EntrySquad = StringToInt(parts[index][5]);
            TakeEntryPart(parts[index]);
            return;
        }
    }
}

void OnScaleMapStart()
{
    g_ScaleSquad = 0;
    g_ScaleHealth = 0;
    g_ScaleDamage = 0;
}

void OnScaleStaticDone()
{
    ServerCommand("renown_robot_scale_test_squad %d", g_EntrySquad);
}

void OnScaleWaveStart()
{
    g_ScaleLeast = 0.0;
    g_ScaleRobots = 0;
    g_ScaleStock = 0;
    g_ScaleHitScaled = 0;
    g_ScaleHitStock = 0;
}

void OnScaleTrace(const char[] detail)
{
    g_ScaleSquad = ReadTraceInt(detail, "squad");
    g_ScaleHealth = ReadTraceInt(detail, "health");
    g_ScaleDamage = ReadTraceInt(detail, "damage");
    Info("robots scaled: %s", detail);
}

int StockClassHealth(int client)
{
    switch (TF2_GetPlayerClass(client))
    {
        case TFClass_Soldier: return 200;
        case TFClass_Pyro, TFClass_DemoMan: return 175;
        case TFClass_Heavy: return 300;
        case TFClass_Medic: return 150;
    }
    return 125;
}

// TF2 names a robot the mission does not name after its class; the engine
// puts "(1)" before a name that is taken.
char g_ScaleClassNames[10][] = { "", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer" };

// A robot of the mission's own kind (a Steel Gauntlet, a giant) often comes
// with its own health: only one named after its class is a stock robot.
bool IsStockScaleRobot(int client)
{
    if (HasEntProp(client, Prop_Send, "m_bIsMiniBoss") && GetEntProp(client, Prop_Send, "m_bIsMiniBoss"))
    {
        return false;
    }
    char name[64];
    GetClientName(client, name, sizeof(name));
    int start = 0;
    if (name[0] == '(')
    {
        start = FindCharInString(name, ')') + 1;
    }
    int classIndex = view_as<int>(TF2_GetPlayerClass(client));
    return classIndex > 0 && classIndex < sizeof(g_ScaleClassNames) && StrEqual(name[start], g_ScaleClassNames[classIndex]);
}

// A moment after it spawned.
void NoteScaleRobot(int client)
{
    if (g_EntrySquad == 0)
    {
        return;
    }
    g_ScaleRobots++;
    if (!IsStockScaleRobot(client))
    {
        return;
    }
    float share = float(GetClientHealth(client)) / float(StockClassHealth(client));
    g_ScaleStock++;
    if (g_ScaleLeast == 0.0 || share < g_ScaleLeast)
    {
        g_ScaleLeast = share;
    }
}

void NoteScaleTank()
{
    int tank = FindEntityByClassname(-1, "tank_boss");
    if (g_EntrySquad == 0 || tank == -1 || EntIndexToEntRef(tank) == g_ScaleTankRef)
    {
        return;
    }
    g_ScaleTankRef = EntIndexToEntRef(tank);
    Info("scale-tank: a Tank came with %d health for a squad of %d", GetEntProp(tank, Prop_Data, "m_iMaxHealth"), g_EntrySquad);
}

int HitMercForScale(int merc, int robot)
{
    SetEntityHealth(merc, 5000);
    SDKHooks_TakeDamage(merc, robot, robot, SCALE_HIT, DMG_BULLET);
    return IsPlayerAlive(merc) ? 5000 - GetClientHealth(merc) : 0;
}

// Once per wave, as soon as a robot stands.
void TickScale(int merc)
{
    NoteScaleTank();
    ConVar damage = FindConVar("tf_populator_damage_multiplier");
    if (g_EntrySquad == 0 || g_ScaleHitScaled > 0 || damage == null)
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != 3 || !IsPlayerAlive(client))
        {
            continue;
        }
        g_ScaleHitScaled = HitMercForScale(merc, client);
        float scaled = damage.FloatValue;
        damage.FloatValue = 1.0;
        g_ScaleHitStock = HitMercForScale(merc, client);
        damage.FloatValue = scaled;
        SetEntityHealth(merc, GetEntProp(merc, Prop_Data, "m_iMaxHealth"));
        return;
    }
}

// Once per wave, before the suite kills the robots.
void ScaleResult()
{
    if (g_EntrySquad == 0 || !HasRenownTrace())
    {
        return;
    }
    Result(g_ScaleSquad == g_EntrySquad ? "PASS" : "FAIL", "scale-squad", "Renown scaled for a squad of %d, the entry plays %d", g_ScaleSquad, g_EntrySquad);
    float wantHealth = float(g_ScaleHealth) / 100.0;
    if (g_ScaleRobots > 0 && g_ScaleStock == 0)
    {
        Info("scale-health: none of the %d robots of this wave was a stock one, each has the mission's own health", g_ScaleRobots);
    }
    else
    {
        Result(g_ScaleStock > 0 && FloatAbs(g_ScaleLeast - wantHealth) <= 0.02 ? "PASS" : "FAIL", "scale-health",
            "stock robots spawned with %.2fx their class's health, Renown asked for %.2fx (%d of %d robots)", g_ScaleLeast, wantHealth, g_ScaleStock, g_ScaleRobots);
    }
    float wantDamage = float(g_ScaleDamage) / 100.0;
    float gotDamage = g_ScaleHitStock > 0 ? float(g_ScaleHitScaled) / float(g_ScaleHitStock) : 0.0;
    Result(FloatAbs(gotDamage - wantDamage) <= 0.02 ? "PASS" : "FAIL", "scale-damage",
        "a robot's hit cost the merc %d, %d without scaling: %.2fx, Renown asked for %.2fx", g_ScaleHitScaled, g_ScaleHitStock, gotDamage, wantDamage);
}
