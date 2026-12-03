// Runs on the TF2 listen server the screenshot tool starts. The tool writes
// ::RenownMapShotsPlans above this text: for each map, the steps to run.
// A step can move the player (origin, angles, fov), switch them to a free
// spectator camera (roam), or run console commands (console). Each step says
// how long to wait before the next one.
//
// TF2 deletes script-made entities when a round restarts, which happens just
// after the player joins. So the progress lives in the root table and the
// entity that ticks is made again on every round start.

if (!("RenownMapShots" in getroottable()))
{
	local mapName = GetMapName()
	::RenownMapShots <- {
		map = mapName,
		steps = (mapName in ::RenownMapShotsPlans) ? ::RenownMapShotsPlans[mapName] : null,
		index = 0,
		active = false,
		waited = 0.0,
		started = false,
	}

	::RenownMapShotsHost <- function()
	{
		local player = GetListenServerHost()
		if (player == null || !player.IsValid())
			return null
		return player
	}

	::RenownMapShotsRoam <- function(player)
	{
		// 7 is TF2's free roaming spectator mode.
		if (NetProps.GetPropInt(player, "m_iObserverMode") != 7)
		{
			NetProps.SetPropInt(player, "m_iObserverMode", 7)
			NetProps.SetPropEntity(player, "m_hObserverTarget", null)
		}
		player.SetMoveType(10, 0) // MOVETYPE_OBSERVER
	}

	::RenownMapShotsTick <- function()
	{
		local state = ::RenownMapShots
		local player = ::RenownMapShotsHost()
		if (player == null)
			return 0.5
		// Wait for the player to be in the game; do not wait forever if the
		// event never comes.
		if (!state.started)
		{
			if (!state.active && state.waited < 45.0)
			{
				state.waited += 0.5
				return 0.5
			}
			state.started = true
			printl("RENOWN_MAPSHOTS start " + state.map + (state.active ? "" : " (no activate event)"))
			return 6.0
		}
		if (state.index >= state.steps.len())
			return 10.0

		local step = state.steps[state.index]
		state.index++
		if ("roam" in step)
		{
			SendToConsole("spec_mode 7")
			::RenownMapShotsRoam(player)
		}
		if ("origin" in step)
		{
			::RenownMapShotsRoam(player)
			local target = Vector(step.origin[0], step.origin[1], step.origin[2])
			// Cameras give the eye position; the player is moved by origin.
			if ("eye" in step)
				target = target - (player.EyePosition() - player.GetOrigin())
			player.SetAbsOrigin(target)
			player.SetAbsVelocity(Vector(0, 0, 0))
			player.SnapEyeAngles(QAngle(step.angles[0], step.angles[1], step.angles[2]))
			NetProps.SetPropInt(player, "m_iFOV", step.fov)
		}
		if ("console" in step)
			SendToConsole(step.console)
		local eye = player.EyePosition()
		printl("RENOWN_MAPSHOTS step " + state.index + "/" + state.steps.len() + " team " + player.GetTeam() +
			" mode " + NetProps.GetPropInt(player, "m_iObserverMode") + " eye " + eye.x + " " + eye.y + " " + eye.z)
		return step.wait
	}

	::RenownMapShotsDriver <- function()
	{
		if (Entities.FindByName(null, "renown_mapshots") != null)
			return
		local driver = SpawnEntityFromTable("logic_relay", { targetname = "renown_mapshots" })
		driver.ValidateScriptScope()
		driver.GetScriptScope().Tick <- function() { return ::RenownMapShotsTick() }
		AddThinkToEnt(driver, "Tick")
	}

	if (::RenownMapShots.steps == null)
	{
		printl("RENOWN_MAPSHOTS no plan for " + mapName)
	}
	else
	{
		::RenownMapShotsEvents <- {
			// Fired when the local player has finished loading and is in the game.
			OnGameEvent_player_activate = function(params)
			{
				::RenownMapShots.active = true
				::RenownMapShotsDriver()
			}
			OnGameEvent_teamplay_round_start = function(params) { ::RenownMapShotsDriver() }
			OnGameEvent_player_spawn = function(params) { ::RenownMapShotsDriver() }
		}
		try { __CollectGameEventCallbacks(::RenownMapShotsEvents) }
		catch (error) { printl("RENOWN_MAPSHOTS no events: " + error) }
		::RenownMapShotsDriver()
		printl("RENOWN_MAPSHOTS ready " + mapName + ", " + ::RenownMapShots.steps.len() + " steps")
	}
}
