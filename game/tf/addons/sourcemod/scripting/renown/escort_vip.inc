#if defined _RENOWN_ESCORT_VIP_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_VIP_INCLUDED

// The Escort playlist: the Courier as "the Civilian", from wave 1.
//
//   - It walks renown_vip_legs legs (3): the first from beside the RED spawn
//     to a drop point 2,000 to 4,000 units of walking away, each next one on
//     from where the last ended, further toward the robots' spawn. A map with
//     room for fewer walks fewer (at least 1; the log says why).
//   - It moves like the Courier (only with a living merc within 500 units)
//     but never waits between waves, and it cannot die: lethal damage knocks
//     it down instead (escort_vip_down.inc).
//   - The robots come for it, and it shoots back (escort_fight.inc).
//   - Its clock starts when a merc first reaches it, and from the end of its
//     Uber it loses at most RENOWN_VIP_DAMAGE_SHARE of its health a second.
//   - Each leg pays renown_vip_leg_xp to every merc on RED and fires the team
//     objective "escort-leg"; the last one pays renown_vip_clear_xp more,
//     fires "escort-clear" and wins the run. When the clock
//     (renown_vip_seconds) runs out first, the escort fails and the wave
//     starts again (mission_end.inc).
// Included from escort.inc.

#define RENOWN_VIP_NAME "The Civilian"
#define RENOWN_VIP_MAX_LEGS 6
// The Civilian is ubered and takes no damage until a merc first reaches it,
// and the robots come for the mercs until then. The Uber lasts this many
// seconds more after that, while the squad takes position (#285): on
// 20 Dec live, robots already on the field waited at the Civilian through
// a fixed 8 s Uber and had it down 16 s into the run.
#define RENOWN_VIP_HEAD_START 8.0
// The most the Civilian loses in a second, of its max health, however many
// robots hit it (#285): on 21 Dec live it went from 800 HP to 0 about a
// second after its Uber. At a tenth it stands 9 seconds from full health and
// 4 from the half it gets up with, about as long as one merc needs to get it
// up, so a squad that does not clear the robots still loses it.
#define RENOWN_VIP_DAMAGE_SHARE 0.1

ConVar g_CvarVipSeconds;
ConVar g_CvarVipLegs;
ConVar g_CvarVipLegXp;
ConVar g_CvarVipClearXp;
ConVar g_CvarVipReviveSeconds;

// Where each leg ends and how long its walk is.
float g_VipLegEnds[RENOWN_VIP_MAX_LEGS][3];
float g_VipLegWalk[RENOWN_VIP_MAX_LEGS];
int g_VipLegCount;
// The leg being walked, from 0.
int g_VipLeg;
bool g_VipDown;
// A merc has reached the Civilian since it arrived (#285).
bool g_VipMet;
float g_VipMetAt;
// What the Civilian lost lately, draining at its limit a second, and when
// that was last worked out.
float g_VipDamageRecent;
float g_VipDamageAt;

// ---- Rules, no game state (escort_fight_tests.inc) ---------------------------------

// No damage reaches the Civilian before a merc has.
bool RenownVipShielded(bool vip, bool met)
{
    return vip && !met;
}

// How much of a hit counts, in whole points. recent is what it lost lately:
// it drains at the limit a second, and a hit fills it to one second's worth.
float CapRenownVipDamage(float damage, float &recent, float elapsed, int maxHealth)
{
    float limit = float(maxHealth) * RENOWN_VIP_DAMAGE_SHARE;
    recent -= elapsed * limit;
    if (recent < 0.0)
    {
        recent = 0.0;
    }
    float room = recent < limit ? float(RoundToFloor(limit - recent)) : 0.0;
    float taken = damage > room ? room : damage;
    recent += taken;
    return taken;
}

void CreateRenownVipConVars()
{
    g_CvarVipSeconds = CreateConVar("renown_vip_seconds", "600", "Escort playlist: seconds on the clock to walk the Civilian through every drop point", FCVAR_NOTIFY, true, 10.0, true, 7200.0);
    g_CvarVipLegs = CreateConVar("renown_vip_legs", "3", "Escort playlist: drop points the Civilian walks to", FCVAR_NOTIFY, true, 1.0, true, float(RENOWN_VIP_MAX_LEGS));
    g_CvarVipLegXp = CreateConVar("renown_vip_leg_xp", "250", "Escort playlist: XP for every merc on RED at each drop point", FCVAR_NOTIFY, true, 0.0, true, 100000.0);
    g_CvarVipClearXp = CreateConVar("renown_vip_clear_xp", "500", "Escort playlist: XP for every merc on RED when the last drop point is reached", FCVAR_NOTIFY, true, 0.0, true, 100000.0);
    g_CvarVipReviveSeconds = CreateConVar("renown_vip_revive_seconds", "4", "Escort playlist: seconds one merc needs to get the downed Civilian up; more mercs are faster", FCVAR_NOTIFY, true, 0.5, true, 60.0);
}

void RenownVipMapStart()
{
    // The map change took the Civilian with the rest of the escort.
    g_EscortVip = false;
    g_VipDown = false;
    g_VipMet = false;
    g_VipLegCount = 0;
    g_VipLeg = 0;
    ResetRenownVipFight();
}

bool IsRenownVipWanted()
{
    return GetRenownRunObjective() == RenownObjective_Escort;
}

// Plans the legs and sends the Civilian off on the first. False when it
// could not start: without room for one leg the objective waits for a route
// or is switched off (HoldRenownObjective).
bool StartRenownVip()
{
    if (g_EscortActive || !IsRenownVipWanted())
    {
        return false;
    }
    int wanted = GetConVarInt(g_CvarVipLegs);
    float started = GetEngineTime();
    if (!PlanRenownVipLegs(wanted))
    {
        HoldRenownObjective(RenownObjective_Escort, "no drop point fits a route from the RED spawn");
        return false;
    }
    LogRenownRouteSource("escort");
    LogMessage("Renown escort planned %d of %d legs on %s in %.2f s", g_VipLegCount, wanted, g_CurrentMap, GetEngineTime() - started);
    for (int leg = 0; leg < g_VipLegCount; leg++)
    {
        LogMessage("Renown escort leg %d: drop point %.0f %.0f %.0f, %.0f units of walking", leg + 1, g_VipLegEnds[leg][0], g_VipLegEnds[leg][1], g_VipLegEnds[leg][2], g_VipLegWalk[leg]);
    }
    if (g_VipLegCount < wanted)
    {
        LogMessage("Renown escort on %s walks %d legs instead of %d: no further drop point %.0f to %.0f units of walking on that keeps clear of the earlier ones and of the robots' spawn", g_CurrentMap, g_VipLegCount, wanted, RENOWN_ESCORT_ROUTE_LOOSE_MIN, RENOWN_ESCORT_ROUTE_LOOSE_MAX);
    }
    g_VipLeg = 0;
    g_VipDown = false;
    g_VipMet = false;
    ResetRenownVipFight();
    g_EscortVip = true;
    if (!LaunchRenownEscortCourier())
    {
        g_EscortVip = false;
        return false;
    }
    ClearRenownObjectiveHold();
    // The clock waits for the first merc (MeetRenownVip, #285).
    StopRenownObjectiveClock();
    RenownTrace("vip_start", "legs=%d courier=%d", g_VipLegCount, GetRenownEscortCourier());
    return true;
}

void AnnounceRenownVipStart()
{
    char clock[16];
    FormatEx(clock, sizeof(clock), "%d:%02d", GetConVarInt(g_CvarVipSeconds) / 60, GetConVarInt(g_CvarVipSeconds) % 60);
    RenownChatAll("Get the Civilian to {value}%d{reset} drop point%s", g_VipLegCount, g_VipLegCount == 1 ? "" : "s");
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "ESCORT\nProtect the Civilian\n%d drop point%s · %s on the clock", g_VipLegCount, g_VipLegCount == 1 ? "" : "s", clock);
    ShowRenownAnnouncement(announcement);
}

// From StopRenownEscort: the Civilian leaves, with its clock and markers.
void StopRenownVip(int courier)
{
    if (courier != 0)
    {
        SDKUnhook(courier, SDKHook_OnTakeDamageAlive, OnRenownVipTakeDamage);
    }
    if (g_VipDown)
    {
        HideRenownVipDownMarkers();
    }
    g_EscortVip = false;
    g_VipDown = false;
    g_VipMet = false;
    ResetRenownVipFight();
    StopRenownObjectiveClock();
}

// From the escort tick, the first time a merc is close enough to walk the
// Civilian: the clock starts, the robots turn to it and the shield ends after
// the head start.
void MeetRenownVip(int courier)
{
    g_VipMet = true;
    g_VipMetAt = GetGameTime();
    g_VipDamageRecent = 0.0;
    g_VipDamageAt = g_VipMetAt;
    StartRenownObjectiveClock(GetConVarInt(g_CvarVipSeconds));
    TF2_RemoveCondition(courier, TFCond_UberchargedCanteen);
    TF2_AddCondition(courier, TFCond_UberchargedCanteen, RENOWN_VIP_HEAD_START);
    RenownTrace("vip_met", "leg=%d", g_VipLeg + 1);
    LogMessage("Renown escort on %s: a merc reached the Civilian; its Uber ends in %.0f s, then it loses at most %.0f HP a second; %d s on the clock", g_CurrentMap, RENOWN_VIP_HEAD_START, float(g_EscortMaxHealth) * RENOWN_VIP_DAMAGE_SHARE, GetRenownObjectiveSecondsLeft());
    RenownChatAll("{value}The Civilian is on the way{reset}, ubered for %.0f more seconds", RENOWN_VIP_HEAD_START);
}

// Every escort tick. False when the clock ran out and the escort ended.
bool TickRenownVip(int courier)
{
    if (TickRenownObjectiveClock("escort"))
    {
        LoseRenownVip();
        return false;
    }
    if (g_VipDown)
    {
        TickRenownVipRevive(courier);
    }
    else
    {
        PickRenownVipTarget(courier);
    }
    return true;
}

// The Civilian reached the end of its leg.
void DeliverRenownVipLeg(int courier)
{
    int delivered = g_VipLeg + 1;
    int left = g_VipLegCount - delivered;
    RenownTrace("vip_leg", "leg=%d of=%d", delivered, g_VipLegCount);
    LogMessage("Renown escort on %s: the Civilian reached drop point %d of %d", g_CurrentMap, delivered, g_VipLegCount);
    int xp = PayRenownRedTeamXp(GetConVarInt(g_CvarVipLegXp), RENOWN_ESCORT_SOUND_DELIVERED);
    AdvanceTeamObjectiveContracts("escort-leg", 1);
    if (left <= 0)
    {
        ClearRenownVip();
        return;
    }
    if (xp > 0)
    {
        RenownChatAll("Drop point reached, %d to go, {xp}+%d XP{reset} each", left, xp);
    }
    else
    {
        RenownChatAll("Drop point reached, %d to go", left);
    }
    g_VipLeg++;
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    if (!SetRenownVipLegRoute(origin))
    {
        // Planned before, so this should not happen. The legs walked count.
        LogError("Renown escort on %s found no path to drop point %d; the escort ends with %d legs", g_CurrentMap, g_VipLeg + 1, g_VipLeg);
        g_VipLegCount = g_VipLeg;
        ClearRenownVip();
        return;
    }
    g_EscortWaypointIndex = 1;
    g_EscortTraveled = 0.0;
    g_EscortBestDistance = 1000000.0;
    g_EscortProgressAt = GetGameTime();
    ShowRenownEscortMarkers();
}

bool SetRenownVipLegRoute(const float from[3])
{
    // From where the Civilian stands, else from where the last leg ended.
    return KeepRenownEscortRouteTo(from, g_VipLegEnds[g_VipLeg]) || KeepRenownEscortRouteTo(g_VipLegEnds[g_VipLeg - 1], g_VipLegEnds[g_VipLeg]);
}

// Every drop point reached: the escort is won, and a new one starts
// (objective_endless.inc).
void ClearRenownVip()
{
    int xp = PayRenownRedTeamXp(GetConVarInt(g_CvarVipClearXp), RENOWN_ESCORT_SOUND_DELIVERED);
    AdvanceTeamObjectiveContracts("escort-clear", 1);
    RenownTrace("vip_clear", "legs=%d", g_VipLegCount);
    int left = GetRenownObjectiveSecondsLeft();
    if (xp > 0)
    {
        RenownChatAll("{value}The Civilian is safe{reset}, %d:%02d left, {xp}+%d XP{reset}", left / 60, left % 60, xp);
    }
    else
    {
        RenownChatAll("{value}The Civilian is safe{reset}, %d:%02d left", left / 60, left % 60);
    }
    ShowRenownObjectiveEnd("ESCORT CLEARED\nThe Civilian is safe", "escort", "The robots lose this round");
    StopRenownEscort(true);
    if (!RepeatRenownRunObjective("escort", "the Civilian reached every drop point"))
    {
        EndRenownRunAsWin("the Civilian reached every drop point");
    }
}

// The clock ran out: the escort fails, with no clear reward, and a new one
// starts (objective_endless.inc).
void LoseRenownVip()
{
    RenownTrace("vip_clock_out", "leg=%d of=%d", g_VipLeg + 1, g_VipLegCount);
    EmitSoundToAll(RENOWN_ESCORT_SOUND_FAILED);
    RenownChatAll("{error}Time is up{reset} at drop point %d of %d", g_VipLeg + 1, g_VipLegCount);
    ShowRenownObjectiveEnd("ESCORT FAILED\nThe clock ran out", "escort", "The wave starts again");
    StopRenownEscort(true);
    if (!RepeatRenownRunObjective("escort", "the escort clock ran out"))
    {
        EndRenownRunAsLoss("the escort clock ran out");
    }
}

// "Escort · Leg 2 of 3 · 63% · 820 HP · 7:42", or down / waiting for mercs.
void ShowRenownVipHud(int courier, bool alive)
{
    char clock[16];
    if (g_VipMet)
    {
        FormatRenownObjectiveClock(clock, sizeof(clock));
    }
    else
    {
        // Not started: all of it.
        FormatEx(clock, sizeof(clock), "%d:%02d", GetConVarInt(g_CvarVipSeconds) / 60, GetConVarInt(g_CvarVipSeconds) % 60);
    }
    char state[48];
    if (g_VipDown || !alive)
    {
        strcopy(state, sizeof(state), "down");
    }
    else if (!g_EscortMoving)
    {
        FormatEx(state, sizeof(state), "%d HP · waiting for mercs", GetClientHealth(courier));
    }
    else
    {
        FormatEx(state, sizeof(state), "%d HP", GetClientHealth(courier));
    }
    char line[128];
    FormatEx(line, sizeof(line), "Escort · Leg %d of %d · %d%% · %s · %s", g_VipLeg + 1, g_VipLegCount, GetRenownEscortPercent(), state, clock);
    ShowRenownObjectiveHud(g_EscortHud, 134, 80, 172, RENOWN_ESCORT_TICK + 0.35, line);
}
