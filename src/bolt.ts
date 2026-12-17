import type { App, types } from "@slack/bolt";
import type { assistant, Card } from "./sam.ts";
import type { Button } from "./shift.ts";

const plain = (text: string) => ({ type: "plain_text" as const, text });
export function message(card: Card, replace = false) {
  const blocks: types.KnownBlock[] = [
    { type: "header", text: plain(card.title.slice(0, 150)) },
  ];
  const lines = [card.title];
  let index = 0;
  function button(b: Button): types.Button {
    return {
      type: "button",
      text: plain(b.label),
      value: b.value,
      action_id: "sam_" + index++,
    };
  }
  function section(text: string, b?: Button) {
    lines.push(text);
    blocks.push({
      type: "section",
      text: plain(text),
      ...(b ? { accessory: button(b) } : {}),
    });
  }
  if (card.progress) {
    const { ready, orders, blocked } = card.progress;
    section(
      ready + " of " + orders + " orders ready · " + blocked + " blocked",
    );
  }
  if (card.body) section(card.body);
  for (const row of card.rows) {
    // Slack interprets :mm: in HH:mm:ss as a numeric emoji shortcode.
    const detail = row.detail.replace(/(\d{2}:\d{2}):\d{2} UTC$/, "$1 UTC");
    section(row.title + "\n" + detail, row.button);
  }
  // Keep actions visible in narrow Slack conversations.
  const buttons = card.buttons ?? [];
  for (let start = 0; start < buttons.length; start += 4) {
    blocks.push({
      type: "actions",
      elements: buttons.slice(start, start + 4).map(button),
    });
  }
  if (card.footer)
    blocks.push({ type: "context", elements: [plain(card.footer)] });
  return {
    response_type: "ephemeral" as const,
    replace_original: replace,
    text: lines
      .join("\n")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;"),
    blocks,
  };
}
// A shared message is never replaced with one person's private response.
export function announcement(card: Card) {
  const { text, blocks } = message(card);
  for (const block of blocks) {
    const elements =
      block.type === "actions"
        ? block.elements
        : block.type === "section"
          ? [block.accessory]
          : [];
    for (const element of elements)
      if (element?.type === "button")
        element.action_id = "notice_" + element.action_id;
  }
  return { text, blocks, unfurl_links: false, unfurl_media: false };
}
export function register(app: App, ask: ReturnType<typeof assistant>) {
  app.command("/sam", async ({ command, ack, respond }) => {
    await ack();
    const ctx = {
      scope: command.team_id + "/" + command.channel_id,
      user: command.user_id,
    };
    await respond(message(await ask(ctx, { text: command.text })));
  });
  app.action(
    /^(?:notice_)?sam_\d+$/,
    async ({ body, action, ack, respond }) => {
      await ack();
      if (
        body.type !== "block_actions" ||
        action.type !== "button" ||
        !action.value ||
        !body.channel ||
        !body.team
      )
        return;
      const ctx = {
        scope: body.team.id + "/" + body.channel.id,
        user: body.user.id,
      };
      await respond(
        message(
          await ask(ctx, { action: action.value }),
          "action_id" in action && !action.action_id.startsWith("notice_"),
        ),
      );
    },
  );
}
