#if defined _RENOWN_INVASION_PUPPET_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_PUPPET_INCLUDED

// A stand-in model that plays one animation for a robot player: the bomb
// deploy (invasion_bomb.inc) and eating (invasion_food.inc).
//
// A player's own model is animated by their own client, which predicts it
// and does not play a sequence the server picks, so a deploy played on the
// player (as Be With Robots does) is not seen by the carrier. Instead the
// player is hidden (with their weapons and cosmetics) and a prop_dynamic of
// their robot model, skin and size plays the sequence where they stand.
//
// The bomb carrier stays in first person: their own stand-in is not sent to
// them (nor to a spectator watching through their eyes), so they do not look
// out from inside it, while everyone else sees the deploy. An eating robot is
// in TF2's own taunt view, so the eater sees their stand-in.

#define RENOWN_EF_NODRAW 32
#define RENOWN_INVASION_PUPPET_NAME "renown_invasion_puppet"
// TF2's OBS_MODE_IN_EYE: a spectator looking through a player's eyes.
#define RENOWN_OBS_MODE_IN_EYE 4

int g_RenownPuppet[MAXPLAYERS + 1] = { INVALID_ENT_REFERENCE, ... };
// The stand-in is not sent to the player it stands in for.
bool g_RenownPuppetHiddenFromOwner[MAXPLAYERS + 1];

bool HasRenownInvasionPuppet(int client)
{
    return EntRefToEntIndex(g_RenownPuppet[client]) > MaxClients;
}

// Shows the stand-in playing sequence. False if it could not be made.
// ownerSees false: the player stays in first person and is not sent it.
bool ShowRenownInvasionPuppet(int client, const char[] sequence, bool ownerSees = true)
{
    HideRenownInvasionPuppet(client);
    int puppet = CreateEntityByName("prop_dynamic_override");
    if (puppet == -1)
    {
        return false;
    }
    char model[PLATFORM_MAX_PATH];
    GetRenownPlayerModel(client, model, sizeof(model));
    char skin[8];
    IntToString(GetEntProp(client, Prop_Send, "m_nSkin"), skin, sizeof(skin));
    char scale[16];
    FloatToString(GetEntPropFloat(client, Prop_Send, "m_flModelScale"), scale, sizeof(scale));
    DispatchKeyValue(puppet, "targetname", RENOWN_INVASION_PUPPET_NAME);
    DispatchKeyValue(puppet, "model", model);
    DispatchKeyValue(puppet, "skin", skin);
    DispatchKeyValue(puppet, "modelscale", scale);
    DispatchKeyValue(puppet, "solid", "0");
    DispatchKeyValue(puppet, "DefaultAnim", sequence);
    if (!DispatchSpawn(puppet))
    {
        AcceptEntityInput(puppet, "Kill");
        return false;
    }
    float origin[3], angles[3];
    GetClientAbsOrigin(client, origin);
    GetClientAbsAngles(client, angles);
    angles[0] = 0.0;
    angles[2] = 0.0;
    TeleportEntity(puppet, origin, angles, NULL_VECTOR);
    SetVariantString(sequence);
    AcceptEntityInput(puppet, "SetAnimation");
    g_RenownPuppet[client] = EntIndexToEntRef(puppet);
    g_RenownPuppetHiddenFromOwner[client] = !ownerSees;
    SDKHook(puppet, SDKHook_SetTransmit, OnRenownInvasionPuppetTransmit);
    SetRenownInvasionPlayerDrawn(client, false);
    RenownTrace("invasion_puppet", "client=%d sequence=%s model=%s puppet=%d owner_sees=%d", client, sequence, model, puppet, ownerSees);
    return true;
}

public Action OnRenownInvasionPuppetTransmit(int entity, int client)
{
    int flags = GetEdictFlags(entity);
    if ((flags & FL_EDICT_ALWAYS) != 0)
    {
        SetEdictFlags(entity, flags & ~FL_EDICT_ALWAYS);
    }
    return IsRenownInvasionPuppetViewer(entity, client) ? Plugin_Continue : Plugin_Handled;
}

// False for the player a hidden-from-owner stand-in plays for, and for a
// spectator looking through that player's eyes.
bool IsRenownInvasionPuppetViewer(int puppet, int viewer)
{
    if (viewer < 1 || viewer > MaxClients || !IsClientInGame(viewer))
    {
        return true;
    }
    int eyes = viewer;
    if (!IsPlayerAlive(viewer) && HasEntProp(viewer, Prop_Send, "m_iObserverMode")
        && GetEntProp(viewer, Prop_Send, "m_iObserverMode") == RENOWN_OBS_MODE_IN_EYE)
    {
        int target = GetEntPropEnt(viewer, Prop_Send, "m_hObserverTarget");
        if (target >= 1 && target <= MaxClients)
        {
            eyes = target;
        }
    }
    return !g_RenownPuppetHiddenFromOwner[eyes] || EntRefToEntIndex(g_RenownPuppet[eyes]) != puppet;
}

// Be With Robots turns on TF2's forced taunt view for a carrier when their
// deploy starts and back off when it ends. The carrier stays in first
// person: while their deploy runs or their hidden stand-in plays, the forced
// view is turned off again every frame (TickRenownInvasionFrame). The eating
// robot is in TF2's own taunt, which this leaves alone.
bool ShouldRenownUndoForcedView(bool deploying, bool hiddenStandIn, int forcedView)
{
    return (deploying || hiddenStandIn) && forcedView != 0;
}

void KeepRenownCarrierFirstPerson(int client)
{
    bool deploying = IsRenownInvasionDeploying(client);
    bool hiddenStandIn = g_RenownPuppetHiddenFromOwner[client] && HasRenownInvasionPuppet(client);
    if (ShouldRenownUndoForcedView(deploying, hiddenStandIn, GetEntProp(client, Prop_Send, "m_nForceTauntCam")))
    {
        SetVariantInt(0);
        AcceptEntityInput(client, "SetForcedTauntCam");
    }
}

void KeepRenownCarriersFirstPerson()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && IsPlayerAlive(client))
        {
            KeepRenownCarrierFirstPerson(client);
        }
    }
}

// The model the player is drawn with: the robot model Be With Robots set
// (TF2's custom class model), else the class model.
void GetRenownPlayerModel(int client, char[] model, int maxlen)
{
    GetEntPropString(client, Prop_Send, "m_iszCustomModel", model, maxlen);
    if (model[0] == '\0')
    {
        GetClientModel(client, model, maxlen);
    }
}

// Removes the stand-in and shows the player again.
void HideRenownInvasionPuppet(int client)
{
    if (!HasRenownInvasionPuppet(client))
    {
        g_RenownPuppet[client] = INVALID_ENT_REFERENCE;
        return;
    }
    RemoveRenownEntityReference(g_RenownPuppet[client]);
    g_RenownPuppetHiddenFromOwner[client] = false;
    if (IsClientInGame(client))
    {
        SetRenownInvasionPlayerDrawn(client, true);
    }
}

// The player, the weapons they hold and the cosmetics they wear.
void SetRenownInvasionPlayerDrawn(int client, bool drawn)
{
    SetRenownEntityDrawn(client, drawn);
    int weapons = GetEntPropArraySize(client, Prop_Send, "m_hMyWeapons");
    for (int slot = 0; slot < weapons; slot++)
    {
        int weapon = GetEntPropEnt(client, Prop_Send, "m_hMyWeapons", slot);
        if (weapon > MaxClients)
        {
            SetRenownEntityDrawn(weapon, drawn);
        }
    }
    int wearable = -1;
    while ((wearable = FindEntityByClassname(wearable, "tf_wearable*")) != -1)
    {
        if (GetEntPropEnt(wearable, Prop_Send, "m_hOwnerEntity") == client)
        {
            SetRenownEntityDrawn(wearable, drawn);
        }
    }
}

void SetRenownEntityDrawn(int entity, bool drawn)
{
    int effects = GetEntProp(entity, Prop_Send, "m_fEffects");
    SetEntProp(entity, Prop_Send, "m_fEffects", drawn ? (effects & ~RENOWN_EF_NODRAW) : (effects | RENOWN_EF_NODRAW));
}

void HideRenownInvasionPuppetsAll()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        HideRenownInvasionPuppet(client);
    }
}

// A new connection or map: the old stand-in is gone with the map or the
// player, so only the reference is cleared.
void ForgetRenownInvasionPuppet(int client)
{
    g_RenownPuppet[client] = INVALID_ENT_REFERENCE;
    g_RenownPuppetHiddenFromOwner[client] = false;
}
