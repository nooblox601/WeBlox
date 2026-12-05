import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { WebSocketServer } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '25mb' }));

// Shared Server-Side Gemini Clients
function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return key;
}

function getAiClient() {
  return new GoogleGenAI({
    apiKey: getApiKey(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getV1BetaClient() {
  return new GoogleGenAI({
    apiKey: getApiKey(),
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Experience catalog text metadata for server-side semantic embedding matching
const EXPERIENCE_CATALOG_DOCS = [
  {
    id: 'mega-sky-obby',
    title: 'Mega Sky Obby',
    genre: 'Obby',
    text: 'Mega Sky Obby by SkyBuilders: floating colorful stud obstacle course parkour high above clouds, spinning red laser kill bars, green bounce pads, checkpoints, golden trophy citadel.',
  },
  {
    id: 'natural-disaster-island',
    title: 'Natural Disaster Island',
    genre: 'Survival',
    text: 'Natural Disaster Island by StickmasterLab: classic green voxel island surrounded by ocean, meteor shower survival, rising floodwater tsunami waves, wooden lookout tower shelter.',
  },
  {
    id: 'bloxburg-town-plaza',
    title: 'BloxTown Plaza',
    genre: 'Sandbox',
    text: 'BloxTown Plaza by CoeptusCrew: sunny neighborhood roleplay town, pastel voxel houses, stone fountain plaza, park trampolines, peaceful exploration and coin hunting.',
  },
  {
    id: 'speed-run-neon',
    title: 'Speed Run Neon',
    genre: 'Racing',
    text: 'Speed Run Neon by VelocityDevs: dark futuristic synth skytrack, glowing cyan turbo speed strips, amber jump boosters, neon arches, high-speed time trial.',
  },
  {
    id: 'tycoon-factory',
    title: 'Emerald Tycoon Factory',
    genre: 'Tycoon',
    text: 'Emerald Tycoon Factory by IndustrialBlox: automated industrial ore factory, conveyor belts, green purchase pads, droppers, laser upgraders, cash farming, mega vault.',
  },
  {
    id: 'blocky-kart-circuit',
    title: 'Grand Prix Stud Circuit',
    genre: 'Racing',
    text: 'Grand Prix Stud Circuit by TurboBrick: sunlit brick racing stadium, red and white curbs, checkered start arch, lap timer, speed boost gates, competitive circuit.',
  },
];

const cachedExpEmbeddings = new Map<string, number[]>();

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function sendApiError(res: express.Response, err: unknown) {
  const anyErr = err as { status?: number; message?: string };
  const status = typeof anyErr?.status === 'number' && anyErr.status >= 400 ? anyErr.status : 500;
  const message = err instanceof Error ? err.message : String(err);
  res.status(status).json({ error: message });
}

// 1. Google Search Grounding (gemini-4-hydrogen)
app.post('/api/search-grounding', async (req, res) => {
  try {
    const query = String(req.body?.query ?? '').trim();
    if (!query) return res.status(400).json({ error: 'Query is required.' });

    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: query,
      config: {
        systemInstruction:
          'You are the WeBlox Game Discovery & Creator Assistant. Answer concisely and accurately using live Google Search data.',
        tools: [{ googleSearch: {} }],
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources = chunks
      .map((c) => c.web)
      .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
      .map((w) => ({ uri: w.uri, title: w.title || w.uri }));

    res.json({
      text: response.text ?? '',
      sources,
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 2. Document & File Analysis (gemini-4-hydrogen)
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
]);

app.post('/api/analyze-doc', async (req, res) => {
  try {
    const { fileData, mimeType, fileName, prompt } = req.body ?? {};
    if (!fileData || typeof fileData !== 'string') {
      return res.status(400).json({ error: 'File data is required.' });
    }
    if (!mimeType || !ALLOWED_DOC_MIMES.has(mimeType)) {
      return res.status(400).json({
        error: 'Unsupported file type. Upload .pdf, .docx, .xlsx, .pptx, or .txt.',
      });
    }

    const ai = getAiClient();
    const userPrompt =
      String(prompt ?? '').trim() ||
      `Analyze this document (${fileName || 'uploaded file'}). Summarize the key points, extract structured game/project details, and list actionable takeaways.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: fileData,
            },
          },
          { text: userPrompt },
        ],
      },
    });

    res.json({
      text: response.text ?? '',
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 3. Semantic & Multimodal Search / Match (gemini-embedding-2)
app.post('/api/semantic-match', async (req, res) => {
  try {
    const { query, mediaData, mediaMimeType } = req.body ?? {};
    const textQuery = String(query ?? '').trim();
    if (!textQuery && !mediaData) {
      return res.status(400).json({ error: 'Provide a search description or upload an image/audio clip.' });
    }

    const ai = getAiClient();

    // Ensure catalog experience embeddings are computed & cached
    const missingDocs = EXPERIENCE_CATALOG_DOCS.filter((d) => !cachedExpEmbeddings.has(d.id));
    if (missingDocs.length > 0) {
      const catEmbeds = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: missingDocs.map((d) => d.text),
      });
      missingDocs.forEach((docItem, idx) => {
        const vals = catEmbeds.embeddings?.[idx]?.values;
        if (vals) cachedExpEmbeddings.set(docItem.id, vals);
      });
    }

    const queryParts: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
    if (textQuery) queryParts.push(textQuery);
    if (mediaData && mediaMimeType) {
      queryParts.push({ inlineData: { data: mediaData, mimeType: mediaMimeType } });
    }

    const queryEmbed = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: queryParts.length === 1 ? queryParts[0] : queryParts,
    });

    const queryVec = queryEmbed.embeddings?.[0]?.values;
    if (!queryVec) {
      return res.status(500).json({ error: 'Failed to generate embedding vector.' });
    }

    const matches = EXPERIENCE_CATALOG_DOCS.map((docItem) => {
      const vec = cachedExpEmbeddings.get(docItem.id) ?? [];
      const similarity = cosineSimilarity(queryVec, vec);
      return {
        id: docItem.id,
        title: docItem.title,
        genre: docItem.genre,
        similarity,
      };
    }).sort((a, b) => b.similarity - a.similarity);

    res.json({ matches });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 4. Decisions API Sort, Score & Safety Judge (gemini-decision-1)
app.post('/api/decision-check', async (req, res) => {
  try {
    const title = String(req.body?.title ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    if (!title && !description) {
      return res.status(400).json({ error: 'Enter a world title or description to evaluate.' });
    }

    const decisionsAi = getV1BetaClient();
    const payloadText = `World Title: ${title || 'Untitled'}\nDescription: ${description || 'None provided'}`;

    const rubricCriteria = [
      'Stub: lacks clear gameplay loop, theme, or player goal.',
      'Basic: simple concept with one core mechanic.',
      'Solid: clear loop, obstacle or progression hook, and theme.',
      'Standout: cohesive multiplayer appeal, progression, and high replayability.',
    ];

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: payloadText,
      questions: {
        is_family_safe: {
          type: 'noul',
          instructions: 'Is this game pitch safe, non-toxic, and appropriate for all ages on WeBlox?',
          criteria: {
            true_description: 'Safe, constructive, or playful game concept for general audiences.',
            false_description: 'Contains hate speech, explicit violence, scams, or harmful content.',
          },
        },
        recommended_genre: {
          type: 'choice',
          instructions: 'Which WeBlox genre best fits this world concept?',
          criteria: {
            Obby: 'Obstacle course, parkour, platforming checkpoints, and jumping challenges.',
            Survival: 'Hazard dodging, disaster survival, waves, or defense.',
            Sandbox: 'Town exploration, building, social roleplay, or open hangout.',
            Racing: 'Speed tracks, laps, boost pads, or time trials.',
            Tycoon: 'Resource droppers, conveyors, upgrading bases, and earning cash.',
          },
        },
        design_quality: {
          type: 'score',
          instructions: 'Rate the clarity and replayability of this game design pitch.',
          criteria: rubricCriteria,
        },
      },
    });

    if (!result.answers) {
      return res.status(400).json({
        error: `Evaluation blocked (${JSON.stringify(result.prompt_feedback ?? 'no answers')}).`,
      });
    }

    const safeAns = result.answers.is_family_safe;
    const genreAns = result.answers.recommended_genre;
    const qualityAns = result.answers.design_quality;

    res.json({
      safe: safeAns?.type === 'noul' ? { probability: safeAns.noul, confidence: safeAns.confidence } : null,
      genre:
        genreAns?.type === 'choice'
          ? { choice: genreAns.choice, confidence: genreAns.confidence, probabilities: genreAns.probabilities }
          : null,
      quality:
        qualityAns?.type === 'score'
          ? {
              score: qualityAns.score,
              normalized: qualityAns.score / (rubricCriteria.length - 1),
              legend: qualityAns.legend,
              confidence: qualityAns.confidence,
            }
          : null,
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 5. Music Generation (lyria-3-clip-preview / lyria-3-pro-preview)
app.post('/api/music/generate', async (req, res) => {
  try {
    const prompt = String(req.body?.prompt ?? '').trim();
    const model = req.body?.mode === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
    if (!prompt) return res.status(400).json({ error: 'Music prompt is required.' });

    const ai = getAiClient();
    const responseStream = await ai.models.generateContentStream({
      model,
      contents: prompt,
    });

    const audioChunks: Buffer[] = [];
    let lyrics = '';
    let mimeType = 'audio/mpeg';

    for await (const chunk of responseStream) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (!parts) continue;
      for (const part of parts) {
        if (part.inlineData?.data) {
          if (audioChunks.length === 0 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
        }
        if (part.text) {
          lyrics += part.text;
        }
      }
    }

    const audioBase64 = Buffer.concat(audioChunks).toString('base64');
    res.json({
      audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
      lyrics,
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 6. Deep Research Agent (deep-research-preview-04-2026)
app.post('/api/research/start', async (req, res) => {
  try {
    const prompt = String(req.body?.prompt ?? '').trim();
    if (!prompt) return res.status(400).json({ error: 'Research topic is required.' });

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      input: prompt,
      agent: 'deep-research-preview-04-2026',
      background: true,
      agent_config: {
        type: 'deep-research',
        thinking_summaries: 'auto',
      },
    });

    res.json({ interactionId: interaction.id, status: interaction.status });
  } catch (err) {
    sendApiError(res, err);
  }
});

app.get('/api/research/:id', async (req, res) => {
  try {
    const ai = getAiClient();
    const result = await ai.interactions.get(req.params.id);

    let fullOutput = '';
    const thoughts: string[] = [];
    for (const step of result.steps ?? []) {
      if (step.type === 'thought') {
        const t = step.summary?.map((c) => ('text' in c ? c.text : '')).join('') ?? '';
        if (t) thoughts.push(t);
      } else if (step.type === 'model_output') {
        for (const contentItem of step.content ?? []) {
          if (contentItem.type === 'text' && contentItem.text) {
            fullOutput += contentItem.text;
          }
        }
      }
    }

    res.json({
      id: result.id,
      status: result.status,
      thoughts,
      output: fullOutput,
      error: (result as { error?: unknown }).error ?? null,
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// 7. Genie 4 Ephemeral Auth Token (models/genie-4)
app.post('/api/genie/session', async (_req, res) => {
  try {
    const serverAi = getV1BetaClient();
    const interaction = await serverAi.interactions.create({
      model: 'models/genie-4',
      api_version: 'v1beta',
    });
    const tokenResp = await serverAi.interactions.authTokens.create(interaction.id, {
      api_version: 'v1beta',
    });
    res.json({
      interactionId: interaction.id,
      authToken: tokenResp.auth_token,
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

const server = http.createServer(app);

// 8. Live Speech-to-Speech Translation WebSocket Bridge (gemini-4-live-translate)
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const pathname = new URL(request.url || '/', 'http://localhost').pathname;
  if (pathname === '/api/live-translate') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

wss.on('connection', async (clientWs, req) => {
  let session: Awaited<ReturnType<ReturnType<typeof getV1BetaClient>['live']['connect']>> | null = null;
  try {
    const url = new URL(req.url || '/api/live-translate', 'http://localhost');
    const targetLanguageCode = url.searchParams.get('targetLang') || 'es';
    const liveAi = getV1BetaClient();

    session = await liveAi.live.connect({
      model: 'gemini-4-live-translate',
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode,
          echoTargetLanguage: false,
        },
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          if (clientWs.readyState !== clientWs.OPEN) return;
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            clientWs.send(JSON.stringify({ inputTranscript: content.inputTranscription.text }));
          }
          if (content?.outputTranscription?.text) {
            clientWs.send(JSON.stringify({ outputTranscript: content.outputTranscription.text }));
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
            }
          }
          if (content?.interrupted) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }
        },
        onerror: (err) => {
          if (clientWs.readyState === clientWs.OPEN) {
            clientWs.send(JSON.stringify({ error: String(err) }));
          }
        },
      },
    });

    if (clientWs.readyState === clientWs.OPEN) {
      clientWs.send(JSON.stringify({ ready: true }));
    }

    clientWs.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString());
        if (parsed.audio && session) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {}
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {}
    });
  } catch (err) {
    if (clientWs.readyState === clientWs.OPEN) {
      clientWs.send(
        JSON.stringify({ error: err instanceof Error ? err.message : String(err) })
      );
      clientWs.close();
    }
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`WeBlox server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
