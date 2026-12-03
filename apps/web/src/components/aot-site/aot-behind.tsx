import Image from "next/image";

import { BEHIND_STEPS, MUST_DOS } from "./aot-facts-more";

// How a normal TF2 map turns into Mann vs. Machine (five numbered steps on a
// blueprint sheet), then the must-dos: the Renown rules that come along on
// every stop, each with its medal.

export function AotBehind() {
	return (
		<section aria-labelledby="behind-title" className="aot-section aot-behind">
			<p className="aot-kicker">Meanwhile, behind the scenes</p>
			<h2 className="aot-h2" id="behind-title">
				How Teufort becomes a battlefield
			</h2>
			<p className="aot-behind__lede">
				Valve built these maps for capture the flag, control points, king of the
				hill and payload. Here is what happens in the second they load.
			</p>
			<ol className="aot-behind__steps">
				{BEHIND_STEPS.map((step) => (
					<li key={step.title}>
						<h3>{step.title}</h3>
						<p>{step.body}</p>
					</li>
				))}
			</ol>
		</section>
	);
}

export function AotMustDos() {
	return (
		<section aria-labelledby="must-title" className="aot-section aot-must">
			<p className="aot-kicker">There's a lot going on around here</p>
			<h2 className="aot-h2" id="must-title">
				The must-dos of Teufort
			</h2>
			<ul className="aot-must__list">
				{MUST_DOS.map((item) => (
					<li key={item.title}>
						<Image
							alt=""
							className="aot-must__art"
							height={96}
							loading="lazy"
							src={item.art}
							width={96}
						/>
						<h3>{item.title}</h3>
						<p>{item.body}</p>
					</li>
				))}
			</ul>
		</section>
	);
}
