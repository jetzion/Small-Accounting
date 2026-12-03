/** OpenRouter chat completions with structured (JSON schema) replies. Server-side only. */

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const TIMEOUT_MS = 90_000;

/** A vision model that reads images and PDFs and supports structured outputs. */
export const DEFAULT_MODEL = "anthropic/claude-haiku-5.5";
export const openRouterModel = () => process.env.OPENROUTER_MODEL || DEFAULT_MODEL;

/** The AI call failed. The message is safe to show; `raw` is the provider's reply, if any. */
export class AiError extends Error {
  name = "AiError";
  constructor(
    message: string,
    readonly raw: unknown = null,
  ) {
    super(message);
  }
}

export interface AiReply {
  /** The model that answered, as the provider reports it. */
  model: string;
  /** The whole response body. */
  raw: unknown;
  /** The reply text: JSON that should follow the schema (validate it). */
  content: string;
}

export interface JsonRequest {
  model: string;
  system: string;
  /** The user message's content parts (text, image_url, file). */
  content: unknown[];
  schemaName: string;
  schema: object;
}

/** One completion whose reply must follow `schema`; only providers that honour the schema are used. */
export async function completeJson(req: JsonRequest): Promise<AiReply> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new AiError("AI reading is not set up: OPENROUTER_API_KEY is missing.");
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: req.model,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.content },
        ],
        response_format: { type: "json_schema", json_schema: { name: req.schemaName, strict: true, schema: req.schema } },
        provider: { require_parameters: true },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AiError("The AI service could not be reached or did not answer in time.");
  }
  const raw: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new AiError(`The AI service refused the request (HTTP ${res.status}).`, raw);
  const reply = raw as { model?: string; choices?: { message?: { content?: unknown } }[] } | null;
  const content = reply?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content) throw new AiError("The AI service returned no answer.", raw);
  return { model: reply?.model ?? req.model, raw, content };
}

/** The reply's JSON, or undefined when it is not JSON (a schema check then rejects it). */
export function parseReply(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    return undefined;
  }
}
