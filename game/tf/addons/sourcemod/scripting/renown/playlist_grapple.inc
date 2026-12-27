#if defined _RENOWN_PLAYLIST_GRAPPLE_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_GRAPPLE_INCLUDED

// Grappling Hooks (#196): every merc carries TF2's own Grappling Hook, on
// mouse3 (+attack3): held, it is in his hands and fires; let go, he holds his
// weapon again. TF2's action key works too for a merc who has it in that slot.
// Robots and Defender Bots get none.
//
// The guard: from the moment a merc uses the hook until he stands on ground the
// nav mesh knows, he is watched. In the robots' spawn, outside the world or
// left standing far from any ground of the map, he is put back on the last safe
// spot. A hook that lands in the robots' spawn is removed.
// Included from playlist_play_modifiers.inc, which runs the tick.

#define RENOWN_GRAPPLE_ITEM 1152
#define RENOWN_GRAPPLE_WEAPON "tf_weapon_grapplinghook"
#define RENOWN_GRAPPLE_PROJECTILE "tf_projectile_grapplinghook"
#define RENOWN_GRAPPLE_CVAR "tf_grapplinghook_enable"
#define RENOWN_GRAPPLE_KEYS (IN_ATTACK | IN_ATTACK2 | IN_ATTACK3)
#define RENOWN_WEAPON_SLOTS_HELD 48
// This close to nav mesh ground, the spot is one to come back to.
#define RENOWN_GRAPPLE_SAFE_REACH 64.0
// A full rage meter: mouse3 is the Medic's shield or the Heavy's rage first.
#define RENOWN_FULL_RAGE 100.0
// A merc on foot: every so many ticks his spot is read.
#define RENOWN_GRAPPLE_WALK_TICKS 4

ConVar g_CvarGrappleFar;
ConVar g_CvarGrappleFarSeconds;
ConVar g_CvarGrappleSpawnReach;

// The server's own tf_grapplinghook_enable, -1 while Renown has not set it.
int g_GrappleCvarBefore = -1;
int g_GrappleTick;
bool g_GrappleTold[MAXPLAYERS + 1];
// The weapon before the hook came out.
int g_GrappleLastWeapon[MAXPLAYERS + 1] = { INVALID_ENT_REFERENCE, ... };
bool g_GrappleKeyHeld[MAXPLAYERS + 1];
// He used the hook and did not stand on safe ground since.
bool g_GrappleWatched[MAXPLAYERS + 1];
bool g_GrappleHasSafe[MAXPLAYERS + 1];
float g_GrappleSafe[MAXPLAYERS + 1][3];
float g_GrappleFarSince[MAXPLAYERS + 1];

void CreateRenownGrappleConVars()
{
    g_CvarGrappleFar = CreateConVar("renown_grapple_far", "700", "Grappling Hooks: a merc who stands this far from any ground of the map goes back to the last safe spot", _, true, 200.0, true, 5000.0);
    g_CvarGrappleFarSeconds = CreateConVar("renown_grapple_far_seconds", "4", "Grappling Hooks: seconds a merc may stand that far out", _, true, 0.0, true, 60.0);
    g_CvarGrappleSpawnReach = CreateConVar("renown_grapple_spawn_reach", "350", "Grappling Hooks: how close to a robot spawn point is too close, on a map without a robot spawn room", _, true, 0.0, true, 2000.0);
}

// ---- On and off --------------------------------------------------------------------

void ApplyRenownGrapple()
{
    ConVar enable = FindConVar(RENOWN_GRAPPLE_CVAR);
    if (enable == null)
    {
        LogError("Renown cannot find %s: the Grappling Hooks modifier does nothing", RENOWN_GRAPPLE_CVAR);
        return;
    }
    if (g_GrappleCvarBefore == -1)
    {
        g_GrappleCvarBefore = enable.IntValue;
        LogMessage("Renown Grappling Hooks are on: %s was %d", RENOWN_GRAPPLE_CVAR, g_GrappleCvarBefore);
    }
    // TF2 may have set it back at a round restart.
    if (enable.IntValue != 1)
    {
        enable.SetInt(1);
    }
}

// The server's own value again. Hooks go too when the players stay.
void ClearRenownGrapple(bool removeHooks)
{
    if (g_GrappleCvarBefore == -1)
    {
        return;
    }
    ConVar enable = FindConVar(RENOWN_GRAPPLE_CVAR);
    if (enable != null)
    {
        enable.SetInt(g_GrappleCvarBefore);
    }
    g_GrappleCvarBefore = -1;
    int removed = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (removeHooks && IsClientInGame(client) && TakeRenownGrapple(client))
        {
            removed++;
        }
        ForgetRenownGrappleClient(client);
    }
    LogMessage("Renown Grappling Hooks are off: %d taken back", removed);
}

void ForgetRenownGrappleClient(int client)
{
    g_GrappleTold[client] = false;
    ForgetRenownGrappleLife(client);
}

// A new life starts somewhere else, with nothing in the hook.
void ForgetRenownGrappleLife(int client)
{
    g_GrappleLastWeapon[client] = INVALID_ENT_REFERENCE;
    g_GrappleKeyHeld[client] = false;
    g_GrappleWatched[client] = false;
    g_GrappleHasSafe[client] = false;
    g_GrappleFarSince[client] = 0.0;
}

// A moment after a spawn or an inventory refresh.
void GiveRenownGrapple(int client)
{
    if (!g_GrappleHasSafe[client])
    {
        GetClientAbsOrigin(client, g_GrappleSafe[client]);
        g_GrappleHasSafe[client] = true;
    }
    if (FindRenownGrapple(client) != -1)
    {
        return;
    }
    int active = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
    int hook = CreateRenownMercWeapon(client, RENOWN_GRAPPLE_WEAPON, RENOWN_GRAPPLE_ITEM, -1);
    if (hook == -1)
    {
        LogError("Renown could not make a Grappling Hook");
        return;
    }
    if (active > MaxClients && IsValidEntity(active) && GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon") == hook)
    {
        SelectRenownWeapon(client, active);
    }
    LogMessage("Renown Grappling Hooks: a merc got one");
    if (!g_GrappleTold[client])
    {
        g_GrappleTold[client] = true;
        RenownChat(client, "You carry a Grappling Hook. Hold {cmd}mouse3{reset} to fire and be pulled, jump to let go");
        RenownChat(client, "No mouse3? Type {cmd}bind f +attack3{reset} in the console");
    }
}

// The merc's hook, -1 without one.
int FindRenownGrapple(int client)
{
    for (int index = 0; index < RENOWN_WEAPON_SLOTS_HELD; index++)
    {
        int weapon = GetEntPropEnt(client, Prop_Send, "m_hMyWeapons", index);
        if (weapon > MaxClients && IsValidEntity(weapon) && IsRenownGrapple(weapon))
        {
            return weapon;
        }
    }
    return -1;
}

bool IsRenownGrapple(int weapon)
{
    char classname[48];
    GetEntityClassname(weapon, classname, sizeof(classname));
    return StrEqual(classname, RENOWN_GRAPPLE_WEAPON);
}

bool TakeRenownGrapple(int client)
{
    int hook = FindRenownGrapple(client);
    if (hook == -1)
    {
        return false;
    }
    DropRenownGrappleLine(client);
    int last = GetRenownGrappleLastWeapon(client);
    if (last != -1 && GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon") == hook)
    {
        SelectRenownWeapon(client, last);
    }
    RemovePlayerItem(client, hook);
    RemoveEntity(hook);
    return true;
}

void SelectRenownWeapon(int client, int weapon)
{
    char classname[48];
    GetEntityClassname(weapon, classname, sizeof(classname));
    FakeClientCommand(client, "use %s", classname);
}

// The weapon to go back to: the one before the hook, or the first he holds.
int GetRenownGrappleLastWeapon(int client)
{
    int last = EntRefToEntIndex(g_GrappleLastWeapon[client]);
    if (last > MaxClients && IsValidEntity(last) && GetEntPropEnt(last, Prop_Send, "m_hOwnerEntity") == client)
    {
        return last;
    }
    for (int slot = 0; slot <= 2; slot++)
    {
        int weapon = GetPlayerWeaponSlot(client, slot);
        if (weapon > MaxClients && IsValidEntity(weapon) && !IsRenownGrapple(weapon))
        {
            return weapon;
        }
    }
    return -1;
}

// ---- The key ---------------------------------------------------------------------------

// From OnPlayerRunCmd (escort_steer.inc). True when the command was changed.
bool DriveRenownGrapple(int client, int &buttons, int &weapon)
{
    if (g_GrappleCvarBefore == -1 || IsFakeClient(client) || !IsPlayerAlive(client))
    {
        return false;
    }
    bool held = (buttons & IN_ATTACK3) != 0;
    if (!held && !g_GrappleKeyHeld[client])
    {
        return false;
    }
    int active = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
    bool inHands = active > MaxClients && IsValidEntity(active) && IsRenownGrapple(active);
    if (!held)
    {
        g_GrappleKeyHeld[client] = false;
        int last = inHands ? GetRenownGrappleLastWeapon(client) : -1;
        if (last == -1)
        {
            return false;
        }
        weapon = last;
        return true;
    }
    if (inHands)
    {
        g_GrappleWatched[client] = true;
        buttons = (buttons & ~RENOWN_GRAPPLE_KEYS) | IN_ATTACK;
        return true;
    }
    if (!g_GrappleKeyHeld[client] && IsRenownRageReady(client, active))
    {
        return false;
    }
    int hook = IsRenownRobotMerc(client) && !TF2_IsPlayerInCondition(client, TFCond_Taunting) ? FindRenownGrapple(client) : -1;
    if (hook == -1)
    {
        return false;
    }
    if (!g_GrappleKeyHeld[client])
    {
        g_GrappleKeyHeld[client] = true;
        g_GrappleLastWeapon[client] = active > MaxClients ? EntIndexToEntRef(active) : INVALID_ENT_REFERENCE;
    }
    weapon = hook;
    buttons &= ~RENOWN_GRAPPLE_KEYS;
    return true;
}

// Mouse3 also fires the Medic's shield and the Heavy's rage, once full.
bool IsRenownRageReady(int client, int active)
{
    if (active <= MaxClients || !IsValidEntity(active) || !HasEntProp(client, Prop_Send, "m_flRageMeter") || GetEntPropFloat(client, Prop_Send, "m_flRageMeter") < RENOWN_FULL_RAGE)
    {
        return false;
    }
    char classname[48];
    GetEntityClassname(active, classname, sizeof(classname));
    return StrEqual(classname, "tf_weapon_medigun") || StrEqual(classname, "tf_weapon_minigun");
}

// ---- The guard ---------------------------------------------------------------------------

void TickRenownGrapple()
{
    g_GrappleTick++;
    ApplyRenownGrapple();
    RemoveRenownGrapplesInRobotSpawn();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotMerc(client) && IsPlayerAlive(client))
        {
            WatchRenownGrapple(client);
        }
    }
}

void WatchRenownGrapple(int client)
{
    int active = GetEntPropEnt(client, Prop_Send, "m_hActiveWeapon");
    bool hooked = HasEntProp(client, Prop_Send, "m_hGrapplingHookTarget") && GetEntPropEnt(client, Prop_Send, "m_hGrapplingHookTarget") != -1;
    if (hooked || (active > MaxClients && IsValidEntity(active) && IsRenownGrapple(active)))
    {
        g_GrappleWatched[client] = true;
    }
    bool grounded = (GetEntityFlags(client) & FL_ONGROUND) != 0;
    if (!g_GrappleWatched[client] && !grounded)
    {
        return;
    }
    float origin[3];
    GetClientAbsOrigin(client, origin);
    if (g_GrappleWatched[client])
    {
        if (IsRenownInRobotSpawn(origin))
        {
            ReturnRenownGrappler(client, "the robots' spawn");
            return;
        }
        float middle[3];
        middle = origin;
        middle[2] += 41.0;
        if (IsRenownSpotOutsideWorld(middle))
        {
            ReturnRenownGrappler(client, "outside the map");
            return;
        }
    }
    else if ((g_GrappleTick + client) % RENOWN_GRAPPLE_WALK_TICKS != 0 || IsRenownSameSpot(origin, g_GrappleSafe[client]))
    {
        // On foot the spot is kept now and then, and only when he moved.
        return;
    }
    if (hooked || !grounded)
    {
        g_GrappleFarSince[client] = 0.0;
        return;
    }
    // Their own spawn has no nav places, and a map without a nav mesh none at
    // all: that ground is safe.
    float reach = IsRenownHeadInMercSpawn(origin) ? 0.0 : GetRenownNavReach(origin);
    if (reach <= RENOWN_GRAPPLE_SAFE_REACH)
    {
        g_GrappleSafe[client] = origin;
        g_GrappleHasSafe[client] = true;
        g_GrappleWatched[client] = false;
        g_GrappleFarSince[client] = 0.0;
        return;
    }
    if (!g_GrappleWatched[client] || reach < g_CvarGrappleFar.FloatValue)
    {
        g_GrappleFarSince[client] = 0.0;
        return;
    }
    if (g_GrappleFarSince[client] <= 0.0)
    {
        g_GrappleFarSince[client] = GetGameTime();
    }
    else if (GetGameTime() - g_GrappleFarSince[client] >= g_CvarGrappleFarSeconds.FloatValue)
    {
        ReturnRenownGrappler(client, "too far out");
    }
}

bool IsRenownSameSpot(const float first[3], const float second[3])
{
    return GetVectorDistance(first, second, true) < RENOWN_GRAPPLE_SAFE_REACH * RENOWN_GRAPPLE_SAFE_REACH;
}

// How far the nearest ground of the nav mesh is, 0 without a nav mesh.
float GetRenownNavReach(const float origin[3])
{
    ArrayList places = GetRenownNavPlaces();
    if (places == null || places.Length == 0)
    {
        return 0.0;
    }
    float best = -1.0;
    float place[4], point[3];
    for (int index = 0; index < places.Length; index++)
    {
        places.GetArray(index, place, 4);
        point[0] = place[0];
        point[1] = place[1];
        point[2] = place[2];
        float distance = GetVectorDistance(origin, point) - place[3] * 0.5;
        if (distance <= RENOWN_GRAPPLE_SAFE_REACH)
        {
            return distance > 0.0 ? distance : 0.0;
        }
        if (best < 0.0 || distance < best)
        {
            best = distance;
        }
    }
    return best;
}

// Inside a robot spawn room. A map without one: close to a robot spawn point.
bool IsRenownInRobotSpawn(const float origin[3])
{
    float mins[3] = { -24.0, -24.0, 0.0 };
    float maxs[3] = { 24.0, 24.0, 82.0 };
    bool rooms = false;
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        if (GetRenownSpawnPointTeam(room) != RenownRobotTeam())
        {
            continue;
        }
        rooms = true;
        Handle trace = TR_ClipRayHullToEntityEx(origin, origin, mins, maxs, MASK_ALL, room);
        bool inside = TR_DidHit(trace);
        delete trace;
        if (inside)
        {
            return true;
        }
    }
    if (rooms)
    {
        return false;
    }
    float reach = g_CvarGrappleSpawnReach.FloatValue;
    float point[3];
    int spawn = -1;
    while ((spawn = FindEntityByClassname(spawn, "info_player_teamspawn")) != -1)
    {
        if (GetRenownSpawnPointTeam(spawn) != RenownRobotTeam())
        {
            continue;
        }
        GetEntPropVector(spawn, Prop_Data, "m_vecAbsOrigin", point);
        if (GetVectorDistance(origin, point) < reach)
        {
            return true;
        }
    }
    return false;
}

void RemoveRenownGrapplesInRobotSpawn()
{
    float origin[3];
    int line = -1;
    while ((line = FindEntityByClassname(line, RENOWN_GRAPPLE_PROJECTILE)) != -1)
    {
        GetEntPropVector(line, Prop_Data, "m_vecAbsOrigin", origin);
        if (IsRenownInRobotSpawn(origin))
        {
            RemoveEntity(line);
        }
    }
}

void DropRenownGrappleLine(int client)
{
    int line = -1;
    while ((line = FindEntityByClassname(line, RENOWN_GRAPPLE_PROJECTILE)) != -1)
    {
        if (GetEntPropEnt(line, Prop_Send, "m_hOwnerEntity") == client)
        {
            RemoveEntity(line);
        }
    }
}

void ReturnRenownGrappler(int client, const char[] why)
{
    DropRenownGrappleLine(client);
    g_GrappleFarSince[client] = 0.0;
    g_GrappleWatched[client] = false;
    if (!g_GrappleHasSafe[client])
    {
        return;
    }
    float still[3];
    TeleportEntity(client, g_GrappleSafe[client], NULL_VECTOR, still);
    PrintHintText(client, "The hook does not reach there");
    LogMessage("Renown Grappling Hooks: a merc was put back from %s", why);
}
