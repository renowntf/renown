#if defined _RENOWN_STORY_NPC_INCLUDED
    #endinput
#endif
#define _RENOWN_STORY_NPC_INCLUDED

// What stands on the map in the story prototype (story.inc): the NPC, his
// crate, the outline and the label over the one the squad needs now. Both are
// stock models that nothing can bump into or hurt.

#define RENOWN_STORY_NPC_MODEL "models/player/engineer.mdl"
#define RENOWN_STORY_NPC_ANIM "stand_melee"
#define RENOWN_STORY_NPC_NAME "renown_story_npc"
#define RENOWN_STORY_CRATE_MODEL "models/items/ammopack_large.mdl"
#define RENOWN_STORY_CRATE_NAME "renown_story_crate"
#define RENOWN_STORY_GLOW "219 164 65 255"
// Annotation ids: this plus the client's index.
#define RENOWN_STORY_MARKER 79000
#define RENOWN_STORY_MARKER_LIFETIME 1.5

#define RENOWN_STORY_SPOT_TRIES 24
#define RENOWN_STORY_NPC_WANTED 400.0
#define RENOWN_STORY_NPC_LEAST 150.0
#define RENOWN_STORY_CRATE_WANTED 1500.0
#define RENOWN_STORY_CRATE_LEAST 600.0

int g_StoryNpcRef = INVALID_ENT_REFERENCE;
int g_StoryCrateRef = INVALID_ENT_REFERENCE;
int g_StoryGlowRef = INVALID_ENT_REFERENCE;
float g_StoryNpcOrigin[3];
float g_StoryCrateOrigin[3];

// The entities of the last map are gone with it.
void ForgetRenownStoryProps()
{
    g_StoryNpcRef = INVALID_ENT_REFERENCE;
    g_StoryCrateRef = INVALID_ENT_REFERENCE;
    g_StoryGlowRef = INVALID_ENT_REFERENCE;
}

void PrecacheRenownStoryProps()
{
    PrecacheModel(RENOWN_STORY_NPC_MODEL, true);
    PrecacheModel(RENOWN_STORY_CRATE_MODEL, true);
}

void RemoveRenownStoryProps()
{
    SqHideMarker(RENOWN_STORY_MARKER);
    RemoveRenownEntityReference(g_StoryGlowRef);
    RemoveRenownEntityReference(g_StoryCrateRef);
    RemoveRenownEntityReference(g_StoryNpcRef);
}

// Puts the NPC near this merc and picks the place of his crate. False when
// the map gave no place for one of them; nothing is left behind then.
bool PlaceRenownStoryNpc(int merc)
{
    float from[3];
    GetClientAbsOrigin(merc, from);
    if (!FindRenownStorySpot(from, RENOWN_STORY_NPC_WANTED, RENOWN_STORY_NPC_LEAST, g_StoryNpcOrigin)
        || !FindRenownStorySpot(g_StoryNpcOrigin, RENOWN_STORY_CRATE_WANTED, RENOWN_STORY_CRATE_LEAST, g_StoryCrateOrigin))
    {
        return false;
    }
    g_StoryNpcRef = SpawnRenownStoryProp(RENOWN_STORY_NPC_NAME, RENOWN_STORY_NPC_MODEL, RENOWN_STORY_NPC_ANIM, g_StoryNpcOrigin);
    if (g_StoryNpcRef == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    TurnRenownStoryNpc(merc);
    OutlineRenownStoryTarget(RENOWN_STORY_NPC_NAME);
    return true;
}

bool PlaceRenownStoryCrate()
{
    g_StoryCrateRef = SpawnRenownStoryProp(RENOWN_STORY_CRATE_NAME, RENOWN_STORY_CRATE_MODEL, "", g_StoryCrateOrigin);
    if (g_StoryCrateRef == INVALID_ENT_REFERENCE)
    {
        return false;
    }
    OutlineRenownStoryTarget(RENOWN_STORY_CRATE_NAME);
    return true;
}

void TakeRenownStoryCrate()
{
    RemoveRenownEntityReference(g_StoryCrateRef);
    OutlineRenownStoryTarget(RENOWN_STORY_NPC_NAME);
}

// Open nav spots outside the spawn rooms (spawn_spots.inc): no coordinates
// are written down for the map.
bool FindRenownStorySpot(const float from[3], float wanted, float least, float spot[3])
{
    float best = -1.0;
    float candidate[3];
    for (int attempt = 0; attempt < RENOWN_STORY_SPOT_TRIES; attempt++)
    {
        if (!FindRandomRenownNavSpawnOrigin(candidate))
        {
            continue;
        }
        float score = ScoreRenownStorySpot(GetVectorDistance(from, candidate), wanted, least);
        if (score < 0.0 || (best >= 0.0 && score >= best))
        {
            continue;
        }
        best = score;
        spot[0] = candidate[0];
        spot[1] = candidate[1];
        spot[2] = candidate[2];
    }
    return best >= 0.0;
}

int SpawnRenownStoryProp(const char[] targetname, const char[] model, const char[] anim, const float origin[3])
{
    int prop = CreateEntityByName("prop_dynamic_override");
    if (prop == -1)
    {
        return INVALID_ENT_REFERENCE;
    }
    DispatchKeyValue(prop, "targetname", targetname);
    DispatchKeyValue(prop, "model", model);
    DispatchKeyValue(prop, "solid", "0");
    DispatchKeyValue(prop, "skin", SqMercTeam() == view_as<int>(TFTeam_Blue) ? "1" : "0");
    if (anim[0] != '\0')
    {
        DispatchKeyValue(prop, "DefaultAnim", anim);
    }
    TeleportEntity(prop, origin, NULL_VECTOR, NULL_VECTOR);
    if (!DispatchSpawn(prop) || !IsValidEntity(prop))
    {
        if (IsValidEntity(prop))
        {
            RemoveEntity(prop);
        }
        return INVALID_ENT_REFERENCE;
    }
    if (anim[0] != '\0')
    {
        SetVariantString(anim);
        AcceptEntityInput(prop, "SetAnimation");
    }
    return EntIndexToEntRef(prop);
}

// The NPC looks at the merc he talks to.
void TurnRenownStoryNpc(int client)
{
    int npc = EntRefToEntIndex(g_StoryNpcRef);
    if (npc == INVALID_ENT_REFERENCE)
    {
        return;
    }
    float to[3], angles[3];
    GetClientAbsOrigin(client, to);
    SubtractVectors(to, g_StoryNpcOrigin, to);
    GetVectorAngles(to, angles);
    angles[0] = 0.0;
    angles[2] = 0.0;
    TeleportEntity(npc, NULL_VECTOR, angles, NULL_VECTOR);
}

void OutlineRenownStoryTarget(const char[] targetname)
{
    RemoveRenownEntityReference(g_StoryGlowRef);
    g_StoryGlowRef = CreateRenownOutline(targetname, RENOWN_STORY_GLOW);
}

// The label over what the squad needs now; it fades unless shown again.
void ShowRenownStoryMarker(bool crate)
{
    float origin[3];
    if (crate)
    {
        origin = g_StoryCrateOrigin;
        origin[2] += 40.0;
        SqShowSpotMarker(RENOWN_STORY_MARKER, origin, "Ammo crate", RENOWN_STORY_MARKER_LIFETIME);
        return;
    }
    origin = g_StoryNpcOrigin;
    origin[2] += 90.0;
    SqShowSpotMarker(RENOWN_STORY_MARKER, origin, "Engineer: call MEDIC to talk", RENOWN_STORY_MARKER_LIFETIME);
}

// TF2 clears the map at a new round: a story without its NPC cannot go on.
bool HasRenownStoryProps(bool crate)
{
    return EntRefToEntIndex(g_StoryNpcRef) != INVALID_ENT_REFERENCE
        && (!crate || EntRefToEntIndex(g_StoryCrateRef) != INVALID_ENT_REFERENCE);
}
