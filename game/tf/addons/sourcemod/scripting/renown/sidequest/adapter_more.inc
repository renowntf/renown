#if defined _RENOWN_SQ_ADAPTER_MORE_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_ADAPTER_MORE_INCLUDED

// The adapter's part for the side quests of sidequest/more.inc: Renown's
// routes, places, looks and robots. Included from sidequest/adapter.inc.

// The most points a route has.
#define SQ_ROUTE_POINTS RENOWN_ESCORT_MAX_WAYPOINTS
// A robot made a giant stands as tall as TF2's own.
#define SQ_GIANT_SCALE "1.750 0"
// Renown's own Australium bar (bar_drops.inc).
#define SQ_GOLD_MODEL "models/props_mining/ingot001.mdl"

bool SqMvmRuntime()
{
    return IsRenownMvmRuntime();
}

// ---- Places and routes ----------------------------------------------------------

// An open spot a route can start or end at: any open spot on a nav mesh. A map
// without one has the ground graph, whose ways run from node to node.
bool SqFindRouteSpot(float origin[3])
{
    if (IsRenownEscortNavReady())
    {
        return SqFindSpot(origin);
    }
    EnsureRenownGroundAnchors();
    int first = g_GroundNodeCount > 0 ? GetRandomInt(0, g_GroundNodeCount - 1) : 0;
    for (int step = 0; step < g_GroundNodeCount; step++)
    {
        int node = (first + step) % g_GroundNodeCount;
        if (g_GroundLinkCount[node] > 0)
        {
            origin = g_GroundNodes[node];
            return true;
        }
    }
    return false;
}

// The way from start to goal, over the nav mesh or the ground graph. Returns
// how many points it has, 0 when there is no way. It never runs through a
// spawn room.
int SqReadRoute(const float start[3], const float goal[3], float route[SQ_ROUTE_POINTS][3], float &length)
{
    if (!BuildRenownEscortPath(start, goal, length))
    {
        return 0;
    }
    for (int point = 0; point < g_EscortScratchCount; point++)
    {
        route[point] = g_EscortScratch[point];
    }
    return g_EscortScratchCount;
}

// The ground this robot stands on, when a thing may be put there: a place the
// robots walk, no spawn room and nothing that hurts.
bool SqRobotGround(int robot, float ground[3])
{
    float origin[3];
    GetClientAbsOrigin(robot, origin);
    return FindRenownSpotAt(origin, ground, robot, 1.0) && IsRenownNavSpotOpen(ground);
}

// A place near origin a merc can reach, for a thing that fell there.
bool SqFindThingSpot(const float origin[3], float spot[3])
{
    return FindRenownItemSpot(origin, spot) != Spot_Fell;
}

// TF2 ends the server when it runs out of entities.
bool SqHasEntityRoom()
{
    return HasRenownDropRoom();
}

// ---- Looks ------------------------------------------------------------------------

// An outline around a prop, seen through walls. A reference, or
// INVALID_ENT_REFERENCE.
int SqOutline(int entity, const char[] color)
{
    return CreateRenownEntityOutline(entity, color, "renown_sidequest_outline");
}

// One player's own marker: SqHideMarker(id) takes it away with the others.
void SqShowSpotMarkerTo(int client, int id, const float origin[3], const char[] text, float lifetime)
{
    ShowRenownWorldAnnotation(client, id + client, origin, text, lifetime);
}

bool SqSeesMarkers(int client)
{
    return IsRenownAnnotationViewer(client);
}

// The smoke ring of a big explosion. It hurts nobody.
void SqShowBlast(const float origin[3], const char[] sound)
{
    EmitSoundToAll(sound, SOUND_FROM_WORLD, SNDCHAN_AUTO, SNDLEVEL_SCREAMING, SND_NOFLAGS, SNDVOL_NORMAL, SNDPITCH_NORMAL, -1, origin);
    int particle = CreateEntityByName("info_particle_system");
    if (particle == -1)
    {
        return;
    }
    DispatchKeyValue(particle, "effect_name", RENOWN_CHAOS_BLAST_PARTICLE);
    if (!DispatchSpawn(particle))
    {
        AcceptEntityInput(particle, "Kill");
        return;
    }
    TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
    ActivateEntity(particle);
    AcceptEntityInput(particle, "start");
    CreateTimer(3.0, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
}

// TF2's boss bar for something the mercs must destroy (SqBarSet, SqBarClear).
int SqBarAddFoe(const char[] name, int most)
{
    return RegisterObjectiveHealth(name, ObjectiveHealth_Destroy, most);
}

// ---- Robots -----------------------------------------------------------------------

// This robot has at least this much health for the rest of its life.
void SqToughenRobot(int client, int health)
{
    int most = GetRenownClientMaxHealth(client);
    if (health > most)
    {
        // The charge keeps what it added itself, to take it off again.
        int added = g_RenownTierHealthAdded[client];
        AddRenownTierHealth(client, health - most);
        if (g_RenownTierHealthAdded[client] == 0)
        {
            // No tf2attributes: raise the maximum through the hook, as a
            // charge does, or the health above it wears off like overheal.
            g_RenownTierMaxHealth[client] = health;
            SDKUnhook(client, SDKHook_GetMaxHealth, OnRenownTierMaxHealth);
            SDKHook(client, SDKHook_GetMaxHealth, OnRenownTierMaxHealth);
        }
        g_RenownTierHealthAdded[client] += added;
    }
    if (GetClientHealth(client) < health)
    {
        SetEntityHealth(client, health);
    }
}

// Turns an ordinary robot into a giant where it stands. SqGiantDown takes the
// giant's flag off again once it is down.
void SqMakeGiant(int client, int health)
{
    if (HasEntProp(client, Prop_Send, "m_bIsMiniBoss"))
    {
        SetEntProp(client, Prop_Send, "m_bIsMiniBoss", 1);
    }
    SetVariantString(SQ_GIANT_SCALE);
    AcceptEntityInput(client, "SetModelScale");
    SqToughenRobot(client, health);
}

// The flash and the sound of a robot that comes through a teleporter.
void SqShowRobotArrives(int client)
{
    SpawnMvmTeleport(client);
}

// A robot of the wave, not a bot some objective put there.
bool SqIsWaveRobot(int client)
{
    return IsFakeClient(client) && !IsObjectiveBot(client) && !g_DefenderBot[client];
}

// Takes the giant's flag and size off a robot SqMakeGiant made one: TF2 uses
// the same bot again for the next robot.
void SqGiantDown(int client)
{
    if (HasEntProp(client, Prop_Send, "m_bIsMiniBoss"))
    {
        SetEntProp(client, Prop_Send, "m_bIsMiniBoss", 0);
    }
    SetVariantString("1.0 0");
    AcceptEntityInput(client, "SetModelScale");
}

// The model over a robot's class model, "" for none.
void SqReadRobotModel(int client, char[] model, int maxlen)
{
    model[0] = '\0';
    if (HasEntProp(client, Prop_Send, "m_iszCustomModel"))
    {
        GetEntPropString(client, Prop_Send, "m_iszCustomModel", model, maxlen);
    }
}

void SqSetRobotModel(int client, const char[] model)
{
    SetVariantString(model);
    AcceptEntityInput(client, "SetCustomModel");
    if (HasEntProp(client, Prop_Send, "m_bUseClassAnimations"))
    {
        SetEntProp(client, Prop_Send, "m_bUseClassAnimations", 1);
    }
}

void SqLeaveMeleeOnly(int client)
{
    TF2_RemoveWeaponSlot(client, TFWeaponSlot_Primary);
    TF2_RemoveWeaponSlot(client, TFWeaponSlot_Secondary);
    int melee = GetPlayerWeaponSlot(client, TFWeaponSlot_Melee);
    if (melee > MaxClients)
    {
        SetEntPropEnt(client, Prop_Send, "m_hActiveWeapon", melee);
    }
}

// The server has a free slot for a friendly bot.
bool SqHasBotRoom()
{
    return GetClientCount(false) < MaxClients;
}

// ---- The upgrade station ------------------------------------------------------------

bool SqHasUpgradeStation()
{
    return SqMvmRuntime() && FindEntityByClassname(-1, "func_upgradestation") != -1;
}

bool SqAtUpgradeStation(int client)
{
    return HasEntProp(client, Prop_Send, "m_bInUpgradeZone") && GetEntProp(client, Prop_Send, "m_bInUpgradeZone") != 0;
}

// A merc's credits, -1 when it has none to spend.
int SqMercCash(int client)
{
    return HasEntProp(client, Prop_Send, "m_nCurrency") ? GetEntProp(client, Prop_Send, "m_nCurrency") : -1;
}
