#if defined _RENOWN_NUMBERS_INCLUDED
    #endinput
#endif
#define _RENOWN_NUMBERS_INCLUDED

// Pure integer rules shared by the stores and the API readers. No state, no
// IO. Included once from renown.sp, right after names.inc.

// current + amount, held at the int maximum instead of wrapping.
int SaturatingAdd(int current, int amount)
{
    if (amount > 0 && current > 2147483647 - amount) return 2147483647;
    return current + amount;
}

// A count from a cookie or an answer, kept within 0..max. A stock: a build
// without REST in Pawn reads no answers.
stock int ClampRenownCount(int value, int max)
{
    if (value < 0)
    {
        return 0;
    }
    return value > max ? max : value;
}
