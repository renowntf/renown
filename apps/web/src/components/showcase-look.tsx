"use client";

// A showcase item up close (#263): a tap or click on a filled case opens its
// 3D model, large, in a box over the page (the bottom drawer on a phone).
// Drag the model to turn it.

import "../styles/showcase-look.css";

import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaTitle,
} from "@renown/ui/components/credenza";
import { useEffect, useState } from "react";

import { BadgeModel3D } from "./badge-3d/badge-model-3d";
import type { ShowcaseFace } from "./showcase-faces";

export function ShowcaseLook({
	face,
	onClose,
}: {
	face: ShowcaseFace | null;
	onClose: () => void;
}) {
	// The last item stays in the box while it closes.
	const [shown, setShown] = useState(face);
	useEffect(() => {
		if (face) {
			setShown(face);
		}
	}, [face]);
	const item = face ?? shown;
	return (
		<Credenza
			onOpenChange={(open) => {
				if (!open) {
					onClose();
				}
			}}
			open={face !== null}
		>
			<CredenzaContent className="sc-look w-[min(24rem,calc(100vw-2rem))]">
				{item?.model ? (
					<>
						<CredenzaTitle className="sc-look__name">
							{item.label}
						</CredenzaTitle>
						<CredenzaDescription className="sc-look__sub">
							{item.sub}
						</CredenzaDescription>
						<div className="sc-look__stage">
							<BadgeModel3D
								fallback={item.art}
								label={item.label}
								name={item.model}
							/>
						</div>
					</>
				) : null}
			</CredenzaContent>
		</Credenza>
	);
}
