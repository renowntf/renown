#if defined _RENOWN_INVASION_PUPPET_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_PUPPET_TESTS_INCLUDED

// Unit test of the stand-in (invasion_puppet.inc), test build only
// (tests.inc): the bomb carrier stays in first person and is not sent their
// own deploy stand-in, everyone else sees it, and an eating robot (in TF2's
// own taunt view) still sees theirs.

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
        AssertEq("the carrier's camera is not forced to third person", GetEntProp(carrier, Prop_Send, "m_nForceTauntCam"), 0);
        HideRenownInvasionPuppet(carrier);
        AssertFalse("the deploy stand-in is gone after the deploy", HasRenownInvasionPuppet(carrier));

        AssertTrue("the eating stand-in is made", ShowRenownInvasionPuppet(carrier, RENOWN_INVASION_EAT_SEQUENCE));
        puppet = EntRefToEntIndex(g_RenownPuppet[carrier]);
        AssertTrue("an eating robot sees their own stand-in", IsRenownInvasionPuppetViewer(puppet, carrier));
        AssertTrue("and so does everyone else", IsRenownInvasionPuppetViewer(puppet, other));
        HideRenownInvasionPuppet(carrier);
    }
    KickRenownExpTestMerc(carrier);
    KickRenownExpTestMerc(other);
}
