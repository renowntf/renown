#if defined _RENOWN_HEADS_PROPS_INCLUDED
    #endinput
#endif
#define _RENOWN_HEADS_PROPS_INCLUDED

// Robot heads: the head props on the ground, their look, toss and fade.
// Included from heads.inc.

// TF2 has no head gib for the Engineer robot or the Sentry Buster. The
// Engineer gets the worker robot's head, the Buster a small copy of itself.
#define RENOWN_HEAD_MODEL_ENGINEER "models/bots/bot_worker/bot_worker_head_gib.mdl"
#define RENOWN_HEAD_MODEL_BUSTER "models/bots/demo/bot_sentry_buster.mdl"
#define RENOWN_HEAD_BUSTER_SCALE 0.3
// A giant whose class has no giant head gib wears the robot's head this big.
#define RENOWN_HEAD_GIANT_SCALE 1.75
// Robots are always BLU. In every head gib and the worker robot's head, skin
// 0 is RED and skin 1 is BLU (TF2's own gibs pick it by team); the Sentry
// Buster model has one skin, which is BLU.
#define RENOWN_HEAD_SKIN_BLU 1
#define RENOWN_HEAD_SKIN_BUSTER 0

// Indexed by TFClassType: TF2's robot head gibs, and the giant ones where
// TF2 has them ("" for none).
char g_RenownHeadModels[10][] =
{
    "",
    "models/bots/gibs/scoutbot_gib_head.mdl",
    "models/bots/gibs/sniperbot_gib_head.mdl",
    "models/bots/gibs/soldierbot_gib_head.mdl",
    "models/bots/gibs/demobot_gib_head.mdl",
    "models/bots/gibs/medicbot_gib_head.mdl",
    "models/bots/gibs/heavybot_gib_head.mdl",
    "models/bots/gibs/pyrobot_gib_head.mdl",
    "models/bots/gibs/spybot_gib_head.mdl",
    RENOWN_HEAD_MODEL_ENGINEER
};
char g_RenownHeadGiantModels[10][] =
{
    "",
    "models/bots/gibs/scoutbot_gib_boss_head.mdl",
    "",
    "models/bots/gibs/soldierbot_gib_boss_head.mdl",
    "models/bots/gibs/demobot_gib_boss_head.mdl",
    "",
    "models/bots/gibs/heavybot_gib_boss_head.mdl",
    "models/bots/gibs/pyrobot_gib_boss_head.mdl",
    "",
    ""
};

// The model and scale of a head.
void GetRenownHeadLook(int classIndex, int size, char[] model, int maxlen, float &scale)
{
    scale = 1.0;
    if (size == RENOWN_HEAD_SIZE_BUSTER)
    {
        strcopy(model, maxlen, RENOWN_HEAD_MODEL_BUSTER);
        scale = RENOWN_HEAD_BUSTER_SCALE;
        return;
    }
    if (classIndex < 1 || classIndex > 9)
    {
        classIndex = view_as<int>(TFClass_Soldier);
    }
    bool big = size == RENOWN_HEAD_SIZE_GIANT || size == RENOWN_HEAD_SIZE_BOSS;
    if (big && g_RenownHeadGiantModels[classIndex][0] != '\0')
    {
        strcopy(model, maxlen, g_RenownHeadGiantModels[classIndex]);
        return;
    }
    strcopy(model, maxlen, g_RenownHeadModels[classIndex]);
    if (big)
    {
        scale = RENOWN_HEAD_GIANT_SCALE;
    }
}

// The skin that draws a head of this size in BLU.
int GetRenownHeadSkin(int size)
{
    return size == RENOWN_HEAD_SIZE_BUSTER ? RENOWN_HEAD_SKIN_BUSTER : RENOWN_HEAD_SKIN_BLU;
}

int FindFreeRenownHeadSlot()
{
    int oldest = 0;
    for (int slot = 0; slot < RENOWN_HEAD_MAX_LIVE; slot++)
    {
        if (EntRefToEntIndex(g_HeadRef[slot]) == INVALID_ENT_REFERENCE)
        {
            return slot;
        }
        if (g_HeadBornAt[slot] < g_HeadBornAt[oldest])
        {
            oldest = slot;
        }
    }
    RemoveRenownHead(oldest);
    return oldest;
}

// A head prop at the robot's head, tossed up and outlined. Returns its slot,
// or -1 when the prop could not be made.
int SpawnRenownHead(const float origin[3], int robot, int classIndex, int size, bool giant, bool boss, const char[] icon)
{
    char model[PLATFORM_MAX_PATH];
    float scale;
    GetRenownHeadLook(classIndex, size, model, sizeof(model), scale);
    int entity = CreateRenownHeadProp(model, scale, GetRenownHeadSkin(size));
    if (entity == -1)
    {
        LogError("Renown could not make a robot head prop with %s", model);
        return -1;
    }
    float velocity[3], angles[3], spin[3];
    velocity[0] = GetRandomFloat(-90.0, 90.0);
    velocity[1] = GetRandomFloat(-90.0, 90.0);
    velocity[2] = GetRandomFloat(200.0, 280.0);
    angles[1] = GetRandomFloat(0.0, 360.0);
    spin[0] = GetRandomFloat(-300.0, 300.0);
    spin[1] = GetRandomFloat(-300.0, 300.0);
    TeleportEntity(entity, origin, angles, velocity);
    if (HasEntProp(entity, Prop_Data, "m_vecAngVelocity"))
    {
        SetEntPropVector(entity, Prop_Data, "m_vecAngVelocity", spin);
    }

    int slot = FindFreeRenownHeadSlot();
    g_HeadRef[slot] = EntIndexToEntRef(entity);
    g_HeadBornAt[slot] = GetGameTime();
    g_HeadRobot[slot] = robot;
    g_HeadClass[slot] = classIndex;
    g_HeadSize[slot] = size;
    g_HeadGiant[slot] = giant;
    g_HeadBoss[slot] = boss;
    strcopy(g_HeadIcon[slot], sizeof(g_HeadIcon[]), icon);
    ClearRenownHeadTaken(slot);
    char glowName[48];
    FormatEx(glowName, sizeof(glowName), "renown_head_%d", slot);
    g_HeadGlow[slot] = CreateRenownEntityOutline(entity, g_RenownHeadGlowColors[size], glowName);
    HideRenownHeadFromTakers(entity, slot);
    HideRenownHeadFromTakers(EntRefToEntIndex(g_HeadGlow[slot]), slot);
    StartRenownHeadReach(entity, slot);
    EmitSoundToAll(RENOWN_HEAD_SOUND_DROP, entity);
    // The skin as the prop has it, for the self-test's heads check.
    RenownTrace("head_drop", "slot=%d robot=%s size=%s skin=%d model=%s", slot, g_RobotIds[robot], g_RenownHeadSizeIds[size], GetEntProp(entity, Prop_Send, "m_nSkin"), model);
    if (g_HeadTimer == null)
    {
        g_HeadTimer = CreateTimer(RENOWN_HEAD_TICK, Timer_RenownHeads, 0, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
    return slot;
}

// A physics prop that tumbles and lands, which no player bumps into. A
// model without a physics shape is a plain prop that falls instead. skin is
// the model's skin (GetRenownHeadSkin).
int CreateRenownHeadProp(const char[] model, float scale, int skin)
{
    char scaleText[16];
    FloatToString(scale, scaleText, sizeof(scaleText));
    char skinText[8];
    IntToString(skin, skinText, sizeof(skinText));
    int entity = CreateEntityByName("prop_physics_override");
    if (entity != -1)
    {
        DispatchKeyValue(entity, "targetname", "renown_robot_head");
        DispatchKeyValue(entity, "model", model);
        DispatchKeyValue(entity, "skin", skinText);
        DispatchKeyValue(entity, "modelscale", scaleText);
        // Debris: the world stops it, players and robots walk through.
        DispatchKeyValue(entity, "CollisionGroup", "1");
        DispatchKeyValue(entity, "spawnflags", "4");
        if (DispatchSpawn(entity) && IsValidEntity(entity) && GetEntityMoveType(entity) == MOVETYPE_VPHYSICS)
        {
            SetEntPropFloat(entity, Prop_Send, "m_flModelScale", scale);
            return entity;
        }
        if (IsValidEntity(entity))
        {
            AcceptEntityInput(entity, "Kill");
        }
    }
    entity = CreateEntityByName("prop_dynamic_override");
    if (entity == -1)
    {
        return -1;
    }
    DispatchKeyValue(entity, "targetname", "renown_robot_head");
    DispatchKeyValue(entity, "model", model);
    DispatchKeyValue(entity, "skin", skinText);
    DispatchKeyValue(entity, "modelscale", scaleText);
    DispatchKeyValue(entity, "solid", "0");
    if (!DispatchSpawn(entity) || !IsValidEntity(entity))
    {
        if (IsValidEntity(entity))
        {
            AcceptEntityInput(entity, "Kill");
        }
        return -1;
    }
    SetEntPropFloat(entity, Prop_Send, "m_flModelScale", scale);
    SetEntityMoveType(entity, MOVETYPE_FLYGRAVITY);
    return entity;
}

// Each merc's copy: the entity is not sent to a merc who took the head in
// this slot (OnRenownHeadTransmit in heads.inc).
void HideRenownHeadFromTakers(int entity, int slot)
{
    if (entity <= MaxClients || entity >= sizeof(g_HeadSlotOfEntity))
    {
        return;
    }
    g_HeadSlotOfEntity[entity] = slot + 1;
    SDKHook(entity, SDKHook_SetTransmit, OnRenownHeadTransmit);
    KeepRenownHeadChecked(entity);
}

// The engine sends an entity flagged "always" to every client without
// asking the SetTransmit hook, and its parent goes along. The outline
// (tf_glow) is such an entity and sits on the head, so a merc who took
// their copy kept seeing it. Without the flag the engine asks the hook each
// time. The game may set it again, so the heads tick clears it too.
void KeepRenownHeadChecked(int entity)
{
    if (entity <= MaxClients || !IsValidEdict(entity))
    {
        return;
    }
    int flags = GetEdictFlags(entity);
    if ((flags & FL_EDICT_ALWAYS) != 0)
    {
        SetEdictFlags(entity, flags & ~FL_EDICT_ALWAYS);
    }
}

void ForgetRenownHeadEntity(int reference)
{
    int entity = EntRefToEntIndex(reference);
    if (entity > MaxClients && entity < sizeof(g_HeadSlotOfEntity))
    {
        g_HeadSlotOfEntity[entity] = 0;
    }
}

void RemoveRenownHead(int slot)
{
    ForgetRenownHeadEntity(g_HeadGlow[slot]);
    ForgetRenownHeadEntity(g_HeadRef[slot]);
    RemoveRenownEntityReference(g_HeadGlow[slot]);
    RemoveRenownEntityReference(g_HeadRef[slot]);
    g_HeadGlow[slot] = INVALID_ENT_REFERENCE;
    g_HeadRef[slot] = INVALID_ENT_REFERENCE;
    ClearRenownHeadTaken(slot);
}

void FadeRenownHead(int entity, float left)
{
    if (left > RENOWN_HEAD_FADE_SECONDS)
    {
        return;
    }
    int alpha = RoundToFloor(255.0 * left / RENOWN_HEAD_FADE_SECONDS);
    SetEntityRenderMode(entity, RENDER_TRANSCOLOR);
    SetEntityRenderColor(entity, 255, 255, 255, alpha < 0 ? 0 : alpha);
}
