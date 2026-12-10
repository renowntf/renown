import QRCode from "qrcode";
import { useMemo } from "react";

/**
 * The otpauth:// URI as a QR code, drawn as one SVG path from the code's
 * module grid: no canvas, no image, renders the same on the server.
 */
export function QrCode({ label, value }: { label: string; value: string }) {
	const { path, size } = useMemo(() => {
		const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
		let d = "";
		for (let row = 0; row < modules.size; row += 1) {
			for (let col = 0; col < modules.size; col += 1) {
				if (modules.get(row, col)) {
					d += `M${col} ${row}h1v1h-1z`;
				}
			}
		}
		return { path: d, size: modules.size };
	}, [value]);
	const quiet = 2;
	const box = size + quiet * 2;
	return (
		<svg
			aria-label={label}
			className="rn-sec__qr"
			role="img"
			shapeRendering="crispEdges"
			viewBox={`${-quiet} ${-quiet} ${box} ${box}`}
		>
			<rect fill="#fffaf0" height={box} width={box} x={-quiet} y={-quiet} />
			<path d={path} fill="#2a2725" />
		</svg>
	);
}
