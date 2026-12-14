#if defined _RENOWN_SPELL_MODIFIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELL_MODIFIERS_INCLUDED

// The two Expedition spell modifiers (spells.inc holds the spell book). Both
// bring the randomness back for one run, and never touch what a merc owns or
// has equipped:
// - Spell Drops: Renown's own spell books turn up around the map (2 at once,
//   then one every RENOWN_SPELL_DROP_EVERY seconds, up to
//   RENOWN_SPELL_DROP_MAX). Walking over one puts a random spell in the book
//   for one cast; then the equipped spell is back on its own refill. A purple
//   (rare) book holds a rare spell.
// - Wild Magic: the book always holds a random spell in place of the equipped
//   one. Each cast rolls a different one RENOWN_WILD_MAGIC_REROLL seconds
//   later, so casts never run out but a squad cannot fill the map with
//   skeletons and meteors every second.

// The spells a Spell Drops book holds: TF2's rare spells in a purple book,
// the rest in a common one.
#define RENOWN_RARE_SPELLS 3
#define RENOWN_COMMON_SPELLS 5
int g_RenownRareSpells[RENOWN_RARE_SPELLS] = { 3, 6, 7 };          // Meteor Shower, Plague, Skeleton Horde
int g_RenownCommonSpells[RENOWN_COMMON_SPELLS] = { 0, 1, 2, 4, 5 }; // Fireball, Bats, Healing Aura, Teleport, Invisibility

#define RENOWN_SPELL_DROP_EVERY 75.0
#define RENOWN_SPELL_DROP_MAX 4
#define RENOWN_SPELL_DROP_FIRST 2
#define RENOWN_SPELL_DROP_RARE_PERCENT 15
#define RENOWN_WILD_MAGIC_REROLL 3.0

// Spell Drops books on the map: [entity reference, Renown spell].
ArrayList g_RenownSpellDrops;
// When the next Spell Drops book turns up (0.0: none yet this map).
float g_RenownSpellDropAt;
// True while Renown spawns its own book, so the pickup filter keeps it.
bool g_RenownSpawningSpellDrop;

bool IsRenownSpawningSpellDrop()
{
    return g_RenownSpawningSpellDrop;
}

// A new map, or spells went off: no Spell Drops books, and the first ones
// come as soon as the modifier is on again.
void ClearRenownSpellDrops()
{
    if (g_RenownSpellDrops == null)
    {
        g_RenownSpellDrops = new ArrayList(2);
    }
    RemoveRenownSpellDrops();
    g_RenownSpellDropAt = 0.0;
}

bool IsRenownSpellDropsOn()
{
    return g_Mode == Mode_Expedition && AreRenownExtrasAllowed() && RenownModifierActive(Modifier_SpellDrops);
}

bool IsRenownWildMagicOn()
{
    return g_Mode == Mode_Expedition && AreRenownExtrasAllowed() && RenownModifierActive(Modifier_WildMagic);
}

// A Wild Magic roll: any spell but the one just cast (previous, -1 for
// none). roll is any number from 0 up.
int PickRenownWildSpell(int previous, int roll)
{
    if (previous < 0 || previous >= RENOWN_MAX_SPELLS)
    {
        return roll % RENOWN_MAX_SPELLS;
    }
    int spell = roll % (RENOWN_MAX_SPELLS - 1);
    return spell >= previous ? spell + 1 : spell;
}

// The spell a Spell Drops book holds: a rare one in a purple book.
int PickRenownDropSpell(bool rare, int roll)
{
    return rare ? g_RenownRareSpells[roll % RENOWN_RARE_SPELLS] : g_RenownCommonSpells[roll % RENOWN_COMMON_SPELLS];
}

// How many Spell Drops books to spawn on this tick: the first ones as soon as
// the modifier is on, then one each time the next one is due.
int RenownSpellDropsDue(float dropAt, float now)
{
    if (dropAt <= 0.0)
    {
        return RENOWN_SPELL_DROP_FIRST;
    }
    return now >= dropAt ? 1 : 0;
}

void RollRenownWildMagic(int client)
{
    int spell = PickRenownWildSpell(g_RenownSpellHeld[client], GetRandomInt(0, 9999));
    if (!LoadRenownSpellBook(client, g_RenownSpellBookIndex[spell], 1))
    {
        return;
    }
    g_RenownSpellSource[client] = SpellSource_WildMagic;
    g_RenownSpellHeld[client] = spell;
    g_RenownSpellRechargeAt[client] = 0.0;
    PrintHintText(client, "Wild Magic: %s", g_RenownSpellLabels[spell]);
}

void TickRenownWildMagic(int client, int bookIndex, int charges, float now)
{
    if (g_RenownSpellSource[client] != SpellSource_WildMagic)
    {
        RollRenownWildMagic(client);
        return;
    }
    switch (NextRenownSpellChargeStep(bookIndex, bookIndex, charges, g_RenownSpellRechargeAt[client], now))
    {
        case SpellCharge_StartRefill:
        {
            g_RenownSpellRechargeAt[client] = now + RENOWN_WILD_MAGIC_REROLL;
        }
        case SpellCharge_Refill:
        {
            RollRenownWildMagic(client);
        }
    }
}

void TickRenownSpellDrops(float now)
{
    if (!IsRenownSpellDropsOn())
    {
        if (g_RenownSpellDropAt > 0.0)
        {
            RemoveRenownSpellDrops();
            g_RenownSpellDropAt = 0.0;
        }
        return;
    }
    int due = RenownSpellDropsDue(g_RenownSpellDropAt, now);
    if (due == 0)
    {
        return;
    }
    g_RenownSpellDropAt = now + RENOWN_SPELL_DROP_EVERY;
    for (int count = 0; count < due; count++)
    {
        float origin[3];
        if (FindRandomThreatSpawnOrigin(origin))
        {
            origin[2] += 50.0;
            SpawnRenownSpellDrop(origin, GetRandomInt(0, 99) < RENOWN_SPELL_DROP_RARE_PERCENT);
        }
    }
}

// Live Spell Drops books, after forgetting any the map took away.
int CountRenownSpellDrops()
{
    if (g_RenownSpellDrops == null)
    {
        return 0;
    }
    for (int record = g_RenownSpellDrops.Length - 1; record >= 0; record--)
    {
        if (EntRefToEntIndex(g_RenownSpellDrops.Get(record, 0)) == INVALID_ENT_REFERENCE)
        {
            g_RenownSpellDrops.Erase(record);
        }
    }
    return g_RenownSpellDrops.Length;
}

// A Spell Drops book at origin; the entity, or -1 when the map holds the
// most it may or TF2 would not make one.
int SpawnRenownSpellDrop(const float origin[3], bool rare)
{
    if (g_RenownSpellDrops == null || CountRenownSpellDrops() >= RENOWN_SPELL_DROP_MAX)
    {
        return -1;
    }
    g_RenownSpawningSpellDrop = true;
    int entity = CreateEntityByName("tf_spell_pickup");
    if (entity == -1)
    {
        g_RenownSpawningSpellDrop = false;
        return -1;
    }
    DispatchKeyValue(entity, "tier", rare ? "1" : "0");
    bool spawned = DispatchSpawn(entity);
    g_RenownSpawningSpellDrop = false;
    if (!spawned || !IsValidEntity(entity))
    {
        if (IsValidEntity(entity))
        {
            RemoveEntity(entity);
        }
        return -1;
    }
    TeleportEntity(entity, origin, NULL_VECTOR, NULL_VECTOR);
    int record = g_RenownSpellDrops.Push(EntIndexToEntRef(entity));
    g_RenownSpellDrops.Set(record, PickRenownDropSpell(rare, GetRandomInt(0, 9999)), 1);
    // Touch, not StartTouch: TF2's own pickup runs from Touch, and Renown
    // hands out the spell instead.
    SDKHook(entity, SDKHook_Touch, OnRenownSpellDropTouch);
    return entity;
}

int FindRenownSpellDrop(int entity)
{
    if (g_RenownSpellDrops == null)
    {
        return -1;
    }
    for (int record = 0; record < g_RenownSpellDrops.Length; record++)
    {
        if (EntRefToEntIndex(g_RenownSpellDrops.Get(record, 0)) == entity)
        {
            return record;
        }
    }
    return -1;
}

void RemoveRenownSpellDrops()
{
    if (g_RenownSpellDrops == null)
    {
        return;
    }
    for (int record = g_RenownSpellDrops.Length - 1; record >= 0; record--)
    {
        int entity = EntRefToEntIndex(g_RenownSpellDrops.Get(record, 0));
        if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
        {
            RemoveEntity(entity);
        }
    }
    g_RenownSpellDrops.Clear();
}

// A merc takes a Spell Drops book: its spell goes in the book for one cast.
// A merc whose book still holds a found spell, or who has no book, leaves it
// for a teammate, as do robots. TF2's own pickup never runs.
public Action OnRenownSpellDropTouch(int entity, int other)
{
    TakeRenownSpellDrop(entity, other);
    return Plugin_Handled;
}

bool TakeRenownSpellDrop(int entity, int client)
{
    if (client < 1 || client > MaxClients || !IsRenownPlayer(client) || !IsPlayerAlive(client) || IsRenownWildMagicOn())
    {
        return false;
    }
    int record = FindRenownSpellDrop(entity);
    int book = FindRenownSpellBook(client);
    if (record == -1 || book == -1)
    {
        return false;
    }
    int charges = GetEntProp(book, Prop_Send, "m_iSpellCharges");
    if (g_RenownSpellSource[client] == SpellSource_Drop && charges > 0)
    {
        return false;
    }
    int spell = g_RenownSpellDrops.Get(record, 1);
    g_RenownSpellDrops.Erase(record);
    // An equipped spell that was ready comes back as soon as this one is cast.
    if (g_RenownSpellSource[client] == SpellSource_Equipped && charges > 0 && g_RenownSpellRechargeAt[client] <= 0.0)
    {
        g_RenownSpellRechargeAt[client] = GetGameTime();
    }
    g_RenownSpellSource[client] = SpellSource_Drop;
    g_RenownSpellHeld[client] = spell;
    LoadRenownSpellBook(client, g_RenownSpellBookIndex[spell], 1);
    RenownChat(client, "Found {value}%s{reset}: one cast with your spell key", g_RenownSpellLabels[spell]);
    RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
    RemoveEntity(entity);
    return true;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_SpellModifiers()
{
    AssertEq("Spell Drops is a modifier the plugin knows", FindRenownModifier("spell_drops"), view_as<int>(Modifier_SpellDrops));
    AssertEq("Wild Magic is a modifier the plugin knows", FindRenownModifier("wild_magic"), view_as<int>(Modifier_WildMagic));
    // Wild Magic: every roll is a real spell, never the one just cast, and
    // every spell can come up.
    bool seen[RENOWN_MAX_SPELLS];
    bool neverRepeats = true;
    bool inRange = true;
    for (int previous = -1; previous < RENOWN_MAX_SPELLS; previous++)
    {
        for (int roll = 0; roll < 40; roll++)
        {
            int spell = PickRenownWildSpell(previous, roll);
            if (spell < 0 || spell >= RENOWN_MAX_SPELLS)
            {
                inRange = false;
                continue;
            }
            seen[spell] = true;
            if (spell == previous)
            {
                neverRepeats = false;
            }
        }
    }
    AssertTrue("a Wild Magic roll is always a spell", inRange);
    AssertTrue("a Wild Magic roll never repeats the spell just cast", neverRepeats);
    bool all = true;
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        all = all && seen[spell];
    }
    AssertTrue("Wild Magic can roll every spell", all);
    AssertEq("a spent Wild Magic book waits for its reroll", view_as<int>(NextRenownSpellChargeStep(7, 7, 0, 0.0, 10.0)), view_as<int>(SpellCharge_StartRefill));
    AssertEq("the reroll comes on time", view_as<int>(NextRenownSpellChargeStep(7, 7, 0, 10.0 + RENOWN_WILD_MAGIC_REROLL, 10.0 + RENOWN_WILD_MAGIC_REROLL)), view_as<int>(SpellCharge_Refill));
    // Spell Drops: a purple book holds a rare spell, a common one never does.
    bool rareOk = true;
    bool commonOk = true;
    for (int roll = 0; roll < 20; roll++)
    {
        int rare = g_RenownSpellBookIndex[PickRenownDropSpell(true, roll)];
        int common = g_RenownSpellBookIndex[PickRenownDropSpell(false, roll)];
        rareOk = rareOk && (rare == 7 || rare == 9 || rare == 11);
        commonOk = commonOk && common != 7 && common != 9 && common != 11;
    }
    AssertTrue("a purple book holds a rare spell", rareOk);
    AssertTrue("a common book holds a common spell", commonOk);
    AssertEq("the first books come at once", RenownSpellDropsDue(0.0, 5.0), RENOWN_SPELL_DROP_FIRST);
    AssertEq("then one waits its turn", RenownSpellDropsDue(80.0, 79.0), 0);
    AssertEq("and comes on time", RenownSpellDropsDue(80.0, 80.0), 1);
}
#endif
