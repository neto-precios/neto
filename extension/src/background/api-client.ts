import {
  type ExtractionFailureRequest,
  type HistoryResponse,
  HistoryResponseSchema,
  type LatestResponse,
  LatestResponseSchema,
  type ObservationRequest,
  ObservationResponseSchema,
  type ProductRef,
} from "@neto/shared";
import * as v from "valibot";

export type ApiErrorKind = "unavailable" | "http_error" | "invalid_response";

/** Error de red o de contrato con el contexto necesario para diagnosticarlo (principio V). */
export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly operation: string,
    readonly status: number | null,
    detail: string,
  ) {
    super(`${operation}: ${kind}${status === null ? "" : ` (HTTP ${status})`}: ${detail}`);
    this.name = "ApiError";
  }
}

export interface ApiClientDeps {
  fetch: typeof fetch;
  apiOrigin: string;
}

interface RawResponse {
  status: number;
  headers: Headers;
  body: unknown;
}

export function createApiClient(deps: ApiClientDeps) {
  const base = deps.apiOrigin.replace(/\/+$/, "");

  async function send(operation: string, path: string, init?: RequestInit): Promise<RawResponse> {
    let response: Response;
    try {
      response = await deps.fetch(`${base}${path}`, init);
    } catch (error) {
      throw new ApiError(
        "unavailable",
        operation,
        null,
        error instanceof Error ? error.message : String(error),
      );
    }
    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        throw new ApiError("invalid_response", operation, response.status, "el cuerpo no es JSON");
      }
    }
    return { status: response.status, headers: response.headers, body };
  }

  function validate<S extends v.GenericSchema>(operation: string, schema: S, raw: RawResponse) {
    const result = v.safeParse(schema, raw.body);
    if (result.success) return result.output as v.InferOutput<S>;
    const detail = result.issues
      .map((issue) => `${v.getDotPath(issue) ?? "(raíz)"}: ${issue.message}`)
      .join("; ");
    throw new ApiError("invalid_response", operation, raw.status, detail);
  }

  function expectStatus(operation: string, raw: RawResponse, accepted: number[]): void {
    if (!accepted.includes(raw.status)) {
      throw new ApiError(
        "http_error",
        operation,
        raw.status,
        JSON.stringify(raw.body)?.slice(0, 200) ?? "",
      );
    }
  }

  async function getHistory(product: ProductRef, variantKey: string): Promise<HistoryResponse> {
    const query = new URLSearchParams({
      siteId: product.siteId,
      kind: product.kind,
      mlId: product.mlId,
      variantKey,
    });
    const raw = await send("getHistory", `/v1/history?${query}`);
    expectStatus("getHistory", raw, [200]);
    return validate("getHistory", HistoryResponseSchema, raw);
  }

  const postJson = (operation: string, path: string, body: unknown) =>
    send(operation, path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  /** Devuelve el estado HTTP (202 aceptada, 200 duplicada, 429 limitada); otros estados lanzan. */
  async function postObservation(body: ObservationRequest): Promise<202 | 200 | 429> {
    const raw = await postJson("postObservation", "/v1/observations", body);
    expectStatus("postObservation", raw, [202, 200, 429]);
    if (raw.status !== 429) validate("postObservation", ObservationResponseSchema, raw);
    return raw.status as 202 | 200 | 429;
  }

  async function postExtractionFailure(body: ExtractionFailureRequest): Promise<void> {
    const raw = await postJson("postExtractionFailure", "/v1/extraction-failures", body);
    expectStatus("postExtractionFailure", raw, [204]);
  }

  /** Últimos precios de seguimientos: solo IDs de variante, sin ID de instalación (R17). */
  async function getLatest(variantIds: string[]): Promise<LatestResponse> {
    const raw = await postJson("getLatest", "/v1/variants/latest", { variantIds });
    expectStatus("getLatest", raw, [200]);
    return validate("getLatest", LatestResponseSchema, raw);
  }

  return { getHistory, postObservation, postExtractionFailure, getLatest };
}

export type ApiClient = ReturnType<typeof createApiClient>;
