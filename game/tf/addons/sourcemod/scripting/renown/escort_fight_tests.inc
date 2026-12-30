#if defined _RENOWN_ESCORT_FIGHT_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_FIGHT_TESTS_INCLUDED

// Unit tests: the Civilian's marker, reload and walk rules (escort_fight.inc)
// and when the Courier sets off (escort_flow.inc).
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

// Seconds a Civilian of this health stands with robots hitting it for 300
// ten times a second.
float RenownVipStandsFor(int health, int maxHealth)
{
    float recent = 0.0;
    float left = float(health);
    int hits = 0;
    while (left >= 1.0 && hits < 1000)
    {
        left -= CapRenownVipDamage(300.0, recent, 0.1, maxHealth);
        hits++;
    }
    return float(hits) * 0.1;
}

void RenownTest_CourierTurn()
{
    AssertEq("no Courier before its wave", RenownCourierTurn(2, 3, false, false), RENOWN_COURIER_NOT_DUE);
    AssertEq("a side quest changes nothing before that", RenownCourierTurn(2, 3, false, true), RENOWN_COURIER_NOT_DUE);
    AssertEq("the Courier sets off on its wave", RenownCourierTurn(3, 3, false, false), RENOWN_COURIER_GO);
    AssertEq("and on a later one", RenownCourierTurn(5, 3, false, false), RENOWN_COURIER_GO);
    AssertEq("a running side quest holds it", RenownCourierTurn(3, 3, false, true), RENOWN_COURIER_HELD);
    AssertEq("the Teleporter has the whole wave", RenownCourierTurn(3, 3, true, false), RENOWN_COURIER_NOT_DUE);
    AssertEq("with a side quest too", RenownCourierTurn(3, 3, true, true), RENOWN_COURIER_NOT_DUE);
}

public void RenownTest_EscortFight()
{
    RenownTest_CourierTurn();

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

    // #285: one robot had it down a second after its Uber. It loses a tenth
    // of its max health a second at most, and still goes down.
    float recent = 0.0;
    AssertEq("a small hit counts whole", RoundToNearest(CapRenownVipDamage(25.0, recent, 1.0, 800)), 25);
    AssertEq("a big one only up to the limit", RoundToNearest(CapRenownVipDamage(500.0, recent, 0.0, 800)), 55);
    AssertEq("nothing more in the same moment", RoundToNearest(CapRenownVipDamage(500.0, recent, 0.0, 800)), 0);
    AssertEq("half a second later half the limit", RoundToNearest(CapRenownVipDamage(500.0, recent, 0.505, 800)), 40);
    AssertEq("a long rest saves up one second, not more", RoundToNearest(CapRenownVipDamage(500.0, recent, 60.0, 800)), 80);
    float full = RenownVipStandsFor(800, 800);
    AssertTrue("from full health it stands 8 seconds or more", full >= 8.0);
    AssertTrue("and is down within 11", full <= 11.0);
    float half = RenownVipStandsFor(1000, 2000);
    AssertTrue("back up at half health it stands 3 seconds or more", half >= 3.0);
    AssertTrue("and is down within 6", half <= 6.0);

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
