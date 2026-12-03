import { afterEach, describe, expect, it, vi } from "vitest";
import { AiError, completeJson, DEFAULT_MODEL, openRouterModel } from "@/lib/openrouter";

const request = { model: "test/model", system: "Be exact.", content: [{ type: "text", text: "Hi" }], schemaName: "thing", schema: { type: "object" } };
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("completeJson", () => {
  it("posts a strict JSON-schema request that only providers supporting it may serve, and returns the reply", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetch = reply(200, { model: "test/model-v2", choices: [{ message: { content: '{"a":1}' } }] });
    vi.stubGlobal("fetch", fetch);

    const out = await completeJson(request);
    expect(out).toMatchObject({ model: "test/model-v2", content: '{"a":1}' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(JSON.parse(init.body as string)).toEqual({
      model: "test/model",
      messages: [
        { role: "system", content: "Be exact." },
        { role: "user", content: [{ type: "text", text: "Hi" }] },
      ],
      response_format: { type: "json_schema", json_schema: { name: "thing", strict: true, schema: { type: "object" } } },
      provider: { require_parameters: true },
    });
  });

  it("explains a missing key, a refusal, an unreachable service and an empty answer", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    await expect(completeJson(request)).rejects.toThrow(new AiError("AI reading is not set up: OPENROUTER_API_KEY is missing."));

    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.stubGlobal("fetch", reply(404, { error: { message: "No endpoints found" } }));
    const refused = await completeJson(request).catch((e: AiError) => e);
    expect(refused).toMatchObject({ message: "The AI service refused the request (HTTP 404).", raw: { error: { message: "No endpoints found" } } });

    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(completeJson(request)).rejects.toThrow("The AI service could not be reached or did not answer in time.");

    vi.stubGlobal("fetch", reply(200, { choices: [{ message: { content: null } }] }));
    await expect(completeJson(request)).rejects.toThrow("The AI service returned no answer.");
  });
});

describe("openRouterModel", () => {
  it("uses OPENROUTER_MODEL, else the default", () => {
    vi.stubEnv("OPENROUTER_MODEL", "");
    expect(openRouterModel()).toBe(DEFAULT_MODEL);
    vi.stubEnv("OPENROUTER_MODEL", "other/model");
    expect(openRouterModel()).toBe("other/model");
  });
});
