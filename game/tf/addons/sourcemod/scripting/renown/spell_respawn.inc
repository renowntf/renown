// Spell charges over a respawn. A cast is noted on the tick it happens, and
// a spawn keeps the refill that cast started. Without both, a class change
// in the spawn room (or a suicide) handed the charge straight back: the
// charge timer looks once a second, and every spawn filled the book.

// RENOWN_SPELL_SPAWN_HOLD and g_CvarSpellRespawnKeepsRefill are declared in
// spells.inc, which uses them above this include.

void InitRenownSpellRespawn()
{
    g_CvarSpellRespawnKeepsRefill = CreateConVar("renown_spell_respawn_keeps_refill", "1", "1 = a merc who cast a spell and respawns waits out the rest of its refill. 0 = every spawn fills the spell book.", _, true, 0.0, true, 1.0);
}

// Whether a spawn hands the equipped spell its charge. A cast's refill stays
// due over the respawn; the book Wild Magic left is the merc's own at once.
bool DoesRenownSpawnFillSpell(bool keepsRefill, RenownSpellSource source, float rechargeAt, float now)
{
    return !keepsRefill || source == SpellSource_WildMagic || rechargeAt <= now;
}

// Whether this look at the book is a cast of the merc's own spell: a charge
// at the last look, none now, and no refill running yet.
bool IsRenownSpellCast(bool seenCharged, int charges, bool wild, RenownSpellSource source, float rechargeAt)
{
    return seenCharged && charges <= 0 && !wild && source == SpellSource_Equipped && rechargeAt <= 0.0;
}

bool IsRenownSpellSpawnHeld(int client, float now)
{
    return now < g_RenownSpellSpawnHoldUntil[client];
}

// Nothing of the slot's last merc stays for the next one.
public void OnClientConnected(int client)
{
    ResetRenownSpellClient(client);
}

void ResetRenownSpellClient(int client)
{
    g_RenownSpellRechargeAt[client] = 0.0;
    g_RenownSpellSource[client] = SpellSource_Equipped;
    g_RenownSpellHeld[client] = -1;
    g_RenownSpellBookRef[client] = INVALID_ENT_REFERENCE;
    g_RenownSpellSeenCharged[client] = false;
    g_RenownSpellSpawnHoldUntil[client] = 0.0;
}

// After each of a merc's commands, so a cast is seen before any command of
// a later tick can respawn him. Only a living merc's book counts, and not
// while a spawn is still handing it out: TF2 emptying a book is no cast.
public void OnPlayerRunCmdPost(int client, int buttons, int impulse, const float vel[3], const float angles[3], int weapon, int subtype, int cmdnum, int tickcount, int seed, const int mouse[2])
{
    int book = EntRefToEntIndex(g_RenownSpellBookRef[client]);
    if (book == INVALID_ENT_REFERENCE || !IsPlayerAlive(client))
    {
        g_RenownSpellSeenCharged[client] = false;
        return;
    }
    float now = GetGameTime();
    if (IsRenownSpellSpawnHeld(client, now))
    {
        return;
    }
    int charges = GetEntProp(book, Prop_Send, "m_iSpellCharges");
    if (IsRenownSpellCast(g_RenownSpellSeenCharged[client], charges, IsRenownWildMagicOn(), g_RenownSpellSource[client], g_RenownSpellRechargeAt[client])
        && GetEquippedRenownSpell(client) != -1)
    {
        g_RenownSpellRechargeAt[client] = now + RENOWN_SPELL_RECHARGE;
    }
    g_RenownSpellSeenCharged[client] = charges > 0;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_SpellRespawn()
{
    AssertTrue("a spawn with nothing pending fills the book", DoesRenownSpawnFillSpell(true, SpellSource_Equipped, 0.0, 100.0));
    AssertFalse("a respawn after a cast hands out no charge", DoesRenownSpawnFillSpell(true, SpellSource_Equipped, 125.0, 100.0));
    AssertTrue("a refill that came due while dead is handed out", DoesRenownSpawnFillSpell(true, SpellSource_Equipped, 99.0, 100.0));
    AssertFalse("dying with a found spell keeps the own spell's refill", DoesRenownSpawnFillSpell(true, SpellSource_Drop, 125.0, 100.0));
    AssertTrue("a found spell taken on a ready book leaves it ready", DoesRenownSpawnFillSpell(true, SpellSource_Drop, 80.0, 100.0));
    AssertTrue("the book Wild Magic left is the merc's own at once", DoesRenownSpawnFillSpell(true, SpellSource_WildMagic, 102.0, 100.0));
    AssertTrue("with the setting off every spawn fills the book", DoesRenownSpawnFillSpell(false, SpellSource_Equipped, 125.0, 100.0));

    AssertTrue("a charge gone since the last look is a cast", IsRenownSpellCast(true, 0, false, SpellSource_Equipped, 0.0));
    AssertFalse("a book that was already empty is no cast", IsRenownSpellCast(false, 0, false, SpellSource_Equipped, 0.0));
    AssertFalse("a book that still holds its charge is no cast", IsRenownSpellCast(true, 1, false, SpellSource_Equipped, 0.0));
    AssertFalse("a refill already running is not started again", IsRenownSpellCast(true, 0, false, SpellSource_Equipped, 125.0));
    AssertFalse("a found spell's cast is the charge timer's", IsRenownSpellCast(true, 0, false, SpellSource_Drop, 0.0));
    AssertFalse("Wild Magic rolls its own spells", IsRenownSpellCast(true, 0, true, SpellSource_Equipped, 0.0));
}
#endif
