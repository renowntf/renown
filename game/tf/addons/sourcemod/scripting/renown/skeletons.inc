#if defined _RENOWN_SKELETONS_INCLUDED
    #endinput
#endif
#define _RENOWN_SKELETONS_INCLUDED

#define RENOWN_SKELETON_MODEL "models/bots/skeleton_sniper/skeleton_sniper.mdl"

// Skeletons rise only in an Expedition with the Haunted modifier. Missions
// and the other playlists never have them: they would change timed clears.
bool AreRenownSkeletonsOn()
{
    return g_Mode == Mode_Expedition && IsRenownHauntedActive();
}

void RenownSkeletonsMapStart()
{
    if (g_Skeletons != null)
    {
        g_Skeletons.Clear();
    }
    PrecacheModel(RENOWN_SKELETON_MODEL, true);
}

void StopRenownSkeletons()
{
    if (g_Skeletons == null)
    {
        return;
    }
    for (int index = g_Skeletons.Length - 1; index >= 0; index--)
    {
        int entity = EntRefToEntIndex(g_Skeletons.Get(index));
        if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
        {
            AcceptEntityInput(entity, "Kill");
        }
    }
    g_Skeletons.Clear();
}

public Action Timer_RenownSkeletonSpawn(Handle timer)
{
    if (!AreRenownSkeletonsOn())
    {
        // The modifier or the mode changed: the skeletons go with it.
        StopRenownSkeletons();
        return Plugin_Continue;
    }
    if (g_RunActive)
    {
        SpawnRenownSkeleton();
    }
    return Plugin_Continue;
}

void SpawnRenownSkeleton()
{
    if (g_Skeletons == null || g_Skeletons.Length >= RENOWN_MAX_SKELETONS || !AreRenownSkeletonsOn())
    {
        return;
    }
    float origin[3];
    if (!FindRandomThreatSpawnOrigin(origin))
    {
        return;
    }
    int skeleton = CreateEntityByName("tf_zombie");
    if (skeleton == -1)
    {
        return;
    }
    DispatchKeyValue(skeleton, "targetname", "renown_halloween_skeleton");
    DispatchKeyValue(skeleton, "teamnum", "3");
    if (!DispatchSpawn(skeleton) || !IsValidEntity(skeleton))
    {
        if (IsValidEntity(skeleton))
        {
            AcceptEntityInput(skeleton, "Kill");
        }
        return;
    }
    SetEntityModel(skeleton, RENOWN_SKELETON_MODEL);
    if (HasEntProp(skeleton, Prop_Send, "m_nSkin"))
    {
        SetEntProp(skeleton, Prop_Send, "m_nSkin", GetRandomInt(0, 1));
    }
    if (HasEntProp(skeleton, Prop_Send, "m_flModelScale"))
    {
        SetEntPropFloat(skeleton, Prop_Send, "m_flModelScale", GetRandomFloat(0.85, 1.2));
    }
    if (HasEntProp(skeleton, Prop_Data, "m_iHealth"))
    {
        SetEntProp(skeleton, Prop_Data, "m_iHealth", GetRandomInt(180, 340));
    }
    origin[2] += 12.0;
    TeleportEntity(skeleton, origin, NULL_VECTOR, NULL_VECTOR);
    PlayRenownSkeletonSpawnSound(skeleton);
    g_Skeletons.Push(EntIndexToEntRef(skeleton));
}

void RemoveSkeletonRecord(int entity)
{
    if (g_Skeletons == null)
    {
        return;
    }
    for (int index = g_Skeletons.Length - 1; index >= 0; index--)
    {
        if (EntRefToEntIndex(g_Skeletons.Get(index)) == entity)
        {
            g_Skeletons.Erase(index);
            return;
        }
    }
}
