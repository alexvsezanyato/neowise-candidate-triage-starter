import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function handleTriage(request, response) {
  const chunks = [];
  try {
    for await (const chunk of request) chunks.push(chunk);
  } catch {
    return json(response, 400, { status: "invalid_input" });
  }

  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return json(response, 400, { status: "invalid_input" });
  }

  if (!body || typeof body.text !== "string" || body.text.trim() === "") {
    return json(response, 400, { status: "invalid_input" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 300);

  try {
    const rawResult = await classify(body.text.trim(), { signal: controller.signal });
    if (controller.signal.aborted) {
      return json(response, 200, { status: "manual_review", topic: null, draft: null });
    }

    const result = JSON.parse(rawResult);
    const allowedTopics = new Set(["delivery", "pricing", "other"]);
    if (
      !result ||
      typeof result !== "object" ||
      !allowedTopics.has(result.topic) ||
      typeof result.draft !== "string" ||
      result.draft.trim() === ""
    ) {
      return json(response, 200, { status: "manual_review", topic: null, draft: null });
    }

    return json(response, 200, {
      status: "ready",
      topic: result.topic,
      draft: result.draft.trim(),
    });
  } catch {
    return json(response, 200, { status: "manual_review", topic: null, draft: null });
  } finally {
    clearTimeout(timeout);
  }
}

export function createTriageServer() {
  return createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/triage") {
      return json(response, 404, { status: "not_found" });
    }
    try {
      await handleTriage(request, response);
    } catch {
      json(response, 500, { status: "server_error" });
    }
  });
}

const isMain = process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  createTriageServer().listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
