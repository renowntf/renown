#if defined _RENOWN_INVASION_BOMB_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_BOMB_INCLUDED

// Invasion's bomb at the hatch. Be With Robots does the deploy itself (a
// robot player touching the hatch with the bomb is frozen, faces the hatch,
// plays the deploy sound and captures after tf_deploying_bomb_delay_time and
// tf_deploying_bomb_time, as TF2's own CTFBotMvMDeployBomb). Renown adds:
//
//   the animation for everyone else, while the carrier stays in first
//     person (invasion_puppet.inc)
//   Rapid Deploy: the capture after half the animation time, through the
//     CCaptureZone::Capture call Be With Robots' gamedata already names
//   "BOMB DEPLOYED" on screen for everyone

#define RENOWN_INVASION_DEPLOY_TICK 0.1
// Be With Robots stops a deploy when the carrier is pushed this far.
#define RENOWN_INVASION_DEPLOY_PUSH 20.0

float g_RenownDeployStartedAt[MAXPLAYERS + 1];
float g_RenownDeployOrigin[MAXPLAYERS + 1][3];
int g_RenownDeployZone[MAXPLAYERS + 1] = { INVALID_ENT_REFERENCE, ... };
bool g_RenownDeployAnimating[MAXPLAYERS + 1];
Handle g_RenownDeployTimer;
Handle g_RenownCaptureCall;

void InitRenownInvasionBomb()
{
    HookEventEx("ctf_flag_captured", Event_RenownInvasionFlagCaptured, EventHookMode_Post);
    HookEventEx("teamplay_flag_event", Event_RenownInvasionFlagEvent, EventHookMode_Post);
    // new GameData throws when the file is missing, which would stop the
    // whole plugin loading on a server without Be With Robots (the test server).
    char gamedataPath[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, gamedataPath, sizeof(gamedataPath), "gamedata/tf2.bwree.txt");
    if (!FileExists(gamedataPath))
    {
        return;
    }
    GameData gamedata = new GameData("tf2.bwree");
    if (gamedata == null)
    {
        return;
    }
    StartPrepSDKCall(SDKCall_Entity);
    if (PrepSDKCall_SetFromConf(gamedata, SDKConf_Signature, "CCaptureZone::Capture"))
    {
        PrepSDKCall_AddParameter(SDKType_CBaseEntity, SDKPass_Pointer);
        g_RenownCaptureCall = EndPrepSDKCall();
    }
    delete gamedata;
    if (g_RenownCaptureCall == null)
    {
        LogError("Renown Invasion found no CCaptureZone::Capture in tf2.bwree gamedata; Rapid Deploy deploys at the normal speed");
    }
}

bool IsRenownInvasionDeploying(int client)
{
    return EntRefToEntIndex(g_RenownDeployZone[client]) > MaxClients;
}

// Every hatch is watched while Invasion is on.
void HookRenownInvasionCaptureZones()
{
    int zone = -1;
    while ((zone = FindEntityByClassname(zone, "func_capturezone")) != -1)
    {
        SDKHook(zone, SDKHook_StartTouchPost, OnRenownInvasionZoneTouch);
        SDKHook(zone, SDKHook_TouchPost, OnRenownInvasionZoneTouch);
    }
}

void UnhookRenownInvasionCaptureZones()
{
    int zone = -1;
    while ((zone = FindEntityByClassname(zone, "func_capturezone")) != -1)
    {
        SDKUnhook(zone, SDKHook_StartTouchPost, OnRenownInvasionZoneTouch);
        SDKUnhook(zone, SDKHook_TouchPost, OnRenownInvasionZoneTouch);
    }
}

bool IsRenownInvasionBombCarrier(int client)
{
    return IsPlayerAlive(client) && GetEntPropEnt(client, Prop_Send, "m_hItem") > MaxClients;
}

// A robot player with the bomb reached the hatch: Be With Robots starts the
// deploy on this same touch.
public void OnRenownInvasionZoneTouch(int zone, int other)
{
    if (!g_RenownInvasion || other < 1 || other > MaxClients || !IsRenownInvasionBluPlayer(other) || IsRenownInvasionDeploying(other) || !IsRenownInvasionBombCarrier(other))
    {
        return;
    }
    g_RenownDeployZone[other] = EntIndexToEntRef(zone);
    g_RenownDeployStartedAt[other] = GetGameTime();
    g_RenownDeployAnimating[other] = false;
    GetClientAbsOrigin(other, g_RenownDeployOrigin[other]);
    RenownTrace("invasion_deploy_start", "client=%d rapid=%d", other, HasRenownAugment(other, Augment_RapidDeploy));
    if (g_RenownDeployTimer == null)
    {
        g_RenownDeployTimer = CreateTimer(RENOWN_INVASION_DEPLOY_TICK, Timer_RenownInvasionDeploy, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownInvasionDeploy(int client)
{
    if (IsRenownInvasionDeploying(client))
    {
        RenownTrace("invasion_deploy_stop", "client=%d", client);
    }
    g_RenownDeployZone[client] = INVALID_ENT_REFERENCE;
    g_RenownDeployAnimating[client] = false;
    HideRenownInvasionPuppet(client);
}

public Action Timer_RenownInvasionDeploy(Handle timer)
{
    bool any = false;
    float delay = FindConVar("tf_deploying_bomb_delay_time").FloatValue;
    float animation = FindConVar("tf_deploying_bomb_time").FloatValue;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownInvasionDeploying(client))
        {
            continue;
        }
        if (!g_RenownInvasion || !IsClientInGame(client) || !IsRenownInvasionBombCarrier(client) || IsRenownDeployPushed(client))
        {
            StopRenownInvasionDeploy(client);
            continue;
        }
        any = true;
        float elapsed = GetGameTime() - g_RenownDeployStartedAt[client];
        if (!g_RenownDeployAnimating[client] && elapsed >= delay)
        {
            g_RenownDeployAnimating[client] = true;
            ShowRenownInvasionPuppet(client, "primary_deploybomb", false);
        }
        if (g_RenownDeployAnimating[client] && HasRenownAugment(client, Augment_RapidDeploy) && elapsed >= delay + animation * 0.5)
        {
            CaptureRenownInvasionZone(client);
        }
    }
    if (!any)
    {
        g_RenownDeployTimer = null;
        return Plugin_Stop;
    }
    return Plugin_Continue;
}

bool IsRenownDeployPushed(int client)
{
    float origin[3];
    GetClientAbsOrigin(client, origin);
    return GetVectorDistance(origin, g_RenownDeployOrigin[client]) > RENOWN_INVASION_DEPLOY_PUSH;
}

// Rapid Deploy: the same capture Be With Robots makes, made sooner.
void CaptureRenownInvasionZone(int client)
{
    int zone = EntRefToEntIndex(g_RenownDeployZone[client]);
    if (g_RenownCaptureCall == null || zone <= MaxClients)
    {
        return;
    }
    RenownTrace("invasion_rapid_deploy", "client=%d elapsed=%.2f", client, GetGameTime() - g_RenownDeployStartedAt[client]);
    SDKCall(g_RenownCaptureCall, zone, client);
    // The bomb is gone; the stand-in plays on until the wave is settled.
    g_RenownDeployZone[client] = INVALID_ENT_REFERENCE;
}

// Everyone sees the bomb go in, the carrier's own team included.
void AnnounceRenownInvasionDeploy(int capper)
{
    char text[128];
    if (capper > 0 && IsClientInGame(capper))
    {
        FormatEx(text, sizeof(text), "BOMB DEPLOYED\n%N deployed the bomb", capper);
    }
    else
    {
        strcopy(text, sizeof(text), "BOMB DEPLOYED\nThe robots deployed the bomb");
    }
    ShowRenownSharedMessage(text);
    PrintCenterTextAll("Bomb deployed!");
    RenownTrace("invasion_bomb_message", "capper=%d", capper);
}

// teamplay_flag_event: 1 picked up, 2 captured, 3 defended, 4 dropped.
public void Event_RenownInvasionFlagEvent(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_RenownInvasion)
    {
        return;
    }
    int client = event.GetInt("player");
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return;
    }
    switch (event.GetInt("eventtype"))
    {
        case 1:
        {
            OnRenownInvasionBombPickup(client);
        }
        case 2:
        {
            // The bomb is in: the stand-in stays until the wave is settled.
            g_RenownDeployZone[client] = INVALID_ENT_REFERENCE;
            OnRenownInvasionBombLost(client);
        }
        case 4:
        {
            StopRenownInvasionDeploy(client);
            OnRenownInvasionBombLost(client);
        }
    }
}

// A new map: the hatch and the timer are gone.
void ForgetRenownInvasionDeploys()
{
    g_RenownDeployTimer = null;
    for (int client = 1; client <= MaxClients; client++)
    {
        g_RenownDeployZone[client] = INVALID_ENT_REFERENCE;
        g_RenownDeployAnimating[client] = false;
    }
}
