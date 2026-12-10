import { SkelLines } from "./skeleton-bars";

/** The sign-in form while the session is checked: the form's shape (two
 * fields and the button), no spinner. */
export default function Loader() {
	return (
		<SkelLines
			className="pt-8"
			height={40}
			label="Checking your sign-in"
			widths={["100%", "100%", "45%"]}
		/>
	);
}
