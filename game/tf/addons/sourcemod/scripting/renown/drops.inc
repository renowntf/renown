#if defined _RENOWN_DROPS_INCLUDED
    #endinput
#endif
#define _RENOWN_DROPS_INCLUDED

float g_RenownTokenTierScale[RENOWN_TOKEN_TIER_COUNT] = { 1.0, 1.15, 1.32, 1.58 };

char MDL_GEMS_NORMAL[RENOWN_GEM_MODEL_COUNT][] =
{
    "models/workshop/player/items/all_class/robotarm_iron/robotarm_iron_gem.mdl",
    "models/workshop/player/items/all_class/robotarm_bronze/robotarm_bronze_gem.mdl",
    "models/workshop/player/items/all_class/robotarm_silver/robotarm_silver_gem.mdl",
    "models/workshop/player/items/all_class/robotarm_gold/robotarm_gold_gem.mdl",
    "models/workshop/player/items/all_class/robotarm_platinum/robotarm_platinum_gem.mdl",
    "models/workshop/player/items/all_class/robotarm_donator_rainbow/robotarm_donator_rainbow_gem.mdl",
    "models/workshop/player/items/all_class/robotarm_donator/robotarm_donator_gem.mdl"
};

// Seasonal variants are from the existing Titan server drop catalog. They
// only replace the visible pickup model during an active holiday; the drop's
// kind, quality, picker attribution, and permanent reward remain unchanged.
char g_RenownSeasonalGemModels[Seasonal_Count][] =
{
    "",
    "models/props_halloween/jackolantern_01.mdl",
    "models/items/medkit_small_bday.mdl",
    "models/items/tf_gift.mdl",
};

// Spell Shards lie on the floor as one of TF2's own moonbase crystals, the
// crystals Titan's servers used for shards. Only the two smallest of the ten
// are pickup sized; each scale makes it about 16 units tall (a token gem is 4
// to 6), so a shard reads as the bigger find.
#define RENOWN_SHARD_MODEL_COUNT 2
char MDL_SHARD_CRYSTALS[RENOWN_SHARD_MODEL_COUNT][] =
{
    "models/props_moonbase/moon_cube_crystal00.mdl",
    "models/props_moonbase/moon_cube_crystal01.mdl"
};
float g_RenownShardCrystalScale[RENOWN_SHARD_MODEL_COUNT] = { 1.25, 0.5 };

void PrecacheRenownGemModels()
{
    for (int index = 0; index < RENOWN_GEM_MODEL_COUNT; index++)
    {
        g_RenownGemModelIndex[index] = PrecacheModel(MDL_GEMS_NORMAL[index], true);
    }
    for (int index = 0; index < RENOWN_SHARD_MODEL_COUNT; index++)
    {
        PrecacheModel(MDL_SHARD_CRYSTALS[index], true);
    }
    for (int seasonal = 0; seasonal < view_as<int>(Seasonal_Count); seasonal++)
    {
        if (g_RenownSeasonalGemModels[seasonal][0] != '\0')
        {
            PrecacheModel(g_RenownSeasonalGemModels[seasonal], true);
        }
    }
}

int GetRenownGemModelIndex(RenownTokenTier tier)
{
    int index = view_as<int>(tier) + GetRandomInt(0, 1);
    if (index >= RENOWN_GEM_MODEL_COUNT)
    {
        index = RENOWN_GEM_MODEL_COUNT - 1;
    }
    return index;
}

public Action OnBonusDropStartTouch(int entity, int other)
{
    // A drop is for mercs: a robot would pick the flag up and carry it off.
    if (IsRenownRobotTouch(other))
    {
        return Plugin_Handled;
    }
    if (IsRenownPlayer(other))
    {
        AwardDrop(other, entity);
    }
    return Plugin_Continue;
}

public Action OnBonusDropTouch(int entity, int other)
{
    return IsRenownRobotTouch(other) ? Plugin_Handled : Plugin_Continue;
}

void DropBotLoot(int bot, RenownTier tier)
{
    if (tier < Tier_Civilian || tier >= Tier_Count || !IsValidEntity(bot))
    {
        return;
    }
    // A stock robot drops a token now and then; an Overcharged one more often,
    // Megacharged and Chaos always do, and a Chaos robot drops a second Elite
    // token. Token tiers by class: Freelance, Mercenary, Commando, Elite.
    if (GetRandomInt(1, 100) > g_RenownTierDropChance[tier])
    {
        return;
    }
    // Where the robot fell when a merc can stand there, else the nearest nav
    // place in reach, else beside the nearest merc, else where it fell
    // (spawn_spots.inc).
    float fell[3], origin[3];
    GetClientAbsOrigin(bot, fell);
    FindRenownItemSpot(fell, origin);
    if (tier >= Tier_Chaos)
    {
        float second[3];
        FindRenownSecondItemSpot(origin, second);
        CreateRenownBonusPack(second, Drop_ClassToken, TokenTier_Elite, GetRandomInt(0, 8));
    }
    RenownTokenTier tokenTier = TokenTier_Freelance;
    if (tier >= Tier_Chaos) tokenTier = TokenTier_Elite;
    else if (tier >= Tier_Megacharged) tokenTier = TokenTier_Commando;
    else if (tier >= Tier_Overcharged) tokenTier = TokenTier_Mercenary;
    RenownDropKind kind = GetRandomInt(0, 100) < 45 ? Drop_ClassToken : Drop_WeaponToken;
    int identity = kind == Drop_ClassToken ? GetRandomInt(0, 8) : GetRandomInt(0, 2);
    CreateRenownBonusPack(origin, kind, tokenTier, identity);
}

int CreateRenownBonusPack(const float origin[3], RenownDropKind kind, RenownTokenTier tier, int identity)
{
    int gemIndex = GetRenownGemModelIndex(tier);
    float size = g_RenownTokenTierScale[tier] + GetRandomFloat(-0.08, 0.08);
    if (size < 0.85) size = 0.85;
    if (size > 1.65) size = 1.65;
    char modelScale[16];
    FloatToString(size, modelScale, sizeof(modelScale));
    char dropModel[PLATFORM_MAX_PATH];
    strcopy(dropModel, sizeof(dropModel), MDL_GEMS_NORMAL[gemIndex]);
    RenownSeasonalEvent seasonal = GetRenownSeasonalEvent();
    if (seasonal != Seasonal_Foundry && GetRandomInt(1, 100) <= 35 && g_RenownSeasonalGemModels[seasonal][0] != '\0')
    {
        strcopy(dropModel, sizeof(dropModel), g_RenownSeasonalGemModels[seasonal]);
    }
    int entity = CreateRenownPickup("item_teamflag", "renown_token_drop", dropModel, modelScale);
    if (entity == -1)
    {
        entity = CreateRenownPickup("item_bonuspack", "renown_token_drop", dropModel, modelScale);
    }
    if (entity == -1)
    {
        LogError("Renown could not create a token pickup entity");
        return -1;
    }
    LaunchRenownDrop(entity, origin, dropModel, size, kind, tier, identity);
    return entity;
}

// A Chaos robot's Spell Shards (charge_look.inc PayRenownRareKill): one
// crystal holding them all, for whichever merc touches it first, like a token.
int CreateRenownShardCrystal(const float origin[3], int shards)
{
    if (shards <= 0)
    {
        return -1;
    }
    int crystal = GetRandomInt(0, RENOWN_SHARD_MODEL_COUNT - 1);
    float size = g_RenownShardCrystalScale[crystal];
    char modelScale[16];
    FloatToString(size, modelScale, sizeof(modelScale));
    int entity = CreateRenownPickup("item_teamflag", "renown_shard_drop", MDL_SHARD_CRYSTALS[crystal], modelScale);
    if (entity == -1)
    {
        entity = CreateRenownPickup("item_bonuspack", "renown_shard_drop", MDL_SHARD_CRYSTALS[crystal], modelScale);
    }
    if (entity == -1)
    {
        LogError("Renown could not create a Spell Shard pickup entity");
        return -1;
    }
    LaunchRenownDrop(entity, origin, MDL_SHARD_CRYSTALS[crystal], size, Drop_SpellShards, TokenTier_Freelance, shards);
    return entity;
}

// Throws a new pickup up from the spot, remembers what it pays, and takes it
// away after a minute when nobody picked it up.
void LaunchRenownDrop(int entity, const float origin[3], const char[] model, float size, RenownDropKind kind, RenownTokenTier tier, int identity)
{
    float dropOrigin[3];
    dropOrigin[0] = origin[0];
    dropOrigin[1] = origin[1];
    dropOrigin[2] = origin[2] + 18.0;
    TeleportEntity(entity, dropOrigin, NULL_VECTOR, NULL_VECTOR);
    if (model[0] != '\0')
    {
        SetEntityModel(entity, model);
    }
    char modelScale[16];
    FloatToString(size, modelScale, sizeof(modelScale));
    DispatchKeyValue(entity, "modelscale", modelScale);
    if (HasEntProp(entity, Prop_Send, "m_flModelScale")) SetEntPropFloat(entity, Prop_Send, "m_flModelScale", size);
    SetEntityRenderMode(entity, RENDER_NORMAL);
    SetEntityMoveType(entity, MOVETYPE_FLYGRAVITY);
    if (HasEntProp(entity, Prop_Data, "m_iEFlags")) SetEntProp(entity, Prop_Data, "m_iEFlags", (1 << 23) | (1 << 22) | (2 << 18));
    if (HasEntProp(entity, Prop_Data, "m_MoveCollide")) SetEntProp(entity, Prop_Data, "m_MoveCollide", 1);
    float velocity[3], angles[3];
    velocity[0] = GetRandomFloat(-110.0, 110.0);
    velocity[1] = GetRandomFloat(-110.0, 110.0);
    velocity[2] = GetRandomFloat(120.0, 230.0);
    angles[1] = GetRandomFloat(0.0, 360.0);
    TeleportEntity(entity, NULL_VECTOR, angles, velocity);
    int record = g_Drops.Push(EntIndexToEntRef(entity));
    g_Drops.Set(record, view_as<int>(kind), 1);
    g_Drops.Set(record, 1, 2);
    g_Drops.Set(record, view_as<int>(tier), 3);
    g_Drops.Set(record, identity, 4);
    SDKHook(entity, SDKHook_StartTouch, OnBonusDropStartTouch);
    SDKHook(entity, SDKHook_Touch, OnBonusDropTouch);
    SetVariantString("OnUser1 !self:Kill::60.0:1");
    AcceptEntityInput(entity, "AddOutput");
    AcceptEntityInput(entity, "FireUser1");
    PlayRenownSupplyDropSpawnSound(entity);
}

int CreateRenownPickup(const char[] classname, const char[] targetname, const char[] model = "", const char[] modelScale = "")
{
    int entity = CreateEntityByName(classname);
    if (entity == -1) return -1;
    DispatchKeyValue(entity, "targetname", targetname);
    DispatchKeyValue(entity, "StartDisabled", "0");
    if (model[0] != '\0')
    {
        DispatchKeyValue(entity, "model", model);
        DispatchKeyValue(entity, "powerup_model", model);
    }
    if (modelScale[0] != '\0') DispatchKeyValue(entity, "modelscale", modelScale);
    if (StrEqual(targetname, "renown_token_drop") || StrEqual(targetname, "renown_shard_drop"))
    {
        DispatchKeyValue(entity, "pickup_sound", RENOWN_SOUND_TOKEN_PICKUP);
        DispatchKeyValue(entity, "pickup_particle", "bday_confetti_colors");
    }
    if (StrEqual(classname, "item_teamflag"))
    {
        // Type 6 (Player Destruction) is a flag no robot looks for. The
        // Expedition pressure marker is type 1, the bomb's own type, so the
        // robots walk to it (modes.inc HoldPressureFlagDropped).
        DispatchKeyValue(entity, "GameType", StrEqual(targetname, "renown_expedition_pressure") ? "1" : "6");
        DispatchKeyValue(entity, "TeamNum", "0");
    }
    if (!DispatchSpawn(entity) || !IsValidEntity(entity))
    {
        if (IsValidEntity(entity)) AcceptEntityInput(entity, "Kill");
        return -1;
    }
    return entity;
}

void AwardDrop(int client, int entity)
{
    if (!IsRenownPlayer(client)) return;
    int record = FindDropRecord(entity);
    if (record == -1) return;
    if (IsRenownProgressPaused(client))
    {
        // A drop picked up with sv_cheats on is gone and pays nothing (cheats_guard.inc).
        g_Drops.Erase(record);
        if (IsValidEntity(entity)) AcceptEntityInput(entity, "Kill");
        return;
    }
    RenownDropKind kind = view_as<RenownDropKind>(g_Drops.Get(record, 1));
    RenownTokenTier tier = view_as<RenownTokenTier>(g_Drops.Get(record, 3));
    int identity = g_Drops.Get(record, 4);
    g_Drops.Erase(record);
    PlayRenownTokenPickupSound(entity);
    if (kind == Drop_SpellShards)
    {
        // GrantSpellShards keeps the balance; the chat line says where from.
        GrantSpellShards(client, identity, "Spell Shard crystal", false);
        LogDropPickup(client, "spell-shards", identity);
        RenownChat(client, "+%d {shards}Spell Shards{reset} from a crystal, %d total", identity, GetRenownSpellShards(client));
    }
    else if (kind == Drop_ClassToken)
    {
        AddCookieInt(client, g_CookieClassTokens[identity][tier], 1);
        LogDropPickup(client, "class-token", 1);
        char line[RENOWN_CHAT_LENGTH];
        FormatRenownTokenPickup(kind, view_as<int>(tier), identity, line, sizeof(line), true);
        RenownChat(client, "%s", line);
    }
    else
    {
        AddCookieInt(client, g_CookieWeaponTokens[identity][tier], 1);
        LogDropPickup(client, "weapon-token", 1);
        char line[RENOWN_CHAT_LENGTH];
        FormatRenownTokenPickup(kind, view_as<int>(tier), identity, line, sizeof(line), true);
        RenownChat(client, "%s", line);
    }
    SavePlayerState(client);
    if (IsValidEntity(entity)) AcceptEntityInput(entity, "Kill");
}

// "+1 Freelance Scout class token": the token in its grade's TF2 colour
// (Freelance blue up to Elite red, game-data tf2-colours.ts). colored false
// gives the plain line.
void FormatRenownTokenPickup(RenownDropKind kind, int tier, int identity, char[] line, int maxlen, bool colored)
{
    char format[96], prepared[160];
    if (kind == Drop_ClassToken)
    {
        RenownGradeFormat(g_RenownTokenTierKeys[tier], "+1 {grade}%s %s class token{reset}", format, sizeof(format));
        RenownChatPrepareFormat(format, prepared, sizeof(prepared), colored);
        FormatEx(line, maxlen, prepared, g_RenownTokenTierNames[tier], g_RenownClassNames[identity]);
        return;
    }
    RenownGradeFormat(g_RenownTokenTierKeys[tier], "+1 {grade}%s %s weapon token{reset}", format, sizeof(format));
    RenownChatPrepareFormat(format, prepared, sizeof(prepared), colored);
    FormatEx(line, maxlen, prepared, g_RenownTokenTierNames[tier], g_RenownSlotNames[identity]);
}

int FindDropRecord(int entity)
{
    if (g_Drops == null || entity < 0) return -1;
    for (int record = 0; record < g_Drops.Length; record++) if (EntRefToEntIndex(g_Drops.Get(record, 0)) == entity) return record;
    return -1;
}

void RemoveDropRecord(int entity)
{
    int record = FindDropRecord(entity);
    if (record != -1) g_Drops.Erase(record);
}

void LogDropPickup(int client, const char[] kind, int amount)
{
    if (g_Database == null) return;
    char steamId[32], escapedSteamId[64], escapedKind[64], query[256];
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true)) return;
    SQL_EscapeString(g_Database, steamId, escapedSteamId, sizeof(escapedSteamId));
    SQL_EscapeString(g_Database, kind, escapedKind, sizeof(escapedKind));
    FormatEx(query, sizeof(query), "INSERT INTO drop_ledger (steam_id, kind, amount) VALUES ('%s', '%s', %d);", escapedSteamId, escapedKind, amount);
    SQL_FastQuery(g_Database, query);
}

#include "renown/chat_colours_tests.inc"
