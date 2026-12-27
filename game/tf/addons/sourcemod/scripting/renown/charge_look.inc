#if defined _RENOWN_CHARGE_LOOK_INCLUDED
    #endinput
#endif
#define _RENOWN_CHARGE_LOOK_INCLUDED

// How a charged robot (charge.inc) looks and is told about: its tint and
// Unusual effect (no outline), the chat lines when it arrives and dies, and
// its bounty. The name over its head is in robot_labels.inc.

// The look: a TF2 Unusual particle, as a reference.
int g_RenownChargeParticle[MAXPLAYERS + 1];
bool g_RenownChargeTinted[MAXPLAYERS + 1];

char g_RenownTierLabels[Tier_Count][] = { "Stock", "Overcharged", "Australium", "Cursed" };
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
        RenownChatAll("\x07%06X%s %s{reset}: {value}%s{reset}", PackRenownTierColor(tier), g_RenownTierLabels[tier], label, traits);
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
    RenownChatAll("\x07%06X%s %s{reset}: {value}%.1fx health{reset}", PackRenownTierColor(tier), g_RenownTierLabels[tier], label, GetRenownChargeHealthFactor(tier, giant));
}

// A charged robot's bounty: XP to the merc who destroyed it and half to the
// one who assisted; a Chaos robot also drops a crystal of Australium bars
// where it fell (drops.inc), for the first merc who picks it up.
// Megacharged and Chaos kills are named in chat, so the team knows.
void PayRenownRareKill(int victim, RenownTier tier, int attacker, int assister)
{
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return;
    }
    int xp = g_RenownTierXp[tier];
    bool paid = false;
    // In an Overcharge Storm the API pays half again after the sync (surges.inc).
    if (IsRenownPlayer(attacker))
    {
        GrantRenownXp(attacker, xp);
        ReportRenownStormKillBonus(attacker, xp);
        paid = true;
    }
    if (IsRenownPlayer(assister) && assister != attacker)
    {
        GrantRenownXp(assister, xp / 2);
        ReportRenownStormKillBonus(assister, xp / 2);
    }
    if (paid && tier == Tier_Chaos && IsClientInGame(victim))
    {
        float fell[3], spot[3];
        GetClientAbsOrigin(victim, fell);
        FindRenownItemSpot(fell, spot);
        CreateRenownBarCrystal(spot, RENOWN_CHAOS_KILL_BARS);
    }
    if (!paid || tier < Tier_Megacharged || !IsClientInGame(victim))
    {
        return;
    }
    char label[16];
    GetRenownThreatClassLabel(victim, label, sizeof(label));
    if (tier == Tier_Chaos)
    {
        RenownChatAll("{value}%N{reset} got a \x07%06X%s{reset} kill", attacker, PackRenownTierColor(tier), g_RenownTierLabels[tier]);
        return;
    }
    // "an Australium kill", "a Cursed kill".
    RenownChatAll("{value}%N{reset} got %s \x07%06X%s{reset} kill", attacker, tier == Tier_Megacharged ? "an" : "a", PackRenownTierColor(tier), g_RenownTierLabels[tier]);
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

// Tint and an Unusual particle above the robot. No outline: robots are not
// seen through walls (Jia Wei, 13 Dec 2026).
void ApplyRenownChargeLook(int client, RenownTier tier)
{
    ClearRenownChargeLook(client);
    if (tier <= Tier_Civilian || tier >= Tier_Count)
    {
        return;
    }
    SetEntityRenderColor(client, g_TierColors[tier][0], g_TierColors[tier][1], g_TierColors[tier][2], 255);
    g_RenownChargeTinted[client] = true;
    g_RenownChargeParticle[client] = CreateRenownChargeParticle(client, g_RenownChargeParticles[tier]);
}

void ClearRenownChargeLook(int client)
{
    RemoveRenownRobotLabel(client);
    KillRenownChargeEntity(g_RenownChargeParticle[client]);
    g_RenownChargeParticle[client] = 0;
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
