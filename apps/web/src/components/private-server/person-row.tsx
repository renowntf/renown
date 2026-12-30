import type { ReactNode } from "react";

import { Face } from "../portal/party-parts";

/** One merc in a list of the private server page: picture, name, buttons. */
export function PersonRow({
	children,
	image,
	name,
	note,
}: Readonly<{
	children?: ReactNode;
	image: string | null;
	name: string;
	note?: string;
}>) {
	return (
		<li className="pt-friend">
			<Face image={image} name={name} size={40} />
			<span className="pt-friend__name">
				<b>{name}</b>
				{note ? <small>{note}</small> : null}
			</span>
			{children}
		</li>
	);
}
