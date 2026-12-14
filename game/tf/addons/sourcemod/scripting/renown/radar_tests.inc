#if defined _RENOWN_RADAR_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_TESTS_INCLUDED

// The live radar's rules: unit tests (RENOWN_TESTS builds only).
// Included from radar.inc.

#if defined RENOWN_TESTS
public void RenownTest_RadarRules()
{
    // Tank health in thousandths.
    AssertEq("full tank", RenownRadarPermille(40000, 40000), 1000);
    AssertEq("half tank", RenownRadarPermille(20000, 40000), 500);
    AssertEq("a sliver rounds down", RenownRadarPermille(39, 40000), 0);
    AssertEq("dead tank", RenownRadarPermille(0, 40000), 0);
    AssertEq("overhealed tank", RenownRadarPermille(50000, 40000), 1000);
    AssertEq("no max health", RenownRadarPermille(10, 0), 1000);

    // Turning across the back.
    AssertTrue("170 to -170 is 20 degrees", FloatAbs(RenownRadarTurn(170.0, -170.0) - 20.0) < 0.01);
    AssertTrue("0 to 90 is 90 degrees", FloatAbs(RenownRadarTurn(0.0, 90.0) - 90.0) < 0.01);
    AssertTrue("-180 to 180 is no turn", RenownRadarTurn(-180.0, 180.0) < 0.01);

    // Moving a few steps.
    AssertFalse("a small step is no move", HasRenownRadarMoved(0.0, 0.0, 30.0, 30.0));
    AssertTrue("a merc width is a move", HasRenownRadarMoved(0.0, 0.0, 48.0, 0.0));

    // Teams.
    char name[8];
    AssertTrue("RED plays", GetRenownRadarTeamName(view_as<int>(TFTeam_Red), name, sizeof(name)));
    AssertStrEq("RED is red", name, "red");
    AssertTrue("BLU plays", GetRenownRadarTeamName(view_as<int>(TFTeam_Blue), name, sizeof(name)));
    AssertStrEq("BLU is blu", name, "blu");
    AssertFalse("spectators do not play", GetRenownRadarTeamName(view_as<int>(TFTeam_Spectator), name, sizeof(name)));

    // A merc and a robot of the same class never share a state; a giant and
    // a dead merc each change it.
    int red = view_as<int>(TFTeam_Red);
    int blu = view_as<int>(TFTeam_Blue);
    int heavy = view_as<int>(TFClass_Heavy);
    AssertTrue("merc and robot differ", RenownRadarState(RENOWN_RADAR_MERC, blu, heavy, true) != RenownRadarState(RENOWN_RADAR_ROBOT, blu, heavy, true));
    AssertTrue("giant differs", RenownRadarState(RENOWN_RADAR_ROBOT, blu, heavy, true) != RenownRadarState(RENOWN_RADAR_ROBOT, blu, heavy, false));
    AssertTrue("death differs", RenownRadarState(RENOWN_RADAR_MERC, red, heavy, true) != RenownRadarState(RENOWN_RADAR_MERC, red, heavy, false));
    AssertTrue("team differs", RenownRadarState(RENOWN_RADAR_MERC, red, heavy, true) != RenownRadarState(RENOWN_RADAR_MERC, blu, heavy, true));

    // A Tank reports on 2% health, a merc width of road, or its death.
    AssertFalse("1% is quiet", HasRenownRadarTankChanged(1000, 990, 0.0, 0.0, 0.0, 0.0));
    AssertTrue("2% reports", HasRenownRadarTankChanged(1000, 980, 0.0, 0.0, 0.0, 0.0));
    AssertTrue("moving reports", HasRenownRadarTankChanged(500, 500, 0.0, 0.0, 0.0, 60.0));
    AssertTrue("death reports", HasRenownRadarTankChanged(10, 0, 0.0, 0.0, 0.0, 0.0));

    // A merc's or robot's health (radar_health.inc): the dead have none.
    AssertEq("a live merc's health", RenownRadarHealth(125, true), 125);
    AssertEq("a dead merc has none", RenownRadarHealth(125, false), 0);
    AssertEq("never below zero", RenownRadarHealth(-40, true), 0);
    AssertEq("never more than the API takes", RenownRadarHealth(2000000000, true), RENOWN_RADAR_HEALTH_MOST);

    // It reports on 2% of the most, and always to or from full or none.
    AssertFalse("the same health is quiet", HasRenownRadarHealthChanged(300, 300, 300));
    AssertFalse("1% is quiet", HasRenownRadarHealthChanged(200, 197, 300));
    AssertTrue("2% reports", HasRenownRadarHealthChanged(200, 194, 300));
    AssertTrue("healing reports", HasRenownRadarHealthChanged(100, 150, 300));
    AssertTrue("the last point to full reports", HasRenownRadarHealthChanged(299, 300, 300));
    AssertTrue("the first point off full reports", HasRenownRadarHealthChanged(300, 299, 300));
    AssertTrue("dying reports", HasRenownRadarHealthChanged(3, 0, 300));
    AssertTrue("coming back reports", HasRenownRadarHealthChanged(0, 1, 300));
    AssertFalse("a scratch on a giant is quiet", HasRenownRadarHealthChanged(4000, 3950, 5000));
    AssertTrue("2% of a giant reports", HasRenownRadarHealthChanged(4000, 3900, 5000));
}
#endif
