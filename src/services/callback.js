import axios from "axios";

const callbackUrl =
  process.env.HOF_CALLBACK_URL || "http://127.0.0.1:3000/openclaw/callback";
const callbackBearer =
  process.env.HOF_CALLBACK_BEARER_TOKEN || "strong-callback-secret";

export async function sendCallbackPayload(payload) {
  const response = await axios.post(callbackUrl, payload, {
    headers: {
      Authorization: `Bearer ${callbackBearer}`,
      "Content-Type": "application/json"
    },
    timeout: 15000
  });

  return {
    status: response.status,
    data: response.data
  };
}

export async function sendCallbackPayloads(payloads) {
  const results = [];

  for (const payload of payloads) {
    const result = await sendCallbackPayload(payload);
    results.push({
      payload,
      result
    });
  }

  return results;
}
