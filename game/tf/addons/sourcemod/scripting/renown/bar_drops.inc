#if defined _RENOWN_BAR_DROPS_INCLUDED
    #endinput
#endif
#define _RENOWN_BAR_DROPS_INCLUDED

// Gold bars and random loot on the floor in a match (renowntf/renown#270),
// after titan.tf's supply drops, but Renown pays Australium bars only:
//   - a robot kill drops a gold bar now and then, a giant more often;
//   - every few minutes of a wave one may lie somewhere on the map;
//   - rarely a robot leaves loot: a better token, a spell book where spells
//     work (Expeditions), or a bundle of bars.
//
// The first merc to touch it gets it, like a token (drops.inc). The pickup
// goes through the grant queue (bars_queue.inc) under its own id, so the API
// pays it once, whatever is sent again. The API also holds the caps of a
// pickup, a match and a day (game-data BAR_DROP_CAPS); the counts here only
// leave a bar to the rest of the squad once a merc has all they can get.
//
// Nothing drops for an AFK merc, between waves, or while progress is paused,
// and no bars while the API has not said that it pays them (an older one
// refuses the grant for good).

// game-data BAR_DROP_CAPS (tests/bar-drops-plugin.test.ts).
#define RENOWN_BAR_DROP_PICKUP_CAP 3
#define RENOWN_BAR_DROP_MATCH_CAP 4

// TF2's own gold ingot, as on titan.tf; larger, or nobody sees it.
#define MDL_RENOWN_GOLD_BAR "models/props_mining/ingot001.mdl"
#define RENOWN_GOLD_BAR_SCALE 1.4
#define RENOWN_BAR_BUNDLE_SCALE 2.0
#define RENOWN_BAR_GLOW "australium_bar_glow"

// Bars on the floor at once, and the entities kept free for the game.
#define RENOWN_BAR_DROP_LIVE_MAX 6
#define RENOWN_BAR_DROP_ENTITY_RESERVE 400
// Seconds until nobody wants it: under a robot, and somewhere on the map.
#define RENOWN_BAR_DROP_LIFE 60.0
#define RENOWN_BAR_DROP_WORLD_LIFE 120.0
#define RENOWN_BAR_DROP_TICK 10.0
// The most a merc hears that a bar is not for them, in seconds.
#define RENOWN_BAR_DROP_TELL_EVERY 120

// What loot is, in percent; the rest is a bundle of bars.
#define RENOWN_LOOT_TOKEN_SHARE 70
#define RENOWN_LOOT_SPELL_SHARE 20

enum RenownLoot
{
    Loot_Token,
    Loot_Spell,
    Loot_Bundle
};

ConVar g_CvarBarDrops;
ConVar g_CvarBarDropRobot;
ConVar g_CvarBarDropGiant;
ConVar g_CvarBarDropWorldEvery;
ConVar g_CvarBarDropWorldChance;
ConVar g_CvarBarDropLoot;
ConVar g_CvarBarDropGold;
ConVar g_CvarBarDropBundle;
ConVar g_CvarBarDropMatchCap;

// The API said that it pays them (player_config.inc).
bool g_RenownBarDropsPaid;
// The match the counts are of, and the bars each merc found in it.
char g_RenownBarDropMatch[16];
StringMap g_RenownBarDropTaken;
// The UTC day in which the API said a merc has the day's most.
StringMap g_RenownBarDropFullDay;
int g_RenownBarDropToldAt[MAXPLAYERS + 1];
int g_RenownBarDropSerial;
float g_RenownBarDropWorldClock;
Handle g_RenownBarDropTimer;

void CreateRenownBarDropConVars()
{
    g_CvarBarDrops = CreateConVar("renown_bar_drops", "1", "Gold bars and random loot on the floor in a match", _, true, 0.0, true, 1.0);
    g_CvarBarDropRobot = CreateConVar("renown_bar_drops_robot", "0.4", "Percent of robot kills that drop a gold bar", _, true, 0.0, true, 100.0);
    g_CvarBarDropGiant = CreateConVar("renown_bar_drops_giant", "3.0", "Percent of giant robot kills that drop a gold bar", _, true, 0.0, true, 100.0);
    g_CvarBarDropWorldEvery = CreateConVar("renown_bar_drops_world_seconds", "600", "Seconds of a running wave between two rolls for a gold bar somewhere on the map. 0 turns it off", _, true, 0.0);
    g_CvarBarDropWorldChance = CreateConVar("renown_bar_drops_world_chance", "50", "Percent of those rolls that place a gold bar", _, true, 0.0, true, 100.0);
    g_CvarBarDropLoot = CreateConVar("renown_bar_drops_loot", "0.25", "Percent of robot kills that leave loot: a token, a spell book or a bundle of bars", _, true, 0.0, true, 100.0);
    g_CvarBarDropGold = CreateConVar("renown_bar_drops_gold", "1", "Australium bars in a gold bar. The API pays 3 at most", _, true, 1.0, true, float(RENOWN_BAR_DROP_PICKUP_CAP));
    g_CvarBarDropBundle = CreateConVar("renown_bar_drops_bundle", "3", "Australium bars in a bundle. The API pays 3 at most", _, true, 1.0, true, float(RENOWN_BAR_DROP_PICKUP_CAP));
    g_CvarBarDropMatchCap = CreateConVar("renown_bar_drops_match_cap", "4", "Bars one merc can find in a match. The API pays 4 at most", _, true, 0.0, true, float(RENOWN_BAR_DROP_MATCH_CAP));
    g_RenownBarDropTaken = new StringMap();
    g_RenownBarDropFullDay = new StringMap();
}

void PrecacheRenownBarDrops()
{
    PrecacheModel(MDL_RENOWN_GOLD_BAR, true);
}

void StartRenownBarDropTimer()
{
    if (g_RenownBarDropTimer == null)
    {
        g_RenownBarDropTimer = CreateTimer(RENOWN_BAR_DROP_TICK, Timer_RenownBarDrops, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
    }
}

void StopRenownBarDropTimer()
{
    if (g_RenownBarDropTimer != null)
    {
        KillTimer(g_RenownBarDropTimer);
        g_RenownBarDropTimer = null;
    }
}

// A map change closed the timer already.
void ForgetRenownBarDropTimer()
{
    g_RenownBarDropTimer = null;
    g_RenownBarDropWorldClock = 0.0;
}

// ---- What drops ----------------------------------------------------------

// A merc in the fight: on the mercs' team, not AFK, progress not paused.
bool IsRenownBarDropMerc(int client)
{
    return IsRenownRobotMerc(client) && g_WaveAfk[client].idle < RENOWN_AFK_AFTER_SECONDS && !IsRenownProgressPaused(client);
}

bool IsRenownDropRollOpen()
{
    return g_CvarBarDrops.BoolValue && IsRenownWaveCounting();
}

// Bars drop only for a match with a name, on an API that pays them.
bool CanRenownDropBars()
{
    char match[sizeof(g_RenownBarDropMatch)];
    return g_RenownBarDropsPaid && GetRenownBarDropMatch(g_RenownMatchRunId, match, sizeof(match));
}

// chance in percent, roll from 0 to 100.
bool DoesRenownDropHit(float chance, float roll)
{
    return chance > 0.0 && roll <= chance;
}

// What the loot is by a roll of 0 to 99. What cannot drop now is a token.
RenownLoot PickRenownLoot(int roll, bool spells, bool bars)
{
    if (roll < RENOWN_LOOT_TOKEN_SHARE)
    {
        return Loot_Token;
    }
    if (roll < RENOWN_LOOT_TOKEN_SHARE + RENOWN_LOOT_SPELL_SHARE)
    {
        return spells ? Loot_Spell : Loot_Token;
    }
    return bars ? Loot_Bundle : Loot_Token;
}

// A robot died (events_players.inc).
void RollRenownBarDrops(int victim, int attacker)
{
    if (!IsRenownBarDropMerc(attacker) || !IsRenownDropRollOpen())
    {
        return;
    }
    bool bars = CanRenownDropBars();
    float chance = IsRenownGiantRobot(victim) ? g_CvarBarDropGiant.FloatValue : g_CvarBarDropRobot.FloatValue;
    bool gold = bars && DoesRenownDropHit(chance, GetRandomFloat(0.0, 100.0));
    bool loot = DoesRenownDropHit(g_CvarBarDropLoot.FloatValue, GetRandomFloat(0.0, 100.0));
    if (!gold && !loot)
    {
        return;
    }
    float fell[3], origin[3];
    GetClientAbsOrigin(victim, fell);
    FindRenownItemSpot(fell, origin);
    if (gold)
    {
        CreateRenownFoundBars(origin, Drop_GoldBar, g_CvarBarDropGold.IntValue, RENOWN_BAR_DROP_LIFE);
    }
    if (loot)
    {
        SpawnRenownLoot(origin, bars);
    }
}

void SpawnRenownLoot(const float origin[3], bool bars)
{
    // Spell books only where the spells work, and never over Wild Magic's.
    bool spells = AreRenownExtrasAllowed() && !IsRenownWildMagicOn();
    switch (PickRenownLoot(GetRandomInt(0, 99), spells, bars))
    {
        case Loot_Bundle:
        {
            CreateRenownFoundBars(origin, Drop_BarBundle, g_CvarBarDropBundle.IntValue, RENOWN_BAR_DROP_LIFE);
        }
        case Loot_Spell:
        {
            if (!HasRenownDropRoom())
            {
                return;
            }
            float above[3];
            above = origin;
            above[2] += 50.0;
            int book = SpawnRenownSpellDrop(above, GetRandomInt(0, 99) < RENOWN_SPELL_DROP_RARE_PERCENT);
            if (book != -1)
            {
                KillRenownDropAfter(book, RENOWN_BAR_DROP_LIFE);
            }
        }
        default:
        {
            if (!HasRenownDropRoom())
            {
                return;
            }
            // Better than a stock robot's: Mercenary, Commando or Elite.
            int grade = GetRandomInt(0, 99);
            RenownTokenTier tier = grade < 60 ? TokenTier_Mercenary : (grade < 90 ? TokenTier_Commando : TokenTier_Elite);
            if (GetRandomInt(0, 1) == 0)
            {
                CreateRenownBonusPack(origin, Drop_ClassToken, tier, GetRandomInt(0, 8));
            }
            else
            {
                CreateRenownBonusPack(origin, Drop_WeaponToken, tier, GetRandomInt(0, 2));
            }
        }
    }
}

// Counts the seconds of a wave with a merc in the fight, and rolls for a gold
// bar somewhere on the map each time enough went by.
public Action Timer_RenownBarDrops(Handle timer)
{
    float every = g_CvarBarDropWorldEvery.FloatValue;
    if (every <= 0.0 || !IsRenownDropRollOpen() || !HasRenownBarDropMerc())
    {
        return Plugin_Continue;
    }
    g_RenownBarDropWorldClock += RENOWN_BAR_DROP_TICK;
    if (g_RenownBarDropWorldClock < every)
    {
        return Plugin_Continue;
    }
    g_RenownBarDropWorldClock = 0.0;
    float origin[3];
    if (CanRenownDropBars() && DoesRenownDropHit(g_CvarBarDropWorldChance.FloatValue, GetRandomFloat(0.0, 100.0))
        && FindRandomRenownNavSpawnOrigin(origin)
        && CreateRenownFoundBars(origin, Drop_GoldBar, g_CvarBarDropGold.IntValue, RENOWN_BAR_DROP_WORLD_LIFE) != -1)
    {
        RenownChatAll("A {item}gold bar{reset} lies somewhere on the map");
    }
    return Plugin_Continue;
}

bool HasRenownBarDropMerc()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownBarDropMerc(client))
        {
            return true;
        }
    }
    return false;
}

// ---- On the floor ----------------------------------------------------------

bool IsRenownFoundBars(RenownDropKind kind)
{
    return kind == Drop_GoldBar || kind == Drop_BarBundle;
}

int CountRenownFoundBars()
{
    int count = 0;
    for (int record = 0; g_Drops != null && record < g_Drops.Length; record++)
    {
        if (IsRenownFoundBars(view_as<RenownDropKind>(g_Drops.Get(record, 1))))
        {
            count++;
        }
    }
    return count;
}

// TF2 ends the server when it runs out of entities, so drops stop well before.
bool HasRenownDropRoom()
{
    int most = GetMaxEntities();
    int used = 0;
    for (int entity = 0; entity < most; entity++)
    {
        if (IsValidEdict(entity))
        {
            used++;
        }
    }
    return most - used > RENOWN_BAR_DROP_ENTITY_RESERVE;
}

// The entity, or -1 when there is no room for one more.
int CreateRenownFoundBars(const float origin[3], RenownDropKind kind, int bars, float life)
{
    if (bars <= 0 || CountRenownFoundBars() >= RENOWN_BAR_DROP_LIVE_MAX || !HasRenownDropRoom())
    {
        return -1;
    }
    float size = kind == Drop_BarBundle ? RENOWN_BAR_BUNDLE_SCALE : RENOWN_GOLD_BAR_SCALE;
    char modelScale[16];
    FloatToString(size, modelScale, sizeof(modelScale));
    int entity = CreateRenownPickup(RENOWN_DROP_CLASS, "renown_bar_drop", MDL_RENOWN_GOLD_BAR, modelScale);
    if (entity == -1)
    {
        LogError("Renown could not create a gold bar pickup entity");
        return -1;
    }
    LaunchRenownDrop(entity, origin, MDL_RENOWN_GOLD_BAR, size, kind, TokenTier_Freelance, bars, life);
    SetEntityRenderColor(entity, 255, 205, 70, 255);
    AttachRenownBarGlow(entity);
    return entity;
}

// Goes with the bar: TF2 removes what is parented to an entity along with it.
void AttachRenownBarGlow(int entity)
{
    int glow = CreateEntityByName("info_particle_system");
    if (glow == -1)
    {
        return;
    }
    DispatchKeyValue(glow, "effect_name", RENOWN_BAR_GLOW);
    if (!DispatchSpawn(glow) || !IsValidEntity(glow))
    {
        if (IsValidEntity(glow)) AcceptEntityInput(glow, "Kill");
        return;
    }
    float origin[3];
    GetEntPropVector(entity, Prop_Send, "m_vecOrigin", origin);
    TeleportEntity(glow, origin, NULL_VECTOR, NULL_VECTOR);
    SetVariantString("!activator");
    AcceptEntityInput(glow, "SetParent", entity, glow);
    ActivateEntity(glow);
    AcceptEntityInput(glow, "start");
}

void KillRenownDropAfter(int entity, float life)
{
    char output[64];
    FormatEx(output, sizeof(output), "OnUser1 !self:Kill::%.1f:1", life);
    SetVariantString(output);
    AcceptEntityInput(entity, "AddOutput");
    AcceptEntityInput(entity, "FireUser1");
}

// Who may pick them up, and what the API pays for them.
#include "renown/bar_drops_pickup.inc"
