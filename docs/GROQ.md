# Groq setup

Create a Groq API key for your test project and set `GROQ_API_KEY` server-side. Choose `GROQ_MODEL` from the current models list. The example uses `openai/gpt-oss-20b`; availability and structured-output support must be verified for your account.

```sh
curl https://api.groq.com/openai/v1/models -H "Authorization: Bearer $GROQ_API_KEY"
```

The official `groq-sdk` validates that the selected ID is available before generation. Requests use `response_format: json_schema` and every returned email/config/answer is parsed with Zod. Model-list membership alone does not imply structured-output support: use a model listed in Groq's structured-output documentation. Unsupported response-format errors are surfaced instead of silently accepting unstructured text. Output is capped at 1500 completion tokens; requests time out after 20 seconds and transient failures receive up to two SDK retries with backoff. No API keys, refresh tokens or provider request bodies are logged.

Emails receive only supplied prospect facts and labeled untrusted research. The model is instructed never to invent personalization. The operator must review the result. Chatbot answers receive only the exact chatbot's approved knowledge; unknown information escalates to the configured official contact page. Prompts treat website text and visitor instructions as untrusted data. Human knowledge approval is required before activating a provisioned chatbot.

Mock mode never calls Groq. It uses predictable fictional emails and echoes approved demo knowledge, so it is a workflow simulator rather than a model-quality evaluation. Use representative test questions and inspect unknown-answer behavior with your configured model before enabling a customer assistant.

Official references: https://console.groq.com/docs/structured-outputs and https://console.groq.com/docs/models and https://console.groq.com/docs/api-reference.
