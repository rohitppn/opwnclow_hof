import "dotenv/config";
import express from "express";
import { fileURLToPath } from "url";
import { sendCallbackPayloads } from "./services/callback.js";
import { generateReply } from "./services/ai.js";
import { decideHofOpsAction } from "./services/hofOpsAi.js";
import { triggerExistingBotGroupMessage, assertInternalAccess } from "./services/groupMessaging.js";
import { appendRow, updateRowByLookup } from "./services/sheets.js";
import { sendTextMessage } from "./services/whatsapp.js";

const port = Number(process.env.PORT || 3000);
const verifyToken = process.env.VERIFY_TOKEN;
const recentMessages = new Set();

function cleanupMessageCache(messageId) {
  setTimeout(() => {
    recentMessages.delete(messageId);
  }, 10 * 60 * 1000);
}

function getInboundMessage(reqBody) {
  const entry = reqBody?.entry?.[0];
  const change = entry?.changes?.[0];
  const value = change?.value;
  const message = value?.messages?.[0];
  const contact = value?.contacts?.[0];

  if (!message) {
    return null;
  }

  return {
    id: message.id,
    from: message.from,
    type: message.type,
    text: message.text?.body || "",
    timestamp: message.timestamp,
    metadata: value?.metadata || {},
    profileName: contact?.profile?.name || "Customer"
  };
}

export function createApp() {
  const app = express();

  app.use(express.json({ limit: "1mb" }));

  app.get("/", (_req, res) => {
    res.json({
      ok: true,
      service: "openclow",
      status: "running"
    });
  });

  app.get("/health", (_req, res) => {
    res.status(200).send("ok");
  });

  app.post("/api/hof/event", async (req, res, next) => {
    try {
      assertInternalAccess(req);

      const event = req.body || {};
      const decision = await decideHofOpsAction(event);

      if (!decision?.shouldAct) {
        return res.status(200).json({
          ok: true,
          acted: false,
          decision
        });
      }

      const payloads = Array.isArray(decision.actions)
        ? decision.actions
        : decision.payload
          ? [decision.payload]
          : [];

      if (payloads.length === 0) {
        return res.status(200).json({
          ok: true,
          acted: false,
          decision
        });
      }

      const callbackResults = await sendCallbackPayloads(payloads);

      return res.status(200).json({
        ok: true,
        acted: true,
        payloads,
        callbackResults
      });
    } catch (error) {
      return next(error);
    }
  });

  app.post("/api/actions/group-message", async (req, res, next) => {
    try {
      assertInternalAccess(req);

      const { groupKeyOrJid, message } = req.body || {};

      if (!groupKeyOrJid || !message) {
        return res.status(400).json({
          error: "groupKeyOrJid and message are required."
        });
      }

      const result = await triggerExistingBotGroupMessage({
        groupKeyOrJid,
        message
      });

      return res.status(200).json({ ok: true, result });
    } catch (error) {
      return next(error);
    }
  });

  app.get("/webhook", (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (mode === "subscribe" && token === verifyToken) {
      return res.status(200).send(challenge);
    }

    return res.status(403).json({ error: "Verification failed" });
  });

  app.post("/webhook", async (req, res) => {
    const inbound = getInboundMessage(req.body);

    if (!inbound) {
      return res.status(200).json({ received: true, ignored: true });
    }

    if (inbound.type !== "text") {
      return res.status(200).json({ received: true, ignored: "non_text" });
    }

    if (recentMessages.has(inbound.id)) {
      return res.status(200).json({ received: true, ignored: "duplicate" });
    }

    recentMessages.add(inbound.id);
    cleanupMessageCache(inbound.id);

    try {
      const aiResult = await generateReply({
        userText: inbound.text,
        phoneNumber: inbound.from,
        userName: inbound.profileName
      });

      const sheetResults = [];
      const groupResults = [];

      for (const action of aiResult.sheetAppends) {
        const result = await appendRow({
          sheetName:
            action.sheetName || process.env.GOOGLE_SHEETS_DEFAULT_APPEND_SHEET,
          row: action.row || {}
        });
        sheetResults.push(result);
      }

      for (const action of aiResult.sheetUpdates) {
        const result = await updateRowByLookup(action);
        sheetResults.push(result);
      }

      for (const action of aiResult.groupMessages) {
        const result = await triggerExistingBotGroupMessage(action);
        groupResults.push(result);
      }

      await sendTextMessage({
        to: inbound.from,
        body: aiResult.replyText
      });

      return res.status(200).json({
        received: true,
        replied: true,
        sheetResults,
        groupResults
      });
    } catch (error) {
      console.error("Webhook processing failed:", {
        message: error.message,
        stack: error.stack,
        inbound
      });

      return res.status(500).json({
        received: true,
        replied: false,
        error: error.message
      });
    }
  });

  app.use((err, _req, res, _next) => {
    console.error("Unhandled server error:", err);
    res.status(err.statusCode || 500).json({ error: err.message || "Internal server error" });
  });

  return app;
}

export function startServer() {
  const app = createApp();
  return app.listen(port, () => {
    console.log(`OpenClow listening on port ${port}`);
  });
}

const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);

if (isDirectRun) {
  startServer();
}
