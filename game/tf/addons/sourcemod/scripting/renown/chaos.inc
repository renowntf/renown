#if defined _RENOWN_CHAOS_INCLUDED
    #endinput
#endif
#define _RENOWN_CHAOS_INCLUDED

// Chaos traits. A Chaos robot (charge.inc) rolls two different ones. Each is
// a stock TF2 condition or this plugin's own damage hook; none needs
// tf2attributes.
//
//   Vampiric      heals 50% of the damage it deals to mercs
//   Regenerating  heals 2% of its maximum health every second
//   Ironclad      takes 35% less damage and is not knocked back
//   Volatile      blows up a moment after it dies (Sentry Buster style,
//                 smaller): 150 damage at the centre, half at the edge
//   Haste         moves 40% faster (TF2's speed boost)
//   Uber Pulse    every 15 s, 3 s of uber
//   Kritz Bursts  every 10 s, 4 s of crits
//   Hexed         mercs it hits are Marked for Death for 5 s

enum RenownChaosTrait
{
    Chaos_Vampiric,
    Chaos_Regenerating,
    Chaos_Ironclad,
    Chaos_Volatile,
    Chaos_Haste,
    Chaos_UberPulse,
    Chaos_Kritz,
    Chaos_Hexed,
    Chaos_Count,
};

char g_RenownChaosTraitLabels[Chaos_Count][] = { "Vampiric", "Regenerating", "Ironclad", "Volatile", "Haste", "Uber Pulse", "Kritz Bursts", "Hexed" };

#define RENOWN_CHAOS_VAMPIRIC_SHARE 0.5
#define RENOWN_CHAOS_REGEN_SHARE 0.02
#define RENOWN_CHAOS_IRONCLAD_TAKEN 0.65
#define RENOWN_CHAOS_VOLATILE_DAMAGE 150.0
#define RENOWN_CHAOS_VOLATILE_RADIUS 200.0
#define RENOWN_CHAOS_VOLATILE_FUSE 1.0
#define RENOWN_CHAOS_PULSE_EVERY 15.0
#define RENOWN_CHAOS_PULSE_LENGTH 3.0
#define RENOWN_CHAOS_KRITZ_EVERY 10.0
#define RENOWN_CHAOS_KRITZ_LENGTH 4.0
#define RENOWN_CHAOS_HEX_LENGTH 5.0
#define RENOWN_CHAOS_SOUND "misc/halloween/spell_lightning_ball_cast.wav"
#define RENOWN_CHAOS_FUSE_SOUND "mvm/sentrybuster/mvm_sentrybuster_spin.wav"
#define RENOWN_CHAOS_BLAST_SOUND "mvm/sentrybuster/mvm_sentrybuster_explode.wav"
#define RENOWN_CHAOS_BLAST_PARTICLE "fluidSmokeExpl_ring_mvm"

// Bits of RenownChaosTrait; 0 = not Chaos.
int g_RenownChaosTraits[MAXPLAYERS + 1];
float g_RenownChaosNextPulse[MAXPLAYERS + 1];
float g_RenownChaosNextKritz[MAXPLAYERS + 1];

void InitRenownChaos()
{
    CreateTimer(1.0, Timer_RenownChaosTick, 0, TIMER_REPEAT);
}

// From PrecacheRenownSounds (sounds.inc), on every map.
void PrecacheRenownChaosSounds()
{
    PrecacheSound(RENOWN_CHAOS_SOUND, true);
    PrecacheSound(RENOWN_CHAOS_FUSE_SOUND, true);
    PrecacheSound(RENOWN_CHAOS_BLAST_SOUND, true);
}

void PlayRenownChaosArrivalSound()
{
    EmitSoundToAll(RENOWN_CHAOS_SOUND);
}

bool HasRenownChaosTrait(int client, RenownChaosTrait trait)
{
    return (g_RenownChaosTraits[client] & (1 << view_as<int>(trait))) != 0;
}

bool IsRenownChaosRobot(int client)
{
    return client >= 1 && client <= MaxClients && g_RenownChaosTraits[client] != 0 && IsThreatClient(client) && GetThreatTier(client) == Tier_Chaos && IsPlayerAlive(client);
}

// Two different traits, as bits.
int RollRenownChaosTraits()
{
    int first = GetRandomInt(0, view_as<int>(Chaos_Count) - 1);
    int second = GetRandomInt(0, view_as<int>(Chaos_Count) - 2);
    if (second >= first)
    {
        second++;
    }
    return (1 << first) | (1 << second);
}

void ApplyRenownChaosTraits(int client, RenownTier tier)
{
    if (tier == Tier_Chaos)
    {
        SetRenownChaosTraits(client, RollRenownChaosTraits());
    }
    else
    {
        ClearRenownChaosTraits(client);
    }
}

void SetRenownChaosTraits(int client, int traits)
{
    ClearRenownChaosTraits(client);
    g_RenownChaosTraits[client] = traits;
    float now = GetGameTime();
    g_RenownChaosNextPulse[client] = now + RENOWN_CHAOS_PULSE_EVERY;
    g_RenownChaosNextKritz[client] = now + RENOWN_CHAOS_KRITZ_EVERY;
    if (HasRenownChaosTrait(client, Chaos_Haste) && IsClientInGame(client) && IsPlayerAlive(client))
    {
        TF2_AddCondition(client, TFCond_SpeedBuffAlly, TFCondDuration_Infinite);
    }
}

// Takes off the conditions the traits gave, so the next robot the same bot
// plays starts without them.
void ClearRenownChaosTraits(int client)
{
    int traits = g_RenownChaosTraits[client];
    ForgetRenownChaosTraits(client);
    if (traits == 0 || !IsClientInGame(client) || !IsPlayerAlive(client))
    {
        return;
    }
    if (traits & (1 << view_as<int>(Chaos_Haste)))
    {
        TF2_RemoveCondition(client, TFCond_SpeedBuffAlly);
    }
    if (traits & (1 << view_as<int>(Chaos_UberPulse)))
    {
        TF2_RemoveCondition(client, TFCond_Ubercharged);
    }
    if (traits & (1 << view_as<int>(Chaos_Kritz)))
    {
        TF2_RemoveCondition(client, TFCond_Kritzkrieged);
    }
}

void ForgetRenownChaosTraits(int client)
{
    g_RenownChaosTraits[client] = 0;
    g_RenownChaosNextPulse[client] = 0.0;
    g_RenownChaosNextKritz[client] = 0.0;
}

// "Vampiric and Ironclad".
void FormatRenownChaosTraits(int client, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    int named = 0;
    for (int trait = 0; trait < view_as<int>(Chaos_Count); trait++)
    {
        if ((g_RenownChaosTraits[client] & (1 << trait)) == 0)
        {
            continue;
        }
        if (named > 0)
        {
            StrCat(buffer, maxlen, " and ");
        }
        StrCat(buffer, maxlen, g_RenownChaosTraitLabels[trait]);
        named++;
    }
}

public Action Timer_RenownChaosTick(Handle timer)
{
    float now = GetGameTime();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_RenownChaosTraits[client] != 0 && IsRenownChaosRobot(client))
        {
            TickRenownChaosRobot(client, now);
        }
    }
    return Plugin_Continue;
}

void TickRenownChaosRobot(int client, float now)
{
    if (HasRenownChaosTrait(client, Chaos_Regenerating))
    {
        HealRenownChaosRobot(client, RoundToCeil(float(GetRenownChargeMaxHealth(client)) * RENOWN_CHAOS_REGEN_SHARE));
    }
    if (HasRenownChaosTrait(client, Chaos_UberPulse) && now >= g_RenownChaosNextPulse[client])
    {
        TF2_AddCondition(client, TFCond_Ubercharged, RENOWN_CHAOS_PULSE_LENGTH);
        g_RenownChaosNextPulse[client] = now + RENOWN_CHAOS_PULSE_EVERY;
    }
    if (HasRenownChaosTrait(client, Chaos_Kritz) && now >= g_RenownChaosNextKritz[client])
    {
        TF2_AddCondition(client, TFCond_Kritzkrieged, RENOWN_CHAOS_KRITZ_LENGTH);
        g_RenownChaosNextKritz[client] = now + RENOWN_CHAOS_KRITZ_EVERY;
    }
}

// Heals up to the charged maximum, never past it. Returns what it healed.
int HealRenownChaosRobot(int client, int amount)
{
    int health = GetClientHealth(client);
    int maxHealth = GetRenownChargeMaxHealth(client);
    if (amount <= 0 || health >= maxHealth)
    {
        return 0;
    }
    int healed = health + amount > maxHealth ? maxHealth - health : amount;
    SetEntityHealth(client, health + healed);
    return healed;
}

// From OnTakeDamage, after the charge damage. Ironclad takes less and is not
// pushed; Vampiric heals on a hit; Hexed marks the merc it hits.
bool ApplyRenownChaosDamage(int victim, int attacker, float &damage, int &damagetype)
{
    bool changed = false;
    if (victim != attacker && IsRenownChaosRobot(victim) && HasRenownChaosTrait(victim, Chaos_Ironclad))
    {
        damage *= RENOWN_CHAOS_IRONCLAD_TAKEN;
        damagetype |= DMG_PREVENT_PHYSICS_FORCE;
        changed = true;
    }
    if (victim == attacker || !IsRenownChaosRobot(attacker) || victim < 1 || victim > MaxClients || !IsClientInGame(victim) || GetClientTeam(victim) != view_as<int>(TFTeam_Red))
    {
        return changed;
    }
    if (HasRenownChaosTrait(attacker, Chaos_Vampiric))
    {
        HealRenownChaosRobot(attacker, RoundToFloor(damage * RENOWN_CHAOS_VAMPIRIC_SHARE));
    }
    if (HasRenownChaosTrait(attacker, Chaos_Hexed) && IsPlayerAlive(victim))
    {
        TF2_AddCondition(victim, TFCond_MarkedForDeath, RENOWN_CHAOS_HEX_LENGTH);
    }
    return changed;
}

// The robot died: its traits end with it; a Volatile one warns, then blows.
void OnRenownChaosRobotDeath(int victim)
{
    bool explodes = HasRenownChaosTrait(victim, Chaos_Volatile);
    ForgetRenownChaosTraits(victim);
    if (!explodes || !IsClientInGame(victim))
    {
        return;
    }
    float origin[3];
    GetClientAbsOrigin(victim, origin);
    origin[2] += 24.0;
    EmitSoundToAll(RENOWN_CHAOS_FUSE_SOUND, SOUND_FROM_WORLD, SNDCHAN_AUTO, SNDLEVEL_SCREAMING, SND_NOFLAGS, SNDVOL_NORMAL, SNDPITCH_NORMAL, -1, origin);
    DataPack pack;
    CreateDataTimer(RENOWN_CHAOS_VOLATILE_FUSE, Timer_RenownChaosBlast, pack, TIMER_FLAG_NO_MAPCHANGE);
    pack.WriteFloat(origin[0]);
    pack.WriteFloat(origin[1]);
    pack.WriteFloat(origin[2]);
}

public Action Timer_RenownChaosBlast(Handle timer, DataPack pack)
{
    pack.Reset();
    float origin[3];
    origin[0] = pack.ReadFloat();
    origin[1] = pack.ReadFloat();
    origin[2] = pack.ReadFloat();
    RenownChaosBlast(origin);
    return Plugin_Stop;
}

// 150 at the centre, falling to half at the edge, nothing past it.
float GetRenownChaosBlastDamage(float distance)
{
    if (distance < 0.0)
    {
        distance = 0.0;
    }
    if (distance > RENOWN_CHAOS_VOLATILE_RADIUS)
    {
        return 0.0;
    }
    return RENOWN_CHAOS_VOLATILE_DAMAGE * (1.0 - 0.5 * distance / RENOWN_CHAOS_VOLATILE_RADIUS);
}

// Hurts the living mercs in range that a wall does not cover. Returns how
// many it hit.
int RenownChaosBlast(const float origin[3])
{
    EmitSoundToAll(RENOWN_CHAOS_BLAST_SOUND, SOUND_FROM_WORLD, SNDCHAN_AUTO, SNDLEVEL_SCREAMING, SND_NOFLAGS, SNDVOL_NORMAL, SNDPITCH_NORMAL, -1, origin);
    int particle = CreateEntityByName("info_particle_system");
    if (particle != -1)
    {
        DispatchKeyValue(particle, "effect_name", RENOWN_CHAOS_BLAST_PARTICLE);
        if (DispatchSpawn(particle))
        {
            TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
            ActivateEntity(particle);
            AcceptEntityInput(particle, "start");
            CreateTimer(3.0, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
        }
        else
        {
            AcceptEntityInput(particle, "Kill");
        }
    }
    int hit = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        float center[3];
        GetClientAbsOrigin(client, center);
        center[2] += 40.0;
        float damage = GetRenownChaosBlastDamage(GetVectorDistance(origin, center));
        if (damage <= 0.0)
        {
            continue;
        }
        TR_TraceRayFilter(origin, center, MASK_SOLID_BRUSHONLY, RayType_EndPoint, RenownChaosBlastCover);
        if (TR_DidHit())
        {
            continue;
        }
        SDKHooks_TakeDamage(client, 0, 0, damage, DMG_BLAST, -1, NULL_VECTOR, origin);
        hit++;
    }
    return hit;
}

// What covers a merc from the blast: the world and solid brushes, but not a
// spawn door's team wall. It stops robots walking in, while shots and blasts
// pass through it as TF2's own rockets do, and a merc may stand inside it.
public bool RenownChaosBlastCover(int entity, int contentsMask)
{
    if (entity <= 0)
    {
        return true;
    }
    char classname[64];
    GetEntityClassname(entity, classname, sizeof(classname));
    return !StrEqual(classname, "func_respawnroomvisualizer");
}
