import { z } from 'zod';

export class InvalidInput extends Error {}

export function field(form: FormData, name: string) {
	const value = form.get(name);
	return typeof value === 'string' ? value.trim() : '';
}

export function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
	const parsed = schema.safeParse(value);
	if (!parsed.success) throw new InvalidInput(parsed.error.issues[0].message);
	return parsed.data;
}

export function parseForm<Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>, form: FormData) {
	const values = Object.fromEntries(Object.keys(schema.shape).map((name) => [name, field(form, name)]));
	return parseInput(schema, values);
}

export function nullableField<Schema extends z.ZodType>(schema: Schema) {
	return z.preprocess((value) => value === '' ? null : value, schema.nullable());
}

const titleError = 'Enter a title between 1 and 160 characters.';
export const titleSchema = z.string().min(1, titleError).max(160, titleError);
export const uuidSchema = z.guid('Select an available project or milestone.');
export const optionalUuidSchema = nullableField(uuidSchema);

export function isUuid(value: string) {
	return uuidSchema.safeParse(value).success;
}

export function optionalUuid(form: FormData, name: string) {
	return parseInput(optionalUuidSchema, field(form, name));
}
