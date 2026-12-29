#if defined _RENOWN_SQ_FRIEND_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_FRIEND_INCLUDED

// The one friendly bot of a side quest in more.inc: the Medic the mercs
// revive, or the Engineer a Sentry Buster is after. It stands still, as the
// protected Engineers do (engineers.inc), and leaves with the side quest.

#define SQ_FRIEND_MEDIC "Mann Co. Medic"
#define SQ_FRIEND_ENGINEER "Mann Co. Engineer"
#define SQ_MEDIC_CLASS_HEALTH 150
// The Medic's place in guard.inc: the first Engineer's, who is never there
// at the same time.
#define SQ_GUARD_FRIEND 0

int g_SqFriendUserId;

// The friend, alive or dead; 0 when there is none.
int SqFriend()
{
    int client = g_SqFriendUserId != 0 ? GetClientOfUserId(g_SqFriendUserId) : 0;
    return client > 0 && IsClientInGame(client) ? client : 0;
}

bool SqFriendStands()
{
    int client = SqFriend();
    return client != 0 && IsPlayerAlive(client);
}

// Returns the bot, 0 when the server has no room for it.
int SqFriendJoin(const char[] name, TFClassType cls, const float origin[3], int health, int classHealth)
{
    SqFriendLeave();
    int bot = CreateFakeClient(name);
    if (bot <= 0 || bot > MaxClients)
    {
        return 0;
    }
    SqMarkFriendlyBot(bot);
    ChangeClientTeam(bot, SqMercTeam());
    TF2_SetPlayerClass(bot, cls, false, true);
    TF2_RespawnPlayer(bot);
    TeleportEntity(bot, origin, NULL_VECTOR, NULL_VECTOR);
    SqSetMaxHealth(bot, health, classHealth);
    if (HasEntProp(bot, Prop_Send, "m_bGlowEnabled"))
    {
        SetEntProp(bot, Prop_Send, "m_bGlowEnabled", 1);
    }
    g_SqFriendUserId = GetClientUserId(bot);
    return bot;
}

void SqFriendLeave()
{
    int bot = SqFriend();
    if (bot != 0 && SqGuardSlot(bot) == SQ_GUARD_FRIEND)
    {
        SqGuardStop(SQ_GUARD_FRIEND);
    }
    g_SqFriendUserId = 0;
    if (bot != 0 && IsFakeClient(bot))
    {
        KickClient(bot, "Side quest over");
    }
}
