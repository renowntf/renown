#if defined _RENOWN_GAUNTLET_COMBAT_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_COMBAT_INCLUDED

// Gauntlet: the perks that work in a fight, as damage and death hooks. They
// work the same with or without tf2attributes.
//
//   steady_aim      +8% damage x level to robots and Tanks
//   glass_cannon    +35% damage to robots and Tanks
//   giant_slayer    +20% damage x level to giants and Tanks
//   thick_skin      -7% damage taken x level
//   bloodthirst     +12 health x level for every robot destroyed
//   scavenger       a destroyed robot drops a small ammo pack, 30% x level
//   killing_spree   3 robots within 5 s: 5 s of mini-crits
//   second_wind     once a wave, lethal damage leaves 1 HP and 2 s of Uber
//   phoenix         once a wave, going down blasts 250 damage around the
//                   merc, who stands up 10 s later at half health
//   field_medic     the merc's grave revives go 30% faster x level
//   scrap_collector +20% XP from credits x level
// Damage bonuses add up (steady aim and glass cannon together are +43%).
// Every number is the catalog's (gauntlet_catalog.inc).
// Included from gauntlet.inc.

// The most kills Killing Spree can count (its first number stays under it).
#define RENOWN_PERK_SPREE_MAX_KILLS 8
// Phoenix: the blast's reach (a Tank, being big, is hit from twice as far).
#define RENOWN_PERK_PHOENIX_RADIUS 300.0
#define RENOWN_PERK_AMMO_PACK_SECONDS 30.0
#define RENOWN_PERK_PHOENIX_PARTICLE "ExplosionCore_MidAir"
#define RENOWN_PERK_PHOENIX_SOUND "weapons/explode1.wav"

bool g_GauntletSecondWindUsed[MAXPLAYERS + 1];
bool g_GauntletPhoenixUsed[MAXPLAYERS + 1];
// Game time the merc stands up again, 0 when no Phoenix is pending.
float g_GauntletPhoenixAt[MAXPLAYERS + 1];
// Until this game time the merc's spawn is a Phoenix rise.
float g_GauntletPhoenixRiseUntil[MAXPLAYERS + 1];
float g_GauntletKillTimes[MAXPLAYERS + 1][RENOWN_PERK_SPREE_MAX_KILLS];

void PrecacheRenownGauntletCombat()
{
    PrecacheSound(RENOWN_PERK_PHOENIX_SOUND, true);
}

void ResetRenownGauntletCombat(int client)
{
    g_GauntletSecondWindUsed[client] = false;
    g_GauntletPhoenixUsed[client] = false;
    g_GauntletPhoenixAt[client] = 0.0;
    g_GauntletPhoenixRiseUntil[client] = 0.0;
    for (int kill = 0; kill < RENOWN_PERK_SPREE_MAX_KILLS; kill++)
    {
        g_GauntletKillTimes[client][kill] = 0.0;
    }
}

// A new wave: Second Wind and Phoenix are ready again.
void ResetRenownGauntletWavePerks()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        g_GauntletSecondWindUsed[client] = false;
        g_GauntletPhoenixUsed[client] = false;
        g_GauntletPhoenixAt[client] = 0.0;
    }
}

bool IsRenownGauntletPerkHolder(int client)
{
    // On every hit: the squad test is cheap, the objective's cvar is not.
    return IsRenownGauntletSquad(client) && IsRenownGauntletRun();
}

// A robot or a Tank.
bool IsRenownGauntletTarget(int victim, bool &giant)
{
    giant = false;
    if (victim > MaxClients)
    {
        char classname[32];
        GetEntityClassname(victim, classname, sizeof(classname));
        giant = StrEqual(classname, "tank_boss");
        return giant;
    }
    if (victim < 1 || !IsClientInGame(victim) || GetClientTeam(victim) != RenownRobotTeam())
    {
        return false;
    }
    giant = IsRenownGiantRobot(victim);
    return true;
}

// OnTakeDamage for players and Tanks. True when the damage changed.
bool ApplyRenownGauntletDamage(int victim, int attacker, float &damage)
{
    if (attacker == victim)
    {
        return false;
    }
    bool changed = false;
    bool giant;
    if (IsRenownGauntletPerkHolder(attacker) && IsRenownGauntletTarget(victim, giant))
    {
        float bonus = GetRenownPerkShare(Perk_SteadyAim, 0) * float(g_GauntletPerkLevel[attacker][Perk_SteadyAim]);
        bonus += GetRenownPerkShare(Perk_GlassCannon, 0) * float(g_GauntletPerkLevel[attacker][Perk_GlassCannon]);
        if (giant)
        {
            bonus += GetRenownPerkShare(Perk_GiantSlayer, 0) * float(g_GauntletPerkLevel[attacker][Perk_GiantSlayer]);
        }
        if (bonus > 0.0)
        {
            damage *= 1.0 + bonus;
            changed = true;
        }
    }
    if (IsRenownGauntletPerkHolder(victim) && g_GauntletPerkLevel[victim][Perk_ThickSkin] > 0)
    {
        damage *= 1.0 - GetRenownPerkShare(Perk_ThickSkin, 0) * float(g_GauntletPerkLevel[victim][Perk_ThickSkin]);
        changed = true;
    }
    return changed;
}

// Second Wind: the damage TF2 is about to take, after crits and resistances.
public Action OnRenownGauntletTakeDamageAlive(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    if (victim < 1 || victim > MaxClients || g_GauntletPerkLevel[victim][Perk_SecondWind] <= 0 || g_GauntletSecondWindUsed[victim] || !IsRenownGauntletPerkHolder(victim) || !IsRenownGauntletWaveLive())
    {
        return Plugin_Continue;
    }
    int health = GetClientHealth(victim);
    if (float(health) - damage >= 1.0)
    {
        return Plugin_Continue;
    }
    g_GauntletSecondWindUsed[victim] = true;
    damage = health > 1 ? float(health - 1) : 0.0;
    TF2_AddCondition(victim, TFCond_Ubercharged, float(GetRenownPerkNumber(Perk_SecondWind, 1)));
    PrintHintText(victim, "Second Wind\n%d seconds of invulnerability", GetRenownPerkNumber(Perk_SecondWind, 1));
    RenownTrace("gauntlet_second_wind", "client=%d", victim);
    return Plugin_Changed;
}

// A merc destroyed a robot (events_players.inc).
void OnRenownGauntletRobotKilled(int attacker, int victim)
{
    if (!IsRenownGauntletPerkHolder(attacker))
    {
        return;
    }
    int heal = GetRenownPerkNumber(Perk_Bloodthirst, 0) * g_GauntletPerkLevel[attacker][Perk_Bloodthirst];
    if (heal > 0 && IsPlayerAlive(attacker))
    {
        int maxHealth = GetRenownClientMaxHealth(attacker);
        int health = GetClientHealth(attacker);
        if (maxHealth > 0 && health < maxHealth)
        {
            SetEntityHealth(attacker, health + heal > maxHealth ? maxHealth : health + heal);
        }
    }
    int chance = GetRenownPerkNumber(Perk_Scavenger, 0) * g_GauntletPerkLevel[attacker][Perk_Scavenger];
    if (chance > 0 && GetRandomInt(1, 100) <= chance)
    {
        DropRenownGauntletAmmoPack(victim);
    }
    if (g_GauntletPerkLevel[attacker][Perk_KillingSpree] > 0)
    {
        CountRenownGauntletSpreeKill(attacker);
    }
}

void DropRenownGauntletAmmoPack(int victim)
{
    int pack = CreateEntityByName("item_ammopack_small");
    if (pack == -1)
    {
        return;
    }
    // A pack that is taken stays gone; it does not come back like a map's.
    DispatchKeyValue(pack, "AutoMaterialize", "0");
    // Where the robot fell when a merc can stand there, else the nearest nav
    // place in reach, else where it fell (spawn_spots.inc).
    float fell[3], origin[3];
    GetClientAbsOrigin(victim, fell);
    FindRenownItemSpot(fell, origin);
    origin[2] += 16.0;
    DispatchKeyValueVector(pack, "origin", origin);
    if (!DispatchSpawn(pack))
    {
        AcceptEntityInput(pack, "Kill");
        return;
    }
    TeleportEntity(pack, origin, NULL_VECTOR, NULL_VECTOR);
    CreateTimer(RENOWN_PERK_AMMO_PACK_SECONDS, Timer_RemoveEntity, EntIndexToEntRef(pack), TIMER_FLAG_NO_MAPCHANGE);
    RenownTrace("gauntlet_ammo_pack", "victim=%d", victim);
}

void CountRenownGauntletSpreeKill(int client)
{
    int kills = GetRenownPerkNumber(Perk_KillingSpree, 0);
    if (kills < 1 || kills > RENOWN_PERK_SPREE_MAX_KILLS)
    {
        kills = RENOWN_PERK_SPREE_MAX_KILLS;
    }
    float now = GetGameTime();
    for (int kill = kills - 1; kill > 0; kill--)
    {
        g_GauntletKillTimes[client][kill] = g_GauntletKillTimes[client][kill - 1];
    }
    g_GauntletKillTimes[client][0] = now;
    float oldest = g_GauntletKillTimes[client][kills - 1];
    if (oldest <= 0.0 || now - oldest > float(GetRenownPerkNumber(Perk_KillingSpree, 1)))
    {
        return;
    }
    for (int kill = 0; kill < RENOWN_PERK_SPREE_MAX_KILLS; kill++)
    {
        g_GauntletKillTimes[client][kill] = 0.0;
    }
    TF2_AddCondition(client, TFCond_Buffed, float(GetRenownPerkNumber(Perk_KillingSpree, 2)));
    PrintHintText(client, "Killing Spree\nMini-crits for %d seconds", GetRenownPerkNumber(Perk_KillingSpree, 2));
    RenownTrace("gauntlet_killing_spree", "client=%d", client);
}

// A merc of the run went down (events_players.inc). A Dead Ringer feign is
// not a death and never comes here.
void OnRenownGauntletMercDown(int client)
{
    if (!IsRenownGauntletPerkHolder(client) || g_GauntletPerkLevel[client][Perk_Phoenix] <= 0 || g_GauntletPhoenixUsed[client] || !IsRenownGauntletWaveLive())
    {
        return;
    }
    g_GauntletPhoenixUsed[client] = true;
    g_GauntletPhoenixAt[client] = GetGameTime() + float(GetRenownPerkNumber(Perk_Phoenix, 1));
    float origin[3];
    GetClientAbsOrigin(client, origin);
    int hit = BlastRenownGauntletPhoenix(client, origin);
    RenownTrace("gauntlet_phoenix", "client=%d hit=%d", client, hit);
    PrintHintText(client, "Phoenix\nYou rise again in %d seconds", GetRenownPerkNumber(Perk_Phoenix, 1));
    CreateTimer(float(GetRenownPerkNumber(Perk_Phoenix, 1)), Timer_RenownGauntletPhoenix, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
}

// 250 damage to every robot and Tank in reach. Returns how many were hit.
int BlastRenownGauntletPhoenix(int client, const float origin[3])
{
    int hit = 0;
    for (int robot = 1; robot <= MaxClients; robot++)
    {
        if (!IsRenownRobotClient(robot) || !IsPlayerAlive(robot))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(robot, position);
        if (GetVectorDistance(origin, position) <= RENOWN_PERK_PHOENIX_RADIUS)
        {
            SDKHooks_TakeDamage(robot, client, client, float(GetRenownPerkNumber(Perk_Phoenix, 0)), DMG_BLAST);
            hit++;
        }
    }
    int tank = -1;
    while ((tank = FindEntityByClassname(tank, "tank_boss")) != -1)
    {
        float position[3];
        GetEntPropVector(tank, Prop_Send, "m_vecOrigin", position);
        if (GetVectorDistance(origin, position) <= RENOWN_PERK_PHOENIX_RADIUS * 2.0)
        {
            SDKHooks_TakeDamage(tank, client, client, float(GetRenownPerkNumber(Perk_Phoenix, 0)), DMG_BLAST);
            hit++;
        }
    }
    int particle = CreateEntityByName("info_particle_system");
    if (particle != -1)
    {
        DispatchKeyValue(particle, "effect_name", RENOWN_PERK_PHOENIX_PARTICLE);
        TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
        if (DispatchSpawn(particle))
        {
            ActivateEntity(particle);
            AcceptEntityInput(particle, "start");
            CreateTimer(3.0, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
        }
        else
        {
            AcceptEntityInput(particle, "Kill");
        }
    }
    EmitSoundToAll(RENOWN_PERK_PHOENIX_SOUND, SOUND_FROM_WORLD, SNDCHAN_AUTO, SNDLEVEL_GUNFIRE, SND_NOFLAGS, SNDVOL_NORMAL, SNDPITCH_NORMAL, -1, origin);
    return hit;
}

public Action Timer_RenownGauntletPhoenix(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || g_GauntletPhoenixAt[client] <= 0.0)
    {
        return Plugin_Stop;
    }
    g_GauntletPhoenixAt[client] = 0.0;
    if (!IsRenownGauntletSquad(client) || IsPlayerAlive(client) || !IsRenownGauntletWaveLive())
    {
        return Plugin_Stop;
    }
    // Back at the grave, as a revive brings a merc (events_players.inc).
    // The perks fill the health of a spawn 0.3 s later (gauntlet_effects.inc):
    // this one gets the Phoenix share (#877).
    g_GauntletPhoenixRiseUntil[client] = GetGameTime() + 1.0;
    TF2_RespawnPlayer(client);
    CreateTimer(0.1, Timer_RenownGauntletPhoenixHealth, userId, TIMER_FLAG_NO_MAPCHANGE);
    RenownTrace("gauntlet_phoenix_rise", "client=%d", client);
    return Plugin_Stop;
}

public Action Timer_RenownGauntletPhoenixHealth(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client >= 1 && IsClientInGame(client) && IsPlayerAlive(client))
    {
        SetEntityHealth(client, GetRenownGauntletSpawnHealth(client, GetRenownClientMaxHealth(client)));
    }
    return Plugin_Stop;
}

// The health a merc starts with: all of it, or the Phoenix share when this
// spawn is a rise.
int GetRenownGauntletSpawnHealth(int client, int maxHealth)
{
    int health = maxHealth;
    if (GetGameTime() < g_GauntletPhoenixRiseUntil[client])
    {
        health = maxHealth * GetRenownPerkNumber(Perk_Phoenix, 2) / 100;
    }
    return health > 1 ? health : 1;
}

// A merc whose Phoenix will stand them up counts as standing for the wipe
// check (playlist_no_respawn.inc).
bool IsRenownGauntletPhoenixPending(int client)
{
    return client >= 1 && client <= MaxClients && g_GauntletPhoenixAt[client] > 0.0 && IsRenownGauntletSquad(client);
}

// Field Medic: how much one helper adds to a grave revive, 1.0 by default.
float GetRenownGauntletReviveRate(int helper)
{
    if (!IsRenownGauntletPerkHolder(helper))
    {
        return 1.0;
    }
    return RenownGauntletScale(GetRenownPerkShare(Perk_FieldMedic, 0), g_GauntletPerkLevel[helper][Perk_FieldMedic]);
}

// Scrap Collector: XP on top of what the credits paid (events_players.inc).
void PayRenownGauntletScrap(int client, int credits)
{
    if (!IsRenownGauntletPerkHolder(client) || credits <= 0)
    {
        return;
    }
    int level = g_GauntletPerkLevel[client][Perk_ScrapCollector];
    int bonus = RoundToFloor(float(credits) * GetRenownPerkShare(Perk_ScrapCollector, 0) * float(level));
    if (bonus > 0)
    {
        GrantRenownXp(client, bonus);
    }
}
