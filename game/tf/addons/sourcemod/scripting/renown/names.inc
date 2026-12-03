#if defined _RENOWN_NAMES_INCLUDED
    #endinput
#endif
#define _RENOWN_NAMES_INCLUDED

// Pure rules for names and ids that reach a server command, a file path or
// the API: which characters they may hold. No state, no IO.
// Included once from renown.sp, right after http.inc.

// A letter, digit, '_' or '-' in plain ASCII: the characters of a run id.
bool IsRenownIdChar(int character)
{
    return (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9') || character == '_' || character == '-';
}

// Every character that is not an id character becomes '-'.
void SanitizeRunIdentifier(char[] value, int maxlen)
{
    for (int index = 0; index < maxlen && value[index] != '\0'; index++)
    {
        if (!IsRenownIdChar(value[index]))
        {
            value[index] = '-';
        }
    }
}

void LowercaseRenownString(char[] value)
{
    for (int index = 0; value[index] != '\0'; index++)
    {
        value[index] = CharToLower(value[index]);
    }
}

// Not empty, no "..", and only letters, digits and the characters in extra.
bool IsRenownSafeName(const char[] value, const char[] extra)
{
    if (value[0] == '\0' || StrContains(value, "..") != -1)
    {
        return false;
    }
    for (int index = 0; value[index] != '\0'; index++)
    {
        char current = value[index];
        if (!IsCharAlpha(current) && !IsCharNumeric(current) && FindCharInString(extra, current) == -1)
        {
            return false;
        }
    }
    return true;
}

// Popfile names go straight into a server command, so only plain file-name
// characters are accepted.
bool IsRenownSafePopfileName(const char[] value)
{
    return IsRenownSafeName(value, "_-+.");
}

// A map name, which may sit in a folder ("workshop/...").
bool IsRenownSafeMapName(const char[] value)
{
    return IsRenownSafeName(value, "_-./");
}
