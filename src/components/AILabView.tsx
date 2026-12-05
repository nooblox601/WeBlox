import React, { useEffect, useRef, useState } from 'react';
import { GoogleGenAI } from '@google/genai';
import {
  AudioLines,
  BookOpen,
  ExternalLink,
  FileText,
  Gamepad2,
  Globe,
  Mic,
  MicOff,
  Music,
  Play,
  Scale,
  Search,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';
import { EXPERIENCES } from '../data/experiences';
import { Experience } from '../types/roblox';

type LabSection = 'match' | 'docs' | 'judge' | 'translate' | 'studio-gen';

interface AILabViewProps {
  onPlayExperience: (exp: Experience) => void;
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function floatToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.length / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

export const AILabView: React.FC<AILabViewProps> = ({ onPlayExperience }) => {
  const [section, setSection] = useState<LabSection>('match');

  // 1. Smart Match (gemini-embedding-2)
  const [matchQuery, setMatchQuery] = useState(
    'fast neon obstacle race with turbo pads'
  );
  const [matchMediaFile, setMatchMediaFile] = useState<{
    name: string;
    mimeType: string;
    data: string;
  } | null>(null);
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchResults, setMatchResults] = useState<
    { id: string; title: string; genre: string; similarity: number }[]
  >([]);

  // 2. Search Grounding (gemini-4-hydrogen + Google Search)
  const [searchQuery, setSearchQuery] = useState(
    'What makes an obby game popular on UGC gaming platforms?'
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<{
    text: string;
    sources: { uri: string; title: string }[];
  } | null>(null);

  // 3. Document Analyzer (gemini-4-hydrogen)
  const [docFile, setDocFile] = useState<{
    name: string;
    mimeType: string;
    data: string;
  } | null>(null);
  const [docPrompt, setDocPrompt] = useState(
    'Summarize the mechanics, economy balance, and core player loop.'
  );
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docOutput, setDocOutput] = useState<string | null>(null);

  // 4. Quality & Safety Judge (gemini-decision-1)
  const [judgeTitle, setJudgeTitle] = useState('Skybound Jetpack Obby');
  const [judgeDesc, setJudgeDesc] = useState(
    'Players jump between floating stud towers, bounce off emerald pads, dodge rotating lasers, and race friends to the golden trophy.'
  );
  const [judgeLoading, setJudgeLoading] = useState(false);
  const [judgeError, setJudgeError] = useState<string | null>(null);
  const [judgeResult, setJudgeResult] = useState<{
    safe: { probability: number; confidence: number } | null;
    genre: {
      choice: string;
      confidence: number;
      probabilities?: Record<string, number>;
    } | null;
    quality: {
      score: number;
      normalized: number;
      legend: string;
      confidence: number;
    } | null;
  } | null>(null);

  // 5. Live Voice Translator (gemini-4-live-translate)
  const [targetLang, setTargetLang] = useState('es');
  const [translateActive, setTranslateActive] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<
    { id: number; speaker: 'You' | 'Translated'; text: string }[]
  >([]);
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  // 6. Music Generator (lyria-3-clip-preview / lyria-3-pro-preview)
  const [musicPrompt, setMusicPrompt] = useState(
    'Upbeat synthwave arcade obstacle course soundtrack, 128 BPM, crisp electronic drums and bright arpeggios'
  );
  const [musicMode, setMusicMode] = useState<'clip' | 'pro'>('clip');
  const [musicLoading, setMusicLoading] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicResult, setMusicResult] = useState<{
    audioDataUrl: string;
    lyrics: string;
  } | null>(null);

  // 7. Deep Research (deep-research-preview-04-2026)
  const [researchPrompt, setResearchPrompt] = useState(
    'Research best retention loops, checkpoint spacing, and fair monetization designs for multiplayer 3D obby and tycoon experiences.'
  );
  const [researchId, setResearchId] = useState<string | null>(null);
  const [researchStatus, setResearchStatus] = useState<string | null>(null);
  const [researchThoughts, setResearchThoughts] = useState<string[]>([]);
  const [researchOutput, setResearchOutput] = useState<string>('');
  const [researchError, setResearchError] = useState<string | null>(null);
  const researchPollRef = useRef<number | null>(null);

  // 8. Genie 4 Live Playable World (models/genie-4)
  const [geniePrompt, setGeniePrompt] = useState(
    'Continuous first-person POV sprinting across colorful floating voxel stud platforms above sunlit clouds, crisp footstep Foley on plastic bricks, gentle wind.'
  );
  const [genieActive, setGenieActive] = useState(false);
  const [genieConnecting, setGenieConnecting] = useState(false);
  const [genieError, setGenieError] = useState<string | null>(null);
  const genieVideoRef = useRef<HTMLVideoElement | null>(null);
  const genieHandleRef = useRef<{
    sendKey: (
      action: 'key_down' | 'key_up',
      input:
        | 'key_w'
        | 'key_a'
        | 'key_s'
        | 'key_d'
        | 'arrow_up'
        | 'arrow_down'
        | 'arrow_left'
        | 'arrow_right'
    ) => Promise<void>;
    steerWorld: (text: string) => Promise<void>;
    stop: () => Promise<void>;
  } | null>(null);

  // Cleanup all live sessions/timers on unmount
  const stopTranslator = () => {
    try {
      processorRef.current?.disconnect();
    } catch {}
    processorRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    try {
      inputCtxRef.current?.close();
    } catch {}
    inputCtxRef.current = null;
    activeSourcesRef.current.forEach((s) => {
      try {
        s.stop();
      } catch {}
    });
    activeSourcesRef.current = [];
    try {
      outputCtxRef.current?.close();
    } catch {}
    outputCtxRef.current = null;
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    nextStartTimeRef.current = 0;
    setTranslateActive(false);
  };

  const stopGenie = async () => {
    const handle = genieHandleRef.current;
    genieHandleRef.current = null;
    setGenieActive(false);
    setGenieConnecting(false);
    if (handle) {
      await handle.stop();
    }
  };

  useEffect(() => {
    return () => {
      stopTranslator();
      if (researchPollRef.current) {
        window.clearInterval(researchPollRef.current);
      }
      if (genieHandleRef.current) {
        genieHandleRef.current.stop().catch(() => {});
      }
    };
  }, []);

  // Handlers
  const handleRunMatch = async () => {
    setMatchLoading(true);
    setMatchError(null);
    try {
      const resp = await fetch('/api/semantic-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: matchQuery,
          mediaData: matchMediaFile?.data,
          mediaMimeType: matchMediaFile?.mimeType,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Matching failed.');
      setMatchResults(json.matches || []);
    } catch (err) {
      setMatchError(err instanceof Error ? err.message : String(err));
    } finally {
      setMatchLoading(false);
    }
  };

  const handleRunSearch = async () => {
    setSearchLoading(true);
    setSearchError(null);
    try {
      const resp = await fetch('/api/search-grounding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: searchQuery }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Search failed.');
      setSearchResult({ text: json.text || '', sources: json.sources || [] });
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setSearchLoading(false);
    }
  };

  const handleAnalyzeDoc = async () => {
    if (!docFile) {
      setDocError('Select a .pdf, .docx, .xlsx, .pptx, or .txt file first.');
      return;
    }
    setDocLoading(true);
    setDocError(null);
    try {
      const resp = await fetch('/api/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileData: docFile.data,
          mimeType: docFile.mimeType,
          fileName: docFile.name,
          prompt: docPrompt,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Document analysis failed.');
      setDocOutput(json.text || '');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : String(err));
    } finally {
      setDocLoading(false);
    }
  };

  const handleRunJudge = async () => {
    setJudgeLoading(true);
    setJudgeError(null);
    try {
      const resp = await fetch('/api/decision-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: judgeTitle, description: judgeDesc }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Evaluation failed.');
      setJudgeResult(json);
    } catch (err) {
      setJudgeError(err instanceof Error ? err.message : String(err));
    } finally {
      setJudgeLoading(false);
    }
  };

  const handleStartTranslator = async () => {
    setTranslateError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/api/live-translate?targetLang=${encodeURIComponent(
          targetLang
        )}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        source.connect(processor);
        processor.connect(inputCtx.destination);
        processor.onaudioprocess = (e) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const b64 = floatToInt16Base64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: b64 }));
        };
        setTranslateActive(true);
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.error) {
          setTranslateError(msg.error);
          stopTranslator();
          return;
        }
        if (msg.inputTranscript) {
          setTranscripts((prev) => [
            ...prev.slice(-30),
            { id: Date.now() + Math.random(), speaker: 'You', text: msg.inputTranscript },
          ]);
        }
        if (msg.outputTranscript) {
          setTranscripts((prev) => [
            ...prev.slice(-30),
            {
              id: Date.now() + Math.random(),
              speaker: 'Translated',
              text: msg.outputTranscript,
            },
          ]);
        }
        if (msg.interrupted) {
          activeSourcesRef.current.forEach((s) => {
            try {
              s.stop();
            } catch {}
          });
          activeSourcesRef.current = [];
          nextStartTimeRef.current = 0;
        }
        if (msg.audio && outputCtxRef.current) {
          const ctx = outputCtxRef.current;
          const floatSamples = base64ToFloat32Pcm(msg.audio);
          const buffer = ctx.createBuffer(1, floatSamples.length, 24000);
          buffer.copyToChannel(new Float32Array(floatSamples), 0);
          const srcNode = ctx.createBufferSource();
          srcNode.buffer = buffer;
          srcNode.connect(ctx.destination);
          const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
          srcNode.start(startAt);
          nextStartTimeRef.current = startAt + buffer.duration;
          activeSourcesRef.current.push(srcNode);
          srcNode.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter(
              (s) => s !== srcNode
            );
          };
        }
      };

      ws.onerror = () => {
        setTranslateError('Live translation connection error.');
        stopTranslator();
      };

      ws.onclose = () => {
        setTranslateActive(false);
      };
    } catch (err) {
      setTranslateError(err instanceof Error ? err.message : String(err));
      stopTranslator();
    }
  };

  const handleGenerateMusic = async () => {
    setMusicLoading(true);
    setMusicError(null);
    try {
      const resp = await fetch('/api/music/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: musicPrompt, mode: musicMode }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Music generation failed.');
      setMusicResult({ audioDataUrl: json.audioDataUrl, lyrics: json.lyrics || '' });
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : String(err));
    } finally {
      setMusicLoading(false);
    }
  };

  const handleStartResearch = async () => {
    if (researchPollRef.current) {
      window.clearInterval(researchPollRef.current);
      researchPollRef.current = null;
    }
    setResearchError(null);
    setResearchThoughts([]);
    setResearchOutput('');
    setResearchStatus('starting');
    try {
      const resp = await fetch('/api/research/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: researchPrompt }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Failed to start research.');

      setResearchId(json.interactionId);
      setResearchStatus(json.status || 'in_progress');

      researchPollRef.current = window.setInterval(async () => {
        try {
          const poll = await fetch(`/api/research/${encodeURIComponent(json.interactionId)}`);
          const pJson = await poll.json();
          if (!poll.ok) {
            throw new Error(pJson.error || 'Polling error.');
          }
          setResearchStatus(pJson.status);
          if (Array.isArray(pJson.thoughts)) setResearchThoughts(pJson.thoughts);
          if (pJson.output) setResearchOutput(pJson.output);

          if (
            pJson.status === 'completed' ||
            pJson.status === 'failed' ||
            pJson.status === 'cancelled'
          ) {
            if (researchPollRef.current) {
              window.clearInterval(researchPollRef.current);
              researchPollRef.current = null;
            }
            if (pJson.status === 'failed' && pJson.error) {
              setResearchError(JSON.stringify(pJson.error));
            }
          }
        } catch (err) {
          if (researchPollRef.current) {
            window.clearInterval(researchPollRef.current);
            researchPollRef.current = null;
          }
          setResearchError(err instanceof Error ? err.message : String(err));
        }
      }, 3000);
    } catch (err) {
      setResearchStatus(null);
      setResearchError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStartGenie = async () => {
    if (!genieVideoRef.current) return;
    setGenieError(null);
    setGenieConnecting(true);
    try {
      const resp = await fetch('/api/genie/session', { method: 'POST' });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Failed to mint Genie 4 token.');

      const clientAi = new GoogleGenAI({
        apiKey: json.authToken,
        apiVersion: 'v1beta',
      });

      const session = await clientAi.interactions.connect(json.interactionId, {
        transport: 'webrtc',
      });
      session.transport.setVideoElement(genieVideoRef.current);

      const ended = (async () => {
        try {
          for await (const event of session.receive()) {
            if (event.event_type === 'error') {
              setGenieError(event.error?.message ?? 'Genie 4 session error.');
            } else if (event.event_type === 'interaction.completed') {
              setGenieActive(false);
            }
          }
        } catch (err) {
          setGenieError(err instanceof Error ? err.message : String(err));
        }
      })();

      await session.send({
        event_type: 'world_setup',
        world_prompt: { text: geniePrompt },
      });

      let cooldownUntil = 0;
      const steerWorld = async (text: string) => {
        if (Date.now() < cooldownUntil) return;
        cooldownUntil = Date.now() + 2000;
        for (let i = 0; i < 10; i++) {
          await session.send(text);
          await new Promise((r) => setTimeout(r, 150));
        }
      };

      const sendKey = (
        action: 'key_down' | 'key_up',
        input:
          | 'key_w'
          | 'key_a'
          | 'key_s'
          | 'key_d'
          | 'arrow_up'
          | 'arrow_down'
          | 'arrow_left'
          | 'arrow_right'
      ) => session.send({ event_type: 'user_action', action, input });

      genieHandleRef.current = {
        sendKey,
        steerWorld,
        stop: async () => {
          try {
            await session.complete();
            await ended;
          } catch {
            session.detach();
          }
        },
      };
      setGenieActive(true);
    } catch (err) {
      setGenieError(err instanceof Error ? err.message : String(err));
      setGenieActive(false);
    } finally {
      setGenieConnecting(false);
    }
  };

  // Forward keyboard steering while Genie 4 is active
  useEffect(() => {
    if (!genieActive) return;
    const keyMap: Record<
      string,
      'key_w' | 'key_a' | 'key_s' | 'key_d' | 'arrow_up' | 'arrow_down' | 'arrow_left' | 'arrow_right'
    > = {
      KeyW: 'key_w',
      KeyA: 'key_a',
      KeyS: 'key_s',
      KeyD: 'key_d',
      ArrowUp: 'arrow_up',
      ArrowDown: 'arrow_down',
      ArrowLeft: 'arrow_left',
      ArrowRight: 'arrow_right',
    };
    const pressed = new Set<string>();
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const mapped = keyMap[e.code];
      if (mapped && genieHandleRef.current) {
        pressed.add(mapped);
        genieHandleRef.current.sendKey('key_down', mapped).catch(() => {});
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const mapped = keyMap[e.code];
      if (mapped && pressed.has(mapped) && genieHandleRef.current) {
        pressed.delete(mapped);
        genieHandleRef.current.sendKey('key_up', mapped).catch(() => {});
      }
    };
    const onBlur = () => {
      pressed.forEach((mapped) => {
        genieHandleRef.current?.sendKey(
          'key_up',
          mapped as 'key_w'
        ).catch(() => {});
      });
      pressed.clear();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [genieActive]);

  const TABS: { id: LabSection; label: string; icon: React.ReactNode }[] = [
    { id: 'match', label: 'Smart Match & Search', icon: <Search className="w-4 h-4" /> },
    { id: 'docs', label: 'Analyze Docs', icon: <FileText className="w-4 h-4" /> },
    { id: 'judge', label: 'Quality Judge', icon: <Scale className="w-4 h-4" /> },
    { id: 'translate', label: 'Live Translator', icon: <AudioLines className="w-4 h-4" /> },
    { id: 'studio-gen', label: 'Music, Research & Genie 4', icon: <Sparkles className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#2E3138]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            WeBlox AI Lab
          </h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Creator intelligence suite for semantic discovery, search grounding, document analysis, voice translation, music, research, and live playable worlds.
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#1B1D22] border border-[#2E3138] w-fit">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setSection(t.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              section === t.id
                ? 'bg-[#0074E0] text-white'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Section 1: Smart Match & Web Search */}
      {section === 'match' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Smart Semantic Match (gemini-embedding-2) */}
          <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-[#00B06F]" />
              <h2 className="text-lg font-bold text-white">Smart Experience Matcher</h2>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              Describe the vibe, gameplay loop, or upload a moodboard image/audio clip to rank WeBlox worlds via multimodal vector similarity.
            </p>

            <textarea
              rows={3}
              value={matchQuery}
              onChange={(e) => setMatchQuery(e.target.value)}
              placeholder="e.g. survive rising tsunami waves and meteor showers on an island"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white placeholder-[#6B7280] focus:outline-none focus:border-[#0074E0]"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] border border-[#2E3138] text-xs font-medium text-[#CBD5E1] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {matchMediaFile ? matchMediaFile.name : 'Optional Image / Audio'}
                </span>
                <input
                  type="file"
                  accept="image/*,audio/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const data = await readFileAsBase64(f);
                    setMatchMediaFile({
                      name: f.name,
                      mimeType: f.type || 'image/png',
                      data,
                    });
                  }}
                />
              </label>

              <button
                onClick={handleRunMatch}
                disabled={matchLoading}
                className="px-5 py-2 rounded-lg bg-[#0074E0] hover:bg-[#0063C2] disabled:opacity-50 text-white text-xs font-bold transition-colors"
              >
                {matchLoading ? 'Matching...' : 'Find Best Worlds'}
              </button>
            </div>

            {matchError && (
              <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
                {matchError}
              </div>
            )}

            {matchResults.length > 0 && (
              <div className="space-y-2 pt-2">
                {matchResults.map((m) => {
                  const exp = EXPERIENCES.find((e) => e.id === m.id);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#16181E] border border-[#2E3138]"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">
                          {m.title}
                        </div>
                        <div className="text-xs text-[#9CA3AF] font-mono-num">
                          {m.genre} · {(m.similarity * 100).toFixed(1)}% semantic match
                        </div>
                      </div>
                      {exp && (
                        <button
                          onClick={() => onPlayExperience(exp)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#00B06F] hover:bg-[#009A61] text-white text-xs font-bold shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Google Search Grounding (gemini-4-hydrogen) */}
          <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#0074E0]" />
              <h2 className="text-lg font-bold text-white">Live Web Research Search</h2>
            </div>
            <p className="text-xs text-[#9CA3AF]">
              Ask about current 3D game trends, mechanics, or references grounded directly in Google Search results.
            </p>

            <div className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ask a web-grounded question..."
                className="flex-1 px-3.5 py-2 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white focus:outline-none focus:border-[#0074E0]"
              />
              <button
                onClick={handleRunSearch}
                disabled={searchLoading}
                className="px-5 py-2 rounded-lg bg-[#0074E0] hover:bg-[#0063C2] disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap"
              >
                {searchLoading ? 'Searching...' : 'Search'}
              </button>
            </div>

            {searchError && (
              <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
                {searchError}
              </div>
            )}

            {searchResult && (
              <div className="space-y-3 pt-2">
                <div className="p-4 rounded-lg bg-[#16181E] border border-[#2E3138] text-sm text-[#E5E7EB] whitespace-pre-wrap leading-relaxed">
                  {searchResult.text}
                </div>
                {searchResult.sources.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[#9CA3AF]">Sources</div>
                    <div className="flex flex-col gap-1.5">
                      {searchResult.sources.map((src, i) => (
                        <a
                          key={`${src.uri}-${i}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 text-xs text-[#60A5FA] hover:underline truncate"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Section 2: Document & File Analyzer */}
      {section === 'docs' && (
        <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-5 max-w-3xl">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#0074E0]" />
            <h2 className="text-lg font-bold text-white">Game Design Doc &amp; Spec Analyzer</h2>
          </div>
          <p className="text-xs text-[#9CA3AF]">
            Upload a `.pdf`, `.docx`, `.xlsx`, `.pptx`, or `.txt` game design document, economy sheet, or level spec to extract mechanics and feedback.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] border border-[#2E3138] text-xs font-semibold text-white cursor-pointer">
              <Upload className="w-4 h-4 text-[#0074E0]" />
              <span>{docFile ? docFile.name : 'Choose Document'}</span>
              <input
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.txt"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const ext = f.name.split('.').pop()?.toLowerCase() || '';
                  const mimeType = f.type || MIME_BY_EXT[ext] || '';
                  const data = await readFileAsBase64(f);
                  setDocFile({ name: f.name, mimeType, data });
                }}
              />
            </label>
          </div>

          <textarea
            rows={2}
            value={docPrompt}
            onChange={(e) => setDocPrompt(e.target.value)}
            placeholder="What should WeBlox extract from this file?"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white focus:outline-none focus:border-[#0074E0]"
          />

          <button
            onClick={handleAnalyzeDoc}
            disabled={docLoading}
            className="px-5 py-2.5 rounded-lg bg-[#0074E0] hover:bg-[#0063C2] disabled:opacity-50 text-white text-xs font-bold"
          >
            {docLoading ? 'Analyzing File...' : 'Analyze Document'}
          </button>

          {docError && (
            <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
              {docError}
            </div>
          )}

          {docOutput && (
            <div className="p-4 rounded-lg bg-[#16181E] border border-[#2E3138] text-sm text-[#E5E7EB] whitespace-pre-wrap leading-relaxed">
              {docOutput}
            </div>
          )}
        </section>
      )}

      {/* Section 3: Quality, Genre & Safety Judge (gemini-decision-1) */}
      {section === 'judge' && (
        <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-5 max-w-3xl">
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#F2B705]" />
            <h2 className="text-lg font-bold text-white">World Pitch Classifier &amp; Rubric Judge</h2>
          </div>
          <p className="text-xs text-[#9CA3AF]">
            Score any WeBlox world pitch across family safety, recommended genre classification, and design quality using calibrated decision scoring.
          </p>

          <div className="space-y-3">
            <input
              type="text"
              value={judgeTitle}
              onChange={(e) => setJudgeTitle(e.target.value)}
              placeholder="World Title"
              className="w-full px-3.5 py-2 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white focus:outline-none focus:border-[#0074E0]"
            />
            <textarea
              rows={3}
              value={judgeDesc}
              onChange={(e) => setJudgeDesc(e.target.value)}
              placeholder="Describe the core loop, hazards, and progression..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white focus:outline-none focus:border-[#0074E0]"
            />
          </div>

          <button
            onClick={handleRunJudge}
            disabled={judgeLoading}
            className="px-5 py-2.5 rounded-lg bg-[#0074E0] hover:bg-[#0063C2] disabled:opacity-50 text-white text-xs font-bold"
          >
            {judgeLoading ? 'Scoring...' : 'Evaluate World Pitch'}
          </button>

          {judgeError && (
            <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
              {judgeError}
            </div>
          )}

          {judgeResult && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              {judgeResult.safe && (
                <div className="p-4 rounded-lg bg-[#16181E] border border-[#2E3138] space-y-1">
                  <div className="text-xs text-[#9CA3AF]">Family Safe Probability</div>
                  <div className="font-mono-num text-xl font-bold text-[#00B06F]">
                    {(judgeResult.safe.probability * 100).toFixed(1)}%
                  </div>
                  <div className="text-xs text-[#9CA3AF] font-mono-num">
                    Confidence {(judgeResult.safe.confidence * 100).toFixed(0)}%
                  </div>
                </div>
              )}

              {judgeResult.genre && (
                <div className="p-4 rounded-lg bg-[#16181E] border border-[#2E3138] space-y-1">
                  <div className="text-xs text-[#9CA3AF]">Classified Genre</div>
                  <div className="text-xl font-bold text-white">
                    {judgeResult.genre.choice}
                  </div>
                  <div className="text-xs text-[#9CA3AF] font-mono-num">
                    Confidence {(judgeResult.genre.confidence * 100).toFixed(0)}%
                  </div>
                </div>
              )}

              {judgeResult.quality && (
                <div className="p-4 rounded-lg bg-[#16181E] border border-[#2E3138] space-y-1">
                  <div className="text-xs text-[#9CA3AF]">Design Rubric Score</div>
                  <div className="font-mono-num text-xl font-bold text-[#F2B705]">
                    {judgeResult.quality.score} / 3
                  </div>
                  <div className="text-xs text-[#CBD5E1]">{judgeResult.quality.legend}</div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Section 4: Real-Time Speech-to-Speech Voice Translator */}
      {section === 'translate' && (
        <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-5 max-w-3xl">
          <div className="flex items-center gap-2">
            <AudioLines className="w-5 h-5 text-[#00B06F]" />
            <h2 className="text-lg font-bold text-white">Live Party Voice Translator</h2>
          </div>
          <p className="text-xs text-[#9CA3AF]">
            Speak into your microphone for low-latency real-time voice translation across multiplayer lobbies.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={targetLang}
              disabled={translateActive}
              onChange={(e) => setTargetLang(e.target.value)}
              aria-label="Target translation language"
              className="px-3.5 py-2 rounded-lg bg-[#111216] border border-[#2E3138] text-xs text-white focus:outline-none focus:border-[#0074E0]"
            >
              <option value="es">Spanish (es)</option>
              <option value="fr">French (fr)</option>
              <option value="de">German (de)</option>
              <option value="ja">Japanese (ja)</option>
              <option value="ko">Korean (ko)</option>
              <option value="pt">Portuguese (pt)</option>
              <option value="hi">Hindi (hi)</option>
              <option value="zh">Mandarin (zh)</option>
            </select>

            {translateActive ? (
              <button
                onClick={stopTranslator}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D93829] hover:bg-[#B92D20] text-white text-xs font-bold"
              >
                <MicOff className="w-4 h-4" />
                <span>Stop Live Translation</span>
              </button>
            ) : (
              <button
                onClick={handleStartTranslator}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#00B06F] hover:bg-[#009A61] text-white text-xs font-bold"
              >
                <Mic className="w-4 h-4" />
                <span>Start Mic Translator</span>
              </button>
            )}
          </div>

          {translateError && (
            <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
              {translateError}
            </div>
          )}

          <div className="rounded-lg bg-[#16181E] border border-[#2E3138] p-4 min-h-[180px] max-h-[320px] overflow-y-auto space-y-2">
            {transcripts.length === 0 ? (
              <p className="text-xs text-[#6B7280]">
                {translateActive
                  ? 'Listening at 16 kHz PCM... Speak clearly into your microphone.'
                  : 'Start the translator and speak to see live input & translated speech transcripts.'}
              </p>
            ) : (
              transcripts.map((t) => (
                <div key={t.id} className="text-xs leading-relaxed">
                  <span
                    className={`font-bold mr-2 ${
                      t.speaker === 'You' ? 'text-[#60A5FA]' : 'text-[#00B06F]'
                    }`}
                  >
                    {t.speaker}:
                  </span>
                  <span className="text-[#E5E7EB]">{t.text}</span>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Section 5: Soundtrack Studio, Deep Research & Genie 4 Live Playable World */}
      {section === 'studio-gen' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Music Generation (lyria-3-*) */}
            <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Music className="w-5 h-5 text-[#F2B705]" />
                <h2 className="text-lg font-bold text-white">World Soundtrack Composer</h2>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                Generate original background music tracks for your WeBlox experiences using Lyria 3.
              </p>

              <textarea
                rows={3}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white focus:outline-none focus:border-[#0074E0]"
              />

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#111216] border border-[#2E3138]">
                  <button
                    onClick={() => setMusicMode('clip')}
                    className={`px-3 py-1 rounded text-xs font-semibold ${
                      musicMode === 'clip'
                        ? 'bg-[#0074E0] text-white'
                        : 'text-[#9CA3AF]'
                    }`}
                  >
                    30s Clip
                  </button>
                  <button
                    onClick={() => setMusicMode('pro')}
                    className={`px-3 py-1 rounded text-xs font-semibold ${
                      musicMode === 'pro'
                        ? 'bg-[#0074E0] text-white'
                        : 'text-[#9CA3AF]'
                    }`}
                  >
                    Full Pro
                  </button>
                </div>

                <button
                  onClick={handleGenerateMusic}
                  disabled={musicLoading}
                  className="px-5 py-2 rounded-lg bg-[#0074E0] hover:bg-[#0063C2] disabled:opacity-50 text-white text-xs font-bold"
                >
                  {musicLoading ? 'Composing...' : 'Compose Track'}
                </button>
              </div>

              {musicError && (
                <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
                  {musicError}
                </div>
              )}

              {musicResult && (
                <div className="space-y-2 pt-2">
                  <audio controls src={musicResult.audioDataUrl} className="w-full" />
                  {musicResult.lyrics && (
                    <div className="p-3 rounded-lg bg-[#16181E] border border-[#2E3138] text-xs text-[#CBD5E1] whitespace-pre-wrap">
                      {musicResult.lyrics}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Deep Research Agent (deep-research-preview-04-2026) */}
            <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#0074E0]" />
                <h2 className="text-lg font-bold text-white">Deep Research Agent</h2>
              </div>
              <p className="text-xs text-[#9CA3AF]">
                Run asynchronous multi-step game design and platform strategy research with live reasoning summaries.
              </p>

              <textarea
                rows={3}
                value={researchPrompt}
                onChange={(e) => setResearchPrompt(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white focus:outline-none focus:border-[#0074E0]"
              />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#9CA3AF] font-mono-num">
                  {researchStatus ? `Status: ${researchStatus}` : researchId || 'Ready'}
                </span>
                <button
                  onClick={handleStartResearch}
                  disabled={researchStatus === 'in_progress' || researchStatus === 'starting'}
                  className="px-5 py-2 rounded-lg bg-[#0074E0] hover:bg-[#0063C2] disabled:opacity-50 text-white text-xs font-bold"
                >
                  {researchStatus === 'in_progress' ? 'Researching...' : 'Start Research'}
                </button>
              </div>

              {researchError && (
                <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
                  {researchError}
                </div>
              )}

              {researchThoughts.length > 0 && (
                <div className="p-3 rounded-lg bg-[#16181E] border border-[#2E3138] text-xs text-[#9CA3AF] space-y-1 max-h-32 overflow-y-auto">
                  {researchThoughts.map((t, idx) => (
                    <div key={idx}>{t}</div>
                  ))}
                </div>
              )}

              {researchOutput && (
                <div className="p-4 rounded-lg bg-[#16181E] border border-[#2E3138] text-xs text-[#E5E7EB] whitespace-pre-wrap max-h-60 overflow-y-auto leading-relaxed">
                  {researchOutput}
                </div>
              )}
            </section>
          </div>

          {/* Genie 4 Playable World Streamer (models/genie-4) */}
          <section className="rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">
                  Genie 4 Live Playable World Stream
                </h2>
                <p className="text-xs text-[#9CA3AF]">
                  Stream an interactive 720p world over WebRTC and drive movement with WASD or Arrow keys.
                </p>
              </div>

              {genieActive ? (
                <button
                  onClick={stopGenie}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D93829] hover:bg-[#B92D20] text-white text-xs font-bold"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop World</span>
                </button>
              ) : (
                <button
                  onClick={handleStartGenie}
                  disabled={genieConnecting}
                  className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#00B06F] hover:bg-[#009A61] disabled:opacity-50 text-white text-xs font-bold"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{genieConnecting ? 'Connecting...' : 'Launch Genie 4 World'}</span>
                </button>
              )}
            </div>

            <input
              type="text"
              value={geniePrompt}
              disabled={genieActive}
              onChange={(e) => setGeniePrompt(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[#111216] border border-[#2E3138] text-sm text-white focus:outline-none focus:border-[#0074E0]"
            />

            {genieError && (
              <div className="p-3 rounded-lg bg-[#D93829]/15 border border-[#D93829]/40 text-xs text-[#FCA5A5]">
                {genieError}
              </div>
            )}

            <div className="relative aspect-video rounded-xl bg-[#111216] border border-[#2E3138] overflow-hidden flex items-center justify-center">
              <video
                ref={genieVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
              {!genieActive && !genieConnecting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
                  <Sparkles className="w-8 h-8 text-[#0074E0] mb-2" />
                  <p className="text-xs text-[#9CA3AF] max-w-md">
                    Click Launch Genie 4 World to stream a live AI-simulated 3D world over WebRTC.
                  </p>
                </div>
              )}
            </div>

            {genieActive && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() =>
                    genieHandleRef.current?.steerWorld(
                      'Sudden dramatic lightning storm over floating voxel platforms'
                    )
                  }
                  className="px-3 py-1.5 rounded-md bg-[#23252B] hover:bg-[#2C2F37] text-xs font-semibold text-white"
                >
                  Trigger Storm
                </button>
                <button
                  onClick={() =>
                    genieHandleRef.current?.steerWorld(
                      'Bright glowing emerald speed boost strip appears ahead'
                    )
                  }
                  className="px-3 py-1.5 rounded-md bg-[#23252B] hover:bg-[#2C2F37] text-xs font-semibold text-white"
                >
                  Spawn Speed Strip
                </button>
                <span className="text-xs text-[#9CA3AF] ml-auto">
                  Controls: WASD or Arrow keys to steer
                </span>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
