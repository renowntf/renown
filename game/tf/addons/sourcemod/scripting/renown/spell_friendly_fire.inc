#if defined _RENOWN_SPELL_FRIENDLY_FIRE_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELL_FRIENDLY_FIRE_INCLUDED

// Halloween spells never hurt the merc who cast them or anyone on their team.
// TF2's own spells (fireball, bats, Pumpkin MIRV, meteors, lightning, the
// skeletons and MONOCULUS a spell summons) can hurt their caster: the Pumpkin
// MIRV alone killed its own caster seven times on 12 Dec. Robots still take
// full spell damage. Called first from renown.sp's OnTakeDamage.

// SourceMod passes the damage's custom kill type to OnTakeDamage only when
// this capability is there; without it the spell's entity is enough.
bool g_RenownSpellDamageCustom;

void InitRenownSpellFriendlyFire()
{
    g_RenownSpellDamageCustom = GetFeatureStatus(FeatureType_Capability, "SDKHook_DmgCustomInOTD") == FeatureStatus_Available;
    InitRenownSpellRespawn();
#if defined RENOWN_TESTS
    InitRenownSpellLiveTests();
#endif
}

// The custom kill types TF2 gives spell damage (tf2_stocks.inc).
bool IsRenownSpellDamageCustom(int damagecustom)
{
    return damagecustom == TF_CUSTOM_PUMPKIN_BOMB || (damagecustom >= TF_CUSTOM_SPELL_TELEPORT && damagecustom <= TF_CUSTOM_SPELL_TINY);
}

// Spell projectiles, pumpkin bombs, and the skeletons and MONOCULUS spells summon.
bool IsRenownSpellClassname(const char[] classname)
{
    return StrContains(classname, "tf_projectile_spell") == 0
        || StrEqual(classname, "tf_projectile_lightningorb")
        || StrEqual(classname, "tf_pumpkin_bomb")
        || StrEqual(classname, "tf_zombie")
        || StrEqual(classname, "eyeball_boss");
}

bool IsRenownSpellEntity(int entity)
{
    if (entity <= MaxClients || !IsValidEntity(entity))
    {
        return false;
    }
    char classname[64];
    GetEntityClassname(entity, classname, sizeof(classname));
    return IsRenownSpellClassname(classname);
}

int GetRenownDamageSourceTeam(int entity)
{
    if (entity >= 1 && entity <= MaxClients)
    {
        return IsClientInGame(entity) ? GetClientTeam(entity) : 0;
    }
    if (entity > MaxClients && IsValidEntity(entity) && HasEntProp(entity, Prop_Send, "m_iTeamNum"))
    {
        return GetEntProp(entity, Prop_Send, "m_iTeamNum");
    }
    return 0;
}

// The rule itself: a spell's hit is blocked on its caster and on anyone of
// the caster's team (RED or BLU; unassigned and spectators never match).
bool ShouldRenownBlockSpellHit(int victim, int source, int victimTeam, int sourceTeam)
{
    return source == victim || (victimTeam >= 2 && sourceTeam == victimTeam);
}

// True when this hit is a spell hurting its caster or a teammate.
bool BlockRenownSpellFriendlyFire(int victim, int attacker, int inflictor, int damagecustom)
{
    bool spell = (g_RenownSpellDamageCustom && IsRenownSpellDamageCustom(damagecustom))
        || IsRenownSpellEntity(inflictor)
        || IsRenownSpellEntity(attacker);
    if (!spell)
    {
        return false;
    }
    int source = attacker > 0 && IsValidEntity(attacker) ? attacker : inflictor;
    if (source <= 0)
    {
        return false;
    }
    return ShouldRenownBlockSpellHit(victim, source, GetClientTeam(victim), GetRenownDamageSourceTeam(source));
}
