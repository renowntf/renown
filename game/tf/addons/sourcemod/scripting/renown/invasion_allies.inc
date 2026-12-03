#if defined _RENOWN_INVASION_ALLIES_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_ALLIES_INCLUDED

// Invasion's AI robots are the players' allies (Rewired Rampage style):
//
//   A giant or boss ally gets a cyan outline only BLU sees, and the
//   strongest one living gets MvM's boss health bar at the top of the
//   screen (monster_resource). A Tank or a Halloween boss owns that bar
//   while it is alive; the ally waits its turn.
//
//   Medic heals and ubers and dispensers already work on allies (same
//   team). Thrown lunchbox food does not: TF2 never lets an MvM invader pick
//   up a health kit (CHealthKit ValidTouch), so a kit thrown by a robot
//   player heals the BLU player who touches it here.

#define RENOWN_INVASION_ALLY_COLOR "45 185 200 255"

int g_RenownAllyGlow[MAXPLAYERS + 1] = { INVALID_ENT_REFERENCE, ... };
int g_RenownBarAlly;

// A robot of the popfile on BLU (an AI ally), not a player.
bool IsRenownInvasionAlly(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsFakeClient(client) && !IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Blue);
}

// A giant ally spawned: it is outlined for BLU once TF2 has made it a giant.
void OnRenownInvasionAllySpawn(int client)
{
    if (IsRenownInvasionAlly(client))
    {
        CreateTimer(0.3, Timer_RenownInvasionAllyLook, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownInvasionAllyLook(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || !g_RenownInvasion || !IsRenownInvasionAlly(client) || !IsPlayerAlive(client) || !IsRenownGiantRobot(client))
    {
        return Plugin_Stop;
    }
    RemoveRenownEntityReference(g_RenownAllyGlow[client]);
    char name[48];
    FormatEx(name, sizeof(name), "renown_ally_%d", userId);
    g_RenownAllyGlow[client] = CreateRenownEntityOutline(client, RENOWN_INVASION_ALLY_COLOR, name);
    int glow = EntRefToEntIndex(g_RenownAllyGlow[client]);
    if (glow > MaxClients)
    {
        SDKHook(glow, SDKHook_SetTransmit, OnRenownAllyGlowTransmit);
    }
    RenownTrace("invasion_ally_glow", "ally=%d glow=%d", client, glow);
    UpdateRenownInvasionBossBar();
    return Plugin_Stop;
}

// tf_glow is sent to every client; this one only to BLU.
public Action OnRenownAllyGlowTransmit(int entity, int client)
{
    int flags = GetEdictFlags(entity);
    if ((flags & FL_EDICT_ALWAYS) != 0)
    {
        SetEdictFlags(entity, flags & ~FL_EDICT_ALWAYS);
    }
    return IsRenownAllyGlowViewer(client) ? Plugin_Continue : Plugin_Handled;
}

bool IsRenownAllyGlowViewer(int client)
{
    return GetClientTeam(client) == view_as<int>(TFTeam_Blue);
}

void OnRenownInvasionPlayerDeath(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    RemoveRenownEntityReference(g_RenownAllyGlow[client]);
    HideRenownInvasionPuppet(client);
    StopRenownInvasionDeploy(client);
    if (client == g_RenownBarAlly)
    {
        UpdateRenownInvasionBossBar();
    }
}

void ClearRenownInvasionAllies()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        RemoveRenownEntityReference(g_RenownAllyGlow[client]);
    }
    g_RenownBarAlly = 0;
}

// ---- The boss bar -------------------------------------------------------------

// A Tank or a Halloween boss is using the bar.
bool IsRenownBossBarTaken()
{
    static const char owners[][] = { "tank_boss", "headless_hatman", "eyeball_boss", "merasmus" };
    for (int index = 0; index < sizeof(owners); index++)
    {
        if (FindEntityByClassname(-1, owners[index]) != -1)
        {
            return true;
        }
    }
    return false;
}

// The giant ally with the most health, or 0.
int FindRenownBarAlly()
{
    int best = 0;
    int bestHealth = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownInvasionAlly(client) && IsPlayerAlive(client) && IsRenownGiantRobot(client))
        {
            int health = GetEntProp(client, Prop_Data, "m_iMaxHealth");
            if (health > bestHealth)
            {
                best = client;
                bestHealth = health;
            }
        }
    }
    return best;
}

int FindRenownMonsterResource()
{
    int resource = FindEntityByClassname(-1, "monster_resource");
    if (resource == -1)
    {
        resource = CreateEntityByName("monster_resource");
        if (resource != -1)
        {
            DispatchSpawn(resource);
        }
    }
    return resource;
}

// Called by the tick, and when the featured ally is hurt, healed or dies.
void UpdateRenownInvasionBossBar()
{
    if (!g_RenownInvasion || IsRenownBossBarTaken())
    {
        return;
    }
    int ally = FindRenownBarAlly();
    int resource = FindRenownMonsterResource();
    if (resource == -1)
    {
        return;
    }
    int percent = 0;
    if (ally > 0)
    {
        int maxHealth = GetEntProp(ally, Prop_Data, "m_iMaxHealth");
        int health = GetClientHealth(ally);
        percent = maxHealth > 0 ? (health * 255) / maxHealth : 0;
        percent = percent > 255 ? 255 : (percent < 1 ? 1 : percent);
    }
    if (ally != g_RenownBarAlly)
    {
        RenownTrace("invasion_boss_bar", "ally=%d percent=%d", ally, percent);
    }
    g_RenownBarAlly = ally;
    SetEntProp(resource, Prop_Send, "m_iBossHealthPercentageByte", percent);
}

public void Event_RenownInvasionAllyHurt(Event event, const char[] name, bool dontBroadcast)
{
    if (g_RenownInvasion && g_RenownBarAlly > 0 && GetClientOfUserId(event.GetInt("userid")) == g_RenownBarAlly)
    {
        UpdateRenownInvasionBossBar();
    }
}

// ---- Thrown food ------------------------------------------------------------

void HandleRenownAllyEntityCreated(int entity, const char[] classname)
{
    if (g_RenownInvasion && (StrContains(classname, "item_healthkit_") == 0 || StrEqual(classname, "item_healthammokit")))
    {
        RequestFrame(Frame_RenownInvasionThrownFood, EntIndexToEntRef(entity));
    }
}

public void Frame_RenownInvasionThrownFood(any reference)
{
    int kit = EntRefToEntIndex(reference);
    if (kit <= MaxClients)
    {
        return;
    }
    int owner = GetEntPropEnt(kit, Prop_Send, "m_hOwnerEntity");
    if (owner >= 1 && owner <= MaxClients && IsClientInGame(owner) && GetClientTeam(owner) == view_as<int>(TFTeam_Blue))
    {
        SDKHook(kit, SDKHook_StartTouch, OnRenownInvasionFoodTouch);
        RenownTrace("invasion_food_thrown", "owner=%d kit=%d", owner, kit);
    }
}

public Action OnRenownInvasionFoodTouch(int kit, int other)
{
    if (other < 1 || other > MaxClients || !IsClientInGame(other) || !IsPlayerAlive(other) || GetClientTeam(other) != view_as<int>(TFTeam_Blue))
    {
        return Plugin_Continue;
    }
    int maxHealth = GetEntProp(other, Prop_Data, "m_iMaxHealth");
    int health = GetClientHealth(other);
    if (health >= maxHealth)
    {
        return Plugin_Continue;
    }
    char classname[32];
    GetEntityClassname(kit, classname, sizeof(classname));
    float share = StrContains(classname, "small") != -1 ? 0.2 : (StrContains(classname, "full") != -1 ? 1.0 : 0.5);
    int healed = RoundToCeil(float(maxHealth) * share);
    healed = health + healed > maxHealth ? maxHealth - health : healed;
    SetEntityHealth(other, health + healed);
    TF2_RemoveCondition(other, TFCond_OnFire);
    EmitGameSoundToAll("HealthKit.Touch", other);
    int owner = GetEntPropEnt(kit, Prop_Send, "m_hOwnerEntity");
    if (owner != other && IsRenownPlayer(owner))
    {
        AddStat(owner, Stat_Healing, healed);
    }
    RenownTrace("invasion_food_heal", "owner=%d target=%d healed=%d", owner, other, healed);
    AcceptEntityInput(kit, "Kill");
    if (other == g_RenownBarAlly)
    {
        UpdateRenownInvasionBossBar();
    }
    return Plugin_Handled;
}

void ForgetRenownInvasionAlly(int client)
{
    g_RenownAllyGlow[client] = INVALID_ENT_REFERENCE;
}
