#if defined _RENOWN_SPELLS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELLS_INCLUDED

// Spells, Expeditions only (expedition_extras.inc). A merc buys a spell once
// with Spell Shards in !spells (spellshop.inc), equips one, and casts it with
// TF2's own spell book key. The book holds one charge of the equipped spell
// and refills it RENOWN_SPELL_RECHARGE seconds after it is cast. Nothing is
// random: no spell books lie around the map, and any TF2 places itself (a
// Halloween map's own pickups) is removed as it spawns.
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

// When each merc's spent charge comes back (0.0: nothing pending).
float g_RenownSpellRechargeAt[MAXPLAYERS + 1];

void RenownSpellsMapStart()
{
    ResetRenownSpellCharges();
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
        g_RenownSpellRechargeAt[client] = 0.0;
    }
}

// Spells went off for this mode (expedition_extras.inc); TF2 takes the spell
// books away with tf_spells_enabled.
void StopRenownSpells()
{
    ResetRenownSpellCharges();
}

// From OnEntityCreated: spell book pickups never stay on the map.
void HandleRenownSpellPickupCreated(int entity, const char[] classname)
{
    if (StrEqual(classname, "tf_spell_pickup", false))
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
            return book;
        }
    }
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
    return true;
}

// Fills the book with the equipped spell now (spawn, equip, purchase), or
// empties it when the merc owns nothing equipped.
void RefreshRenownSpellBook(int client)
{
    if (!AreRenownExtrasAllowed() || !IsRenownPlayer(client) || !IsPlayerAlive(client))
    {
        return;
    }
    g_RenownSpellRechargeAt[client] = 0.0;
    int spell = GetEquippedRenownSpell(client);
    if (spell == -1)
    {
        LoadRenownSpellBook(client, -1, 0);
        return;
    }
    LoadRenownSpellBook(client, g_RenownSpellBookIndex[spell], 1);
}

void QueueRenownSpellBook(int client)
{
    if (AreRenownExtrasAllowed())
    {
        // TF2 hands out the spell book with the loadout, just after spawn.
        CreateTimer(0.5, Timer_RefreshRenownSpellBook, GetClientUserId(client), TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RefreshRenownSpellBook(Handle timer, any userId)
{
    int client = GetClientOfUserId(userId);
    if (client > 0)
    {
        RefreshRenownSpellBook(client);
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
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client))
        {
            continue;
        }
        int spell = GetEquippedRenownSpell(client);
        int book = spell == -1 ? -1 : FindRenownSpellBook(client);
        if (book == -1)
        {
            continue;
        }
        int wantIndex = g_RenownSpellBookIndex[spell];
        int charges = GetEntProp(book, Prop_Send, "m_iSpellCharges");
        int bookIndex = GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex");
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

bool EquipRenownSpell(int client, const char[] value)
{
    int spell = FindRenownSpell(value);
    if (!IsRenownPlayer(client) || !OwnsRenownSpell(client, spell))
    {
        return false;
    }
    SetClientCookie(client, g_CookieEquippedSpell, g_RenownSpellIds[spell]);
    RenownChat(client, "Equipped {value}%s{reset}, cast it with your spell book key", g_RenownSpellLabels[spell]);
    RefreshRenownSpellBook(client);
    return true;
}

public Action CommandEquipSpell(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    if (args < 1)
    {
        RenownConsole(client, "Usage: sm_renown_spell <fireball|bats|healing_aura|meteor_shower|teleport|invisibility|plague|skeleton_horde>. Or buy and equip in !spells");
        ShowRenownSpellsMenu(client, 0);
        return Plugin_Handled;
    }
    char value[32];
    GetCmdArg(1, value, sizeof(value));
    if (!EquipRenownSpell(client, value)) RenownReply(client, "{error}You don't own that spell{reset}, buy it with Spell Shards in {cmd}!spells{reset}");
    return Plugin_Handled;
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
