#if defined _RENOWN_SPELL_EQUIP_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELL_EQUIP_INCLUDED

// Equipping a spell: sm_renown_spell, the !spells menu, and a purchase
// (spellshop.inc). A merc can equip as often as they like, so equipping never
// hands out a charge: a cast spell comes back on its refill (spells.inc), and
// a spent Wild Magic book on its reroll (spell_modifiers.inc), whatever is
// equipped in between.

// What equipping or buying a spell does to the merc's book.
enum RenownSpellEquipStep
{
    // The book stays as it is; the charge timer puts the new spell in.
    SpellEquip_Keep,
    // The ready charge becomes the new spell.
    SpellEquip_Swap,
    // The merc's first spell comes with its charge.
    SpellEquip_Fill,
};

// charges is what the book holds now; hadSpell is whether a spell was
// equipped before this one.
RenownSpellEquipStep NextRenownSpellEquipStep(bool wild, RenownSpellSource source, int charges, bool hadSpell)
{
    // Wild Magic owns the book, and a found spell stays until it is cast.
    if (wild || source == SpellSource_WildMagic || (source == SpellSource_Drop && charges > 0))
    {
        return SpellEquip_Keep;
    }
    if (!hadSpell)
    {
        return SpellEquip_Fill;
    }
    return charges > 0 ? SpellEquip_Swap : SpellEquip_Keep;
}

// The merc equipped or bought a spell; the equipped spell cookie already
// names it.
void ApplyRenownSpellEquip(int client, bool hadSpell)
{
    if (!AreRenownExtrasAllowed() || !IsRenownPlayer(client) || !IsPlayerAlive(client))
    {
        return;
    }
    int book = FindRenownSpellBook(client);
    if (book == -1)
    {
        return;
    }
    int charges = GetEntProp(book, Prop_Send, "m_iSpellCharges");
    switch (NextRenownSpellEquipStep(IsRenownWildMagicOn(), g_RenownSpellSource[client], charges, hadSpell))
    {
        case SpellEquip_Swap:
        {
            int spell = GetEquippedRenownSpell(client);
            if (spell != -1)
            {
                LoadRenownSpellBook(client, g_RenownSpellBookIndex[spell], charges);
            }
        }
        case SpellEquip_Fill:
        {
            RefreshRenownSpellBook(client);
        }
    }
}

bool EquipRenownSpell(int client, const char[] value)
{
    int spell = FindRenownSpell(value);
    if (!IsRenownPlayer(client) || !OwnsRenownSpell(client, spell))
    {
        return false;
    }
    bool hadSpell = GetEquippedRenownSpell(client) != -1;
    SetClientCookie(client, g_CookieEquippedSpell, g_RenownSpellIds[spell]);
    RenownChat(client, "Equipped {value}%s{reset}, cast it with the spell book key", g_RenownSpellLabels[spell]);
    ApplyRenownSpellEquip(client, hadSpell);
    return true;
}

public Action CommandEquipSpell(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!renown_spell")) return Plugin_Handled;
    if (args < 1)
    {
        RenownConsole(client, "Usage: sm_renown_spell <fireball|bats|healing_aura|meteor_shower|teleport|invisibility|plague|skeleton_horde>. Or buy and equip in !spells");
        ShowRenownSpellsMenu(client, 0);
        return Plugin_Handled;
    }
    char value[32];
    GetCmdArg(1, value, sizeof(value));
    if (!EquipRenownSpell(client, value)) RenownReply(client, "{error}You don't own that spell{reset}, buy it in {cmd}!spells{reset}");
    return Plugin_Handled;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_SpellEquip()
{
    int keep = view_as<int>(SpellEquip_Keep);
    AssertEq("equipping after a cast hands out no charge", view_as<int>(NextRenownSpellEquipStep(false, SpellSource_Equipped, 0, true)), keep);
    AssertEq("a ready charge becomes the new spell", view_as<int>(NextRenownSpellEquipStep(false, SpellSource_Equipped, 1, true)), view_as<int>(SpellEquip_Swap));
    AssertEq("a merc's first spell comes with its charge", view_as<int>(NextRenownSpellEquipStep(false, SpellSource_Equipped, 0, false)), view_as<int>(SpellEquip_Fill));
    AssertEq("a found spell stays in the book", view_as<int>(NextRenownSpellEquipStep(false, SpellSource_Drop, 1, true)), keep);
    AssertEq("a first spell does not replace a found one", view_as<int>(NextRenownSpellEquipStep(false, SpellSource_Drop, 1, false)), keep);
    AssertEq("a cast found spell hands out no charge either", view_as<int>(NextRenownSpellEquipStep(false, SpellSource_Drop, 0, true)), keep);
    AssertEq("a spent Wild Magic book keeps its reroll wait", view_as<int>(NextRenownSpellEquipStep(true, SpellSource_WildMagic, 0, true)), keep);
    AssertEq("an unspent Wild Magic spell stays", view_as<int>(NextRenownSpellEquipStep(true, SpellSource_WildMagic, 1, true)), keep);
    AssertEq("Wild Magic owns the book of a merc with no spell too", view_as<int>(NextRenownSpellEquipStep(true, SpellSource_Equipped, 0, false)), keep);
    AssertEq("the book Wild Magic left waits for the charge timer", view_as<int>(NextRenownSpellEquipStep(false, SpellSource_WildMagic, 0, true)), keep);
}
#endif
