#if defined _RENOWN_ESCORT_VIP_DOWN_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_VIP_DOWN_INCLUDED

// The Escort playlist's Civilian cannot die. Damage that would kill it
// leaves it at 1 HP and knocks it down: stunned, not moving, and taking no
// damage. The robots turn to the mercs until it is up (escort_fight.inc).
// TF2's annotation "The Civilian is down" shows to everyone through
// walls. Mercs standing within RENOWN_VIP_REVIVE_RADIUS get it up with the
// grave revive's rule: renown_vip_revive_seconds for one merc, n mercs n
// times faster. It stands up at half health and walks on.
// Included from escort.inc.

#define RENOWN_VIP_REVIVE_RADIUS 120.0
#define RENOWN_VIP_DOWN_ANNOTATION_ID 75000
// Longer than any revive: the stun is taken off when the Civilian is up.
#define RENOWN_VIP_DOWN_STUN 3600.0

float g_VipReviveProgress;
int g_VipDownTicks;
// Where an unblockable death left the Civilian.
float g_VipFallOrigin[3];

// SDKHook_OnTakeDamageAlive on the Civilian: the damage TF2 is about to take
// off its health, crits and falloff included.
public Action OnRenownVipTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    if (!g_EscortVip || victim != GetRenownEscortCourier())
    {
        return Plugin_Continue;
    }
    // Down, or still waiting for its first merc (#285).
    if (g_VipDown || RenownVipShielded(g_EscortVip, g_VipMet))
    {
        damage = 0.0;
        return Plugin_Handled;
    }
    // No more than its limit a second (#285), as TF2 will take it off.
    float scale = GetRenownVipDamageScale(victim);
    float now = GetGameTime();
    float hit = damage * scale;
    float taken = CapRenownVipDamage(hit, g_VipDamageRecent, now - g_VipDamageAt, g_EscortMaxHealth);
    g_VipDamageAt = now;
    if (float(GetClientHealth(victim)) - taken < 1.0)
    {
        // The last hit is not left to TF2: one cut to health - 1 here still
        // killed the Civilian on 21 Dec (#285).
        SetEntityHealth(victim, 1);
        KnockDownRenownVip(victim);
        damage = 0.0;
        return Plugin_Handled;
    }
    if (taken >= hit)
    {
        return Plugin_Continue;
    }
    damage = taken / scale;
    return taken > 0.0 ? Plugin_Changed : Plugin_Handled;
}

// What TF2 still multiplies a robot's hit by after the hook above: the
// robots' damage scale (robot_scale.inc), but not on a victim it knows as a
// bot (CTFGameRules::ApplyOnDamageAliveModifyRules).
float GetRenownVipDamageScale(int victim)
{
    ConVar scale = FindConVar("tf_populator_damage_multiplier");
    if ((GetEntityFlags(victim) & FL_FAKECLIENT) != 0 || scale == null || scale.FloatValue <= 0.0)
    {
        return 1.0;
    }
    return scale.FloatValue;
}

void KnockDownRenownVip(int courier)
{
    g_VipDown = true;
    g_VipReviveProgress = 0.0;
    g_VipDownTicks = 0;
    g_EscortMoving = false;
    ResetRenownVipFight();
    RenownTrace("vip_down", "leg=%d", g_VipLeg + 1);
    LogMessage("Renown escort on %s: the Civilian is down, %.0f s after a merc reached it", g_CurrentMap, g_VipMet ? GetGameTime() - g_VipMetAt : 0.0);
    EmitSoundToAll(RENOWN_ESCORT_SOUND_FAILED);
    RenownChatAll("{error}The Civilian is down{reset}, stand next to them");
    ShowRenownVipDownMarkers(courier);
    // Stunned outside the damage callback.
    RequestFrame(Frame_StunRenownVip, g_EscortSerial);
}

public void Frame_StunRenownVip(any serial)
{
    int courier = GetRenownEscortCourier();
    if (serial != g_EscortSerial || !g_VipDown || courier == 0 || !IsPlayerAlive(courier))
    {
        return;
    }
    TF2_StunPlayer(courier, RENOWN_VIP_DOWN_STUN, 0.0, TF_STUNFLAG_BONKSTUCK);
    TeleportEntity(courier, NULL_VECTOR, NULL_VECTOR, g_EscortStill);
}

void ShowRenownVipDownMarkers(int courier)
{
    float marker[3];
    GetClientAbsOrigin(courier, marker);
    marker[2] += 72.0 * RENOWN_VIP_SCALE;
    ShowRenownWorldAnnotationToAll(RENOWN_VIP_DOWN_ANNOTATION_ID, marker, "The Civilian is down", 11.0);
}

void HideRenownVipDownMarkers()
{
    HideRenownWorldAnnotationFromAll(RENOWN_VIP_DOWN_ANNOTATION_ID);
}

// Every escort tick while the Civilian is down. The helpers see the revive
// line (revives_hud.inc), cleared when they step away or it is up.
void TickRenownVipRevive(int courier)
{
    BeginRenownReviveHud(RENOWN_REVIVE_HUD_CIVILIAN);
    TickRenownVipReviveHelpers(courier);
    EndRenownReviveHud(RENOWN_REVIVE_HUD_CIVILIAN);
}

void TickRenownVipReviveHelpers(int courier)
{
    if (!IsPlayerAlive(courier))
    {
        return;
    }
    g_VipDownTicks++;
    // The marker lives 11 seconds and is sent again every 10.
    if (g_VipDownTicks % 40 == 0)
    {
        ShowRenownVipDownMarkers(courier);
    }
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    int helpers[MAXPLAYERS + 1];
    int helperCount = CollectReviveHelpers(courier, origin, helpers, sizeof(helpers), RENOWN_VIP_REVIVE_RADIUS);
    if (helperCount == 0)
    {
        // Like a grave, the progress waits for the next merc.
        return;
    }
    g_VipReviveProgress += GetRenownReviveShare(helperCount, GetConVarFloat(g_CvarVipReviveSeconds), RENOWN_ESCORT_TICK);
    if (g_VipReviveProgress >= 1.0)
    {
        ReviveRenownVip(courier, helpers, helperCount);
        return;
    }
    char line[128];
    FormatRenownReviveHelperLine("Getting the Civilian up", GetRenownRevivePercent(RoundToFloor(g_VipReviveProgress * 1000.0), 1000), helperCount - 1, line, sizeof(line));
    for (int index = 0; index < helperCount; index++)
    {
        ShowRenownReviveHudLine(RENOWN_REVIVE_HUD_CIVILIAN, helpers[index], line);
    }
}

void ReviveRenownVip(int courier, const int[] helpers, int helperCount)
{
    g_VipDown = false;
    g_VipReviveProgress = 0.0;
    TF2_RemoveCondition(courier, TFCond_Dazed);
    int maxHealth = GetRenownClientMaxHealth(courier);
    SetEntityHealth(courier, maxHealth > 1 ? maxHealth / 2 : 1);
    HideRenownVipDownMarkers();
    EmitGameSoundToAll("MVM.PlayerRevived", courier);
    RenownTrace("vip_revived", "helpers=%d", helperCount);
    LogMessage("Renown escort on %s: the Civilian is back up (%d merc%s, %d HP)", g_CurrentMap, helperCount, helperCount == 1 ? "" : "s", GetClientHealth(courier));
    RenownChatAll("{value}The Civilian is back up{reset} and walking");
    // The revive line goes at the end of this tick (EndRenownReviveHud).
    for (int index = 0; index < helperCount; index++)
    {
        RenownChat(helpers[index], "You got {value}the Civilian{reset} back up");
    }
}

// A death the damage hook could not stop: the Civilian is brought back
// where it fell, down, on the next frame.
void RespawnRenownVipDown(int courier)
{
    GetClientAbsOrigin(courier, g_VipFallOrigin);
    g_VipFallOrigin[2] += 8.0;
    RenownTrace("vip_fell", "");
    LogMessage("Renown escort on %s: the Civilian died of something the damage hook did not stop", g_CurrentMap);
    RequestFrame(Frame_RespawnRenownVipDown, g_EscortSerial);
}

public void Frame_RespawnRenownVipDown(any serial)
{
    int courier = GetRenownEscortCourier();
    if (serial != g_EscortSerial || courier == 0)
    {
        return;
    }
    TF2_RespawnPlayer(courier);
    DressRenownEscortCourier(courier);
    TeleportEntity(courier, g_VipFallOrigin, NULL_VECTOR, g_EscortStill);
    SetEntityHealth(courier, 1);
    KnockDownRenownVip(courier);
}
