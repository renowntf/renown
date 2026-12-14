"use client";

// Low performance mode in the system menu: the coin switch, as for sound and
// snow, and one line under it saying why the device turned it on, or what
// it does. A choice made here beats the device; "Use automatic" hands it
// back (lib/low-perf).

import { lowPerfLine } from "@/lib/low-perf/detect";
import { lowPerfOn, setLowPerfChoice, useLowPerf } from "@/lib/low-perf/store";

function switchLowPerf() {
	setLowPerfChoice(lowPerfOn() ? "off" : "on");
}

function leaveToDevice() {
	setLowPerfChoice(null);
}

export function LowPerfSetting() {
	const state = useLowPerf();
	const { on } = state;
	return (
		<section aria-label="Low performance mode" className="sm__perf">
			<div className="sm__switch">
				<button
					aria-label={
						on
							? "Low performance mode is on. Turn it off"
							: "Low performance mode is off. Turn it on"
					}
					aria-pressed={on}
					className={`rn-sound ${on ? "" : "is-off"}`}
					data-testid="low-perf-toggle"
					onClick={switchLowPerf}
					title={on ? "Low performance on" : "Low performance off"}
					type="button"
				>
					{/* A gauge with its needle down low. */}
					<svg aria-hidden="true" viewBox="0 0 24 24">
						<path
							className="rn-sound__mark"
							d="M3.5 17a8.5 8.5 0 1 1 17 0M12 17 7 12.5"
						/>
						<circle cx="12" cy="17" r="2" />
					</svg>
				</button>
				<span>{on ? "Low performance is on" : "Low performance is off"}</span>
			</div>
			<p className="sm__perf-line" data-testid="low-perf-line">
				<span>{lowPerfLine(state)}</span>
				{state.choice ? (
					<button
						className="sm__perf-auto"
						data-testid="low-perf-auto"
						onClick={leaveToDevice}
						type="button"
					>
						Use automatic
					</button>
				) : null}
			</p>
		</section>
	);
}
