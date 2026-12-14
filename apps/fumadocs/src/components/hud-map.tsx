// A map of the TF2 screen with the places a Renown game server writes on it,
// for the Game modes page. It draws no game art: TF2's own parts are plain
// grey plates, and each Renown line is a numbered pin at the spot the
// plugin puts it (the SetHudTextParams x and y in
// game/tf/addons/sourcemod/scripting/renown/, where -1 means centred).
// The legend under the map says what each pin shows, so the map stays
// readable on a phone.

interface Plate {
	/** Left, top, width and height as parts of the screen. */
	box: readonly [number, number, number, number];
	label: string;
}

interface Pin {
	/** What the line shows and when. */
	about: string;
	/** Drawn centred on the screen (the plugin's x of -1). */
	centred?: true;
	title: string;
	/** Where the plugin draws it as parts of the screen. A centred pin's x
	 * only steps the timer and the line under it apart, as they sit close. */
	x: number;
	y: number;
}

/** TF2's own HUD, for orientation only. */
const PLATES: readonly Plate[] = [
	{ box: [0.36, 0.02, 0.28, 0.06], label: "MvM wave bar" },
	{ box: [0.02, 0.58, 0.3, 0.16], label: "Chat" },
	{ box: [0.02, 0.82, 0.13, 0.14], label: "Health" },
	{ box: [0.83, 0.82, 0.15, 0.14], label: "Ammo" },
];

/** Renown's lines, in the order of the legend. */
const PINS: readonly Pin[] = [
	{
		about:
			"Timed runs only. The run time to the millisecond and the gap to your own best at the last split, green when ahead and red when behind. !hud or !timer hides it.",
		centred: true,
		title: "Run timer",
		x: 0.47,
		y: 0.11,
	},
	{
		about:
			"One line under the timer: the Raid or Escort clock and its objective, or the Gauntlet's wave, Spare Parts and threat.",
		centred: true,
		title: "Objective or Gauntlet line",
		x: 0.53,
		y: 0.15,
	},
	{
		about:
			"Expeditions: the threat out of its ceiling, how many robots fight at once, and your own session's waves and stars.",
		title: "Threat line",
		x: 0.015,
		y: 0.3,
	},
	{
		about:
			"TF2's hint box: contract progress, XP from picked-up credits, the ready-up count and other short notes.",
		centred: true,
		title: "Hints",
		x: 0.5,
		y: 0.72,
	},
	{
		about:
			"While you stand on a grave or by the downed Civilian: who you are reviving and a bar of how far along. The downed merc sees who is reviving them.",
		centred: true,
		title: "Revive progress",
		x: 0.5,
		y: 0.82,
	},
	{
		about:
			"Invasion, robot side only: the robot team's credits. BLU has no MvM money panel, so they sit next to health.",
		title: "Robot credits",
		x: 0.17,
		y: 0.86,
	},
];

const percent = (part: number) => `${(part * 100).toFixed(1)}%`;

export function HudMap() {
	return (
		<figure className="rn-hud-map">
			<div
				aria-label="Where Renown's lines sit on the TF2 screen"
				className="rn-hud-map__screen"
				role="img"
			>
				{PLATES.map((plate) => (
					<span
						className="rn-hud-map__plate"
						key={plate.label}
						style={{
							height: percent(plate.box[3]),
							left: percent(plate.box[0]),
							top: percent(plate.box[1]),
							width: percent(plate.box[2]),
						}}
					>
						{plate.label}
					</span>
				))}
				{PINS.map((pin, index) => (
					<span
						className="rn-hud-map__pin"
						data-centred={pin.centred ? "" : undefined}
						key={pin.title}
						style={{ left: percent(pin.x), top: percent(pin.y) }}
					>
						{index + 1}
					</span>
				))}
			</div>
			<figcaption>
				<ol className="rn-hud-map__legend">
					{PINS.map((pin) => (
						<li key={pin.title}>
							<strong>{pin.title}.</strong> {pin.about}
						</li>
					))}
				</ol>
			</figcaption>
		</figure>
	);
}
