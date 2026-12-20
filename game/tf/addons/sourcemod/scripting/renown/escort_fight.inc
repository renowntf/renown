#if defined _RENOWN_ESCORT_FIGHT_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_FIGHT_INCLUDED

// The Escort playlist's Civilian: what the robots come for, its size and its
// shotgun. The Courier of the Expeditions playlist has none of it.
//
//   - While the Civilian stands, the robots' marker (the pressure flag,
//     modes_objectives.inc) sits on it, so they walk to it and not to a merc,
//     who may be in the RED spawn room where no robot can go. While it is
//     down the marker goes to a random merc again.
//   - It is a quarter bigger than a merc, hull included: still under the 128
//     unit doors and 64 wide gaps of TF2's maps.
//   - It shoots the nearest robot it can see within RENOWN_VIP_FIGHT_RANGE
//     with the Engineer's stock shotgun, and keeps walking its route.
// Included from escort.inc.

#define RENOWN_VIP_SCALE 1.25
#define RENOWN_VIP_FIGHT_RANGE 900.0
// The stock shotgun's clip.
#define RENOWN_VIP_CLIP 6

// The robot it shoots at, by userid; 0 for none.
int g_VipTarget;
bool g_VipReloading;

void ResetRenownVipFight()
{
    g_VipTarget = 0;
    g_VipReloading = false;
}

// ---- Rules, no game state (escort_fight_tests.inc) ---------------------------------

// Not before a merc has reached it either (#285): until then the robots come
// for the mercs, so they are not waiting at the Civilian when it sets off.
bool RenownPressureFollowsCivilian(bool vip, bool ready, bool alive, bool down, bool met)
{
    return vip && ready && alive && !down && met;
}

// An empty clip is filled whole before the next shot, not shot out again
// one shell at a time.
bool RenownVipReloads(bool reloading, int clip)
{
    if (clip <= 0)
    {
        return true;
    }
    return reloading && clip < RENOWN_VIP_CLIP;
}

// Walking along moveYaw while facing aimYaw: the user command's forward and
// right speeds.
void GetRenownVipWalk(float moveYaw, float aimYaw, float speed, float &forwardSpeed, float &rightSpeed)
{
    float turn = DegToRad(moveYaw - aimYaw);
    forwardSpeed = Cosine(turn) * speed;
    rightSpeed = -Sine(turn) * speed;
}

int GetRenownVipWalkButtons(float forwardSpeed, float rightSpeed)
{
    int buttons = 0;
    if (forwardSpeed > 1.0)
    {
        buttons |= IN_FORWARD;
    }
    else if (forwardSpeed < -1.0)
    {
        buttons |= IN_BACK;
    }
    if (rightSpeed > 1.0)
    {
        buttons |= IN_MOVERIGHT;
    }
    else if (rightSpeed < -1.0)
    {
        buttons |= IN_MOVELEFT;
    }
    return buttons;
}

// ---- Size --------------------------------------------------------------------------

float GetRenownEscortScale()
{
    return g_EscortVip ? RENOWN_VIP_SCALE : 1.0;
}

void ScaleRenownEscortCourier(int courier)
{
    if (!g_EscortVip)
    {
        return;
    }
    // The input, not the netprop alone: it also grows the collision hull.
    char scaleText[32];
    FormatEx(scaleText, sizeof(scaleText), "%.3f 0", RENOWN_VIP_SCALE);
    SetVariantString(scaleText);
    AcceptEntityInput(courier, "SetModelScale");
}

// ---- The robots' marker --------------------------------------------------------------

bool IsRenownPressureOnCivilian()
{
    int courier = GetRenownEscortCourier();
    return courier != 0 && RenownPressureFollowsCivilian(g_EscortVip, g_EscortReady, IsPlayerAlive(courier), g_VipDown, g_VipMet);
}

// Every second while the Civilian stands (Timer_ExpeditionPressure).
void HoldPressureFlagOnCivilian()
{
    CreatePressureFlag();
    int flag = GetRenownPressureFlag();
    if (flag == -1)
    {
        return;
    }
    float origin[3];
    GetClientAbsOrigin(GetRenownEscortCourier(), origin);
    origin[2] += 36.0;
    TeleportEntity(flag, origin, NULL_VECTOR, NULL_VECTOR);
    HoldPressureFlagDropped();
}

// ---- The shotgun ---------------------------------------------------------------------

// A robot the Civilian may shoot: alive on BLU, and neither hidden from a
// merc nor unhurt by a shot (uber, the spawn room's included).
bool IsRenownVipPrey(int client)
{
    return IsClientInGame(client) && IsPlayerAlive(client) && GetClientTeam(client) == RenownRobotTeam()
        && !TF2_IsPlayerInCondition(client, TFCond_Cloaked) && !TF2_IsPlayerInCondition(client, TFCond_Stealthed)
        && !TF2_IsPlayerInCondition(client, TFCond_Disguised)
        && !TF2_IsPlayerInCondition(client, TFCond_Ubercharged) && !TF2_IsPlayerInCondition(client, TFCond_UberchargedHidden);
}

// Halfway from the feet to the eyes, which grow with a giant.
void GetRenownVipAimPoint(int client, float point[3])
{
    float eyes[3];
    GetClientAbsOrigin(client, point);
    GetClientEyePosition(client, eyes);
    point[2] = (point[2] + eyes[2]) * 0.5;
}

// Every escort tick while the Civilian stands: the nearest robot in sight.
void PickRenownVipTarget(int courier)
{
    g_VipTarget = 0;
    if (!IsPlayerAlive(courier))
    {
        return;
    }
    float eyes[3];
    GetClientEyePosition(courier, eyes);
    float nearest = RENOWN_VIP_FIGHT_RANGE;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsRenownVipPrey(client))
        {
            continue;
        }
        float point[3];
        GetRenownVipAimPoint(client, point);
        float distance = GetVectorDistance(eyes, point);
        if (distance >= nearest)
        {
            continue;
        }
        Handle trace = TR_TraceRayFilterEx(eyes, point, MASK_SHOT, RayType_EndPoint, RenownEscortTraceFilter, courier);
        bool seen = !TR_DidHit(trace);
        delete trace;
        if (seen)
        {
            nearest = distance;
            g_VipTarget = GetClientUserId(client);
        }
    }
    if (g_VipTarget != 0)
    {
        // Its shells never run out; it reloads like anybody.
        RefillPlayerAmmo(courier);
    }
}

// Where the Civilian looks to hit its target. False without one.
bool GetRenownVipAim(int courier, float angles[3])
{
    if (!g_EscortVip || g_VipDown || g_VipTarget == 0)
    {
        return false;
    }
    int target = GetClientOfUserId(g_VipTarget);
    if (target < 1 || target > MaxClients || !IsClientInGame(target) || !IsPlayerAlive(target))
    {
        return false;
    }
    float eyes[3];
    float point[3];
    float direction[3];
    GetClientEyePosition(courier, eyes);
    GetRenownVipAimPoint(target, point);
    MakeVectorFromPoints(eyes, point, direction);
    GetVectorAngles(direction, angles);
    if (angles[0] > 180.0)
    {
        angles[0] -= 360.0;
    }
    angles[2] = 0.0;
    return true;
}

// The way the Courier faces when a driver puts its angles on it: at the
// Civilian's target, else along the route.
void GetRenownEscortFacing(int courier, float angles[3])
{
    if (GetRenownVipAim(courier, angles))
    {
        return;
    }
    angles[0] = 0.0;
    angles[1] = g_EscortYaw;
    angles[2] = 0.0;
}

// The Civilian's user command, every frame: draws the shotgun, aims, shoots
// and reloads. True when it aims, so the walk goes by another yaw.
bool FightRenownVip(int courier, int &buttons, float angles[3], int &weapon)
{
    if (!g_EscortReady || g_VipDown || !IsPlayerAlive(courier))
    {
        return false;
    }
    int shotgun = GetPlayerWeaponSlot(courier, 0);
    if (shotgun == -1)
    {
        return false;
    }
    if (GetEntPropEnt(courier, Prop_Send, "m_hActiveWeapon") != shotgun)
    {
        weapon = shotgun;
        return GetRenownVipAim(courier, angles);
    }
    int clip = GetEntProp(shotgun, Prop_Send, "m_iClip1");
    g_VipReloading = RenownVipReloads(g_VipReloading, clip);
    bool aims = GetRenownVipAim(courier, angles);
    if (aims && !g_VipReloading)
    {
        buttons |= IN_ATTACK;
    }
    else if (clip < RENOWN_VIP_CLIP)
    {
        buttons |= IN_RELOAD;
    }
    return aims;
}
