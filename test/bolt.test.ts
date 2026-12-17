import { test } from "node:test";
import assert from "node:assert/strict";
import bolt from "@slack/bolt";
import { message, register } from "../src/bolt.ts";
import { assistant } from "../src/sam.ts";
import { ShiftLog } from "../src/sqlite.ts";
import { replay, warehouse } from "../src/sco.ts";

test("Slack shift log avoids emoji timestamps and long action rows", async () => {
  const ask = assistant(
    { mode: "test", sco: warehouse(replay()) },
    new ShiftLog(),
  );
  const card = await ask(
    { scope: "team/channel", user: "U001" },
    { action: "call:claim:0" },
  );
  const reply = message(card);
  assert.match(reply.text, /\d\d:\d\d UTC/);
  assert.doesNotMatch(reply.text, /:\d\d:/);
  const rows = reply.blocks.filter((b) => b.type === "actions");
  assert.ok(rows.every((b) => b.elements.length <= 4));
  assert.deepEqual(
    rows.flatMap((b) =>
      b.elements.map((el) => el.type === "button" && el.value),
    ),
    card.buttons?.map((b) => b.value),
  );
});

test("Bolt processes a slash command and button action through a fake receiver, acknowledging before SCO", async () => {
  const order: string[] = [];
  const app = new bolt.App({
    receiver: { init() {}, async start() {}, async stop() {} },
    authorize: async () => ({
      botToken: "test",
      botId: "B001",
      botUserId: "U002",
    }),
    clientOptions: {
      fetch: async (_, options) => {
        order.push("respond");
        replies.push(JSON.parse(String(options?.body)));
        return new Response("ok");
      },
    },
  });
  const replies: {
    text: string;
    replace_original: boolean;
    response_type: string;
    blocks: { accessory?: { action_id: string; value: string } }[];
  }[] = [];
  const send = replay();
  register(
    app,
    assistant(
      {
        mode: "test",
        sco: warehouse(async (t, args) => {
          order.push(t);
          return send(t, args);
        }),
      },
      new ShiftLog(),
    ),
  );
  const ack = async () => {
    order.push("ack");
  };
  const response_url = "https://hooks.slack.com/commands/example";
  await app.processEvent({
    body: {
      command: "/sam",
      team_id: "T001",
      channel_id: "C001",
      user_id: "U001",
      text: "brief",
      response_url,
    },
    ack,
  });
  assert.equal(order[0], "ack");
  assert.equal(order.at(-1), "respond");
  assert.equal(replies[0].response_type, "ephemeral");
  assert.match(replies[0].text, /117 of 140/);
  const button = replies[0].blocks.find((b) => b.accessory)?.accessory;
  assert.equal(button?.value, "call:claim:0");
  const body = {
    type: "block_actions",
    team: { id: "T001" },
    channel: { id: "C001" },
    user: { id: "U001" },
    actions: [{ type: "button", ...button }],
    response_url,
  };
  await app.processEvent({ body, ack });
  assert.equal(replies[1].replace_original, true);
  assert.match(replies[1].text, /Claimed · U001/);
  await app.processEvent({ body, ack });
  assert.match(replies[2].text, /No change/);
  await app.processEvent({
    body: {
      ...body,
      actions: [{ type: "button", action_id: "notice_sam_0", value: "log" }],
    },
    ack,
  });
  assert.equal(replies[3].response_type, "ephemeral");
  assert.equal(replies[3].replace_original, false);
  assert.match(replies[3].text, /Claimed · U001/);
});
