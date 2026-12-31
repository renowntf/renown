#if defined _RENOWN_REVIVES_REVIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_REVIVE_INCLUDED

// Revives: marker health, prompts, helpers and the revive itself.
// Included from revives.inc.

void SetReviveObserverTarget(int owner, int helper)
{
    if (!IsRenownPlayer(owner) || !IsRenownPlayer(helper) || !HasEntProp(owner, Prop_Send, "m_iObserverMode"))
    {
        return;
    }
    if (GetEntProp(owner, Prop_Send, "m_iObserverMode") <= 2)
    {
        return;
    }
    if (HasEntProp(owner, Prop_Send, "m_hObserverTarget"))
    {
        SetEntPropEnt(owner, Prop_Send, "m_hObserverTarget", helper);
    }
}

// The share of a whole revive that helperCount mercs add in one tick: one
// merc takes requiredSeconds, n mercs n times faster, like pushing a cart.
float GetRenownReviveShare(int helperCount, float requiredSeconds, float tick)
{
    if (requiredSeconds < tick)
    {
        requiredSeconds = tick;
    }
    return tick * float(helperCount) / requiredSeconds;
}

int GetFallbackReviveMaxHealth(int owner)
{
    int maxHealth = 100;
    if (IsRenownPlayer(owner))
    {
        if (HasEntProp(owner, Prop_Data, "m_iMaxHealth"))
        {
            maxHealth = GetEntProp(owner, Prop_Data, "m_iMaxHealth");
        }
        else if (HasEntProp(owner, Prop_Send, "m_iMaxHealth"))
        {
            maxHealth = GetEntProp(owner, Prop_Send, "m_iMaxHealth");
        }
    }
    maxHealth = RoundToFloor(float(maxHealth) * 0.5);
    return maxHealth > 0 ? maxHealth : 1;
}

int GetReviveMarkerHealth(int marker)
{
    if (HasEntProp(marker, Prop_Data, "m_iHealth"))
    {
        return GetEntProp(marker, Prop_Data, "m_iHealth");
    }
    if (HasEntProp(marker, Prop_Send, "m_iHealth"))
    {
        return GetEntProp(marker, Prop_Send, "m_iHealth");
    }
    return 0;
}

void SetReviveMarkerHealth(int marker, int health)
{
    if (HasEntProp(marker, Prop_Data, "m_iHealth"))
    {
        SetEntProp(marker, Prop_Data, "m_iHealth", health);
    }
    else if (HasEntProp(marker, Prop_Send, "m_iHealth"))
    {
        SetEntProp(marker, Prop_Send, "m_iHealth", health);
    }
}

int GetReviveMarkerMaxHealth(int marker)
{
    if (HasEntProp(marker, Prop_Data, "m_iMaxHealth"))
    {
        return GetEntProp(marker, Prop_Data, "m_iMaxHealth");
    }
    if (HasEntProp(marker, Prop_Send, "m_iMaxHealth"))
    {
        return GetEntProp(marker, Prop_Send, "m_iMaxHealth");
    }
    return 0;
}

void SetReviveMarkerMaxHealth(int marker, int maxHealth)
{
    if (maxHealth <= 0)
    {
        return;
    }
    if (HasEntProp(marker, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(marker, Prop_Data, "m_iMaxHealth", maxHealth);
    }
    else if (HasEntProp(marker, Prop_Send, "m_iMaxHealth"))
    {
        SetEntProp(marker, Prop_Send, "m_iMaxHealth", maxHealth);
    }
}

// A finished revive. TF2 spawns the merc inside AddMarkerHealth, once the
// marker is full, and removes the marker only after the spawn event: a full
// marker during that event tells a revive from any other respawn.
bool IsRenownReviveMarkerFull(int marker)
{
    if (marker == -1 || !IsValidEntity(marker))
    {
        return false;
    }
    int maxHealth = GetReviveMarkerMaxHealth(marker);
    return maxHealth > 0 && GetReviveMarkerHealth(marker) >= maxHealth;
}

void CleanupReviveMarker(int owner, int marker, bool emitStopped)
{
    if (emitStopped && IsRenownPlayer(owner))
    {
        Event stopped = CreateEvent("revive_player_stopped", true);
        if (stopped != null)
        {
            stopped.SetInt("entindex", owner);
            FireEvent(stopped, false);
        }
    }
    if (IsValidEntity(marker))
    {
        SetReviveMarkerReviver(marker, -1);
        AcceptEntityInput(marker, "Kill");
    }
    if (owner >= 1 && owner <= MaxClients)
    {
        g_RenownRevivePrompted[owner] = false;
    }
}

void PromptRenownRevive(int owner, int marker)
{
    if (owner < 1 || owner > MaxClients || g_RenownRevivePrompted[owner])
    {
        return;
    }

    Event notify = CreateEvent("revive_player_notify", true);
    if (notify != null)
    {
        // Valve's PromptOwner() uses the dead player's entindex, not the helper.
        notify.SetInt("entindex", owner);
        notify.SetInt("marker_entindex", marker);
        FireEvent(notify, false);
    }
    g_RenownRevivePrompted[owner] = true;
}

void StopRenownRevivePrompt(int owner)
{
    if (owner < 1 || owner > MaxClients || !g_RenownRevivePrompted[owner])
    {
        return;
    }

    Event stopped = CreateEvent("revive_player_stopped", true);
    if (stopped != null)
    {
        // Valve's ReviveThink() also attributes this event to the dead player.
        stopped.SetInt("entindex", owner);
        FireEvent(stopped, false);
    }
    g_RenownRevivePrompted[owner] = false;
}

// The living mercs on the owner's team within radius of origin (by default
// renown_revive_radius). The Escort playlist's Civilian uses its own radius.
int CollectReviveHelpers(int owner, const float origin[3], int helpers[MAXPLAYERS + 1], int maxHelpers, float radius = -1.0)
{
    int count = 0;
    int ownerTeam = GetClientTeam(owner);
    if (radius < 0.0)
    {
        radius = GetConVarFloat(g_CvarReviveRadius);
    }
    if (radius < 16.0)
    {
        radius = 16.0;
    }
    float maxDistance = radius * radius;

    for (int client = 1; client <= MaxClients && count < maxHelpers; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != ownerTeam)
        {
            continue;
        }
        float playerOrigin[3];
        GetClientAbsOrigin(client, playerOrigin);
        if (GetVectorDistance(playerOrigin, origin, true) <= maxDistance)
        {
            helpers[count++] = client;
        }
    }
    return count;
}

void RevivePlayerAtMarker(int owner, int marker, int helpers[MAXPLAYERS + 1], int helperCount)
{
    if (!IsRenownPlayer(owner) || !IsValidEntity(marker))
    {
        return;
    }
    RenownTrace("revive", "owner=%d helpers=%d", owner, helperCount);

    float origin[3];
    GetEntPropVector(marker, Prop_Send, "m_vecOrigin", origin);
    g_RespawnAtGrave[owner] = false;
    CleanupReviveMarker(owner, marker, false);
    OnRenownHaulRevived(owner);
    TF2_RespawnPlayer(owner);
    TeleportEntity(owner, origin, NULL_VECTOR, NULL_VECTOR);

    int maxHealth = GetClientHealth(owner);
    if (HasEntProp(owner, Prop_Data, "m_iMaxHealth"))
    {
        maxHealth = GetEntProp(owner, Prop_Data, "m_iMaxHealth");
    }
    if (maxHealth > 0)
    {
        SetEntityHealth(owner, maxHealth);
    }

    EmitGameSoundToAll("MVM.PlayerRevived", owner);

    // Emit the normal completion event once per helper so stats/contracts credit every contributor.
    ForgetRenownReviveCredits();
    CreditRenownRevivers(helpers, helperCount);
    NotifyRenownRevive(owner, helpers, helperCount);
}

// Tells the revived player who picked them up, and each helper who they
// saved. Runs inside the revive tick, so every index is checked again here.
void NotifyRenownRevive(int owner, const int[] helpers, int helperCount)
{
    if (!IsRenownPlayer(owner) || helperCount < 1)
    {
        return;
    }
    char ownerName[MAX_NAME_LENGTH], helperName[MAX_NAME_LENGTH];
    GetClientName(owner, ownerName, sizeof(ownerName));
    int firstHelper = -1;
    int validHelpers = 0;
    for (int index = 0; index < helperCount; index++)
    {
        int helper = helpers[index];
        if (helper == owner || !IsRenownPlayer(helper))
        {
            continue;
        }
        if (firstHelper == -1)
        {
            firstHelper = helper;
        }
        validHelpers++;
        RenownChat(helper, "You got {value}%s{reset} back up", ownerName);
    }
    if (firstHelper == -1)
    {
        return;
    }
    GetClientName(firstHelper, helperName, sizeof(helperName));
    if (validHelpers > 1)
    {
        RenownChat(owner, "{value}%s{reset} and %d more got you back up", helperName, validHelpers - 1);
    }
    else
    {
        RenownChat(owner, "{value}%s{reset} got you back up", helperName);
    }
}

// The mercs a revive_player_complete event named since the last
// ForgetRenownReviveCredits (events.inc notes them).
bool g_RenownReviveCredited[MAXPLAYERS + 1];

void ForgetRenownReviveCredits()
{
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        g_RenownReviveCredited[client] = false;
    }
}

void NoteRenownReviveCredit(int helper)
{
    if (helper >= 1 && helper <= MaxClients)
    {
        g_RenownReviveCredited[helper] = true;
    }
}

// Every helper gets one completion event for one revive, which counts it in
// the records and contracts. TF2 may already have sent one for the last
// helper, inside AddMarkerHealth: that one counts, and nobody gets a second
// (renowntf/renown#140).
void CreditRenownRevivers(const int[] helpers, int helperCount)
{
    for (int index = 0; index < helperCount; index++)
    {
        int helper = helpers[index];
        if (helper >= 1 && helper <= MaxClients && !g_RenownReviveCredited[helper])
        {
            EmitReviveCompleteEvent(helper);
        }
    }
}

void EmitReviveCompleteEvent(int helper)
{
    Event complete = CreateEvent("revive_player_complete", true);
    if (complete == null)
    {
        AddStat(helper, Stat_Revives, 1);
        return;
    }
    complete.SetInt("entindex", helper);
    FireEvent(complete, false);
}
