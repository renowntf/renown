// The Rosette, the mark of the logo: an award rosette that reads as an R.
// It is drawn in the page, not loaded as a picture, so it takes the colour of
// the text around it. The outline (rosette-outline.ts) is the one in
// public/assets/renown/logo/rosette.svg. That file cuts the star out with a
// mask; here the star is one more outline, wound against the disc, so two
// marks on a page never share a mask's name.

import "../../styles/logo-mark.css";

import { ROSETTE_BODY as BODY, ROSETTE_STAR as STAR } from "./rosette-outline";

export function RosetteMark({
	className,
	outlined = false,
}: {
	className?: string;
	/** A dark edge all round, as the wordmark has. It also fills the star, so
	 * the picture behind never shows through the mark. */
	outlined?: boolean;
}) {
	// The box is the mark's own ink, so the height given to it is the mark's
	// height. The two numbers are only its size until the styles load.
	return (
		<svg
			aria-hidden="true"
			className={className ? `rn-rosette ${className}` : "rn-rosette"}
			focusable="false"
			height="46"
			viewBox="86 20 358 460"
			width="36"
		>
			{outlined ? <path className="rn-rosette__edge" d={BODY} /> : null}
			<path d={`${BODY} ${STAR}`} fill="currentColor" />
		</svg>
	);
}
