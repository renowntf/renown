#if defined _RENOWN_INVASION_AUGMENT_EFFECTS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_AUGMENT_EFFECTS_INCLUDED

// The two augmentations TF2 has no attribute for (invasion_augments.inc):
//
//   Homing Rockets  every frame each tracked rocket turns, at a fixed rate,
//                   toward the nearest living defender inside its cone
//   Silent Scope    the sniper dot (env_sniperdot, which also draws the
//                   MvM robot laser) is removed as soon as it is made

#define RENOWN_HOMING_RANGE 1400.0
// Cosine of the half-angle a target must be within: about 60 degrees.
#define RENOWN_HOMING_CONE 0.5
#define RENOWN_HOMING_TURN_PER_SECOND 3.0

ArrayList g_RenownHomingRockets;

void InitRenownInvasionAugmentEffects()
{
    g_RenownHomingRockets = new ArrayList();
}

void ClearRenownHomingRockets()
{
    if (g_RenownHomingRockets != null)
    {
        g_RenownHomingRockets.Clear();
    }
}

// A rocket or sniper dot was made: its owner is known on the next frame.
void HandleRenownAugmentEntityCreated(int entity, const char[] classname)
{
    if (!g_RenownInvasion)
    {
        return;
    }
    if (StrEqual(classname, "tf_projectile_rocket") || StrEqual(classname, "env_sniperdot"))
    {
        RequestFrame(Frame_RenownAugmentEntity, EntIndexToEntRef(entity));
    }
}

public void Frame_RenownAugmentEntity(any reference)
{
    int entity = EntRefToEntIndex(reference);
    if (entity <= MaxClients)
    {
        return;
    }
    int owner = GetEntPropEnt(entity, Prop_Send, "m_hOwnerEntity");
    if (owner < 1 || owner > MaxClients || !IsClientInGame(owner) || !IsRenownInvasionBluPlayer(owner))
    {
        return;
    }
    char classname[32];
    GetEntityClassname(entity, classname, sizeof(classname));
    if (StrEqual(classname, "env_sniperdot"))
    {
        if (HasRenownAugment(owner, Augment_SilentScope))
        {
            RenownTrace("invasion_silent_scope", "client=%d dot=%d", owner, entity);
            AcceptEntityInput(entity, "Kill");
        }
        return;
    }
    if (HasRenownAugment(owner, Augment_HomingRockets))
    {
        g_RenownHomingRockets.Push(reference);
        RenownTrace("invasion_homing_rocket", "client=%d rocket=%d", owner, entity);
    }
}

void TickRenownHomingRockets()
{
    if (g_RenownHomingRockets == null || g_RenownHomingRockets.Length == 0)
    {
        return;
    }
    float turn = RENOWN_HOMING_TURN_PER_SECOND * GetTickInterval();
    for (int index = g_RenownHomingRockets.Length - 1; index >= 0; index--)
    {
        int rocket = EntRefToEntIndex(g_RenownHomingRockets.Get(index));
        if (rocket <= MaxClients)
        {
            g_RenownHomingRockets.Erase(index);
            continue;
        }
        SteerRenownHomingRocket(rocket, turn);
    }
}

void SteerRenownHomingRocket(int rocket, float turn)
{
    float origin[3], velocity[3];
    GetEntPropVector(rocket, Prop_Data, "m_vecAbsOrigin", origin);
    GetEntPropVector(rocket, Prop_Data, "m_vecAbsVelocity", velocity);
    float speed = GetVectorLength(velocity);
    if (speed <= 0.0)
    {
        return;
    }
    float heading[3];
    NormalizeVector(velocity, heading);
    float target[3];
    if (!FindRenownHomingTarget(origin, heading, target))
    {
        return;
    }
    float wanted[3];
    SubtractVectors(target, origin, wanted);
    NormalizeVector(wanted, wanted);
    // Blend the heading toward the target by this frame's share of turn.
    for (int axis = 0; axis < 3; axis++)
    {
        heading[axis] += (wanted[axis] - heading[axis]) * (turn > 1.0 ? 1.0 : turn);
    }
    NormalizeVector(heading, heading);
    ScaleVector(heading, speed);
    float angles[3];
    GetVectorAngles(heading, angles);
    TeleportEntity(rocket, NULL_VECTOR, angles, heading);
}

// The nearest living RED player in front of the rocket, aimed at the chest.
bool FindRenownHomingTarget(const float origin[3], const float heading[3], float target[3])
{
    float best = RENOWN_HOMING_RANGE;
    bool found = false;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        position[2] += 40.0;
        float to[3];
        SubtractVectors(position, origin, to);
        float distance = GetVectorLength(to);
        if (distance >= best || distance <= 0.0)
        {
            continue;
        }
        ScaleVector(to, 1.0 / distance);
        if (GetVectorDotProduct(to, heading) < RENOWN_HOMING_CONE)
        {
            continue;
        }
        best = distance;
        target[0] = position[0];
        target[1] = position[1];
        target[2] = position[2];
        found = true;
    }
    return found;
}
