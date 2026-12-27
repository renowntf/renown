#if defined _RENOWN_PLAYLIST_POWERUPS_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_POWERUPS_INCLUDED

// Mannpower (#196): TF2's Mannpower powerups turn up around the map. A merc
// walks over one to take it, holds one at a time, and gives it up with the drop
// key or by going down: it stays where it fell for the next merc.
//
// The pickups are props of Renown's own with TF2's model, because TF2's own
// powerups only work with its Mannpower mode on. What a merc carries is TF2's
// own powerup condition. TF2 drops its own item for a carried powerup; that is
// turned into a pickup of ours. Robots and Defender Bots never take one.
// Included from playlist_play_modifiers.inc, which runs the tick.

#define RENOWN_POWERUP_COUNT 8
#define RENOWN_POWERUP_MAX_PICKUPS 16
#define RENOWN_POWERUP_DROPPED "item_powerup_rune"
#define RENOWN_POWERUP_GLOW_NAME "renown_powerup_glow"
#define RENOWN_POWERUP_GLOW_COLOR "255 214 90 200"

ConVar g_CvarPowerupStart;
ConVar g_CvarPowerupMax;
ConVar g_CvarPowerupSeconds;
ConVar g_CvarPowerupReach;
ConVar g_CvarPowerupDropSeconds;

// TF2's condition numbers (ETFCond), models and pickup sounds.
int g_PowerupConditions[RENOWN_POWERUP_COUNT] = { 90, 91, 92, 93, 94, 95, 96, 97 };
char g_PowerupLabels[RENOWN_POWERUP_COUNT][] = { "Strength", "Haste", "Regeneration", "Resistance", "Vampire", "Reflect", "Precision", "Agility" };
char g_PowerupEffects[RENOWN_POWERUP_COUNT][] =
{
    "you deal twice the damage",
    "you fire and reload faster, with more ammo",
    "your health and ammo come back",
    "you take half the damage",
    "your damage heals you",
    "part of the damage goes back to who dealt it",
    "bullets and rockets fly straighter and further",
    "you run faster and jump higher",
};
char g_PowerupModels[RENOWN_POWERUP_COUNT][] =
{
    "models/pickups/pickup_powerup_strength.mdl",
    "models/pickups/pickup_powerup_haste.mdl",
    "models/pickups/pickup_powerup_regen.mdl",
    "models/pickups/pickup_powerup_defense.mdl",
    "models/pickups/pickup_powerup_vampire.mdl",
    "models/pickups/pickup_powerup_reflect.mdl",
    "models/pickups/pickup_powerup_precision.mdl",
    "models/pickups/pickup_powerup_agility.mdl",
};
char g_PowerupSounds[RENOWN_POWERUP_COUNT][] =
{
    "Powerup.PickUpStrength",
    "Powerup.PickUpHaste",
    "Powerup.PickUpRegeneration",
    "Powerup.PickUpResistance",
    "Powerup.PickUpVampire",
    "Powerup.PickUpReflect",
    "Powerup.PickUpPrecision",
    "Powerup.PickUpAgility",
};

bool g_PowerupsOn;
int g_PowerupProp[RENOWN_POWERUP_MAX_PICKUPS] = { INVALID_ENT_REFERENCE, ... };
int g_PowerupGlow[RENOWN_POWERUP_MAX_PICKUPS] = { INVALID_ENT_REFERENCE, ... };
int g_PowerupKind[RENOWN_POWERUP_MAX_PICKUPS];
float g_PowerupOrigin[RENOWN_POWERUP_MAX_PICKUPS][3];
float g_PowerupNextAt;
// The powerup a merc carries, -1 for none, and when he may take one again.
int g_PowerupCarried[MAXPLAYERS + 1] = { -1, ... };
float g_PowerupTakeAt[MAXPLAYERS + 1];

void CreateRenownPowerupConVars()
{
    g_CvarPowerupStart = CreateConVar("renown_mannpower_start", "3", "Mannpower: powerups on the map when the modifier goes on", _, true, 0.0, true, 16.0);
    g_CvarPowerupMax = CreateConVar("renown_mannpower_max", "4", "Mannpower: no new powerup turns up while this many lie on the map", _, true, 0.0, true, 16.0);
    g_CvarPowerupSeconds = CreateConVar("renown_mannpower_seconds", "60", "Mannpower: seconds between two new powerups", _, true, 5.0, true, 900.0);
    g_CvarPowerupReach = CreateConVar("renown_mannpower_reach", "64", "Mannpower: how close a merc must be to take a powerup", _, true, 24.0, true, 300.0);
    g_CvarPowerupDropSeconds = CreateConVar("renown_mannpower_drop_seconds", "3", "Mannpower: seconds after a drop before a merc can take another", _, true, 0.0, true, 60.0);
}

// Map start (drops.inc): a model precached later would stop the server.
void PrecacheRenownPowerups()
{
    for (int kind = 0; kind < RENOWN_POWERUP_COUNT; kind++)
    {
        PrecacheModel(g_PowerupModels[kind], true);
        PrecacheScriptSound(g_PowerupSounds[kind]);
    }
}

// ---- On and off --------------------------------------------------------------------

void ApplyRenownPowerups()
{
    if (g_PowerupsOn)
    {
        return;
    }
    g_PowerupsOn = true;
    g_PowerupNextAt = 0.0;
    int placed = 0;
    for (int count = 0; count < g_CvarPowerupStart.IntValue; count++)
    {
        placed += PlaceRenownPowerup() ? 1 : 0;
    }
    LogMessage("Renown Mannpower is on: %d powerups on the map", placed);
}

// The modifier went off with everyone still on the map.
void ClearRenownPowerups()
{
    if (!g_PowerupsOn)
    {
        return;
    }
    for (int slot = 0; slot < RENOWN_POWERUP_MAX_PICKUPS; slot++)
    {
        RemoveRenownPowerup(slot);
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_PowerupCarried[client] != -1 && IsClientInGame(client))
        {
            TF2_RemoveCondition(client, view_as<TFCond>(g_PowerupConditions[g_PowerupCarried[client]]));
        }
    }
    int dropped = -1;
    while ((dropped = FindEntityByClassname(dropped, RENOWN_POWERUP_DROPPED)) != -1)
    {
        RemoveEntity(dropped);
    }
    ForgetRenownPowerups();
    LogMessage("Renown Mannpower is off: every powerup is gone");
}

void ForgetRenownPowerups()
{
    g_PowerupsOn = false;
    for (int slot = 0; slot < RENOWN_POWERUP_MAX_PICKUPS; slot++)
    {
        g_PowerupProp[slot] = INVALID_ENT_REFERENCE;
        g_PowerupGlow[slot] = INVALID_ENT_REFERENCE;
    }
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ForgetRenownPowerupClient(client);
    }
}

void ForgetRenownPowerupClient(int client)
{
    g_PowerupCarried[client] = -1;
    g_PowerupTakeAt[client] = 0.0;
}

// ---- The pickups ---------------------------------------------------------------------

bool IsRenownPowerupThere(int slot)
{
    int prop = EntRefToEntIndex(g_PowerupProp[slot]);
    return prop != INVALID_ENT_REFERENCE && IsValidEntity(prop);
}

int CountRenownPowerups()
{
    int count = 0;
    for (int slot = 0; slot < RENOWN_POWERUP_MAX_PICKUPS; slot++)
    {
        count += IsRenownPowerupThere(slot) ? 1 : 0;
    }
    return count;
}

// A random powerup on a random spot a merc can walk to, never two of one kind
// while another kind is free.
bool PlaceRenownPowerup()
{
    float spot[3];
    if (!FindRandomThreatSpawnOrigin(spot))
    {
        return false;
    }
    int kind = GetRandomInt(0, RENOWN_POWERUP_COUNT - 1);
    for (int step = 0; step < RENOWN_POWERUP_COUNT && IsRenownPowerupInPlay(kind); step++)
    {
        kind = (kind + 1) % RENOWN_POWERUP_COUNT;
    }
    return SpawnRenownPowerup(kind, spot);
}

bool IsRenownPowerupInPlay(int kind)
{
    for (int slot = 0; slot < RENOWN_POWERUP_MAX_PICKUPS; slot++)
    {
        if (g_PowerupKind[slot] == kind && IsRenownPowerupThere(slot))
        {
            return true;
        }
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_PowerupCarried[client] == kind)
        {
            return true;
        }
    }
    return false;
}

bool SpawnRenownPowerup(int kind, const float spot[3])
{
    int slot = 0;
    while (slot < RENOWN_POWERUP_MAX_PICKUPS && IsRenownPowerupThere(slot))
    {
        slot++;
    }
    if (slot >= RENOWN_POWERUP_MAX_PICKUPS)
    {
        return false;
    }
    RemoveRenownPowerup(slot);
    int prop = CreateEntityByName("prop_dynamic_override");
    if (prop == -1)
    {
        return false;
    }
    DispatchKeyValue(prop, "model", g_PowerupModels[kind]);
    DispatchKeyValue(prop, "solid", "0");
    DispatchKeyValue(prop, "DefaultAnim", "spin");
    if (!DispatchSpawn(prop) || !IsValidEntity(prop))
    {
        if (IsValidEntity(prop))
        {
            RemoveEntity(prop);
        }
        return false;
    }
    TeleportEntity(prop, spot, NULL_VECTOR, NULL_VECTOR);
    SetVariantString("spin");
    AcceptEntityInput(prop, "SetAnimation");
    g_PowerupProp[slot] = EntIndexToEntRef(prop);
    g_PowerupGlow[slot] = CreateRenownEntityOutline(prop, RENOWN_POWERUP_GLOW_COLOR, RENOWN_POWERUP_GLOW_NAME);
    g_PowerupKind[slot] = kind;
    g_PowerupOrigin[slot] = spot;
    return true;
}

void RemoveRenownPowerup(int slot)
{
    RemoveRenownEntityReference(g_PowerupProp[slot]);
    RemoveRenownEntityReference(g_PowerupGlow[slot]);
}

// ---- The tick --------------------------------------------------------------------------

void TickRenownPowerups()
{
    AdoptRenownDroppedPowerups();
    RestoreRenownPowerups();
    for (int client = 1; client <= MaxClients; client++)
    {
        TickRenownPowerupMerc(client);
    }
    if (GetGameTime() < g_PowerupNextAt)
    {
        return;
    }
    bool first = g_PowerupNextAt == 0.0;
    g_PowerupNextAt = GetGameTime() + g_CvarPowerupSeconds.FloatValue;
    if (!first && CountRenownPowerups() < g_CvarPowerupMax.IntValue && PlaceRenownPowerup())
    {
        LogMessage("Renown Mannpower: a new powerup, %d on the map", CountRenownPowerups());
    }
}

// TF2 clears the map's props when a mission starts again: ours go back up.
void RestoreRenownPowerups()
{
    for (int slot = 0; slot < RENOWN_POWERUP_MAX_PICKUPS; slot++)
    {
        if (g_PowerupProp[slot] == INVALID_ENT_REFERENCE || IsRenownPowerupThere(slot))
        {
            continue;
        }
        float spot[3];
        spot = g_PowerupOrigin[slot];
        g_PowerupProp[slot] = INVALID_ENT_REFERENCE;
        SpawnRenownPowerup(g_PowerupKind[slot], spot);
    }
}

void TickRenownPowerupMerc(int client)
{
    if (!IsRenownRobotMerc(client))
    {
        g_PowerupCarried[client] = -1;
        return;
    }
    int carried = IsPlayerAlive(client) ? GetRenownCarriedPowerup(client) : -1;
    if (carried == -1 && g_PowerupCarried[client] != -1)
    {
        g_PowerupTakeAt[client] = GetGameTime() + g_CvarPowerupDropSeconds.FloatValue;
    }
    g_PowerupCarried[client] = carried;
    if (carried != -1 || !IsPlayerAlive(client) || GetGameTime() < g_PowerupTakeAt[client] || TF2_IsPlayerInCondition(client, TFCond_Cloaked))
    {
        return;
    }
    float origin[3];
    GetClientAbsOrigin(client, origin);
    for (int slot = 0; slot < RENOWN_POWERUP_MAX_PICKUPS; slot++)
    {
        if (IsRenownPowerupThere(slot) && GetVectorDistance(origin, g_PowerupOrigin[slot]) <= g_CvarPowerupReach.FloatValue)
        {
            TakeRenownPowerup(client, slot);
            return;
        }
    }
}

int GetRenownCarriedPowerup(int client)
{
    for (int kind = 0; kind < RENOWN_POWERUP_COUNT; kind++)
    {
        if (TF2_IsPlayerInCondition(client, view_as<TFCond>(g_PowerupConditions[kind])))
        {
            return kind;
        }
    }
    return -1;
}

void TakeRenownPowerup(int client, int slot)
{
    int kind = g_PowerupKind[slot];
    TF2_AddCondition(client, view_as<TFCond>(g_PowerupConditions[kind]), TFCondDuration_Infinite);
    if (!TF2_IsPlayerInCondition(client, view_as<TFCond>(g_PowerupConditions[kind])))
    {
        g_PowerupTakeAt[client] = GetGameTime() + g_CvarPowerupDropSeconds.FloatValue;
        return;
    }
    RemoveRenownPowerup(slot);
    g_PowerupCarried[client] = kind;
    EmitGameSoundToAll(g_PowerupSounds[kind], client);
    RenownChat(client, "Powerup {value}%s{reset}: %s. Your drop key ({cmd}L{reset}) puts it down", g_PowerupLabels[kind], g_PowerupEffects[kind]);
    LogMessage("Renown Mannpower: a merc took %s", g_PowerupLabels[kind]);
}

// TF2's own item, dropped by a merc's drop key or death. Only its model says
// which powerup it is.
void AdoptRenownDroppedPowerups()
{
    char model[PLATFORM_MAX_PATH];
    float origin[3], spot[3];
    float mins[3] = { -16.0, -16.0, 0.0 };
    float maxs[3] = { 16.0, 16.0, 32.0 };
    int next = FindEntityByClassname(-1, RENOWN_POWERUP_DROPPED);
    while (next != -1)
    {
        int dropped = next;
        next = FindEntityByClassname(dropped, RENOWN_POWERUP_DROPPED);
        GetEntPropString(dropped, Prop_Data, "m_ModelName", model, sizeof(model));
        GetEntPropVector(dropped, Prop_Data, "m_vecAbsOrigin", origin);
        RemoveEntity(dropped);
        int kind = GetRenownPowerupByModel(model);
        // Out of reach it is gone: the timer brings the next one.
        if (kind == -1 || FindRenownItemSpot(origin, spot) == Spot_Fell || IsRenownHurtPosition(spot, mins, maxs) || !SpawnRenownPowerup(kind, spot))
        {
            continue;
        }
        LogMessage("Renown Mannpower: %s was dropped", g_PowerupLabels[kind]);
    }
}

int GetRenownPowerupByModel(const char[] model)
{
    for (int kind = 0; kind < RENOWN_POWERUP_COUNT; kind++)
    {
        if (StrEqual(model, g_PowerupModels[kind], false))
        {
            return kind;
        }
    }
    return -1;
}
