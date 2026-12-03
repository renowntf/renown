"use client";

// The sound part of the system menu: sound on or off, the Master, Music and
// Effects levels, and the track playing now with a way to skip it. Like TF2's
// audio options, each level is a slider from 0 to 100.

import { useRef } from "react";

import { skipMusic, useMusicNow } from "../music";
import { playSound } from "../sound";
import { SoundToggle } from "../sound-board";
import {
	SOUND_CHANNELS,
	type SoundChannel,
	setSoundLevel,
	useSoundSettings,
} from "../sound-settings";

const LABELS: Record<SoundChannel, string> = {
	effects: "Effects",
	master: "Master",
	music: "Music",
};

/** A test click at most this often while an Effects or Master slider moves. */
const PREVIEW_GAP_MS = 90;

function LevelSlider({ channel }: { channel: SoundChannel }) {
	const settings = useSoundSettings();
	const lastPreview = useRef(0);
	const value = Math.round(settings[channel] * 100);
	const id = `sm-level-${channel}`;
	return (
		<div className="sm__level">
			<label htmlFor={id}>{LABELS[channel]}</label>
			<input
				aria-valuetext={`${value}%`}
				data-testid={`sound-level-${channel}`}
				disabled={settings.muted}
				id={id}
				max={100}
				min={0}
				onChange={(event) => {
					setSoundLevel(channel, Number(event.currentTarget.value) / 100);
					// So the level is heard while it is set. Music is its own test.
					const now = performance.now();
					if (
						channel !== "music" &&
						now - lastPreview.current > PREVIEW_GAP_MS
					) {
						lastPreview.current = now;
						playSound("tab");
					}
				}}
				step={1}
				style={{ "--sm-fill": `${value}%` } as React.CSSProperties}
				type="range"
				value={value}
			/>
			<output htmlFor={id}>{value}</output>
		</div>
	);
}

function NowPlaying() {
	const settings = useSoundSettings();
	const { playing, track } = useMusicNow();
	const off = settings.muted || settings.music === 0 || settings.master === 0;
	let line = "Starts with your first click";
	if (off) {
		line = "Music is off";
	} else if (track) {
		line = track.title;
	}
	return (
		<div className="sm__track" data-testid="music-now">
			<span aria-hidden="true" className="sm__note">
				♪
			</span>
			<span className="sm__track-name">
				{playing && !off ? <small>Now playing</small> : null}
				{line}
			</span>
			<button
				className="rn-btn sm__skip"
				data-testid="music-skip"
				disabled={off}
				onClick={skipMusic}
				type="button"
			>
				Skip
			</button>
		</div>
	);
}

export function SoundSettingsPanel() {
	const { muted } = useSoundSettings();
	return (
		<section aria-label="Sound" className="sm__sound">
			<div className="sm__switch">
				<SoundToggle />
				<span>{muted ? "Sound is off" : "Sound is on"}</span>
			</div>
			{SOUND_CHANNELS.map((channel) => (
				<LevelSlider channel={channel} key={channel} />
			))}
			<NowPlaying />
		</section>
	);
}
