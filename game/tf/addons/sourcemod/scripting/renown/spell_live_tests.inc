#if defined _RENOWN_SPELL_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELL_LIVE_TESTS_INCLUDED

// Spells and friendly fire in a running game (RENOWN_TESTS builds only).
// Included from renown.sp's test block.
//
// sm_renown_test_spells spawns two stand-in mercs (A and B) as Soldiers on the
// mercs' team and a stand-in robot, then hits them through the real damage
// path: a spell fireball from A does nothing to B, A's own pumpkin bomb does
// nothing to A, a fireball with no attacker does nothing to A's team, and
// A's fireball and pumpkin bomb still hurt the robot, as a robot's fireball
// still hurts B (so the harness really hurts). Then a TFBot casts every spell
// for real (spell_cast_live_tests.inc). It prints "spells live:
// PASS|FAIL <check>" lines and "spells live: DONE failed=<n>"
// (tools/plugin-test.ts --live spells).

#if defined RENOWN_TESTS

#define RENOWN_SPELL_LIVE_MERC_A "Renown Test Merc Spells A"
#define RENOWN_SPELL_LIVE_MERC_B "Renown Test Merc Spells B"
#define RENOWN_SPELL_LIVE_ROBOT "Renown Test Spell Robot Live"
#define RENOWN_SPELL_LIVE_DAMAGE 30.0

int g_RenownSpellLiveA;
int g_RenownSpellLiveB;
int g_RenownSpellLiveRobot;
int g_RenownSpellLiveFailed;
int g_RenownSpellLivePickup;
int g_RenownSpellLiveWasEnabled;

void InitRenownSpellLiveTests()
{
    RegServerCmd("sm_renown_test_spells", Command_RenownTestSpells, "Test build: check that spells never hurt their caster or teammates, and still hurt robots");
}

void NoteRenownSpellLive(const char[] check, bool passed)
{
    PrintToServer("%s spells live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownSpellLiveFailed++;
    }
}

int SpawnRenownSpellLiveMerc(const char[] name)
{
    int client = CreateFakeClient(name);
    if (client <= 0)
    {
        return 0;
    }
    ChangeClientTeam(client, RenownMercTeam());
    TF2_SetPlayerClass(client, TFClass_Soldier, false, true);
    TF2_RespawnPlayer(client);
    return GetClientUserId(client);
}

public Action Command_RenownTestSpells(int args)
{
    g_RenownSpellLiveFailed = 0;
    NoteRenownSpellLive("Pumpkin MIRV damage counts as a spell", IsRenownSpellDamageCustom(TF_CUSTOM_SPELL_MIRV));
    NoteRenownSpellLive("pumpkin bomb damage counts as a spell", IsRenownSpellDamageCustom(TF_CUSTOM_PUMPKIN_BOMB));
    NoteRenownSpellLive("a headshot is not a spell", !IsRenownSpellDamageCustom(TF_CUSTOM_HEADSHOT));
    NoteRenownSpellLive("a fireball projectile is a spell", IsRenownSpellClassname("tf_projectile_spellfireball"));
    NoteRenownSpellLive("a rocket is not a spell", !IsRenownSpellClassname("tf_projectile_rocket"));
    NoteRenownSpellLive("spectators never count as one team", !ShouldRenownBlockSpellHit(1, 2, 1, 1));
    // Spell books are handed out at spawn while spells are on.
    ConVar spells = FindConVar("tf_spells_enabled");
    g_RenownSpellLiveWasEnabled = spells != null ? spells.IntValue : -1;
    if (spells != null)
    {
        spells.SetInt(1);
    }
    // A spell book pickup never stays on the map.
    int pickup = CreateEntityByName("tf_spell_pickup");
    g_RenownSpellLivePickup = INVALID_ENT_REFERENCE;
    if (pickup > MaxClients)
    {
        g_RenownSpellLivePickup = EntIndexToEntRef(pickup);
        DispatchSpawn(pickup);
    }
    g_RenownSpellLiveA = SpawnRenownSpellLiveMerc(RENOWN_SPELL_LIVE_MERC_A);
    g_RenownSpellLiveB = SpawnRenownSpellLiveMerc(RENOWN_SPELL_LIVE_MERC_B);
    int robot = CreateRenownTestRobot(RENOWN_SPELL_LIVE_ROBOT, false, 1.0);
    g_RenownSpellLiveRobot = robot > 0 ? GetClientUserId(robot) : 0;
    CreateTimer(1.0, Timer_RenownSpellLiveHits, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

// Creates (without spawning) an entity of the caster's team to hit with.
int CreateRenownSpellLiveInflictor(const char[] classname, int caster)
{
    int entity = CreateEntityByName(classname);
    if (entity > MaxClients && HasEntProp(entity, Prop_Send, "m_iTeamNum"))
    {
        SetEntProp(entity, Prop_Send, "m_iTeamNum", GetClientTeam(caster));
    }
    return entity;
}

// How much health a hit took off the victim.
int HitRenownSpellLive(int victim, int attacker, int inflictor)
{
    int before = GetClientHealth(victim);
    // bypassHooks false, so the hit goes through renown.sp's OnTakeDamage.
    SDKHooks_TakeDamage(victim, inflictor, attacker, RENOWN_SPELL_LIVE_DAMAGE, DMG_BLAST, -1, NULL_VECTOR, NULL_VECTOR, false);
    return before - GetClientHealth(victim);
}

public Action Timer_RenownSpellLiveHits(Handle timer)
{
    int a = GetClientOfUserId(g_RenownSpellLiveA);
    int b = GetClientOfUserId(g_RenownSpellLiveB);
    int robot = GetClientOfUserId(g_RenownSpellLiveRobot);
    // Mann vs. Machine moves the stand-in robot off BLU; put it back, as a robot.
    if (robot > 0 && (GetClientTeam(robot) != view_as<int>(TFTeam_Blue) || !IsPlayerAlive(robot)))
    {
        SetEntProp(robot, Prop_Send, "m_iTeamNum", view_as<int>(TFTeam_Blue));
        TF2_SetPlayerClass(robot, TFClass_Heavy);
        TF2_RespawnPlayer(robot);
    }
    bool ready = a > 0 && b > 0 && robot > 0 && IsPlayerAlive(a) && IsPlayerAlive(b) && IsPlayerAlive(robot);
    NoteRenownSpellLive("two stand-in mercs and a stand-in robot spawned", ready);
    if (!ready)
    {
        FinishRenownSpellLive();
        return Plugin_Stop;
    }
    NoteRenownSpellLive("a spell book pickup is removed as it spawns", g_RenownSpellLivePickup != INVALID_ENT_REFERENCE && EntRefToEntIndex(g_RenownSpellLivePickup) == INVALID_ENT_REFERENCE);
    int book = FindRenownSpellBook(a);
    NoteRenownSpellLive("merc A holds a spell book", book != -1);
    int meteor = g_RenownSpellBookIndex[FindRenownSpell("meteor_shower")];
    if (book != -1 && LoadRenownSpellBook(a, meteor, 1))
    {
        NoteRenownSpellLive("the book holds the equipped spell", GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex") == meteor);
        NoteRenownSpellLive("the book holds one charge", GetEntProp(book, Prop_Send, "m_iSpellCharges") == 1);
        CheckRenownSpellModifiersLive(a, book);
    }
    int fireball = CreateRenownSpellLiveInflictor("tf_projectile_spellfireball", a);
    int pumpkin = CreateRenownSpellLiveInflictor("tf_pumpkin_bomb", a);
    NoteRenownSpellLive("the spell stand-ins were created", fireball > MaxClients && pumpkin > MaxClients);
    if (fireball > MaxClients && pumpkin > MaxClients)
    {
        NoteRenownSpellLive("A's fireball does not hurt teammate B", HitRenownSpellLive(b, a, fireball) == 0);
        NoteRenownSpellLive("A's own pumpkin bomb does not hurt A", HitRenownSpellLive(a, a, pumpkin) == 0);
        NoteRenownSpellLive("a fireball with no attacker does not hurt A's team", HitRenownSpellLive(b, 0, fireball) == 0);
        NoteRenownSpellLive("A's fireball still hurts the robot", HitRenownSpellLive(robot, a, fireball) > 0);
        NoteRenownSpellLive("A's pumpkin bomb still hurts the robot", HitRenownSpellLive(robot, a, pumpkin) > 0);
        SetEntProp(fireball, Prop_Send, "m_iTeamNum", view_as<int>(TFTeam_Blue));
        NoteRenownSpellLive("a robot's fireball still hurts merc B", HitRenownSpellLive(b, robot, fireball) > 0);
    }
    if (fireball > MaxClients && IsValidEntity(fireball))
    {
        RemoveEntity(fireball);
    }
    if (pumpkin > MaxClients && IsValidEntity(pumpkin))
    {
        RemoveEntity(pumpkin);
    }
    // Real casts, books on the map and Wild Magic (spell_cast_live_tests.inc).
    StartRenownSpellCasts();
    return Plugin_Stop;
}

// Spell Drops and Wild Magic on merc A's book, with the modifier forced on
// for this frame only (the mode and modifiers are put back before it ends).
void CheckRenownSpellModifiersLive(int a, int book)
{
    RenownMode savedMode = g_Mode;
    int savedBits = g_RenownModifierBits;
    g_Mode = Mode_Expedition;
    g_RenownModifierBits = 1 << view_as<int>(Modifier_SpellDrops);
    float origin[3];
    GetClientAbsOrigin(a, origin);
    origin[0] += 400.0;
    origin[2] += 50.0;
    int drop = SpawnRenownSpellDrop(origin, true);
    NoteRenownSpellLive("Spell Drops: its own book stays on the map", drop > MaxClients && IsValidEntity(drop) && FindRenownSpellDrop(drop) != -1);
    if (drop > MaxClients)
    {
        int spell = g_RenownSpellDrops.Get(FindRenownSpellDrop(drop), 1);
        NoteRenownSpellLive("Spell Drops: merc A takes the book", TakeRenownSpellDrop(drop, a));
        NoteRenownSpellLive("Spell Drops: the book holds its spell", GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex") == g_RenownSpellBookIndex[spell]);
        NoteRenownSpellLive("Spell Drops: for one cast", GetEntProp(book, Prop_Send, "m_iSpellCharges") == 1);
        NoteRenownSpellLive("Spell Drops: a purple book holds a rare spell", spell == 3 || spell == 6 || spell == 7);
        NoteRenownSpellLive("Spell Drops: the book is gone from the list", FindRenownSpellDrop(drop) == -1);
        ApplyRenownSpellEquip(a, true);
        NoteRenownSpellLive("Spell Drops: equipping keeps the found spell", g_RenownSpellSource[a] == SpellSource_Drop && GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex") == g_RenownSpellBookIndex[spell] && GetEntProp(book, Prop_Send, "m_iSpellCharges") == 1);
    }
    // A cast, then an equip: the book stays empty and its refill stays due.
    float castAt = GetGameTime();
    g_RenownSpellSource[a] = SpellSource_Equipped;
    g_RenownSpellHeld[a] = -1;
    g_RenownSpellRechargeAt[a] = castAt + RENOWN_SPELL_RECHARGE;
    SetEntProp(book, Prop_Send, "m_iSpellCharges", 0);
    ApplyRenownSpellEquip(a, true);
    NoteRenownSpellLive("equipping after a cast hands out no charge", GetEntProp(book, Prop_Send, "m_iSpellCharges") == 0 && g_RenownSpellRechargeAt[a] == castAt + RENOWN_SPELL_RECHARGE);
    g_RenownSpellRechargeAt[a] = 0.0;
    ApplyRenownSpellEquip(a, true);
    NoteRenownSpellLive("nor before the charge timer saw the cast", GetEntProp(book, Prop_Send, "m_iSpellCharges") == 0);
    g_RenownModifierBits = 1 << view_as<int>(Modifier_WildMagic);
    RefreshRenownSpellBook(a);
    int first = g_RenownSpellHeld[a];
    NoteRenownSpellLive("Wild Magic: the book holds a random spell", g_RenownSpellSource[a] == SpellSource_WildMagic && first != -1 && GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex") == g_RenownSpellBookIndex[first] && GetEntProp(book, Prop_Send, "m_iSpellCharges") == 1);
    float now = GetGameTime();
    SetEntProp(book, Prop_Send, "m_iSpellCharges", 0);
    TickRenownWildMagic(a, g_RenownSpellBookIndex[first], 0, now);
    NoteRenownSpellLive("Wild Magic: a cast book waits for its reroll", GetEntProp(book, Prop_Send, "m_iSpellCharges") == 0 && g_RenownSpellRechargeAt[a] > now);
    ApplyRenownSpellEquip(a, true);
    RefreshRenownSpellBook(a);
    NoteRenownSpellLive("Wild Magic: equipping rolls nothing early", GetEntProp(book, Prop_Send, "m_iSpellCharges") == 0 && g_RenownSpellHeld[a] == first && g_RenownSpellRechargeAt[a] > now);
    TickRenownWildMagic(a, g_RenownSpellBookIndex[first], 0, now + RENOWN_WILD_MAGIC_REROLL);
    int second = g_RenownSpellHeld[a];
    NoteRenownSpellLive("Wild Magic: the reroll is a new spell with a charge", second != -1 && second != first && GetEntProp(book, Prop_Send, "m_iSpellCharges") == 1 && GetEntProp(book, Prop_Send, "m_iSelectedSpellIndex") == g_RenownSpellBookIndex[second]);
    g_RenownModifierBits = 0;
    RefreshRenownSpellBook(a);
    NoteRenownSpellLive("after Wild Magic the book is the merc's own again", g_RenownSpellSource[a] == SpellSource_Equipped && g_RenownSpellHeld[a] == -1);
    g_RenownModifierBits = savedBits;
    g_Mode = savedMode;
}

void FinishRenownSpellLive()
{
    int clients[3];
    clients[0] = GetClientOfUserId(g_RenownSpellLiveA);
    clients[1] = GetClientOfUserId(g_RenownSpellLiveB);
    clients[2] = GetClientOfUserId(g_RenownSpellLiveRobot);
    for (int index = 0; index < sizeof(clients); index++)
    {
        if (clients[index] > 0)
        {
            KickClient(clients[index], "Renown test");
        }
    }
    ConVar spells = FindConVar("tf_spells_enabled");
    if (spells != null && g_RenownSpellLiveWasEnabled >= 0)
    {
        spells.SetInt(g_RenownSpellLiveWasEnabled);
    }
    PrintToServer("%s spells live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownSpellLiveFailed);
    if (FindCommandLineParam("-renown_test_quit"))
    {
        CreateTimer(1.0, Timer_RenownTestQuit, 0);
    }
}

#include "renown/spell_cast_live_tests.inc"
#endif
