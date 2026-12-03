#if defined _RENOWN_ESCORT_VIP_LEGS_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_VIP_LEGS_INCLUDED

// The Escort playlist: the Civilian's legs, chained with the Courier's route
// planner (escort_goal.inc). Included from escort_route.inc, nav mesh builds
// only.

// Fills g_VipLegEnds with up to `wanted` legs and keeps the path of the first
// as the route. False when not even one leg fits.
bool PlanRenownVipLegs(int wanted)
{
    RenownRouteBand band;
    GetRenownEscortBand(band);
    float start[3];
    g_VipLegCount = PlanRenownRouteChain(wanted < RENOWN_VIP_MAX_LEGS ? wanted : RENOWN_VIP_MAX_LEGS, band, start, g_VipLegEnds, g_VipLegWalk, "escort drop point");
    return g_VipLegCount > 0 && KeepRenownEscortRouteTo(start, g_VipLegEnds[0]);
}
