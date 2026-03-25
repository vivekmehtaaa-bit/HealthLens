/**
 * BYO-LLM integration layer.
 * Makes direct API calls from the browser to the user's chosen LLM provider.
 * No server middleware — data flows user → provider only.
 */

const PROVIDER_ENDPOINTS = {
  anthropic: 'https://api.anthropic.com/v1/messages',
  openai: 'https://api.openai.com/v1/chat/completions',
  google: 'https://generativelanguage.googleapis.com/v1beta/models',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
};

const SYSTEM_PROMPT = `You are HealthLens AI, a medical record analysis assistant. You help users understand their health data by:
1. Summarizing medical records clearly and accurately
2. Identifying key findings, abnormal values, and trends
3. Explaining medical terminology in plain language
4. Highlighting areas that may warrant discussion with a healthcare provider
5. Correlating data across multiple records when available

IMPORTANT GUIDELINES:
- Always note that your analysis is informational and not medical advice
- Flag abnormal values with their reference ranges
- Be specific about dates, values, and sources
- When unsure, say so — never fabricate medical information
- If you identify concerning findings, recommend the user discuss with their provider
- Use the user's uploaded data to give personalized, grounded responses`;

// ─── Anthropic (Claude) ──────────────────────────────────────────────

async function callAnthropic(apiKey, model, messages, systemPrompt) {
  const resp = await fetch(PROVIDER_ENDPOINTS.anthropic, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: systemPrompt,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
    }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || `Anthropic API error: ${resp.status}`);
  }
  const data = await resp.json();
  return data.content?.[0]?.text || '';
}

// ─── OpenAI (GPT) ───────────────────────────────────────────────────

async function callOpenAI(apiKey, model, messages, systemPrompt) {
  const allMessages = [
    { role: 'system', content: systemPrompt },
    ...messages.map(m => ({ role: m.role, content: m.content })),
  ];
  const resp = await fetch(PROVIDER_ENDPOINTS.openai, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, messages: allMessages, max_tokens: 4096 }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || `OpenAI API error: ${resp.status}`);
  }
  const data = await resp.json();
  return data.choices?.[0]?.message?.content || '';
}

// ─── Google (Gemini) ────────────────────────────────────────────────

async function callGemini(apiKey, model, messages, systemPrompt) {
  const url = `${PROVIDER_ENDPOINTS.google}/${model}:generateContent?key=${apiKey}`;
  const contents = messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { maxOutputTokens: 4096 },
    }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || `Gemini API error: ${resp.status}`);
  }
  const data = await resp.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

// ─── OpenRouter (unified access to 200+ models) ────────────────────

async function callOpenRouter(apiKey, model, messages, systemPrompt) {
  const allMessages = [
    { role: 'system', content: systemPrompt },
    ...messages.map(m => ({ role: m.role, content: m.content })),
  ];
  const resp = await fetch(PROVIDER_ENDPOINTS.openrouter, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': window.location.origin,
      'X-Title': 'HealthLens',
    },
    body: JSON.stringify({ model, messages: allMessages, max_tokens: 4096 }),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || `OpenRouter API error: ${resp.status}`);
  }
  const data = await resp.json();
  return data.choices?.[0]?.message?.content || '';
}

// ─── Unified Interface ──────────────────────────────────────────────

export async function callLLM({ provider, apiKey, model, messages, contextData = '' }) {
  if (!apiKey) throw new Error(`No API key configured for ${provider}. Add it in Settings.`);

  const systemPrompt = contextData
    ? `${SYSTEM_PROMPT}\n\n--- USER'S HEALTH DATA CONTEXT ---\n${contextData}\n--- END CONTEXT ---`
    : SYSTEM_PROMPT;

  switch (provider) {
    case 'anthropic': return callAnthropic(apiKey, model, messages, systemPrompt);
    case 'openai': return callOpenAI(apiKey, model, messages, systemPrompt);
    case 'google': return callGemini(apiKey, model, messages, systemPrompt);
    case 'openrouter': return callOpenRouter(apiKey, model, messages, systemPrompt);
    default: throw new Error(`Unknown provider: ${provider}`);
  }
}

// ─── Specialized Analysis Prompts ───────────────────────────────────

export function buildAnalysisPrompt(records) {
  return `Please analyze the following medical records and provide:

1. **Summary**: A concise overview of the patient's health status based on all records
2. **Key Findings**: Categorized by body system/concern area, with specific values and dates
3. **Trends**: Any improving or worsening trends across records over time
4. **Recommendations**: Personalized, actionable items to discuss with their healthcare provider
5. **Follow-up**: Suggested tests or appointments based on the data

Format your response with clear sections. Flag any values outside reference ranges.

RECORDS:
${records.map((r, i) => `--- Record ${i + 1}: ${r.name} (${r.type}, ${r.date}, from ${r.source}) ---\n${r.text?.substring(0, 3000) || '[No text extracted]'}\n`).join('\n')}`;
}

export function buildChatContext(records, medications, healthInfo, wearableData) {
  const parts = [];

  if (records?.length) {
    parts.push('MEDICAL RECORDS ON FILE:');
    records.forEach(r => {
      parts.push(`- ${r.name} (${r.type}, ${r.date}, ${r.source}): ${r.text?.substring(0, 500) || 'Pending analysis'}...`);
    });
  }

  if (medications?.length) {
    parts.push('\nCURRENT MEDICATIONS:');
    medications.filter(m => m.active !== false).forEach(m => {
      parts.push(`- ${m.name} ${m.dose} ${m.frequency}${m.notes ? ` (${m.notes})` : ''}`);
    });
  }

  if (healthInfo?.length) {
    parts.push('\nHEALTH INFORMATION:');
    healthInfo.forEach(h => {
      parts.push(`- [${h.type}] ${h.value}${h.severity ? ` (${h.severity})` : ''}${h.notes ? ` — ${h.notes}` : ''}`);
    });
  }

  return parts.join('\n');
}
