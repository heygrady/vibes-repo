import schemaJson from "../vibes.schema.json" with { type: "json" };

/**
 * A JSON Schema, as far as `vibes.schema.json` uses it. The schema is the one source for the
 * rules; this walks it rather than restating them, so there is no ajv dependency to install.
 */
export interface Schema {
  readonly type?: "object" | "array" | "string" | "number" | "integer" | "boolean";
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly properties?: Readonly<Record<string, Schema>>;
  readonly patternProperties?: Readonly<Record<string, Schema>>;
  readonly additionalProperties?: boolean | Schema;
  readonly required?: readonly string[];
  readonly items?: Schema;
  readonly minimum?: number;
  readonly minLength?: number;
  readonly $ref?: string;
  readonly $defs?: Readonly<Record<string, Schema>>;
  readonly description?: string;
}

export const SCHEMA = schemaJson as Schema;

/** One problem: where (`environments.worker:5090.host`) and what. */
export interface SchemaError {
  readonly path: string;
  readonly message: string;
}

function typeOf(value: unknown): string {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}

function matchesType(value: unknown, type: NonNullable<Schema["type"]>): boolean {
  const actual = typeOf(value);
  return actual === type || (type === "number" && actual === "integer");
}

function resolve(root: Schema, schema: Schema): Schema {
  if (!schema.$ref) return schema;
  const name = schema.$ref.replace(/^#\/\$defs\//, "");
  const found = root.$defs?.[name];
  if (!found) throw new Error(`vibes.schema.json: no $defs/${name}`);
  return resolve(root, found);
}

const join = (path: string, key: string | number) => (path ? `${path}.${key}` : String(key));

function validateObject(
  root: Schema,
  schema: Schema,
  value: Record<string, unknown>,
  path: string,
): SchemaError[] {
  const out: SchemaError[] = [];
  for (const key of schema.required ?? [])
    if (!(key in value)) out.push({ path: join(path, key), message: "is required" });
  for (const [key, child] of Object.entries(value)) {
    const at = join(path, key);
    const named = schema.properties?.[key];
    if (named) {
      out.push(...validate(child, named, at, root));
      continue;
    }
    const pattern = Object.entries(schema.patternProperties ?? {}).find(([p]) =>
      new RegExp(p).test(key),
    );
    if (pattern) out.push(...validate(child, pattern[1], at, root));
    else if (schema.additionalProperties === false)
      out.push({ path: at, message: "is not a known key" });
    else if (typeof schema.additionalProperties === "object")
      out.push(...validate(child, schema.additionalProperties, at, root));
  }
  return out;
}

/** Every way `value` breaks `schema` (default: vibes.schema.json); empty when it is valid. */
export function validate(
  value: unknown,
  given: Schema = SCHEMA,
  path = "",
  root: Schema = SCHEMA,
): SchemaError[] {
  const schema = resolve(root, given);
  const where = path || "(root)";
  if (schema.const !== undefined && value !== schema.const)
    return [{ path: where, message: `must be ${JSON.stringify(schema.const)}` }];
  if (schema.enum && !schema.enum.includes(value))
    return [{ path: where, message: `must be one of ${schema.enum.join(", ")}` }];
  if (schema.type && !matchesType(value, schema.type))
    return [{ path: where, message: `must be ${schema.type}, not ${typeOf(value)}` }];
  if (typeof value === "number" && schema.minimum !== undefined && value < schema.minimum)
    return [{ path: where, message: `must be at least ${schema.minimum}` }];
  if (
    typeof value === "string" &&
    schema.minLength !== undefined &&
    value.length < schema.minLength
  )
    return [{ path: where, message: "must not be empty" }];
  if (Array.isArray(value) && schema.items)
    return value.flatMap((item, i) => validate(item, schema.items, join(path, i), root));
  if (typeOf(value) === "object")
    return validateObject(root, schema, value as Record<string, unknown>, path);
  return [];
}
