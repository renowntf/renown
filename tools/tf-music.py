# Pulls the site's music out of Team Fortress 2 and encodes it for the web.
#
#   python -I tools/tf-music.py <tf folder> apps/web/public/assets/music
#
# Needs the pip package vpk, and ffmpeg on PATH (or the pip package
# imageio-ffmpeg, whose ffmpeg is used when PATH has none). Every track is
# loudness-matched, so no track is much louder than the one before it, and
# written as 96 kbps stereo MP3, which every browser plays.
# The list of tracks and which season plays them is in
# apps/web/src/components/music-tracks.ts; keep the two in step.

import os
import shutil
import subprocess
import sys
import tempfile

import vpk

# Game file -> site file (without extension).
TRACKS = {f"sound/ui/gamestartup{n}.mp3": f"menu-{n:02d}" for n in range(1, 30)}
TRACKS.update(
    {
        "sound/ui/holiday/gamestartup_saxxy.mp3": "menu-saxxy",
        "sound/ui/holiday/gamestartup_soldier.mp3": "menu-soldier",
        "sound/ui/holiday/gamestartup_halloween.mp3": "halloween-haunted",
        "sound/ui/holiday/gamestartup_halloween1.mp3": "halloween-misfortune",
        "sound/music/bump_in_the_night.wav": "halloween-bump",
        "sound/music/carousel_of_curses.wav": "halloween-carousel",
        "sound/music/mvm_start_wave.wav": "mvm-wave",
        "sound/music/mvm_start_mid_wave.wav": "mvm-mid-wave",
        "sound/music/mvm_start_tank_wave.wav": "mvm-tank-wave",
        "sound/music/mvm_start_last_wave.wav": "mvm-last-wave",
    }
)


def ffmpeg_path():
    found = shutil.which("ffmpeg")
    if found:
        return found
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def main():
    if len(sys.argv) != 3:
        sys.exit("usage: tf-music.py <tf folder> <output folder>")
    tf_folder, out_folder = sys.argv[1], sys.argv[2]
    archive = vpk.open(os.path.join(tf_folder, "tf2_sound_misc_dir.vpk"))
    ffmpeg = ffmpeg_path()
    os.makedirs(out_folder, exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        for game_file, name in TRACKS.items():
            raw = os.path.join(work, name + os.path.splitext(game_file)[1])
            with open(raw, "wb") as handle:
                handle.write(archive.get_file(game_file).read())
            target = os.path.join(out_folder, name + ".mp3")
            subprocess.run(
                [
                    ffmpeg,
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-y",
                    "-i",
                    raw,
                    "-af",
                    "loudnorm=I=-18:TP=-1.5:LRA=11",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    "96k",
                    "-map_metadata",
                    "-1",
                    target,
                ],
                check=True,
            )
            print(f"{name}.mp3 {os.path.getsize(target) // 1024} KB")


if __name__ == "__main__":
    main()
