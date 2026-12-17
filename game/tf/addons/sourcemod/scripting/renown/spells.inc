#if defined _RENOWN_SPELLS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELLS_INCLUDED

// Spells, Expeditions only (expedition_extras.inc). A merc buys a spell once
// with Australium bars in !spells (spellshop.inc), equips one, and casts it with
// TF2's own spell book key. The book holds one charge of the equipped spell
// and refills it RENOWN_SPELL_RECHARGE seconds after it is cast. Nothing is
// random: no spell books lie around the map, and any TF2 places itself (a
// Halloween map's own pickups) is removed as it spawns.
//
//
// Two Expedition modifiers, Spell Drops and Wild Magic, bring the
// randomness back for one run (spell_modifiers.inc).
//
// The spell token cookie is the "owned" mark (1 once bought); OwnsRenownSpell
// lists what else counts.

char g_RenownSpellIds[RENOWN_MAX_SPELLS][] =
{
    "fireball",
    "bats",
    "healing_aura",
    "meteor_shower",
    "teleport",
    "invisibility",
    "plague",
    "skeleton_horde",
};

char g_RenownSpellLabels[RENOWN_MAX_SPELLS][] =
{
    "Fireball",
    "Bats",
    "Healing Aura",
    "Meteor Shower",
    "Teleport",
    "Invisibility",
    "Plague",
    "Skeleton Horde",
};

// The TF2 spell book index each Renown spell casts. TF2 has no plague spell,
// so Plague casts the lightning orb, which hurts everything it drifts past.
int g_RenownSpellBookIndex[RENOWN_MAX_SPELLS] =
{
    0,  // Fireball
    1,  // Swarm of bats
    2,  // Overheal (healing aura)
    9,  // Meteor shower
    6,  // Shadow leap (teleport)
    5,  // Stealth (invisibility)
    7,  // Lightning orb (plague)
    11, // Skeleton horde
};

#define RENOWN_SPELL_RECHARGE 30.0

// Where the spell in a merc's book came from.
enum RenownSpellSource
{
    SpellSource_Equipped,
    SpellSource_Drop,
    SpellSource_WildMagic,
};

// When each merc's spent charge comes back (0.0: nothing pending). Under
// Wild Magic, when the next random spell is rolled.
float g_RenownSpellRechargeAt[MAXPLAYERS + 1];
RenownSpellSource g_RenownSpellSource[MAXPLAYERS + 1];
// The Renown spell a drop or Wild Magic put in the book (-1: none).
int g_RenownSpellHeld[MAXPLAYERS + 1] = { -1, ... };
// The book each merc was last found with, whether it held a charge at the
// last look, and until when a spawn is handing it out (spell_respawn.inc).
int g_RenownSpellBookRef[MAXPLAYERS + 1] = { INVALID_ENT_REFERENCE, ... };
bool g_RenownSpellSeenCharged[MAXPLAYERS + 1];
float g_RenownSpellSpawnHoldUntil[MAXPLAYERS + 1];
// How long after a spawn the book is left alone at most: TF2 hands it out
// with the loadout, and Timer_RefreshRenownSpellBook sets it 0.5 s in and
// ends the hold there.
#define RENOWN_SPELL_SPAWN_HOLD 0.6
// 1: a respawn keeps a cast spell's refill. 0: every spawn fills the book,
// as before (the off switch, should a TF2 update change how books respawn).
ConVar g_CvarSpellRespawnKeepsRefill;

void RenownSpellsMapStart()
{
    ResetRenownSpellCharges();
    ClearRenownSpellDrops();
    // tf_spells_enabled waits for the mode (ApplyRenownExtras, once the cfg
    // files have run). A spell is one charge with a refill, never endless,
    // and no merc drops a random spell book on death.
    SetRenownSpellConVar("tf_halloween_unlimited_spells", 0);
    SetRenownSpellConVar("tf_player_spell_drop_on_death_rate", 0);
    ConVar holiday = FindConVar("tf_forced_holiday");
    if (holiday != null && GetConVarInt(holiday) == 0)
    {
        SetConVarInt(holiday, 2);
    }
}

void SetRenownSpellConVar(const char[] name, int value)
{
    ConVar convar = FindConVar(name);
    if (convar != null && convar.IntValue != value)
    {
        convar.SetInt(value);
    }
}

void ResetRenownSpellCharges()
{
    for (int client = 0; client <= MaxClients; client++)
    {
        ResetRenownSpellClient(client);
    }
}

// Spells went off for this mode (expedition_extras.inc); TF2 takes the spell
// books away with tf_spells_enabled, and Renown's own books go too.
void StopRenownSpells()
{
    ResetRenownSpellCharges();
    ClearRenownSpellDrops();
}

// From OnEntityCreated: spell book pickups never stay on the map, except the
// ones Spell Drops spawns.
void HandleRenownSpellPickupCreated(int entity, const char[] classname)
{
    if (!IsRenownSpawningSpellDrop() && StrEqual(classname, "tf_spell_pickup", false))
    {
        SDKHook(entity, SDKHook_SpawnPost, OnRenownSpellPickupSpawned);
    }
}

public void OnRenownSpellPickupSpawned(int entity)
{
    if (IsValidEntity(entity))
    {
        RemoveEntity(entity);
    }
}

// Bought in !spells (or found in an old spell book), or bought earlier as the
// same spell's imprint (the first eight shop rows follow this spell order).
bool OwnsRenownSpell(int client, int spell)
{
    if (spell < 0 || spell >= RENOWN_MAX_SPELLS)
    {
        return false;
    }
    return GetCookieInt(client, g_CookieSpellTokens[spell]) > 0 || GetCookieInt(client, g_CookieSpellShopOwned[spell]) > 0;
}

// The equipped spell, or -1 when none is equipped or it is not owned.
int GetEquippedRenownSpell(int client)
{
    char equipped[32];
    GetClientCookie(client, g_CookieEquippedSpell, equipped, sizeof(equipped));
    int spell = FindRenownSpell(equipped);
    return OwnsRenownSpell(client, spell) ? spell : -1;
}

int FindRenownSpellBook(int client)
{
    int book = -1;
    while ((book = FindEntityByClassname(book, "tf_weapon_spellbook")) != -1)
    {
        if (GetEntPropEnt(book, Prop_Send, "m_hOwnerEntity") == client && !GetEntProp(book, Prop_Send, "m_bDisguiseWeapon"))
        {
            g_RenownSpellBookRef[client] = EntIndexToEntRef(book);
            return book;
        }
    }
    g_RenownSpellBookRef[client] = INVALID_ENT_REFERENCE;
    return -1;
}

// Puts one charge of a TF2 spell book index in the merc's book.
bool LoadRenownSpellBook(int client, int bookIndex, int charges)
{
    int book = FindRenownSpellBook(client);
    if (book == -1)
    {
        return false;
    }
    SetEntProp(book, Prop_Send, "m_iSelectedSpellIndex", bookIndex);
    SetEntProp(book, Prop_Send, "m_iSpellCharges", charges);
    g_RenownSpellSeenCharged[client] = charges > 0;
    return true;
}

// Fills the book with the equipped spell now (spawn, a merc's first spell,
// Wild Magic ending), or empties it when the merc owns nothing equipped.
// A refill a cast started stays due (DoesRenownSpawnFillSpell).
// Equipping and buying go through ApplyRenownSpellEquip (spell_equip.inc),
// which never hands out a charge. Under Wild Magic the book keeps an unspent
// random spell, a spent one waits for its reroll (TickRenownWildMagic), and
// any other book rolls one.
void RefreshRenownSpellBook(int client)
{
    if (!AreRenownExtrasAllowed() || !IsRenownPlayer(client) || !IsPlayerAlive(client))
    {
        return;
    }
    if (IsRenownWildMagicOn())
    {
        int book = FindRenownSpellBook(client);
        int held = g_RenownSpellHeld[client];
        if (book != -1 && g_RenownSpellSource[client] == SpellSource_WildMagic && held != -1
            && (GetEntProp(book, Prop_Send, "m_iSpellCharges") <= 0
                || GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex") == g_RenownSpellBookIndex[held]))
        {
            return;
        }
        RollRenownWildMagic(client);
        return;
    }
    bool fill = DoesRenownSpawnFillSpell(g_CvarSpellRespawnKeepsRefill.BoolValue, g_RenownSpellSource[client], g_RenownSpellRechargeAt[client], GetGameTime());
    g_RenownSpellSource[client] = SpellSource_Equipped;
    g_RenownSpellHeld[client] = -1;
    int spell = GetEquippedRenownSpell(client);
    if (spell == -1 || fill)
    {
        g_RenownSpellRechargeAt[client] = 0.0;
    }
    LoadRenownSpellBook(client, spell == -1 ? -1 : g_RenownSpellBookIndex[spell], spell != -1 && fill ? 1 : 0);
}

void QueueRenownSpellBook(int client)
{
    if (AreRenownExtrasAllowed())
    {
        // TF2 hands out the spell book with the loadout, just after spawn.
        g_RenownSpellSpawnHoldUntil[client] = GetGameTime() + RENOWN_SPELL_SPAWN_HOLD;
        CreateTimer(0.5, Timer_RefreshRenownSpellBook, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RefreshRenownSpellBook(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0)
    {
        RefreshRenownSpellBook(client);
        // The book is set: every look from here on counts.
        g_RenownSpellSpawnHoldUntil[client] = 0.0;
    }
    return Plugin_Stop;
}

void RefreshAllRenownSpellBooks()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        RefreshRenownSpellBook(client);
    }
}

// What the charge timer does with one book: the spell the book should hold,
// how many charges it has, and when its refill is due.
enum RenownSpellChargeStep
{
    SpellCharge_Wait,
    SpellCharge_StartRefill,
    SpellCharge_Refill,
    SpellCharge_FixSpell,
};

RenownSpellChargeStep NextRenownSpellChargeStep(int wantIndex, int bookIndex, int charges, float rechargeAt, float now)
{
    if (charges > 0)
    {
        return bookIndex == wantIndex ? SpellCharge_Wait : SpellCharge_FixSpell;
    }
    if (rechargeAt <= 0.0)
    {
        return SpellCharge_StartRefill;
    }
    return now >= rechargeAt ? SpellCharge_Refill : SpellCharge_Wait;
}

public Action Timer_RenownSpellCharges(Handle timer)
{
    if (!AreRenownExtrasAllowed())
    {
        return Plugin_Continue;
    }
    float now = GetGameTime();
    TickRenownSpellDrops(now);
    bool wild = IsRenownWildMagicOn();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || IsRenownSpellSpawnHeld(client, now))
        {
            continue;
        }
        int book = FindRenownSpellBook(client);
        if (book == -1)
        {
            continue;
        }
        int charges = GetEntProp(book, Prop_Send, "m_iSpellCharges");
        int bookIndex = GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex");
        if (wild)
        {
            TickRenownWildMagic(client, bookIndex, charges, now);
            continue;
        }
        if (g_RenownSpellSource[client] == SpellSource_WildMagic)
        {
            // Wild Magic is over: the equipped spell is back at once.
            RefreshRenownSpellBook(client);
            continue;
        }
        if (g_RenownSpellSource[client] == SpellSource_Drop)
        {
            if (charges > 0)
            {
                continue;
            }
            // The found spell is cast: the equipped one is back on its own
            // refill (at once if it was ready when the book was found).
            g_RenownSpellSource[client] = SpellSource_Equipped;
            g_RenownSpellHeld[client] = -1;
        }
        int spell = GetEquippedRenownSpell(client);
        if (spell == -1)
        {
            continue;
        }
        int wantIndex = g_RenownSpellBookIndex[spell];
        switch (NextRenownSpellChargeStep(wantIndex, bookIndex, charges, g_RenownSpellRechargeAt[client], now))
        {
            case SpellCharge_StartRefill:
            {
                g_RenownSpellRechargeAt[client] = now + RENOWN_SPELL_RECHARGE;
            }
            case SpellCharge_Refill:
            {
                LoadRenownSpellBook(client, wantIndex, 1);
                g_RenownSpellRechargeAt[client] = 0.0;
                PrintHintText(client, "%s is ready", g_RenownSpellLabels[spell]);
            }
            case SpellCharge_FixSpell:
            {
                LoadRenownSpellBook(client, wantIndex, 1);
            }
        }
    }
    return Plugin_Continue;
}

int FindRenownSpell(const char[] value)
{
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        if (StrEqual(value, g_RenownSpellIds[spell], false) || StrEqual(value, g_RenownSpellLabels[spell], false))
        {
            return spell;
        }
    }
    return -1;
}

#if defined _ripext_included_
// The spell parts of the sync inventory (sync_payload.inc): the spell tokens
// held, and the equipped spell (null unless it is a spell id exactly).
void AddRenownSpellInventory(int client, JSONObject inventory)
{
    JSONObject spellTokens = new JSONObject();
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        SetRenownJsonHeld(spellTokens, g_RenownSpellIds[spell], GetCookieInt(client, g_CookieSpellTokens[spell]));
    }
    inventory.Set("spellTokens", spellTokens);
    delete spellTokens;
    char equippedSpell[32];
    GetClientCookie(client, g_CookieEquippedSpell, equippedSpell, sizeof(equippedSpell));
    bool knownSpell = false;
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        if (StrEqual(equippedSpell, g_RenownSpellIds[spell]))
        {
            knownSpell = true;
            break;
        }
    }
    if (knownSpell)
    {
        inventory.SetString("equippedSpell", equippedSpell);
    }
    else
    {
        inventory.SetNull("equippedSpell");
    }
}
#endif

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_SpellBook()
{
    AssertEq("Fireball casts TF2's fireball", g_RenownSpellBookIndex[FindRenownSpell("fireball")], 0);
    AssertEq("Meteor Shower casts TF2's meteor shower", g_RenownSpellBookIndex[FindRenownSpell("meteor_shower")], 9);
    AssertEq("Skeleton Horde casts TF2's skeleton horde", g_RenownSpellBookIndex[FindRenownSpell("skeleton_horde")], 11);
    AssertEq("labels find their spell too", FindRenownSpell("Healing Aura"), 2);
    AssertEq("a loaded book waits", view_as<int>(NextRenownSpellChargeStep(0, 0, 1, 0.0, 10.0)), view_as<int>(SpellCharge_Wait));
    AssertEq("a book holding another spell is fixed", view_as<int>(NextRenownSpellChargeStep(0, 3, 1, 0.0, 10.0)), view_as<int>(SpellCharge_FixSpell));
    AssertEq("a spent book starts its refill", view_as<int>(NextRenownSpellChargeStep(0, 0, 0, 0.0, 10.0)), view_as<int>(SpellCharge_StartRefill));
    AssertEq("a spent book waits out the refill", view_as<int>(NextRenownSpellChargeStep(0, 0, 0, 40.0, 10.0)), view_as<int>(SpellCharge_Wait));
    AssertEq("the refill comes back on time", view_as<int>(NextRenownSpellChargeStep(0, 0, 0, 40.0, 40.0)), view_as<int>(SpellCharge_Refill));
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        char shopId[40];
        FormatEx(shopId, sizeof(shopId), "spell-%s", g_RenownSpellIds[spell]);
        ReplaceString(shopId, sizeof(shopId), "_", "-");
        AssertEq("each spell's price is its shop row", FindRenownShopItem(shopId), spell);
    }
}

#endif

// Equipping a spell (sm_renown_spell, !spells) and what it does to the book.
#include "renown/spell_equip.inc"
#include "renown/spell_respawn.inc"
// Spell Drops and Wild Magic, the Expedition spell modifiers.
#include "renown/spell_modifiers.inc"
