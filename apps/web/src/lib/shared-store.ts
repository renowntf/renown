// A value kept once per page and shared by every component that reads it
// through useSyncExternalStore: `get` and `subscribe` go straight into it.

export class Store<T> {
	private value: T;
	private readonly listeners = new Set<() => void>();

	constructor(value: T) {
		this.value = value;
	}

	get = (): T => this.value;

	set = (next: T): void => {
		if (next === this.value) {
			return;
		}
		this.value = next;
		for (const listener of this.listeners) {
			listener();
		}
	};

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};
}
