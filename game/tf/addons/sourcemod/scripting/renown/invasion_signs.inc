#if defined _RENOWN_INVASION_SIGNS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_SIGNS_INCLUDED

// The robot hologram signs of MvM maps (models/props_mvm/robot_hologram.mdl:
// a dark arrow-shaped sign with a running robot, over a hologram projector)
// point the robots' way to the hatch from RED's side. In Invasion each one
// is turned round, yaw + 180 about its own centre, so it reads the other
// way; position, glow and animation stay. TF2 makes them again at every
// round reset, so they are turned at each round start. Other playlists
// never see this.

#define RENOWN_INVASION_SIGN_MODEL "props_mvm/robot_hologram.mdl"

ArrayList g_RenownTurnedSigns;

void InitRenownInvasionSigns()
{
    g_RenownTurnedSigns = new ArrayList();
}

bool IsRenownInvasionSign(int entity)
{
    char model[PLATFORM_MAX_PATH];
    GetEntPropString(entity, Prop_Data, "m_ModelName", model, sizeof(model));
    return StrContains(model, RENOWN_INVASION_SIGN_MODEL, false) != -1;
}

// Turns every sign not yet turned. Returns how many it turned.
int TurnRenownInvasionSigns()
{
    int turned = 0;
    int sign = -1;
    while ((sign = FindEntityByClassname(sign, "prop_dynamic*")) != -1)
    {
        int reference = EntIndexToEntRef(sign);
        if (!IsRenownInvasionSign(sign) || g_RenownTurnedSigns.FindValue(reference) != -1)
        {
            continue;
        }
        TurnRenownSignAround(sign);
        g_RenownTurnedSigns.Push(reference);
        turned++;
    }
    if (turned > 0)
    {
        LogMessage("Renown Invasion turned %d robot hologram signs round on %s", turned, g_CurrentMap);
    }
    return turned;
}

// Half a turn about the vertical line through the sign's centre: the
// origin is mirrored through that centre and the yaw grows by 180.
void TurnRenownSignAround(int sign)
{
    float origin[3], angles[3], mins[3], maxs[3];
    GetEntPropVector(sign, Prop_Data, "m_vecAbsOrigin", origin);
    GetEntPropVector(sign, Prop_Data, "m_angAbsRotation", angles);
    GetEntPropVector(sign, Prop_Send, "m_vecMins", mins);
    GetEntPropVector(sign, Prop_Send, "m_vecMaxs", maxs);
    float oldYaw = angles[1];
    // The bounds are in the model's own frame; their centre, in the world.
    float local[3], center[3];
    local[0] = (mins[0] + maxs[0]) * 0.5;
    local[1] = (mins[1] + maxs[1]) * 0.5;
    local[2] = 0.0;
    RotateRenownVectorYaw(local, angles[1], center);
    AddVectors(origin, center, center);
    float turned[3];
    turned[0] = 2.0 * center[0] - origin[0];
    turned[1] = 2.0 * center[1] - origin[1];
    turned[2] = origin[2];
    angles[1] = AngleNormalizeRenown(angles[1] + 180.0);
    TeleportEntity(sign, turned, angles, NULL_VECTOR);
    RenownTrace("invasion_sign_turned", "entity=%d old_yaw=%.1f new_yaw=%.1f x=%.1f y=%.1f z=%.1f", sign, oldYaw, angles[1], turned[0], turned[1], turned[2]);
}

void RotateRenownVectorYaw(const float vector[3], float yaw, float result[3])
{
    float radians = DegToRad(yaw);
    float c = Cosine(radians);
    float s = Sine(radians);
    result[0] = vector[0] * c - vector[1] * s;
    result[1] = vector[0] * s + vector[1] * c;
    result[2] = vector[2];
}

float AngleNormalizeRenown(float angle)
{
    while (angle > 180.0)
    {
        angle -= 360.0;
    }
    while (angle <= -180.0)
    {
        angle += 360.0;
    }
    return angle;
}

// Invasion stopped on a live map: every turned sign goes back.
void RestoreRenownInvasionSigns()
{
    if (g_RenownTurnedSigns == null)
    {
        return;
    }
    for (int index = 0; index < g_RenownTurnedSigns.Length; index++)
    {
        int sign = EntRefToEntIndex(g_RenownTurnedSigns.Get(index));
        if (sign > MaxClients)
        {
            // Half a turn about the same centre undoes the first.
            TurnRenownSignAround(sign);
        }
    }
    g_RenownTurnedSigns.Clear();
}

void ForgetRenownTurnedSigns()
{
    if (g_RenownTurnedSigns != null)
    {
        g_RenownTurnedSigns.Clear();
    }
}
