import "dotenv/config";
import express from "express";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  AIServiceError,
  getOllamaStatus,
  isLocalBrowserOrigin,
  requestOllama,
  requestOpenAI,
  validateChatPayload,
} from "./aiService.js";

const app = express();
const apiKey = process.env.OPENAI_API_KEY?.trim();
const openAIModel = process.env.OPENAI_MODEL?.trim() || "gpt-4.1-mini";
const ollamaModel = process.env.OLLAMA_MODEL?.trim() || "qwen2.5:3b";
const ollamaBaseURL = process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434";
const port = Number(process.env.API_PORT || process.env.PORT || 3001);
const host = process.env.API_HOST || "127.0.0.1";
const requestWindowMs = 15 * 60 * 1000;
const requestLimit = 20;
const requestsByAddress = new Map();

app.use(express.json({ limit: "32kb" }));

app.get("/api/ai/status", async (_request, response) => {
  if (apiKey) {
    return response.json({ configured: true, provider: "OpenAI", model: openAIModel });
  }
  const status = await getOllamaStatus({ baseURL: ollamaBaseURL, model: ollamaModel });
  response.json({
    configured: status.reachable && status.modelInstalled,
    provider: "Ollama",
    model: ollamaModel,
    ollamaRunning: status.reachable,
    modelInstalled: status.modelInstalled,
    errorCode: status.errorCode,
  });
});

app.post("/api/ai/chat", async (request, response) => {
  if (!isLocalBrowserOrigin(request.get("origin"))) {
    return response.status(403).json({
      error: { code: "CHAT_ORIGIN_DENIED", message: "Chat requests are only accepted from this device." },
    });
  }

  const now = Date.now();
  for (const [address, entry] of requestsByAddress) {
    if (now - entry.startedAt >= requestWindowMs) requestsByAddress.delete(address);
  }
  const address = request.socket.remoteAddress || "local";
  const usage = requestsByAddress.get(address);
  if (usage && now - usage.startedAt < requestWindowMs && usage.count >= requestLimit) {
    return response.status(429).json({
      error: { code: "CHAT_RATE_LIMITED", message: "Too many chat requests from this device. Try again in 15 minutes." },
    });
  }
  if (!usage || now - usage.startedAt >= requestWindowMs) {
    requestsByAddress.set(address, { startedAt: now, count: 1 });
  } else {
    usage.count += 1;
  }
  if (requestsByAddress.size > 5000) requestsByAddress.delete(requestsByAddress.keys().next().value);

  try {
    const payload = validateChatPayload(request.body);
    const reply = apiKey
      ? await requestOpenAI(payload, { apiKey, model: openAIModel })
      : await requestOllama(payload, { baseURL: ollamaBaseURL, model: ollamaModel });
    response.json({ reply });
  } catch (error) {
    if (error instanceof AIServiceError) {
      return response.status(error.status).json({
        error: { code: error.code, message: error.message },
      });
    }
    console.error("AI chat request failed.");
    response.status(500).json({
      error: { code: "AI_INTERNAL_ERROR", message: "The assistant could not complete this request. Try again." },
    });
  }
});

app.use((error, _request, response, _next) => {
  if (response.headersSent) return;
  if (error?.type === "entity.too.large") {
    return response.status(413).json({
      error: { code: "REQUEST_TOO_LARGE", message: "This chat request is too large. Shorten it and try again." },
    });
  }
  if (error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, "body")) {
    return response.status(400).json({
      error: { code: "INVALID_JSON", message: "The chat request was not valid JSON." },
    });
  }
  console.error("AI API request could not be processed.");
  response.status(500).json({
    error: { code: "API_INTERNAL_ERROR", message: "The API could not process this request." },
  });
});

export { app };

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  app.listen(port, host, () => {
    console.log(`FRIP AI API listening on http://${host}:${port}`);
  });
}
