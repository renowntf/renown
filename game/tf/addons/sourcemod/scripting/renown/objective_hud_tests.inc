#if defined _RENOWN_OBJECTIVE_HUD_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_OBJECTIVE_HUD_TESTS_INCLUDED

// Unit tests: the objective health bar's rules (objective_hud.inc) and the
// Raid's hold on it (raid_capture.inc). Included from tests.inc.

public void RenownTest_ObjectiveHealth()
{
    AssertEq("full health fills the bar", ObjectiveHealthBarByte(1400, 1400), 255);
    AssertEq("half health is half the bar", ObjectiveHealthBarByte(700, 1400), 128);
    AssertEq("1 health still shows", ObjectiveHealthBarByte(1, 2000), 1);
    AssertEq("0 health keeps a sliver until cleared", ObjectiveHealthBarByte(0, 1400), 1);
    AssertEq("overheal stays at full", ObjectiveHealthBarByte(2100, 1400), 255);
    AssertEq("no full health draws nothing", ObjectiveHealthBarByte(10, 0), 0);

    bool used[OBJECTIVE_HEALTH_MAX];
    ObjectiveHealthKind kinds[OBJECTIVE_HEALTH_MAX];
    float shares[OBJECTIVE_HEALTH_MAX];
    AssertEq("no objective, no focus", PickObjectiveHealthFocus(used, kinds, shares, OBJECTIVE_HEALTH_MAX), -1);
    used[0] = true;
    kinds[0] = ObjectiveHealth_Destroy;
    shares[0] = 0.2;
    used[2] = true;
    kinds[2] = ObjectiveHealth_Protect;
    shares[2] = 0.9;
    AssertEq("something to protect comes first", PickObjectiveHealthFocus(used, kinds, shares, OBJECTIVE_HEALTH_MAX), 2);
    used[3] = true;
    kinds[3] = ObjectiveHealth_Protect;
    shares[3] = 0.4;
    AssertEq("then the one with the least health", PickObjectiveHealthFocus(used, kinds, shares, OBJECTIVE_HEALTH_MAX), 3);
    used[2] = false;
    used[3] = false;
    used[1] = true;
    kinds[1] = ObjectiveHealth_Destroy;
    shares[1] = 0.1;
    AssertEq("the weakest thing to destroy", PickObjectiveHealthFocus(used, kinds, shares, OBJECTIVE_HEALTH_MAX), 1);

    AssertEq("warns at the line", StepObjectiveHealthWarning(false, 0.3, 0.3), 1);
    AssertEq("not above it", StepObjectiveHealthWarning(false, 0.31, 0.3), 0);
    AssertEq("once", StepObjectiveHealthWarning(true, 0.1, 0.3), 0);
    AssertEq("not again for a little healing", StepObjectiveHealthWarning(true, 0.35, 0.3), 0);
    AssertEq("again after real healing", StepObjectiveHealthWarning(true, 0.45, 0.3), -1);
    AssertEq("never with the line at 0", StepObjectiveHealthWarning(false, 0.0, 0.0), 0);

    AssertEq("the raid starts with the full hold", GetRenownRaidHold(4, 0, 0.0), 400);
    AssertEq("half a point taken", GetRenownRaidHold(4, 1, 0.5), 250);
    AssertEq("all points taken", GetRenownRaidHold(4, 4, 0.0), 0);
    AssertEq("never below 0", GetRenownRaidHold(4, 4, 1.0), 0);
}
