// The API of Updater (updater.smx), the SourceMod plugin by GoD-Tony that
// keeps plugins current from an update file on the web. The same natives and
// forwards as its own updater.inc, and as the forks that read the same update
// file. Include it with REQUIRE_PLUGIN undefined and the natives are
// optional: a plugin then loads on servers without Updater too.
#if defined _updater_included
  #endinput
#endif
#define _updater_included

/**
 * Adds the calling plugin to Updater, or changes its URL if it was added.
 *
 * @param url    URL of the plugin's update file.
 */
native void Updater_AddPlugin(const char[] url);

/**
 * Removes the calling plugin from Updater. Not needed in OnPluginEnd.
 */
native void Updater_RemovePlugin();

/**
 * Checks the calling plugin for an update now.
 *
 * @return       True if a check started.
 * @error        The plugin was not added to Updater.
 */
native bool Updater_ForceUpdate();

/**
 * Before Updater checks the plugin for an update.
 *
 * @return       Plugin_Handled to skip the check.
 */
forward Action Updater_OnPluginChecking();

/**
 * Before Updater downloads an update of the plugin.
 *
 * @return       Plugin_Handled to skip the download.
 */
forward Action Updater_OnPluginDownloading();

/**
 * The update's files are downloaded and about to replace the old ones.
 */
forward void Updater_OnPluginUpdating();

/**
 * The update's files replaced the old ones. Safe to reload the plugin.
 */
forward void Updater_OnPluginUpdated();

public SharedPlugin __pl_updater =
{
    name = "updater",
    file = "updater.smx",
#if defined REQUIRE_PLUGIN
    required = 1,
#else
    required = 0,
#endif
};

#if !defined REQUIRE_PLUGIN
public void __pl_updater_SetNTVOptional()
{
    MarkNativeAsOptional("Updater_AddPlugin");
    MarkNativeAsOptional("Updater_RemovePlugin");
    MarkNativeAsOptional("Updater_ForceUpdate");
}
#endif
