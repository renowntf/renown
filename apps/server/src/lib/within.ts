/** What a read gives within this time, else null; the read itself goes on. */
export async function within<Value>(
	read: Promise<Value>,
	ms: number
): Promise<Value | null> {
	const late = Promise.withResolvers<null>();
	const timer = setTimeout(() => late.resolve(null), ms);
	try {
		return await Promise.race([read, late.promise]);
	} finally {
		clearTimeout(timer);
	}
}
