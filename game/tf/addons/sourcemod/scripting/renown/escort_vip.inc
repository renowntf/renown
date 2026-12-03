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
//   - Each leg pays renown_vip_leg_xp to every merc on RED and fires the team
//     objective "escort-leg"; the last one pays renown_vip_clear_xp more,
//     fires "escort-clear" and wins the run. When the clock
//     (renown_vip_seconds) runs out first, the escort fails and the run goes
//     on (an Expedition is never lost); a new one starts with the next wave.
// Included from escort.inc.

#define RENOWN_VIP_NAME "The Civilian"
#define RENOWN_VIP_MAX_LEGS 6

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
    g_VipLegCount = 0;
    g_VipLeg = 0;
}

bool IsRenownVipWanted()
{
    return GetRenownRunObjective() == RenownObjective_Escort;
}

// Plans the legs and sends the Civilian off on the first. False when it
// could not start; a map without a nav mesh or without room for one leg
// switches the objective off.
bool StartRenownVip()
{
    if (g_EscortActive || !IsRenownVipWanted())
    {
        return false;
    }
    if (!IsRenownEscortNavReady())
    {
        SwitchOffRenownObjective(RenownObjective_Escort, "the Civilian needs the SourcePawn navmesh plugin and a nav mesh");
        return false;
    }
    int wanted = GetConVarInt(g_CvarVipLegs);
    float started = GetEngineTime();
    if (!PlanRenownVipRoute(wanted))
    {
        SwitchOffRenownObjective(RenownObjective_Escort, "no drop point fits a route from the RED spawn");
        return false;
    }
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
    g_EscortVip = true;
    if (!LaunchRenownEscortCourier())
    {
        g_EscortVip = false;
        return false;
    }
    StartRenownObjectiveClock(GetConVarInt(g_CvarVipSeconds));
    RenownTrace("vip_start", "legs=%d", g_VipLegCount);
    return true;
}

bool PlanRenownVipRoute(int wanted)
{
#if defined _navmesh_included
    return PlanRenownVipLegs(wanted);
#else
    #pragma unused wanted
    return false;
#endif
}

void AnnounceRenownVipStart()
{
    char clock[16];
    FormatEx(clock, sizeof(clock), "%d:%02d", GetConVarInt(g_CvarVipSeconds) / 60, GetConVarInt(g_CvarVipSeconds) % 60);
    RenownChatAll("{value}Protect the Civilian.{reset} Walk them through %d drop point%s before %s runs out. They only walk while a merc is close by, and they can't die, only be knocked down.", g_VipLegCount, g_VipLegCount == 1 ? "" : "s", clock);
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
    StopRenownObjectiveClock();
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
        RenownChatAll("Drop point reached. %d to go. Every merc earns {value}+%d XP{reset}.", left, xp);
    }
    else
    {
        RenownChatAll("Drop point reached. %d to go.", left);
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
#if defined _navmesh_included
    // From where the Civilian stands, else from where the last leg ended.
    return KeepRenownEscortRouteTo(from, g_VipLegEnds[g_VipLeg]) || KeepRenownEscortRouteTo(g_VipLegEnds[g_VipLeg - 1], g_VipLegEnds[g_VipLeg]);
#else
    #pragma unused from
    return false;
#endif
}

// Every drop point reached: the run is won.
void ClearRenownVip()
{
    int xp = PayRenownRedTeamXp(GetConVarInt(g_CvarVipClearXp), RENOWN_ESCORT_SOUND_DELIVERED);
    AdvanceTeamObjectiveContracts("escort-clear", 1);
    RenownTrace("vip_clear", "legs=%d", g_VipLegCount);
    int left = GetRenownObjectiveSecondsLeft();
    if (xp > 0)
    {
        RenownChatAll("{value}The Civilian is safe.{reset} Every drop point reached with %d:%02d to spare. Every merc earns {value}+%d XP{reset}.", left / 60, left % 60, xp);
    }
    else
    {
        RenownChatAll("{value}The Civilian is safe.{reset} Every drop point reached with %d:%02d to spare.", left / 60, left % 60);
    }
    ShowRenownAnnouncement("ESCORT CLEARED\nThe Civilian is safe\nThe robots lose this round");
    StopRenownEscort(true);
    EndRenownRunAsWin("the Civilian reached every drop point");
}

// The clock ran out: the escort fails, with no clear reward. An Expedition
// is never lost, so the run goes on and a new escort starts with the next
// wave (run_objective.inc).
void LoseRenownVip()
{
    RenownTrace("vip_clock_out", "leg=%d of=%d", g_VipLeg + 1, g_VipLegCount);
    EmitSoundToAll(RENOWN_ESCORT_SOUND_FAILED);
    RenownChatAll("{error}Time is up.{reset} The Civilian did not make it to drop point %d of %d. A new escort starts with the next wave.", g_VipLeg + 1, g_VipLegCount);
    ShowRenownAnnouncement("ESCORT FAILED\nThe clock ran out\nA new escort starts next wave");
    StopRenownEscort(true);
}

// "Escort · Leg 2 of 3 · 63% · 820 HP · 7:42", or down / waiting for mercs.
void ShowRenownVipHud(int courier, bool alive)
{
    char clock[16];
    FormatRenownObjectiveClock(clock, sizeof(clock));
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
