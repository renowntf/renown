#if defined _RENOWN_ESCORT_STEER_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_STEER_INCLUDED

// Escort: steering the Courier every frame.
// Included from escort.inc.

// ---- Every frame: steering -------------------------------------------------------

public void Frame_RenownEscort(any serial)
{
    if (serial != g_EscortSerial || !g_EscortActive)
    {
        return;
    }
    StepRenownEscort();
    // Arriving stops the escort, and with it this loop.
    if (serial == g_EscortSerial && g_EscortActive)
    {
        RequestFrame(Frame_RenownEscort, serial);
    }
}

float GetRenownEscortYaw(const float from[3], const float to[3])
{
    return RadToDeg(ArcTangent2(to[1] - from[1], to[0] - from[0]));
}

float GetRenownEscortFlatDistance(const float a[3], const float b[3])
{
    float dx = a[0] - b[0];
    float dy = a[1] - b[1];
    return SquareRoot(dx * dx + dy * dy);
}

bool IsRenownEscortAtWaypoint(const float origin[3], int index)
{
    return GetRenownEscortFlatDistance(origin, g_EscortWaypoints[index]) <= RENOWN_ESCORT_WAYPOINT_RADIUS && FloatAbs(origin[2] - g_EscortWaypoints[index][2]) <= RENOWN_ESCORT_WAYPOINT_HEIGHT;
}

// How far along the route the Courier is. It only goes up, so the HUD never
// jitters back while it rounds a corner.
void UpdateRenownEscortTraveled(const float origin[3])
{
    int index = g_EscortWaypointIndex;
    if (index >= g_EscortWaypointCount)
    {
        g_EscortTraveled = g_EscortCumulative[g_EscortWaypointCount - 1];
        return;
    }
    float traveled = g_EscortCumulative[index] - GetRenownEscortFlatDistance(origin, g_EscortWaypoints[index]);
    if (traveled > g_EscortTraveled)
    {
        g_EscortTraveled = traveled;
    }
}

void StepRenownEscort()
{
    g_EscortWantMove = false;
    int courier = GetRenownEscortCourier();
    if (courier == 0 || !g_EscortReady || !IsPlayerAlive(courier))
    {
        return;
    }
    float now = GetGameTime();
    float origin[3];
    GetClientAbsOrigin(courier, origin);
    while (g_EscortWaypointIndex < g_EscortWaypointCount && IsRenownEscortAtWaypoint(origin, g_EscortWaypointIndex))
    {
        g_EscortWaypointIndex++;
        g_EscortBestDistance = 1000000.0;
        g_EscortProgressAt = now;
    }
    UpdateRenownEscortTraveled(origin);
    if (g_EscortWaypointIndex >= g_EscortWaypointCount)
    {
        CompleteRenownEscort(courier);
        return;
    }
    if (!g_EscortMoving)
    {
        // Waiting for mercs is not being stuck.
        g_EscortProgressAt = now;
        g_EscortBestDistance = 1000000.0;
        if (g_EscortDriven && g_EscortSteerMode == RENOWN_ESCORT_STEER_VELOCITY)
        {
            float velocity[3];
            GetEntPropVector(courier, Prop_Data, "m_vecAbsVelocity", velocity);
            velocity[0] = 0.0;
            velocity[1] = 0.0;
            TeleportEntity(courier, NULL_VECTOR, NULL_VECTOR, velocity);
        }
        g_EscortDriven = false;
        return;
    }

    int index = g_EscortWaypointIndex;
    float distance = GetRenownEscortFlatDistance(origin, g_EscortWaypoints[index]);
    g_EscortYaw = GetRenownEscortYaw(origin, g_EscortWaypoints[index]);
    if (distance < g_EscortBestDistance - RENOWN_ESCORT_PROGRESS_STEP)
    {
        g_EscortBestDistance = distance;
        g_EscortProgressAt = now;
    }
    float stuck = now - g_EscortProgressAt;
    if (stuck >= RENOWN_ESCORT_TELEPORT_AFTER)
    {
        TeleportRenownEscortToWaypoint(courier, index);
        g_EscortProgressAt = now;
        g_EscortBestDistance = 1000000.0;
        return;
    }
    bool jumpNow = false;
    if (stuck >= RENOWN_ESCORT_JUMP_AFTER && now >= g_EscortNextJumpAt)
    {
        jumpNow = true;
        g_EscortJumpUntil = now + 0.2;
        g_EscortNextJumpAt = now + RENOWN_ESCORT_JUMP_AFTER;
    }
    g_EscortWantMove = true;
    g_EscortDriven = true;
    if (g_EscortSteerMode == RENOWN_ESCORT_STEER_VELOCITY)
    {
        DriveRenownEscortVelocity(courier, jumpNow);
    }
    else if (g_EscortSteerMode == RENOWN_ESCORT_STEER_TELEPORT)
    {
        DriveRenownEscortTeleport(courier, origin);
    }
    // RENOWN_ESCORT_STEER_CMD: OnPlayerRunCmd reads g_EscortWantMove and
    // g_EscortYaw.
}

void DriveRenownEscortVelocity(int courier, bool jumpNow)
{
    float velocity[3];
    GetEntPropVector(courier, Prop_Data, "m_vecAbsVelocity", velocity);
    float yaw = DegToRad(g_EscortYaw);
    velocity[0] = Cosine(yaw) * RENOWN_ESCORT_SPEED;
    velocity[1] = Sine(yaw) * RENOWN_ESCORT_SPEED;
    if (jumpNow && (GetEntityFlags(courier) & FL_ONGROUND) != 0)
    {
        velocity[2] = RENOWN_ESCORT_JUMP_SPEED;
    }
    float angles[3];
    GetRenownEscortFacing(courier, angles);
    TeleportEntity(courier, NULL_VECTOR, angles, velocity);
}

// The last resort: one frame's worth of walking, put down on the ground.
void DriveRenownEscortTeleport(int courier, const float origin[3])
{
    float yaw = DegToRad(g_EscortYaw);
    float step = RENOWN_ESCORT_SPEED * GetTickInterval();
    float next[3];
    next[0] = origin[0] + Cosine(yaw) * step;
    next[1] = origin[1] + Sine(yaw) * step;
    next[2] = origin[2];
    float top[3];
    top[0] = next[0];
    top[1] = next[1];
    top[2] = next[2] + 18.0;
    float bottom[3];
    bottom[0] = next[0];
    bottom[1] = next[1];
    bottom[2] = next[2] - 64.0;
    float mins[3] = { -24.0, -24.0, 0.0 };
    float maxs[3] = { 24.0, 24.0, 82.0 };
    ScaleVector(mins, GetRenownEscortScale());
    ScaleVector(maxs, GetRenownEscortScale());
    Handle trace = TR_TraceHullFilterEx(top, bottom, mins, maxs, MASK_PLAYERSOLID, RenownEscortTraceFilter, courier);
    bool blocked = TR_StartSolid(trace);
    if (!blocked && TR_DidHit(trace))
    {
        TR_GetEndPosition(next, trace);
    }
    delete trace;
    if (blocked)
    {
        // A wall: the stuck timer hops it to the waypoint.
        return;
    }
    float angles[3];
    GetRenownEscortFacing(courier, angles);
    TeleportEntity(courier, next, angles, g_EscortStill);
}

// Players never block the Courier's own traces; teammates do not collide.
public bool RenownEscortTraceFilter(int entity, int contentsMask, any data)
{
    return entity != data && (entity < 1 || entity > MaxClients);
}

void TeleportRenownEscortToWaypoint(int courier, int index)
{
    float target[3];
    target[0] = g_EscortWaypoints[index][0];
    target[1] = g_EscortWaypoints[index][1];
    target[2] = g_EscortWaypoints[index][2];
    float safe[3];
    if (!FindRenownSafeSpawnCandidate(target, safe, courier, GetRenownEscortScale()))
    {
        safe[0] = target[0];
        safe[1] = target[1];
        safe[2] = target[2] + 16.0;
    }
    float angles[3];
    angles[1] = g_EscortYaw;
    TeleportEntity(courier, safe, angles, g_EscortStill);
}

public Action OnPlayerRunCmd(int client, int &buttons, int &impulse, float vel[3], float angles[3], int &weapon, int &subtype, int &cmdnum, int &tickcount, int &seed, int mouse[2])
{
#if defined RENOWN_TESTS
    // The live spell check's caster (spell_cast_live_tests.inc).
    if (DriveRenownSpellCaster(client, buttons, impulse, vel, angles, weapon))
    {
        return Plugin_Changed;
    }
#endif
    // A robot at the fort turns to it and fires (sidequest/fort.inc).
    if (DriveSqFortAttacker(client, buttons, vel, angles))
    {
        return Plugin_Changed;
    }
    // The Grappling Hooks modifier's key (playlist_grapple.inc).
    if (DriveRenownGrapple(client, buttons, weapon))
    {
        return Plugin_Changed;
    }
    if (!g_EscortActive || client != GetRenownEscortCourier())
    {
        return Plugin_Continue;
    }
    g_EscortCmdCount++;
    if (g_EscortSteerMode != RENOWN_ESCORT_STEER_CMD)
    {
        if (!g_EscortVip)
        {
            return Plugin_Continue;
        }
        FightRenownVip(client, buttons, angles, weapon);
        return Plugin_Changed;
    }
    // Only walking and jumping go through, and the Civilian's own fight.
    buttons = 0;
    impulse = 0;
    vel[0] = 0.0;
    vel[1] = 0.0;
    vel[2] = 0.0;
    bool aims = g_EscortVip && FightRenownVip(client, buttons, angles, weapon);
    if (g_EscortWantMove)
    {
        if (GetGameTime() < g_EscortJumpUntil)
        {
            buttons |= IN_JUMP;
        }
        if (aims)
        {
            GetRenownVipWalk(g_EscortYaw, angles[1], RENOWN_ESCORT_SPEED, vel[0], vel[1]);
            buttons |= GetRenownVipWalkButtons(vel[0], vel[1]);
            return Plugin_Changed;
        }
        buttons |= IN_FORWARD;
        vel[0] = RENOWN_ESCORT_SPEED;
        angles[0] = 0.0;
        angles[1] = g_EscortYaw;
        angles[2] = 0.0;
    }
    return Plugin_Changed;
}
