#if defined _RENOWN_INVASION_PUPPET_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_PUPPET_TESTS_INCLUDED

// Unit test of the stand-in (invasion_puppet.inc), test build only
// (tests.inc): the bomb carrier stays in first person and is not sent their
// own deploy stand-in, everyone else sees it, and an eating robot (in TF2's
// own taunt view) still sees theirs. The taunt view Be With Robots forces at
// a deploy is turned off again for the carrier only.

public void RenownTest_InvasionPuppetView()
{
    int carrier = CreateRenownExpTestMerc("Puppet A");
    int other = CreateRenownExpTestMerc("Puppet B");
    AssertTrue("two stand-in mercs joined", carrier > 0 && other > 0);
    if (carrier > 0 && other > 0)
    {
        AssertTrue("the deploy stand-in is made", ShowRenownInvasionPuppet(carrier, "primary_deploybomb", false));
        int puppet = EntRefToEntIndex(g_RenownPuppet[carrier]);
        AssertTrue("the deploy stand-in exists", puppet > MaxClients);
        AssertFalse("the carrier is not sent their own deploy stand-in", IsRenownInvasionPuppetViewer(puppet, carrier));
        AssertTrue("everyone else sees the deploy", IsRenownInvasionPuppetViewer(puppet, other));
        // Be With Robots forces the taunt view at a deploy; Renown turns it off.
        SetRenownTestForcedView(carrier, 1);
        KeepRenownCarrierFirstPerson(carrier);
        AssertEq("the deploying carrier is back in first person", GetEntProp(carrier, Prop_Send, "m_nForceTauntCam"), 0);
        SetRenownTestForcedView(other, 1);
        KeepRenownCarrierFirstPerson(other);
        AssertEq("a merc who is not deploying keeps their view", GetEntProp(other, Prop_Send, "m_nForceTauntCam"), 1);
        SetRenownTestForcedView(other, 0);
        HideRenownInvasionPuppet(carrier);
        AssertFalse("the deploy stand-in is gone after the deploy", HasRenownInvasionPuppet(carrier));

        AssertTrue("the eating stand-in is made", ShowRenownInvasionPuppet(carrier, RENOWN_INVASION_EAT_SEQUENCE));
        puppet = EntRefToEntIndex(g_RenownPuppet[carrier]);
        AssertTrue("an eating robot sees their own stand-in", IsRenownInvasionPuppetViewer(puppet, carrier));
        AssertTrue("and so does everyone else", IsRenownInvasionPuppetViewer(puppet, other));
        SetRenownTestForcedView(carrier, 1);
        KeepRenownCarrierFirstPerson(carrier);
        AssertEq("an eating robot keeps the taunt view", GetEntProp(carrier, Prop_Send, "m_nForceTauntCam"), 1);
        SetRenownTestForcedView(carrier, 0);
        HideRenownInvasionPuppet(carrier);
    }
    KickRenownExpTestMerc(carrier);
    KickRenownExpTestMerc(other);
}

// When the forced taunt view is turned off again.
public void RenownTest_InvasionForcedViewRule()
{
    AssertTrue("a deploy with the view forced: off", ShouldRenownUndoForcedView(true, false, 1));
    AssertTrue("a hidden stand-in with the view forced: off", ShouldRenownUndoForcedView(false, true, 1));
    AssertFalse("a deploy in first person: nothing to do", ShouldRenownUndoForcedView(true, true, 0));
    AssertFalse("no deploy, no hidden stand-in: left alone", ShouldRenownUndoForcedView(false, false, 1));
}

void SetRenownTestForcedView(int client, int view)
{
    SetVariantInt(view);
    AcceptEntityInput(client, "SetForcedTauntCam");
}
