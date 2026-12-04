// ------------------------------------------------------------
//  aiClient.js - the single Groq client
// ------------------------------------------------------------
//  The API key only ever exists on the server, in .env.
//  Nothing here is importable from the frontend bundle.

import Groq from "groq-sdk";
import config from "../config/env.js";

let client = null;

export const isAiConfigured = () => Boolean(config.groq.apiKey);

export const getGroqClient = () => {
  if (!isAiConfigured()) return null;
  if (!client) {
    client = new Groq({
      apiKey: config.groq.apiKey,
      ...(config.groq.baseURL ? { baseURL: config.groq.baseURL } : {}),
      timeout: config.groq.timeoutMs,
      maxRetries: 1,
    });
  }
  return client;
};

// One shared wrapper so every AI call has the same timeout and
// error shape.
export const chatCompletion = async ({ messages, maxTokens = 800, json = false }) => {
  const groq = getGroqClient();
  if (!groq) {
    const error = new Error("AI is not configured on this server");
    error.code = "AI_DISABLED";
    throw error;
  }

  const completion = await groq.chat.completions.create({
    model: config.groq.model,
    max_tokens: maxTokens,
    ...(json ? { response_format: { type: "json_object" } } : {}),
    messages,
  });

  const content = completion?.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    const error = new Error("The AI returned an empty response");
    error.code = "AI_EMPTY";
    throw error;
  }
  return content.trim();
};

export { config as aiConfig };
export default getGroqClient;
