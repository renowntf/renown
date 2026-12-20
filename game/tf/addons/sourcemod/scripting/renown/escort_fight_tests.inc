#if defined _RENOWN_ESCORT_FIGHT_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_FIGHT_TESTS_INCLUDED

// Unit tests: the Civilian's marker, reload and walk rules (escort_fight.inc).
// Included from tests.inc.

void AssertRenownVipWalk(const char[] name, float moveYaw, float aimYaw, int forwardSpeed, int rightSpeed, int buttons)
{
    float ahead;
    float right;
    GetRenownVipWalk(moveYaw, aimYaw, 150.0, ahead, right);
    char label[96];
    FormatEx(label, sizeof(label), "%s: forward", name);
    AssertEq(label, RoundToNearest(ahead), forwardSpeed);
    FormatEx(label, sizeof(label), "%s: right", name);
    AssertEq(label, RoundToNearest(right), rightSpeed);
    FormatEx(label, sizeof(label), "%s: buttons", name);
    AssertEq(label, GetRenownVipWalkButtons(ahead, right), buttons);
}

public void RenownTest_EscortFight()
{
    AssertTrue("the robots come for a standing Civilian", RenownPressureFollowsCivilian(true, true, true, false, true));
    AssertFalse("not while it is down", RenownPressureFollowsCivilian(true, true, true, true, true));
    AssertFalse("not before it is placed", RenownPressureFollowsCivilian(true, false, true, false, true));
    AssertFalse("not when it fell", RenownPressureFollowsCivilian(true, true, false, false, true));
    AssertFalse("not for the Expedition's Courier", RenownPressureFollowsCivilian(false, true, true, false, true));
    // #285: robots already on the field waited at the Civilian through its
    // first Uber. Until a merc reaches it they come for the mercs, and no
    // damage reaches it.
    AssertFalse("not before a merc has reached it", RenownPressureFollowsCivilian(true, true, true, false, false));
    AssertTrue("shielded before a merc has reached it", RenownVipShielded(true, false));
    AssertFalse("not shielded once a merc has", RenownVipShielded(true, true));
    AssertFalse("the Expedition's Courier is never shielded", RenownVipShielded(false, false));

    // Robots keep their spawn distance from the Civilian too (#285): the
    // nearer of the merc and the Civilian decides, -1 meaning none.
    AssertEq("a Civilian nearer than the merc decides", RoundToNearest(RenownNearerDistance(1500.0, 200.0)), 200);
    AssertEq("a merc nearer than the Civilian decides", RoundToNearest(RenownNearerDistance(300.0, 1200.0)), 300);
    AssertEq("no merc: the Civilian decides", RoundToNearest(RenownNearerDistance(-1.0, 650.0)), 650);
    AssertEq("no Civilian: the merc decides", RoundToNearest(RenownNearerDistance(800.0, -1.0)), 800);
    AssertEq("neither: none", RoundToNearest(RenownNearerDistance(-1.0, -1.0)), -1);

    AssertFalse("a full clip shoots", RenownVipReloads(false, RENOWN_VIP_CLIP));
    AssertFalse("a part clip shoots on", RenownVipReloads(false, 1));
    AssertTrue("an empty clip reloads", RenownVipReloads(false, 0));
    AssertTrue("a started reload goes on", RenownVipReloads(true, RENOWN_VIP_CLIP - 1));
    AssertFalse("a filled clip ends it", RenownVipReloads(true, RENOWN_VIP_CLIP));

    // Source's yaw grows to the left: a robot at yaw 90 is on the left of a
    // Civilian walking along yaw 0, so it walks to its own right.
    AssertRenownVipWalk("robot ahead", 0.0, 0.0, 150, 0, IN_FORWARD);
    AssertRenownVipWalk("robot behind", 0.0, 180.0, -150, 0, IN_BACK);
    AssertRenownVipWalk("robot on the left", 0.0, 90.0, 0, 150, IN_MOVERIGHT);
    AssertRenownVipWalk("robot on the right", 0.0, -90.0, 0, -150, IN_MOVELEFT);
    AssertRenownVipWalk("across the yaw wrap", 179.0, -181.0, 150, 0, IN_FORWARD);
    AssertRenownVipWalk("robot ahead on the left", 0.0, 45.0, 106, 106, IN_FORWARD | IN_MOVERIGHT);
}
