import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { deleteAccountMedia } from "./cleanup.ts";

Deno.test("deletes private recordings from each bucket before finalizing", async () => {
  const events: string[] = [];
  const batches = [[
    { bucket_id: "voice-messages", name: "matches/thread/voice.wav" },
    { bucket_id: "media-snippets", name: "owner/profile.webm" },
    { bucket_id: "voice-messages", name: "matches/thread/orphan.wav" },
  ], [{ bucket_id: "question-voices", name: "owner/answer.webm" }], []];
  await deleteAccountMedia(
    () => Promise.resolve(batches.shift() ?? []),
    (bucket, paths) => {
      events.push([bucket, ...paths].join(":"));
      return Promise.resolve();
    },
    () => {
      events.push("delete-account");
      return Promise.resolve();
    },
  );
  assertEquals(events, [
    "voice-messages:matches/thread/voice.wav:matches/thread/orphan.wav",
    "media-snippets:owner/profile.webm",
    "question-voices:owner/answer.webm",
    "delete-account",
  ]);
});

Deno.test("stops on Storage failure so the account can retry deletion", async () => {
  let finished = false;
  await assertRejects(() => deleteAccountMedia(
    () => Promise.resolve([{ bucket_id: "voice-messages", name: "matches/thread/voice.wav" }]),
    () => Promise.reject(new Error("Storage unavailable")),
    () => {
      finished = true;
      return Promise.resolve();
    },
  ), Error, "Storage unavailable");
  assertEquals(finished, false);
});
