const UNSAFE_NAME_CHARACTERS = /[^A-Za-z0-9._-]+/g;
const TRAILING_UNDERSCORES = /_+$/;

/**
 * A components.schemas key for a TypeScript type name. OpenAPI keys allow
 * letters, digits, ".", "-" and "_" only, so a generic such as
 * `Partial<Foo>` becomes `Partial_Foo`.
 */
export function componentName(typeName: string): string {
	return typeName
		.replace(UNSAFE_NAME_CHARACTERS, "_")
		.replace(TRAILING_UNDERSCORES, "");
}
