// The Rosette, the mark of the logo: an award rosette that reads as an R.
// It is drawn in the page, not loaded as a picture, so it takes the colour of
// the text around it. The outline is the one in
// public/assets/renown/logo/rosette.svg. That file cuts the star out with a
// mask; here the star is one more outline, wound against the disc, so two
// marks on a page never share a mask's name.

import "../../styles/logo-mark.css";

/** The two ribbon tails, then the pleated disc. */
const BODY =
	"M104 196 L204 196 L204 480 L154 434 L104 480 Z M250 300 L354 300 L444 480 L388 434 L340 480 Z M262 20 L267.7 20.9 L273.3 23.6 L278.6 27.6 L283.5 32.4 L288.2 37.4 L292.7 41.8 L297.2 45.2 L301.9 47.2 L306.9 47.8 L312.5 47.1 L318.6 45.5 L325.1 43.6 L331.8 41.9 L338.4 41 L344.6 41.5 L350 43.6 L354.5 47.3 L358 52.3 L360.6 58.5 L362.4 65.1 L364 71.7 L365.7 77.8 L367.8 83 L370.9 87.1 L375 90.2 L380.2 92.3 L386.3 94 L392.9 95.6 L399.5 97.4 L405.7 100 L410.7 103.5 L414.4 108 L416.5 113.4 L417 119.6 L416.1 126.2 L414.4 132.9 L412.5 139.4 L410.9 145.5 L410.2 151.1 L410.8 156.1 L412.8 160.8 L416.2 165.3 L420.6 169.8 L425.6 174.5 L430.4 179.4 L434.4 184.7 L437.1 190.3 L438 196 L437.1 201.7 L434.4 207.3 L430.4 212.6 L425.6 217.5 L420.6 222.2 L416.2 226.7 L412.8 231.2 L410.8 235.9 L410.2 240.9 L410.9 246.5 L412.5 252.6 L414.4 259.1 L416.1 265.8 L417 272.4 L416.5 278.6 L414.4 284 L410.7 288.5 L405.7 292 L399.5 294.6 L392.9 296.4 L386.3 298 L380.2 299.7 L375 301.8 L370.9 304.9 L367.8 309 L365.7 314.2 L364 320.3 L362.4 326.9 L360.6 333.5 L358 339.7 L354.5 344.7 L350 348.4 L344.6 350.5 L338.4 351 L331.8 350.1 L325.1 348.4 L318.6 346.5 L312.5 344.9 L306.9 344.2 L301.9 344.8 L297.2 346.8 L292.7 350.2 L288.2 354.6 L283.5 359.6 L278.6 364.4 L273.3 368.4 L267.7 371.1 L262 372 L256.3 371.1 L250.7 368.4 L245.4 364.4 L240.5 359.6 L235.8 354.6 L231.3 350.2 L226.8 346.8 L222.1 344.8 L217.1 344.2 L211.5 344.9 L205.4 346.5 L198.9 348.4 L192.2 350.1 L185.6 351 L179.4 350.5 L174 348.4 L169.5 344.7 L166 339.7 L163.4 333.5 L161.6 326.9 L160 320.3 L158.3 314.2 L156.2 309 L153.1 304.9 L149 301.8 L143.8 299.7 L137.7 298 L131.1 296.4 L124.5 294.6 L118.3 292 L113.3 288.5 L109.6 284 L107.5 278.6 L107 272.4 L107.9 265.8 L109.6 259.1 L111.5 252.6 L113.1 246.5 L113.8 240.9 L113.2 235.9 L111.2 231.2 L107.8 226.7 L103.4 222.2 L98.4 217.5 L93.6 212.6 L89.6 207.3 L86.9 201.7 L86 196 L86.9 190.3 L89.6 184.7 L93.6 179.4 L98.4 174.5 L103.4 169.8 L107.8 165.3 L111.2 160.8 L113.2 156.1 L113.8 151.1 L113.1 145.5 L111.5 139.4 L109.6 132.9 L107.9 126.2 L107 119.6 L107.5 113.4 L109.6 108 L113.3 103.5 L118.3 100 L124.5 97.4 L131.1 95.6 L137.7 94 L143.8 92.3 L149 90.2 L153.1 87.1 L156.2 83 L158.3 77.8 L160 71.7 L161.6 65.1 L163.4 58.5 L166 52.3 L169.5 47.3 L174 43.6 L179.4 41.5 L185.6 41 L192.2 41.9 L198.9 43.6 L205.4 45.5 L211.5 47.1 L217.1 47.8 L222.1 47.2 L226.8 45.2 L231.3 41.8 L235.8 37.4 L240.5 32.4 L245.4 27.6 L250.7 23.6 L256.3 20.9 Z";

/** The star, wound the other way round, so it is left out of the fill. */
const STAR =
	"M262 108 L239.7 169.3 L174.5 171.6 L225.9 211.7 L207.9 274.4 L262 238 L316.1 274.4 L298.1 211.7 L349.5 171.6 L284.3 169.3 Z";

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
