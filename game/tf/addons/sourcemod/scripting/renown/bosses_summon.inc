#if defined _RENOWN_BOSSES_SUMMON_INCLUDED
    #endinput
#endif
#define _RENOWN_BOSSES_SUMMON_INCLUDED

// Halloween bosses: bringing a boss in and tracking its damage.
// Included from bosses.inc.

// The portal MONOCULUS! leaves where it was when it moves, and when it dies.
#define RENOWN_BOSS_PORTAL "teleport_vortex"

// ---- Bringing a boss in -----------------------------------------------------

bool SummonRenownBoss(int type)
{
    if (type < 0 || type >= RENOWN_BOSS_COUNT || GetRenownBossEntity() != -1 || g_BossSpawner != INVALID_ENT_REFERENCE)
    {
        return false;
    }
    float origin[3];
    if (!FindRenownBossOrigin(origin))
    {
        return false;
    }
    origin[2] += 8.0;
    int seconds = GetConVarInt(g_CvarBossesSeconds);
    int mercs = CountRenownBossMercs();
    if (type == RENOWN_BOSS_SKELETON_KING)
    {
        return StartRenownSkeletonKing(origin, seconds, mercs);
    }
    // MONOCULUS! and Merasmus leave by themselves when their time is up,
    // with their own lines and effects.
    if (type == RENOWN_BOSS_MONOCULUS)
    {
        // The boss leaves after tf_eyeball_boss_lifetime. One that ends up
        // on RED or BLU is the spell one and leaves after
        // tf_eyeball_boss_lifetime_spell instead. Set both.
        SetRenownBossLifetime("tf_eyeball_boss_lifetime", seconds);
        SetRenownBossLifetime("tf_eyeball_boss_lifetime_spell", seconds);
    }
    else if (type == RENOWN_BOSS_MERASMUS)
    {
        SetRenownBossLifetime("tf_merasmus_lifetime", seconds);
    }
    int boss = SpawnRenownBossEntity(type, origin);
    if (boss == -1)
    {
        return false;
    }
    TakeRenownBoss(boss, type, seconds, mercs);
    return true;
}

// Creates the boss entity at origin, on the right team. -1 if TF2 refused it.
int SpawnRenownBossEntity(int type, const float origin[3])
{
    int boss = CreateEntityByName(g_RenownBossClassnames[type]);
    if (boss == -1)
    {
        LogError("Renown could not create %s", g_RenownBossClassnames[type]);
        return -1;
    }
    if (type == RENOWN_BOSS_MONOCULUS)
    {
        // On the Halloween team it is the real boss, as on Eyeaduct. On RED
        // or BLU TF2 makes it the small spell MONOCULUS! a Spellbook summons.
        DispatchKeyValue(boss, "teamnum", RENOWN_BOSS_TEAM_HALLOWEEN_TEXT);
    }
    TeleportEntity(boss, origin, NULL_VECTOR, NULL_VECTOR);
    if (!DispatchSpawn(boss) || !IsValidEntity(boss))
    {
        if (IsValidEntity(boss))
        {
            AcceptEntityInput(boss, "Kill");
        }
        LogError("Renown could not spawn %s", g_RenownBossClassnames[type]);
        return -1;
    }
    if (type == RENOWN_BOSS_MONOCULUS)
    {
        SetEntProp(boss, Prop_Send, "m_iTeamNum", RENOWN_BOSS_TEAM_HALLOWEEN);
    }
    TeleportEntity(boss, origin, NULL_VECTOR, NULL_VECTOR);
    return boss;
}

void SetRenownBossLifetime(const char[] name, int seconds)
{
    ConVar lifetime = FindConVar(name);
    if (lifetime != null)
    {
        SetConVarInt(lifetime, seconds);
    }
}

// TF2 has no entity for the Skeleton King alone: Helltower raises it with a
// skeleton spawner set to the king. The skeleton it raises is taken over in
// OnRenownBossEntityCreated.
bool StartRenownSkeletonKing(const float origin[3], int seconds, int mercs)
{
    int spawner = CreateEntityByName("tf_zombie_spawner");
    if (spawner == -1)
    {
        return false;
    }
    char lifetime[16];
    IntToString(seconds, lifetime, sizeof(lifetime));
    DispatchKeyValue(spawner, "zombie_type", "1");
    DispatchKeyValue(spawner, "max_zombies", "1");
    DispatchKeyValue(spawner, "infinite_zombies", "0");
    DispatchKeyValue(spawner, "zombie_lifetime", lifetime);
    TeleportEntity(spawner, origin, NULL_VECTOR, NULL_VECTOR);
    if (!DispatchSpawn(spawner) || !IsValidEntity(spawner))
    {
        if (IsValidEntity(spawner))
        {
            AcceptEntityInput(spawner, "Kill");
        }
        return false;
    }
    g_BossSpawner = EntIndexToEntRef(spawner);
    g_BossSpawnerOrigin = origin;
    g_BossSpawnerUntil = GetGameTime() + 3.0;
    g_BossPendingMercs = mercs;
    AcceptEntityInput(spawner, "Enable");
    return true;
}

// From OnEntityCreated: a skeleton that rises at the king's spawner is the
// king, and a portal MONOCULUS! leaves goes if the map has no place behind it.
void OnRenownBossEntityCreated(int entity, const char[] classname)
{
    if (StrEqual(classname, RENOWN_BOSS_PORTAL))
    {
        RequestFrame(Frame_RenownBossPortalOpened, EntIndexToEntRef(entity));
        return;
    }
    if (g_BossSpawner != INVALID_ENT_REFERENCE && StrEqual(classname, "tf_zombie"))
    {
        // Its place is set once it is spawned: look on the next frame.
        RequestFrame(Frame_RenownSkeletonKingRose, EntIndexToEntRef(entity));
    }
}

public void Frame_RenownBossPortalOpened(any reference)
{
    int portal = EntRefToEntIndex(reference);
    if (portal != INVALID_ENT_REFERENCE && !HasRenownBossPortalExit())
    {
        AcceptEntityInput(portal, "Kill");
    }
}

// The places TF2 sends a merc who walks into the portal: only the Halloween
// maps have them. Without one the portal does nothing, and TF2 writes an
// error for each touch (#398).
bool HasRenownBossPortalExit()
{
    char name[64];
    int target = -1;
    while ((target = FindEntityByClassname(target, "info_target")) != -1)
    {
        GetEntPropString(target, Prop_Data, "m_iName", name, sizeof(name));
        if (StrContains(name, "spawn_loot", false) == 0 || StrContains(name, "spawn_purgatory", false) == 0)
        {
            return true;
        }
    }
    return false;
}

public void Frame_RenownSkeletonKingRose(any reference)
{
    int entity = EntRefToEntIndex(reference);
    if (entity == INVALID_ENT_REFERENCE || g_BossSpawner == INVALID_ENT_REFERENCE || GetRenownBossEntity() != -1)
    {
        return;
    }
    float origin[3];
    GetEntPropVector(entity, Prop_Send, "m_vecOrigin", origin);
    if (GetVectorDistance(origin, g_BossSpawnerOrigin) > 96.0)
    {
        return;
    }
    RemoveRenownBossSpawner();
    SetEntProp(entity, Prop_Send, "m_iTeamNum", 3);
    TakeRenownBoss(entity, RENOWN_BOSS_SKELETON_KING, GetConVarInt(g_CvarBossesSeconds), g_BossPendingMercs);
}

void RemoveRenownBossSpawner()
{
    if (g_BossSpawner == INVALID_ENT_REFERENCE)
    {
        return;
    }
    int spawner = EntRefToEntIndex(g_BossSpawner);
    g_BossSpawner = INVALID_ENT_REFERENCE;
    if (spawner != INVALID_ENT_REFERENCE && IsValidEntity(spawner))
    {
        AcceptEntityInput(spawner, "Kill");
    }
}

// The boss is on the map: health for the team, damage tracking, the clock and
// the news.
void TakeRenownBoss(int boss, int type, int seconds, int mercs)
{
    int health = g_RenownBossBaseHealth[type] + g_RenownBossHealthPerMerc[type] * mercs;
    if (HasEntProp(boss, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(boss, Prop_Data, "m_iMaxHealth", health);
    }
    SetEntProp(boss, Prop_Data, "m_iHealth", health);
    for (int client = 0; client <= MaxClients; client++)
    {
        g_BossDamage[client] = 0;
    }
    g_BossEntity = EntIndexToEntRef(boss);
    g_BossType = type;
    g_BossLastType = type;
    g_BossEndsAt = GetGameTime() + float(seconds);
    g_BossLastHealth = health;
    SDKHook(boss, SDKHook_OnTakeDamagePost, OnRenownBossDamaged);
    SDKHook(boss, SDKHook_OnTakeDamageAlivePost, OnRenownBossDamaged);
    LogRenownBossMet(type);
    RenownTrace("boss_spawn", "type=%s entity=%d health=%d seconds=%d", g_RenownBossIds[type], boss, health, seconds);

    int xp = GetConVarInt(g_CvarBossesXp);
    char announcement[192];
    FormatEx(announcement, sizeof(announcement), "%s HAS CRASHED %s\nTake it down in %d:%02d\n+%d XP for everyone who hits it", g_RenownBossTitles[type], IsRenownOneWaveRun() ? "THE FIGHT" : "THE WAVE", seconds / 60, seconds % 60, xp);
    ShowRenownAnnouncement(announcement);
    RenownChatAll("Beat {value}%s{reset} in %d:%02d for {xp}+%d XP{reset}", g_RenownBossNames[type], seconds / 60, seconds % 60, xp);
    LogMessage("Renown brought in %s with %d health for %d mercs", g_RenownBossIds[type], health, mercs);
}

// A backup for the npc_hurt event below. On a local test server this hook
// never fired for the bosses, so the event is the main source.
public void OnRenownBossDamaged(int victim, int attacker, int inflictor, float damage, int damagetype)
{
    RecordRenownBossHit(victim, attacker, RoundToFloor(damage));
}

// TF2 sends npc_hurt for its Halloween bosses on every hit, with the attacker
// and the damage.
public void Event_RenownBossHurt(Event event, const char[] name, bool dontBroadcast)
{
    int victim = event.GetInt("entindex");
    int attacker = GetClientOfUserId(event.GetInt("attacker_player"));
    RecordRenownBossHit(victim, attacker, event.GetInt("damageamount"));
}

void RecordRenownBossHit(int victim, int attacker, int damage)
{
#if defined RENOWN_ROBOT_TEST
    LogMessage("Renown boss test: hit victim %d boss %d attacker %d damage %d", victim, GetRenownBossEntity(), attacker, damage);
#endif
    if (victim <= 0 || victim != GetRenownBossEntity())
    {
        return;
    }
    if (damage > 0 && IsRenownRobotMerc(attacker))
    {
        // Not added to Stat_BossDamage: that is Tank damage on the live board.
        g_BossDamage[attacker] = SaturatingAdd(g_BossDamage[attacker], damage);
    }
    g_BossLastHealth = GetEntProp(victim, Prop_Data, "m_iHealth");
    if (g_BossLastHealth <= 0)
    {
        DefeatRenownBoss();
    }
}

// The next merc in this slot did not hit the boss (#467).
void ResetRenownBossClient(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_BossDamage[client] = 0;
    }
}

bool AnyRenownBossDamage()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_BossDamage[client] > 0)
        {
            return true;
        }
    }
    return false;
}

public void Event_RenownBossKilled(Event event, const char[] name, bool dontBroadcast)
{
    int type = -1;
    if (StrEqual(name, "pumpkin_lord_killed"))
    {
        type = RENOWN_BOSS_HORSEMANN;
    }
    else if (StrEqual(name, "eyeball_boss_killed"))
    {
        type = RENOWN_BOSS_MONOCULUS;
    }
    else if (StrEqual(name, "merasmus_killed"))
    {
        type = RENOWN_BOSS_MERASMUS;
    }
#if defined RENOWN_ROBOT_TEST
    LogMessage("Renown boss test: event %s type %d current %d", name, type, g_BossType);
#endif
    if (type == g_BossType && GetRenownBossEntity() != -1)
    {
        DefeatRenownBoss();
    }
}

public void Event_RenownBossEscaped(Event event, const char[] name, bool dontBroadcast)
{
    int type = StrEqual(name, "eyeball_boss_escaped") ? RENOWN_BOSS_MONOCULUS : RENOWN_BOSS_MERASMUS;
    if (type == g_BossType && GetRenownBossEntity() != -1)
    {
        EscapeRenownBoss(false);
    }
}
