#if defined _RENOWN_STORY_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_STORY_RULES_INCLUDED

// The rules of the story prototype (story.inc) alone: no entity, client or
// cvar is read here, so story_tests.inc can check all of them.

enum RenownStoryStep
{
    RenownStory_Off = 0,
    // Talk to the NPC, get his crate, talk to him again.
    RenownStory_Talk,
    RenownStory_Fetch,
    RenownStory_Return,
    RenownStory_Done
};

enum RenownStoryAct
{
    RenownStoryAct_Call = 0,
    RenownStoryAct_Crate
};

enum RenownStoryRefusal
{
    RenownStoryRefusal_None = 0,
    RenownStoryRefusal_Disabled,
    RenownStoryRefusal_Map,
    RenownStoryRefusal_Running,
    RenownStoryRefusal_NoMerc
};

// The step after a merc's act. An act that does not belong to the step
// changes nothing.
RenownStoryStep NextRenownStoryStep(RenownStoryStep step, RenownStoryAct act)
{
    if (step == RenownStory_Talk && act == RenownStoryAct_Call)
    {
        return RenownStory_Fetch;
    }
    if (step == RenownStory_Fetch && act == RenownStoryAct_Crate)
    {
        return RenownStory_Return;
    }
    if (step == RenownStory_Return && act == RenownStoryAct_Call)
    {
        return RenownStory_Done;
    }
    return step;
}

// Why the story cannot start; the first reason counts.
RenownStoryRefusal GetRenownStoryRefusal(bool enabled, bool onMap, bool running, bool merc)
{
    if (!enabled)
    {
        return RenownStoryRefusal_Disabled;
    }
    if (!onMap)
    {
        return RenownStoryRefusal_Map;
    }
    if (running)
    {
        return RenownStoryRefusal_Running;
    }
    return merc ? RenownStoryRefusal_None : RenownStoryRefusal_NoMerc;
}

// Within reach on the ground, and not on another floor.
bool IsRenownStoryNear(const float merc[3], const float target[3], float reach, float height)
{
    float x = merc[0] - target[0];
    float y = merc[1] - target[1];
    return x * x + y * y <= reach * reach && FloatAbs(merc[2] - target[2]) <= height;
}

// How far a spot is from the wanted distance: the lowest is best. -1 for a
// spot nearer than the least distance.
float ScoreRenownStorySpot(float distance, float wanted, float least)
{
    return distance < least ? -1.0 : FloatAbs(distance - wanted);
}
