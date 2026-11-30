import assert from "node:assert/strict";
import test from "node:test";
import { createTriageServer } from "./server.mjs";

async function withServer(run) {
  const server = createTriageServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("empty input is rejected with invalid_input", async () => {
  await withServer(async (baseUrl) => {
    const reply = await fetch(`${baseUrl}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "   " }),
    });

    assert.equal(reply.status, 400);
    assert.deepEqual(await reply.json(), { status: "invalid_input" });
  });
});

test("malformed model output falls back to manual review", async () => {
  await withServer(async (baseUrl) => {
    const reply = await fetch(`${baseUrl}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "[bad-json]" }),
    });

    assert.equal(reply.status, 200);
    assert.deepEqual(await reply.json(), {
      status: "manual_review",
      topic: null,
      draft: null,
    });
  });
});

test("model timeout falls back to manual review", async () => {
  await withServer(async (baseUrl) => {
    const reply = await fetch(`${baseUrl}/api/triage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "[timeout]" }),
    });

    assert.equal(reply.status, 200);
    assert.deepEqual(await reply.json(), {
      status: "manual_review",
      topic: null,
      draft: null,
    });
  });
});
