// When the toast layer (toast-layer.tsx) goes back on top: after a modal
// dialog opened. A dialog opened with show() is not modal and does not cover
// the toasts, and a dialog that closed leaves the layer where it is.

/** The part of a changed node the toast layer reads. */
interface ChangedNode {
	matches?: (selector: string) => boolean;
	nodeName?: string;
	open?: boolean;
}

/** True when one of the changed nodes is a dialog that is now open as modal. */
export function modalOpened(nodes: readonly unknown[]): boolean {
	return nodes.some((node) => {
		const changed = node as ChangedNode | null;
		return (
			changed?.nodeName === "DIALOG" &&
			changed.open === true &&
			changed.matches?.(":modal") === true
		);
	});
}
