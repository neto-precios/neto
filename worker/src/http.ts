import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import * as v from "valibot";

export function errorResponse(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
) {
  return c.json({ error: { code, message } }, status);
}

/** Resume los fallos de Valibot en un texto con la ruta de cada campo (principio V). */
export function describeIssues(issues: readonly v.BaseIssue<unknown>[]): string {
  return issues
    .slice(0, 5)
    .map((issue) => `${v.getDotPath(issue) ?? "(raíz)"}: ${issue.message}`)
    .join("; ");
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; response: Response };

export async function parseJsonBody<S extends v.GenericSchema>(
  c: Context,
  schema: S,
): Promise<Parsed<v.InferOutput<S>>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return {
      ok: false,
      response: errorResponse(c, 400, "invalid_request", "El cuerpo no es JSON válido"),
    };
  }
  return parseValue(c, schema, body);
}

export function parseValue<S extends v.GenericSchema>(
  c: Context,
  schema: S,
  value: unknown,
): Parsed<v.InferOutput<S>> {
  const result = v.safeParse(schema, value);
  if (result.success) return { ok: true, value: result.output };
  return {
    ok: false,
    response: errorResponse(c, 400, "invalid_request", describeIssues(result.issues)),
  };
}

/** Usa `waitUntil` cuando hay contexto de ejecución (producción); si no (pruebas), espera. */
export async function runInBackground(c: Context, task: Promise<unknown>): Promise<void> {
  let ctx: { waitUntil(promise: Promise<unknown>): void } | undefined;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = undefined; // Hono lanza si la petición no trae ExecutionContext.
  }
  if (ctx) ctx.waitUntil(task);
  else await task;
}
