#if defined _RENOWN_CHARGE_LOOK_INCLUDED
    #endinput
#endif
#define _RENOWN_CHARGE_LOOK_INCLUDED

// How a charged robot (charge.inc) looks and is told about: its tint, tf_glow
// outline and Unusual effect, the chat lines when it arrives and dies, and
// its bounty.

// The look: a TF2 Unusual particle and a tf_glow outline, as references.
int g_RenownChargeParticle[MAXPLAYERS + 1];
int g_RenownChargeGlow[MAXPLAYERS + 1];
bool g_RenownChargeTinted[MAXPLAYERS + 1];

char g_RenownTierLabels[Tier_Count][] = { "Stock", "Overcharged", "Megacharged", "Chaos" };
// Stock TF2 Unusual effects: small yellow-white zaps, gold electricity, and a
// purple Halloween spellbook circle.
char g_RenownChargeParticles[Tier_Count][] = { "", "unusual_zap_yellow", "unusual_electric_parent_gold", "unusual_spellbook_circle_purple" };
// Indexed by TFClassType.
char g_RenownThreatClassLabels[10][] = { "robot", "Scout", "Sniper", "Soldier", "Demoman", "Medic", "Heavy", "Pyro", "Spy", "Engineer" };
float g_RenownNextThreatNoticeAt;

int PackRenownTierColor(RenownTier tier)
{
    return (g_TierColors[tier][0] << 16) | (g_TierColors[tier][1] << 8) | g_TierColors[tier][2];
}

void GetRenownThreatClassLabel(int bot, char[] buffer, int maxlen)
{
    int classIndex = view_as<int>(TF2_GetPlayerClass(bot));
    if (classIndex < 0 || classIndex >= sizeof(g_RenownThreatClassLabels))
    {
        classIndex = 0;
    }
    strcopy(buffer, maxlen, g_RenownThreatClassLabels[classIndex]);
}

// Megacharged: one line in gold, at most one every
// RENOWN_THREAT_NOTICE_INTERVAL seconds for the whole server. Chaos: always a
// line naming its traits, and a Halloween spell sound.
void AnnounceRenownChargedRobot(int bot, RenownTier tier)
{
    if (tier < Tier_Megacharged || tier >= Tier_Count || bot < 1 || bot > MaxClients || !IsClientInGame(bot))
    {
        return;
    }
    char label[16];
    GetRenownThreatClassLabel(bot, label, sizeof(label));
    if (tier == Tier_Chaos)
    {
        char traits[96];
        FormatRenownChaosTraits(bot, traits, sizeof(traits));
        RenownChatAll("\x07%06X%s %s{reset} incoming! Chaos traits: {value}%s{reset}.", PackRenownTierColor(tier), g_RenownTierLabels[tier], label, traits);
        PlayRenownChaosArrivalSound();
        return;
    }
    float now = GetGameTime();
    // A value further ahead than one interval is left over from an earlier
    // map (game time restarts on map change), so it does not block.
    if (now < g_RenownNextThreatNoticeAt && g_RenownNextThreatNoticeAt - now <= RENOWN_THREAT_NOTICE_INTERVAL)
    {
        return;
    }
    g_RenownNextThreatNoticeAt = now + RENOWN_THREAT_NOTICE_INTERVAL;
    bool giant = IsRenownGiantRobot(bot);
    RenownChatAll("\x07%06X%s %s{reset} incoming: %.1fx health, hits %.2fx harder.", PackRenownTierColor(tier), g_RenownTierLabels[tier], label, GetRenownChargeHealthFactor(tier, giant), GetRenownChargeDamageFactor(tier, giant));
}

// A charged robot's bounty: XP to the merc who destroyed it and half to the
// one who assisted; a Chaos robot also pays its killer Spell Shards.
// Megacharged and Chaos kills are named in chat, so the team knows.
void PayRenownRareKill(int victim, RenownTier tier, int attacker, int assister)
{
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return;
    }
    int xp = g_RenownTierXp[tier];
    bool paid = false;
    if (IsRenownPlayer(attacker))
    {
        GrantRenownXp(attacker, xp);
        paid = true;
    }
    if (IsRenownPlayer(assister) && assister != attacker)
    {
        GrantRenownXp(assister, xp / 2);
    }
    if (paid && tier == Tier_Chaos)
    {
        GrantSpellShards(attacker, RENOWN_CHAOS_KILL_SHARDS, "Chaos robot", false);
    }
    if (!paid || tier < Tier_Megacharged || !IsClientInGame(victim))
    {
        return;
    }
    char label[16];
    GetRenownThreatClassLabel(victim, label, sizeof(label));
    if (tier == Tier_Chaos)
    {
        RenownChatAll("{value}%N{reset} destroyed a \x07%06X%s %s{reset} (+%d XP, +%d Spell Shards).", attacker, PackRenownTierColor(tier), g_RenownTierLabels[tier], label, xp, RENOWN_CHAOS_KILL_SHARDS);
        return;
    }
    RenownChatAll("{value}%N{reset} destroyed a \x07%06X%s %s{reset} (+%d XP).", attacker, PackRenownTierColor(tier), g_RenownTierLabels[tier], label, xp);
}

// A charged robot died (events.inc): its look goes now, and a Volatile one
// explodes a moment later.
void OnRenownChargedRobotDeath(int victim, RenownTier tier)
{
    if (victim < 1 || victim > MaxClients)
    {
        return;
    }
    ClearRenownChargeLook(victim);
    if (tier == Tier_Chaos)
    {
        OnRenownChaosRobotDeath(victim);
    }
}

// A bot or a merc left: nothing of its robot stays behind.
void ResetRenownChargeClient(int client)
{
    ClearRenownChargeLook(client);
    ForgetRenownChaosTraits(client);
    g_RenownTierMaxHealth[client] = 0;
    g_RenownChargeMaxHealth[client] = 0;
}

// Tint, a coloured tf_glow outline and an Unusual particle above the robot.
void ApplyRenownChargeLook(int client, RenownTier tier)
{
    ClearRenownChargeLook(client);
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return;
    }
    SetEntityRenderColor(client, g_TierColors[tier][0], g_TierColors[tier][1], g_TierColors[tier][2], 255);
    g_RenownChargeTinted[client] = true;
    g_RenownChargeGlow[client] = CreateRenownChargeGlow(client, tier);
    g_RenownChargeParticle[client] = CreateRenownChargeParticle(client, g_RenownChargeParticles[tier]);
}

void ClearRenownChargeLook(int client)
{
    KillRenownChargeEntity(g_RenownChargeParticle[client]);
    KillRenownChargeEntity(g_RenownChargeGlow[client]);
    g_RenownChargeParticle[client] = 0;
    g_RenownChargeGlow[client] = 0;
    if (g_RenownChargeTinted[client] && IsClientInGame(client))
    {
        SetEntityRenderColor(client, 255, 255, 255, 255);
    }
    g_RenownChargeTinted[client] = false;
}

void KillRenownChargeEntity(int ref)
{
    if (ref == 0)
    {
        return;
    }
    int entity = EntRefToEntIndex(ref);
    if (entity > MaxClients && IsValidEntity(entity))
    {
        AcceptEntityInput(entity, "Kill");
    }
}

// The tier's colour around the robot (world_marker.inc). 0 if it failed.
int CreateRenownChargeGlow(int client, RenownTier tier)
{
    char name[48];
    FormatEx(name, sizeof(name), "renown_charge_%d", GetClientUserId(client));
    char color[32];
    FormatEx(color, sizeof(color), "%d %d %d 255", g_TierColors[tier][0], g_TierColors[tier][1], g_TierColors[tier][2]);
    int glow = CreateRenownEntityOutline(client, color, name);
    return glow == INVALID_ENT_REFERENCE ? 0 : glow;
}

// The effect floats at head height and follows the robot.
int CreateRenownChargeParticle(int client, const char[] effect)
{
    if (effect[0] == '\0')
    {
        return 0;
    }
    int particle = CreateEntityByName("info_particle_system");
    if (particle == -1)
    {
        return 0;
    }
    DispatchKeyValue(particle, "effect_name", effect);
    if (!DispatchSpawn(particle) || !IsValidEntity(particle))
    {
        if (IsValidEntity(particle))
        {
            AcceptEntityInput(particle, "Kill");
        }
        return 0;
    }
    float origin[3];
    GetClientEyePosition(client, origin);
    TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
    SetVariantString("!activator");
    AcceptEntityInput(particle, "SetParent", client, particle);
    ActivateEntity(particle);
    AcceptEntityInput(particle, "start");
    return EntIndexToEntRef(particle);
}
