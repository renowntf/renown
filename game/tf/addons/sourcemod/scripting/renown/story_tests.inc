#if defined _RENOWN_STORY_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_STORY_TESTS_INCLUDED

// Tests of the story prototype's rules (story_rules.inc). Test build only:
// story.inc includes it, tests.inc runs it.

#include <testing>

void RunRenownStoryTests()
{
    RunRenownTestSuite("story steps", RenownTest_StorySteps);
    RunRenownTestSuite("story start", RenownTest_StoryStart);
    RunRenownTestSuite("story places", RenownTest_StoryPlaces);
}

public void RenownTest_StorySteps()
{
    AssertEq("a first talk sends the squad for the crate", NextRenownStoryStep(RenownStory_Talk, RenownStoryAct_Call), RenownStory_Fetch);
    AssertEq("the crate sends them back", NextRenownStoryStep(RenownStory_Fetch, RenownStoryAct_Crate), RenownStory_Return);
    AssertEq("the second talk ends the story", NextRenownStoryStep(RenownStory_Return, RenownStoryAct_Call), RenownStory_Done);

    AssertEq("no crate before the first talk", NextRenownStoryStep(RenownStory_Talk, RenownStoryAct_Crate), RenownStory_Talk);
    AssertEq("a talk without the crate changes nothing", NextRenownStoryStep(RenownStory_Fetch, RenownStoryAct_Call), RenownStory_Fetch);
    AssertEq("a second crate changes nothing", NextRenownStoryStep(RenownStory_Return, RenownStoryAct_Crate), RenownStory_Return);
    AssertEq("a talk starts no story", NextRenownStoryStep(RenownStory_Off, RenownStoryAct_Call), RenownStory_Off);
    AssertEq("a finished story stays finished", NextRenownStoryStep(RenownStory_Done, RenownStoryAct_Call), RenownStory_Done);
}

public void RenownTest_StoryStart()
{
    AssertEq("all is well: it starts", GetRenownStoryRefusal(true, true, false, true), RenownStoryRefusal_None);
    AssertEq("off by its cvar", GetRenownStoryRefusal(false, true, false, true), RenownStoryRefusal_Disabled);
    AssertEq("not on another map", GetRenownStoryRefusal(true, false, false, true), RenownStoryRefusal_Map);
    AssertEq("not twice", GetRenownStoryRefusal(true, true, true, true), RenownStoryRefusal_Running);
    AssertEq("not without a living merc", GetRenownStoryRefusal(true, true, false, false), RenownStoryRefusal_NoMerc);
    AssertEq("the cvar is told first", GetRenownStoryRefusal(false, false, true, false), RenownStoryRefusal_Disabled);
}

public void RenownTest_StoryPlaces()
{
    float target[3] = { 100.0, 200.0, 50.0 };
    float merc[3] = { 100.0, 350.0, 50.0 };
    AssertTrue("a merc at the reach is near", IsRenownStoryNear(merc, target, 150.0, 100.0));
    AssertFalse("one past it is not", IsRenownStoryNear(merc, target, 149.0, 100.0));
    merc[2] = 151.0;
    AssertFalse("nor one on another floor", IsRenownStoryNear(merc, target, 150.0, 100.0));
    merc[2] = -50.0;
    AssertTrue("a step down is still near", IsRenownStoryNear(merc, target, 150.0, 100.0));

    AssertTrue("a spot at the wanted distance is best", ScoreRenownStorySpot(400.0, 400.0, 150.0) == 0.0);
    AssertTrue("farther counts against it", ScoreRenownStorySpot(700.0, 400.0, 150.0) == 300.0);
    AssertTrue("nearer too", ScoreRenownStorySpot(300.0, 400.0, 150.0) == 100.0);
    AssertTrue("too near is no spot", ScoreRenownStorySpot(149.0, 400.0, 150.0) < 0.0);
}
