#if defined _SteamWorks_Included
 #endinput
#endif
#define _SteamWorks_Included

// The part of the SteamWorks extension (git132, KyleSanderson/SteamWorks) that
// Renown uses: the server browser's Game column (server_browser.inc). The
// upstream include no longer compiles with SourceMod 1.12's spcomp, so only
// these declarations are kept, with the same names and signatures. The
// extension itself comes from tools/fetch-sourcemod-runtime.ps1 (32-bit
// srcds); without it the native is unbound and Renown runs on.

// Sets the "Game" text the server browser shows for this server. Lasts until
// the server restarts or Steam reconnects (SteamWorks_SteamServersConnected).
native bool SteamWorks_SetGameDescription(const char[] sDesc);

// The server's Steam connection is up, at start and after a drop.
forward void SteamWorks_SteamServersConnected();

public Extension __ext_SteamWorks =
{
	name = "SteamWorks",
	file = "SteamWorks.ext",
#if defined AUTOLOAD_EXTENSIONS
	autoload = 1,
#else
	autoload = 0,
#endif
#if defined REQUIRE_EXTENSIONS
	required = 1,
#else
	required = 0,
#endif
};

#if !defined REQUIRE_EXTENSIONS
public void __ext_SteamWorks_SetNTVOptional()
{
	MarkNativeAsOptional("SteamWorks_SetGameDescription");
}
#endif
