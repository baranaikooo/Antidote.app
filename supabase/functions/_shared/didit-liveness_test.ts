import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { eraseDiditSession } from "./didit-liveness.ts";

Deno.test("retries transient Didit erasure failures before succeeding", async () => {
  let calls = 0;
  await eraseDiditSession(
    "test-key",
    "session-123",
    () => {
      calls++;
      if (calls === 1) return Promise.resolve(new Response(null, { status: 503 }));
      if (calls === 2) return Promise.reject(new Error("network timeout"));
      return Promise.resolve(new Response(null, { status: 200 }));
    },
    [0, 0],
  );
  assertEquals(calls, 3);
});

Deno.test("does not retry non-404 4xx erasure errors", async () => {
  let calls = 0;
  await assertRejects(
    () =>
      eraseDiditSession(
        "test-key",
        "session-123",
        () => {
          calls++;
          return Promise.resolve(new Response(null, { status: 400 }));
        },
        [0, 0],
      ),
    Error,
    "Didit erasure failed",
  );
  assertEquals(calls, 1);
});
