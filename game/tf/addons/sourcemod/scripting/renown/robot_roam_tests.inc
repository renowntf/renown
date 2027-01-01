#if defined _RENOWN_ROBOT_ROAM_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_ROAM_TESTS_INCLUDED

// Unit tests: which runs roam and when a roam marker moves on (robot_roam.inc).
// Included from tests.inc.

public void RenownTest_RobotRoam()
{
    AssertTrue("an Expedition's robots roam", RenownRobotsRoam(RenownObjective_None));
    AssertTrue("the Gauntlet's robots roam", RenownRobotsRoam(RenownObjective_Gauntlet));
    AssertFalse("Raid keeps its marker on a merc", RenownRobotsRoam(RenownObjective_Raid));
    AssertFalse("Escort keeps its marker on the Civilian", RenownRobotsRoam(RenownObjective_Escort));
    AssertFalse("Civilian keeps its markers on the Engineers", RenownRobotsRoam(RenownObjective_Civilian));
    AssertFalse("Fort keeps its marker on the fort", RenownRobotsRoam(RenownObjective_Fort));

    AssertFalse("a marker stays while robots walk to it", ShouldRenownRoamMarkerMove(10.0, 30.0, 1500.0));
    AssertFalse("and while no robot is alive", ShouldRenownRoamMarkerMove(10.0, 30.0, -1.0));
    AssertTrue("a robot reached it", ShouldRenownRoamMarkerMove(10.0, 30.0, RENOWN_ROAM_REACHED - 1.0));
    AssertTrue("its time is up", ShouldRenownRoamMarkerMove(30.0, 30.0, 1500.0));
    AssertTrue("a new marker is placed at once", ShouldRenownRoamMarkerMove(10.0, 0.0, -1.0));

    AssertTrue("a Demoman can be the Sentry Buster", SqWalksToMarker(TFClass_DemoMan));
    AssertTrue("a Scout too", SqWalksToMarker(TFClass_Scout));
    AssertFalse("an Engineer never walks to a marker", SqWalksToMarker(TFClass_Engineer));
    AssertFalse("nor does a Sniper", SqWalksToMarker(TFClass_Sniper));
    AssertFalse("nor a Medic", SqWalksToMarker(TFClass_Medic));
    AssertFalse("nor a Spy", SqWalksToMarker(TFClass_Spy));
}
