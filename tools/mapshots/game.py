# Starts the TF2 game client for the screenshot tool and waits for it.
#
# The game runs from its own small game folder that mounts TF2's files but
# none of the player's own: no custom HUDs, no autoexec, and its settings and
# screenshots are written there, so the player's TF2 is never touched.

import ctypes
import os
import subprocess
import time
import winreg

from .plan import HEIGHT, WIDTH

GAMEINFO = """"GameInfo"
{
	game	"Team Fortress 2"
	type multiplayer_only
	nomodels 1
	nohimodel 1
	GameData	"tf.fgd"

	FileSystem
	{
		SteamAppId				440
		SearchPaths
		{
			game+mod+mod_write+default_write_path+game_write	|gameinfo_path|.
			game_lv				tf/tf2_lv.vpk
			game+mod			tf/tf2_textures.vpk
			game+mod			tf/tf2_sound_vo_english.vpk
			game+mod			tf/tf2_sound_misc.vpk
			game+mod+vgui		tf/tf2_misc.vpk
			game				|all_source_engine_paths|hl2/hl2_textures.vpk
			game				|all_source_engine_paths|hl2/hl2_sound_vo_english.vpk
			game				|all_source_engine_paths|hl2/hl2_sound_misc.vpk
			game+vgui			|all_source_engine_paths|hl2/hl2_misc.vpk
			platform+vgui			|all_source_engine_paths|platform/platform_misc.vpk
			game				tf
			gamebin				tf/bin
			game				|all_source_engine_paths|hl2
			platform			|all_source_engine_paths|platform
		}
	}
}
"""

AUTOEXEC = "\n".join([
    "sv_cheats 1", "sv_lan 1", "con_enable 1", "fps_max 60", "engine_no_focus_sleep 0", "volume 0",
    "voice_enable 0", "cl_disablehtmlmotd 1", "cl_showhelp 0", "cl_cloud_settings 0", "fov_desired 90",
    "mat_picmip -1", "mat_forceaniso 16", "r_lod 0", "mat_motion_blur_enabled 0", "tf_mm_strict 0",
    "mp_waitingforplayers_cancel 1", "",
])

LISTEN_SERVER = "sv_cheats 1\nscript_execute renown_mapshots\n"


def write_game_folder(folder, script):
    for sub in ("cfg", os.path.join("scripts", "vscripts"), "screenshots"):
        os.makedirs(os.path.join(folder, sub), exist_ok=True)
    files = {
        "gameinfo.txt": GAMEINFO,
        os.path.join("cfg", "autoexec.cfg"): AUTOEXEC,
        os.path.join("cfg", "listenserver.cfg"): LISTEN_SERVER,
        os.path.join("scripts", "vscripts", "renown_mapshots.nut"): script,
    }
    for name, text in files.items():
        with open(os.path.join(folder, name), "w", newline="\n") as handle:
            handle.write(text)
    for name in os.listdir(os.path.join(folder, "screenshots")):
        os.remove(os.path.join(folder, "screenshots", name))
    log = os.path.join(folder, "console.log")
    if os.path.exists(log):
        os.remove(log)
    return log


def steam_user():
    """The signed-in Steam user, or 0. Steam leaves its last values in the
    registry when it is closed hard, so the process must be alive too."""
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam\ActiveProcess") as key:
            user = int(winreg.QueryValueEx(key, "ActiveUser")[0])
            pid = int(winreg.QueryValueEx(key, "pid")[0])
    except OSError:
        return 0
    if not user or not pid:
        return 0
    listed = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"], capture_output=True, text=True)
    return user if "steam" in listed.stdout.lower() else 0


def ensure_steam(seconds=180):
    """TF2 only starts with Steam running and signed in."""
    if steam_user():
        return True
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
            exe = winreg.QueryValueEx(key, "SteamExe")[0]
    except OSError:
        return False
    subprocess.Popen([exe, "-silent"])
    deadline = time.time() + seconds
    while time.time() < deadline:
        time.sleep(3)
        if steam_user():
            time.sleep(10)
            return True
    return False


def off_screen_x():
    """Just right of every display, so the game window covers nothing."""
    user32 = ctypes.windll.user32
    return user32.GetSystemMetrics(76) + user32.GetSystemMetrics(78) + 64


def read_log(log):
    try:
        with open(log, "r", encoding="latin-1") as handle:
            return handle.read()
    except OSError:
        return ""


def run_game(game_root, folder, log, first_map, maps, visible, per_map_seconds):
    """Runs the session. Returns the maps whose script reported done."""
    exe = os.path.join(game_root, "tf_win64.exe")
    if not os.path.exists(exe):
        exe = os.path.join(game_root, "tf.exe")
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = 4  # shown, but the window in front stays in front
    process = subprocess.Popen([
        exe, "-game", folder, "-steam", "-insecure", "-novid", "-nojoy", "-nosound", "-nosteamcontroller",
        "-windowed", "-noborder", "-w", str(WIDTH), "-h", str(HEIGHT),
        "-x", "0" if visible else str(off_screen_x()), "-y", "0", "-condebug",
        "+maxplayers", "32", "+sv_cheats", "1", "+map", first_map,
    ], cwd=game_root, startupinfo=startup)
    done = []
    seen = 0
    quiet_since = time.time()
    # TF2 can take a quarter of an hour to start and load a map on a slow PC,
    # with long silent stretches in its log, so the limits are generous.
    deadline = time.time() + 2400 + per_map_seconds * len(maps)
    quiet_limit = 1200
    try:
        while process.poll() is None and time.time() < deadline:
            time.sleep(2)
            text = read_log(log)
            if len(text) != seen:
                seen = len(text)
                quiet_since = time.time()
            for name in maps:
                if name not in done and f"RENOWN_MAPSHOTS_DONE {name}" in text:
                    done.append(name)
                    print(f"{name}: pictures taken", flush=True)
            if time.time() - quiet_since > quiet_limit:
                print(f"the game wrote nothing to its log for {quiet_limit // 60} minutes; closing it", flush=True)
                break
        if process.poll() is None:
            # Give "quit" a moment, then close it.
            try:
                process.wait(timeout=20)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=30)
    finally:
        if process.poll() is None:
            process.kill()
    return done
