#if defined _RENOWN_SPELLS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELLS_INCLUDED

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

void RenownSpellsMapStart()
{
    if (g_SpellDrops != null)
    {
        g_SpellDrops.Clear();
    }
    ConVar spellsEnabled = FindConVar("tf_spells_enabled");
    if (spellsEnabled != null)
    {
        SetConVarInt(spellsEnabled, 1);
    }
    ConVar unlimitedSpells = FindConVar("tf_halloween_unlimited_spells");
    if (unlimitedSpells != null)
    {
        SetConVarInt(unlimitedSpells, 1);
    }
    ConVar holiday = FindConVar("tf_forced_holiday");
    if (holiday != null && GetConVarInt(holiday) == 0)
    {
        SetConVarInt(holiday, 2);
    }
    for (int count = 0; count < 2; count++)
    {
        SpawnRenownSpellPickup();
    }
}

void StopRenownSpells()
{
    if (g_SpellDrops == null)
    {
        return;
    }
    for (int record = g_SpellDrops.Length - 1; record >= 0; record--)
    {
        int entity = EntRefToEntIndex(g_SpellDrops.Get(record, 0));
        if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
        {
            AcceptEntityInput(entity, "Kill");
        }
    }
    g_SpellDrops.Clear();
}

public Action Timer_RenownSpellPickup(Handle timer)
{
    if (g_Mode == Mode_Expedition || g_Mode == Mode_Rift || g_Mode == Mode_Aot)
    {
        SpawnRenownSpellPickup();
    }
    return Plugin_Continue;
}

void SpawnRenownSpellPickup()
{
    if (g_SpellDrops == null || g_SpellDrops.Length >= 4)
    {
        return;
    }
    float origin[3];
    if (!FindRandomThreatSpawnOrigin(origin))
    {
        return;
    }
    int entity = CreateEntityByName("tf_spell_pickup");
    if (entity == -1)
    {
        return;
    }
    DispatchKeyValue(entity, "tier", GetRandomInt(0, 100) < 15 ? "1" : "0");
    if (!DispatchSpawn(entity) || !IsValidEntity(entity))
    {
        if (IsValidEntity(entity))
        {
            AcceptEntityInput(entity, "Kill");
        }
        return;
    }
    origin[2] += 50.0;
    TeleportEntity(entity, origin, NULL_VECTOR, NULL_VECTOR);
    int spell = GetRandomInt(0, RENOWN_MAX_SPELLS - 1);
    int record = g_SpellDrops.Push(EntIndexToEntRef(entity));
    g_SpellDrops.Set(record, spell, 1);
    SDKHook(entity, SDKHook_StartTouch, OnRenownSpellPickupStartTouch);
}

public Action OnRenownSpellPickupStartTouch(int entity, int other)
{
    if (!IsRenownPlayer(other))
    {
        return Plugin_Continue;
    }
    int record = FindSpellDropRecord(entity);
    if (record == -1)
    {
        return Plugin_Continue;
    }
    int spell = g_SpellDrops.Get(record, 1);
    g_SpellDrops.Erase(record);
    AddCookieInt(other, g_CookieSpellTokens[spell], 1);
    RenownChat(other, "Picked up a {value}%s{reset} spell token. Equip it in !renown > Spells.", g_RenownSpellLabels[spell]);
    RenownPlayClientSound(other, RENOWN_SOUND_TOKEN_PICKUP);
    if (IsValidEntity(entity))
    {
        AcceptEntityInput(entity, "Kill");
    }
    return Plugin_Handled;
}

int FindSpellDropRecord(int entity)
{
    if (g_SpellDrops == null)
    {
        return -1;
    }
    for (int record = 0; record < g_SpellDrops.Length; record++)
    {
        if (EntRefToEntIndex(g_SpellDrops.Get(record, 0)) == entity)
        {
            return record;
        }
    }
    return -1;
}

void RemoveSpellDropRecord(int entity)
{
    int record = FindSpellDropRecord(entity);
    if (record != -1)
    {
        g_SpellDrops.Erase(record);
    }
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
    if (!IsRenownPlayer(client) || spell < 0)
    {
        return false;
    }
    if (GetCookieInt(client, g_CookieSpellTokens[spell]) < 1)
    {
        return false;
    }
    SetClientCookie(client, g_CookieEquippedSpell, g_RenownSpellIds[spell]);
    RenownChat(client, "Equipped {value}%s{reset}. One spell type is active at a time.", g_RenownSpellLabels[spell]);
    return true;
}

void PrintRenownSpellSlot(int client)
{
    char equipped[32];
    GetClientCookie(client, g_CookieEquippedSpell, equipped, sizeof(equipped));
    int spell = FindRenownSpell(equipped);
    if (spell == -1)
    {
        RenownChat(client, "No spell equipped. Spell tokens turn up on every map.");
        return;
    }
    RenownChat(client, "Spell equipped: {value}%s{reset}, %d token(s).", g_RenownSpellLabels[spell], GetCookieInt(client, g_CookieSpellTokens[spell]));
}

public Action CommandEquipSpell(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    if (args < 1)
    {
        PrintRenownSpellSlot(client);
        RenownReply(client, "Usage: sm_renown_spell <fireball|bats|healing_aura|meteor_shower|teleport|invisibility|plague|skeleton_horde>. Or pick one in !renown > Spells.");
        return Plugin_Handled;
    }
    char value[32];
    GetCmdArg(1, value, sizeof(value));
    if (!EquipRenownSpell(client, value)) RenownReply(client, "{error}You do not own that spell, or there is no spell by that name.");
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
