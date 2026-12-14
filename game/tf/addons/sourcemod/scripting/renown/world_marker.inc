#if defined _RENOWN_WORLD_MARKER_INCLUDED
    #endinput
#endif
#define _RENOWN_WORLD_MARKER_INCLUDED

// Marking a place on the map for the mercs: TF2's training annotation (the
// floating label with the distance, seen through walls) and a tf_glow outline.
// The extraction Teleporter, the escort's drop point, the downed Civilian and
// the live raid point all use these.

// Shows one annotation to one client. The id must be unique per client, so
// callers add the client index to their own base id.
void ShowRenownWorldAnnotation(int client, int id, const float origin[3], const char[] text, float lifetime)
{
    Event annotation = CreateEvent("show_annotation", true);
    if (annotation == null)
    {
        return;
    }
    annotation.SetFloat("worldPosX", origin[0]);
    annotation.SetFloat("worldPosY", origin[1]);
    annotation.SetFloat("worldPosZ", origin[2]);
    annotation.SetInt("id", id);
    annotation.SetString("text", text);
    annotation.SetFloat("lifetime", lifetime);
    // The client only checks its own bit, so every bit is set and the event
    // itself goes to this one client.
    annotation.SetInt("visibilityBitfield", -1);
    annotation.SetBool("show_distance", true);
    annotation.SetBool("show_effect", false);
    annotation.SetString("play_sound", RENOWN_SOUND_SILENT);
    annotation.FireToClient(client);
    annotation.Cancel();
}

void HideRenownWorldAnnotation(int client, int id)
{
    Event annotation = CreateEvent("hide_annotation", true);
    if (annotation == null)
    {
        return;
    }
    annotation.SetInt("id", id);
    annotation.FireToClient(client);
    annotation.Cancel();
}

// Like ShowRenownWorldAnnotation, but the marker moves with an entity, as
// TF2 does for its training hints.
void ShowRenownEntityAnnotation(int client, int id, int entity, const char[] text, float lifetime)
{
    if (entity <= 0 || !IsValidEntity(entity))
    {
        return;
    }
    float origin[3];
    GetEntPropVector(entity, Prop_Send, "m_vecOrigin", origin);
    Event annotation = CreateEvent("show_annotation", true);
    if (annotation == null)
    {
        return;
    }
    annotation.SetFloat("worldPosX", origin[0]);
    annotation.SetFloat("worldPosY", origin[1]);
    annotation.SetFloat("worldPosZ", origin[2]);
    annotation.SetInt("follow_entindex", entity);
    annotation.SetInt("id", id);
    annotation.SetString("text", text);
    annotation.SetFloat("lifetime", lifetime);
    annotation.SetInt("visibilityBitfield", -1);
    annotation.SetBool("show_distance", true);
    annotation.SetBool("show_effect", false);
    annotation.SetString("play_sound", RENOWN_SOUND_SILENT);
    annotation.FireToClient(client);
    annotation.Cancel();
}

// A client that can see annotations: a real player, on any team.
bool IsRenownAnnotationViewer(int client)
{
    return IsClientInGame(client) && !IsFakeClient(client);
}

// The same annotation to every player (each gets baseId + their index).
void ShowRenownWorldAnnotationToAll(int baseId, const float origin[3], const char[] text, float lifetime)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownAnnotationViewer(client))
        {
            ShowRenownWorldAnnotation(client, baseId + client, origin, text, lifetime);
        }
    }
}

void HideRenownWorldAnnotationFromAll(int baseId)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownAnnotationViewer(client))
        {
            HideRenownWorldAnnotation(client, baseId + client);
        }
    }
}

// An outline through walls around every entity named targetname. Returns
// the tf_glow's reference, or INVALID_ENT_REFERENCE.
int CreateRenownOutline(const char[] targetname, const char[] color)
{
    int glow = CreateEntityByName("tf_glow");
    if (glow == -1)
    {
        return INVALID_ENT_REFERENCE;
    }
    DispatchKeyValue(glow, "target", targetname);
    DispatchKeyValue(glow, "GlowColor", color);
    DispatchKeyValue(glow, "Mode", "0");
    if (!DispatchSpawn(glow) || !IsValidEntity(glow))
    {
        if (IsValidEntity(glow))
        {
            AcceptEntityInput(glow, "Kill");
        }
        return INVALID_ENT_REFERENCE;
    }
    AcceptEntityInput(glow, "Enable");
    return EntIndexToEntRef(glow);
}

// An outline through walls around one entity that moves with it. TF2's
// tf_glow finds its target by name, so the entity gets a name for the moment
// the glow spawns, then its own name back. Returns the tf_glow's reference,
// or INVALID_ENT_REFERENCE.
int CreateRenownEntityOutline(int entity, const char[] color, const char[] tempName)
{
    int glow = CreateEntityByName("tf_glow");
    if (glow == -1)
    {
        return INVALID_ENT_REFERENCE;
    }
    char oldName[64];
    GetEntPropString(entity, Prop_Data, "m_iName", oldName, sizeof(oldName));
    DispatchKeyValue(entity, "targetname", tempName);
    DispatchKeyValue(glow, "target", tempName);
    DispatchKeyValue(glow, "GlowColor", color);
    DispatchKeyValue(glow, "Mode", "0");
    bool spawned = DispatchSpawn(glow);
    DispatchKeyValue(entity, "targetname", oldName);
    if (!spawned || !IsValidEntity(glow))
    {
        if (IsValidEntity(glow))
        {
            AcceptEntityInput(glow, "Kill");
        }
        return INVALID_ENT_REFERENCE;
    }
    SetVariantString("!activator");
    AcceptEntityInput(glow, "SetParent", entity, glow);
    AcceptEntityInput(glow, "Enable");
    return EntIndexToEntRef(glow);
}

// Kills the entity a reference points at, if it is still there, and clears
// the reference.
void RemoveRenownEntityReference(int &reference)
{
    int entity = EntRefToEntIndex(reference);
    if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
    {
        AcceptEntityInput(entity, "Kill");
    }
    reference = INVALID_ENT_REFERENCE;
}
