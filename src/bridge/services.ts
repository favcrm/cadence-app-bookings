import { ApiError } from "@cadence/screen-ui";
import { assertCurrentScope, requireOperation, type DisplayScope } from "./scope";
import { channel } from "./channel";

type Bag = Record<string, unknown>;

export const SECTIONS = [
  "today",
  "schedule",
  "bookings",
  "services",
  "packages",
  "resources",
] as const;
export type Section = (typeof SECTIONS)[number];

export interface CallArgs {
  "mcp.connections.list": {
    endpoint_url?: string;
  };
  "mcp.connect": {
    endpoint_url?: string;
    name?: string;
    required_scopes?: string[];
    section?: Section;
    connection_id?: string;
  };
  "mcp.call": {
    connection_id: string;
    tool_name: string;
    arguments?: Record<string, unknown>;
    expected_revision?: number;
    idempotency_key?: string;
  };
  "mcp.write": {
    connection_id: string;
    tool_name: string;
    arguments?: Record<string, unknown>;
    expected_revision?: number;
    idempotency_key: string;
  };
  "screen.route.patch": {
    section?: Section;
    view?: "list" | "new";
    record_id?: string | null;
    segment_id?: string | null;
    params?: Readonly<Record<string, string>>;
    replace?: boolean;
  };
}

export const CALL_FIELDS: Record<keyof CallArgs, readonly string[]> = {
  "mcp.connections.list": ["endpoint_url"],
  "mcp.connect": ["endpoint_url", "name", "required_scopes", "section", "connection_id"],
  "mcp.call": ["connection_id", "tool_name", "arguments", "expected_revision", "idempotency_key"],
  "mcp.write": ["connection_id", "tool_name", "arguments", "expected_revision", "idempotency_key"],
  "screen.route.patch": ["section", "view", "record_id", "segment_id", "params", "replace"],
};

export const OPERATIONS = Object.keys(CALL_FIELDS);
export const WRITES: readonly string[] = ["mcp.write", "mcp.connect"];
export const isWrite = (verb: string): boolean => WRITES.includes(verb);

export const WRITE_REQUEST_BUDGET = 49152;
export const REQUEST_BUDGET = 16384;
export const requestBudget = (verb: string): number =>
  isWrite(verb) ? WRITE_REQUEST_BUDGET : REQUEST_BUDGET;

export function cleanArgs(verb: string, args: Bag): Bag {
  const fields = CALL_FIELDS[verb as keyof CallArgs] as readonly string[] | undefined;
  if (!fields || !args || typeof args !== "object" || Array.isArray(args)) {
    throw new ApiError("Unlisted Bookings operation", 400);
  }
  for (const key of Object.keys(args)) {
    if (!fields.includes(key)) {
      throw new ApiError(`Refused Bookings field: ${key}`, 400);
    }
  }
  const value = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));
  if (new TextEncoder().encode(JSON.stringify(value)).length > requestBudget(verb)) {
    throw new ApiError("Bookings request exceeds its operation budget", 413);
  }
  return value;
}

export const onWrite = (f: () => void): (() => void) => channel.onWrite(f);
export const notifyWritten = (): void => {
  channel.notifyWritten();
};

export interface HostCallOptions {
  quiet?: boolean;
  keepAliveOnForbidden?: boolean;
}

export type HostCall = <Verb extends keyof CallArgs>(
  verb: Verb,
  args: CallArgs[Verb],
  options?: HostCallOptions,
) => Promise<unknown>;

export async function serviceCall<Verb extends keyof CallArgs>(
  scope: DisplayScope,
  verb: Verb,
  args: CallArgs[Verb],
  options: boolean | HostCallOptions = false,
): Promise<unknown> {
  assertCurrentScope(scope);
  requireOperation(verb);
  const cleaned = cleanArgs(verb, args as Bag);
  const callOpts: HostCallOptions =
    typeof options === "boolean" ? { quiet: options } : options;
  try {
    return await channel.call(scope, verb, cleaned, callOpts);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const e = err as { status?: number; code?: string };
    const status = typeof e?.status === "number" ? e.status : 500;
    const code = typeof e?.code === "string" ? e.code : "failed";
    const msg = err instanceof Error ? err.message : "Host request failed.";
    throw new ApiError(msg, status, { code });
  }
}

export function clientFor(scope: DisplayScope): HostCall {
  return (verb, args, options) => serviceCall(scope, verb, args, options);
}
