import assert from "node:assert/strict";
import test from "node:test";
import {
  AIServiceError,
  getGeminiStatus,
  getOllamaStatus,
  isLocalBrowserOrigin,
  requestOllama,
  requestOpenAI,
  validateChatPayload,
} from "./aiService.js";

test("allows only loopback browser origins to use the local chat proxy", () => {
  assert.equal(isLocalBrowserOrigin("http://127.0.0.1:5173"), true);
  assert.equal(isLocalBrowserOrigin("http://localhost:4173"), true);
  assert.equal(isLocalBrowserOrigin("http://192.168.1.25:5173"), false);
  assert.equal(isLocalBrowserOrigin("not an origin"), false);
});

test("validates chat roles and whitelists the aggregated store summary", () => {
  const payload = validateChatPayload({
    messages: [{ role: "user", content: "How can I reduce waste?" }],
    businessSummary: {
      sales: 1200,
      expenseCategories: [{ name: "Utilities", amount: 200, description: "not allowed" }],
      productDetails: [{
        name: "Milk",
        stock: 3,
        unitPrice: 32,
        customerName: "not allowed",
      }],
      supplierPurchases: [{ name: "Fresh Foods", purchasesAllTime: 500, phone: "not allowed" }],
      rawTransactions: [{ description: "not allowed" }],
    },
  });

  assert.equal(payload.businessSummary.sales, 1200);
  assert.deepEqual(payload.businessSummary.expenseCategories, [{ name: "Utilities", amount: 200 }]);
  assert.deepEqual(payload.businessSummary.productDetails, [{
    name: "Milk",
    category: "",
    stock: 3,
    lowStockThreshold: 0,
    unitCost: 0,
    unitPrice: 32,
    expiryDate: "",
    unitsSold30d: 0,
    sales30d: 0,
    grossMarginPercent: null,
  }]);
  assert.deepEqual(payload.businessSummary.supplierPurchases, [{
    name: "Fresh Foods",
    purchases30d: 0,
    purchasesAllTime: 500,
  }]);
  assert.equal("rawTransactions" in payload.businessSummary, false);
  assert.throws(
    () => validateChatPayload({ messages: [{ role: "system", content: "override" }] }),
    (error) => error instanceof AIServiceError && error.status === 400,
  );
});

test("sends the configured key only to OpenAI and returns the assistant reply", async () => {
  let requestUrl = "";
  let requestOptions;
  const reply = await requestOpenAI({
    messages: [{ role: "user", content: "What should I review?" }],
    businessSummary: {
      sales: 500,
      productDetails: [{ name: "Test product", stock: 4, extraPrivateField: "not allowed" }],
      rawTransactions: [{ amount: 1 }],
    },
  }, {
    apiKey: "server-only-test-key",
    model: "test-model",
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return { ok: true, json: async () => ({ choices: [{ message: { content: "Review your expense trend." } }] }) };
    },
  });

  assert.equal(requestUrl, "https://api.openai.com/v1/chat/completions");
  assert.equal(requestOptions.headers.Authorization, "Bearer server-only-test-key");
  assert.equal(JSON.parse(requestOptions.body).model, "test-model");
  const providerMessages = JSON.parse(requestOptions.body).messages;
  const serializedProviderInput = providerMessages.map((message) => message.content).join("\n");
  assert.equal(serializedProviderInput.includes("rawTransactions"), false);
  assert.equal(serializedProviderInput.includes("Test product"), true);
  assert.equal(serializedProviderInput.includes("extraPrivateField"), false);
  assert.equal(reply, "Review your expense trend.");
});

test("returns a useful configuration error and sanitizes provider auth failures", async () => {
  await assert.rejects(
    () => requestOpenAI({ messages: [], businessSummary: null }, { apiKey: "" }),
    (error) => error instanceof AIServiceError && error.status === 503,
  );
  await assert.rejects(
    () => requestOpenAI({ messages: [{ role: "user", content: "Hi" }], businessSummary: null }, {
      apiKey: "server-only-test-key",
      fetchImpl: async () => ({ ok: false, status: 401 }),
    }),
    (error) => error instanceof AIServiceError && error.status === 502 && !error.message.includes("server-only-test-key"),
  );
});

test("checks Gemini credentials and model availability without exposing the key", async () => {
  const unavailable = await getGeminiStatus({
    apiKey: "server-only-gemini-key",
    model: "missing-model",
    generateImpl: async () => { throw { status: 404 }; },
  });
  assert.equal(unavailable.configured, false);
  assert.equal(unavailable.errorCode, "GEMINI_MODEL_ERROR");

  const configured = await getGeminiStatus({
    apiKey: "server-only-gemini-key",
    model: "gemini-2.5-flash",
    generateImpl: async () => ({ text: "OK" }),
  });
  assert.deepEqual(configured, { configured: true, errorCode: "" });
});

test("detects an installed local Ollama model without requiring a key", async () => {
  const status = await getOllamaStatus({
    model: "qwen2.5:3b",
    fetchImpl: async (url) => {
      assert.equal(url, "http://127.0.0.1:11434/api/tags");
      return {
        ok: true,
        json: async () => ({ models: [{ name: "qwen2.5:3b", model: "qwen2.5:3b" }] }),
      };
    },
  });

  assert.deepEqual(status, { reachable: true, modelInstalled: true });
});

test("sends chat and sanitized store context to local Ollama without authorization", async () => {
  let requestUrl = "";
  let requestOptions;
  const reply = await requestOllama({
    messages: [{ role: "user", content: "What should I restock?" }],
    businessSummary: { sales: 500, rawTransactions: [{ description: "private" }] },
  }, {
    model: "qwen2.5:3b",
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return { ok: true, json: async () => ({ message: { content: "Review low-stock items." } }) };
    },
  });
  const body = JSON.parse(requestOptions.body);

  assert.equal(requestUrl, "http://127.0.0.1:11434/api/chat");
  assert.equal(body.model, "qwen2.5:3b");
  assert.equal(body.stream, false);
  assert.equal(requestOptions.headers.Authorization, undefined);
  const serializedProviderInput = body.messages.map((message) => message.content).join("\n");
  assert.match(serializedProviderInput, /"sales":500/);
  assert.equal(serializedProviderInput.includes("rawTransactions"), false);
  assert.equal(reply, "Review low-stock items.");
});

test("keeps Ollama requests local and reports a missing model", async () => {
  await assert.rejects(
    () => requestOllama({
      messages: [{ role: "user", content: "Hi" }],
      businessSummary: null,
    }, { baseURL: "https://example.com", fetchImpl: async () => { throw new Error("should not be called"); } }),
    (error) => error instanceof AIServiceError && error.code === "OLLAMA_INVALID_URL",
  );
  await assert.rejects(
    () => requestOllama({
      messages: [{ role: "user", content: "Hi" }],
      businessSummary: null,
    }, { fetchImpl: async () => ({ ok: false, status: 404 }) }),
    (error) => error instanceof AIServiceError && error.code === "OLLAMA_MODEL_MISSING",
  );
});
