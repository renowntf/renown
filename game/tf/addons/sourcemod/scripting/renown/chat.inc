#if defined _RENOWN_CHAT_INCLUDED
    #endinput
#endif
#define _RENOWN_CHAT_INCLUDED

// The chat voice and its rules live in include/renown_chat.inc, shared with
// the third-party plugins Renown builds. Lines from plugins Renown ships
// prebuilt (and from Attack on Teufort) are restyled in chat_filter.inc.
#include <renown_chat>

// Plays a sound that is already precached in PrecacheRenownSounds to one
// human player only.
void RenownPlayClientSound(int client, const char[] sound)
{
    if (IsRenownChatTarget(client))
    {
        EmitSoundToClient(client, sound);
    }
}
