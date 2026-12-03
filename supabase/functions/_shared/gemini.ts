// Gemini Flash structured evaluator for ARISE proof photos & custom task difficulty.

export interface GeminiEvalInput {
  taskTitle: string;
  taskDescription?: string;
  ranked: boolean;
  existingStars: number;
  estimatedMinutes: number;
  completion: number;
  notes: string;
  challengeCode: string;
  proofType: 'none' | 'photo' | 'before_after';
  images: Array<{ kind: 'single' | 'before' | 'after'; mimeType: string; base64: string }>;
}

export interface GeminiEvalOutput {
  starsEstimate: number;
  quality: number;
  proofAccepted: boolean;
  codeVerified: boolean;
  suspicionScore: number;
  reasoning: string;
  model: string;
  raw: unknown;
}

const MODEL = 'gemini-2.5-flash';

export async function evaluateWithGemini(input: GeminiEvalInput): Promise<GeminiEvalOutput> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    // Graceful fallback when GEMINI_API_KEY isn't configured yet
    const hasPhoto = input.images.length > 0;
    return {
      starsEstimate: input.existingStars,
      quality: hasPhoto ? 0.9 : 0.85,
      proofAccepted: hasPhoto,
      codeVerified: false,
      suspicionScore: 0.1,
      reasoning: 'GEMINI_API_KEY is not set on the server; used conservative fallback evaluation.',
      model: 'fallback-no-key',
      raw: { fallback: true },
    };
  }

  const prompt = [
    'You are the ARISE anti-cheat and task quality arbiter (inspired by osu! ranked verification).',
    'Evaluate the user task submission strictly and fairly. Return ONLY JSON matching the schema.',
    '',
    `Task title: ${input.taskTitle}`,
    input.taskDescription ? `Task description: ${input.taskDescription}` : '',
    `Task type: ${input.ranked ? 'RANKED CATALOG (fixed stars)' : 'CUSTOM (estimate stars 1.0-10.0 realistically)'}`,
    `User/Catalog stars: ${input.existingStars}`,
    `Estimated minutes: ${input.estimatedMinutes}`,
    `Self-reported completion: ${Math.round(input.completion * 100)}%`,
    `Proof requirement: ${input.proofType}`,
    `Required handwritten challenge code: ${input.challengeCode || 'NONE'}`,
    `User notes: ${input.notes || '(none)'}`,
    `Attached photos: ${input.images.map((i) => i.kind).join(', ') || 'NONE'}`,
    '',
    'Rules:',
    '1. If proof photos are attached, verify whether the photo genuinely matches the claimed task.',
    '2. For before_after proofs, check whether both photos show the same environment and clear progress.',
    '3. Check if the handwritten challenge code is clearly visible in the photo(s). Set codeVerified accordingly.',
    '4. Set proofAccepted=true only if proof matches the task AND (challengeCode is empty OR codeVerified is true).',
    '5. Score quality from 0.50 (bare minimum / sloppy) to 1.00 (excellent, verifiable effort).',
    '6. Set suspicionScore from 0.0 (completely legit) to 1.0 (obvious fake, stock photo, edited screenshot, impossible claim).',
    '7. For custom tasks, estimate realistic stars (1.0 = trivial 5-min chore, 5.0 = solid 1h focused work, 8.0+ = major multi-hour/high-effort milestone).',
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  for (const img of input.images) {
    parts.push({ text: `[Photo kind: ${img.kind}]` });
    parts.push({ inline_data: { mime_type: img.mimeType, data: img.base64 } });
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              starsEstimate: { type: 'NUMBER' },
              quality: { type: 'NUMBER' },
              proofAccepted: { type: 'BOOLEAN' },
              codeVerified: { type: 'BOOLEAN' },
              suspicionScore: { type: 'NUMBER' },
              reasoning: { type: 'STRING' },
            },
            required: ['starsEstimate', 'quality', 'proofAccepted', 'codeVerified', 'suspicionScore', 'reasoning'],
          },
        },
      }),
    },
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const raw = await res.json();
  const text = raw?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini returned empty response');
  const parsed = JSON.parse(text);

  return {
    starsEstimate: Math.min(10, Math.max(1, Number(parsed.starsEstimate ?? input.existingStars))),
    quality: Math.min(1, Math.max(0.5, Number(parsed.quality ?? 0.8))),
    proofAccepted: Boolean(parsed.proofAccepted),
    codeVerified: Boolean(parsed.codeVerified),
    suspicionScore: Math.min(1, Math.max(0, Number(parsed.suspicionScore ?? 0))),
    reasoning: String(parsed.reasoning ?? ''),
    model: MODEL,
    raw: parsed,
  };
}
