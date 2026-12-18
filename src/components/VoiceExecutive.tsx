import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarCheck,
  FileText,
  Mic,
  MicOff,
  PhoneForwarded,
  Send,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CAMPUS_IMAGES } from '../data/seedData';
import {
  bookAppointmentAtomic,
  logWhatsAppDispatch,
  saveConversationLog,
  submitPublicEnquiry,
} from '../services/firestoreService';
import type {
  AppointmentSlot,
  BrochureItem,
  CollegeInformation,
  CourseFeeItem,
  CourseItem,
  KnowledgeBaseArticle,
  PublicSetting,
} from '../types';

interface VoiceExecutiveProps {
  college: CollegeInformation;
  courses: CourseItem[];
  fees: CourseFeeItem[];
  knowledgeBase: KnowledgeBaseArticle[];
  slots: AppointmentSlot[];
  brochures: BrochureItem[];
  publicSettings: PublicSetting;
  sourceHint?: string;
  courseHint?: string;
  onSlotBooked?: (slotId: string) => void;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant' | 'action';
  text: string;
  timestamp: string;
}

function floatTo16BitPCM(input: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export const VoiceExecutive: React.FC<VoiceExecutiveProps> = ({
  college,
  courses,
  fees,
  knowledgeBase,
  slots,
  brochures,
  publicSettings,
  sourceHint,
  courseHint,
  onSlotBooked,
}) => {
  const [language, setLanguage] = useState<'Hinglish' | 'Hindi' | 'English'>(
    publicSettings.defaultLanguage || 'Hinglish'
  );
  const [voiceGender, setVoiceGender] = useState<'female' | 'male'>(
    publicSettings.voiceGender || 'female'
  );
  const [voiceState, setVoiceState] = useState<'idle' | 'connecting' | 'listening' | 'speaking' | 'error'>('idle');
  const [voiceError, setVoiceError] = useState<string>('');
  const [autoSpeakChat, setAutoSpeakChat] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>('');
  const [isSendingChat, setIsSendingChat] = useState<boolean>(false);
  const [interactionId, setInteractionId] = useState<string | undefined>(undefined);
  const [collectedStudent, setCollectedStudent] = useState<{ name?: string; phone?: string }>({});
  const [escalated, setEscalated] = useState<boolean>(false);
  const [turns, setTurns] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        publicSettings.welcomeGreeting ||
        `Namaste! Main ${publicSettings.voicePersonaName || 'Aditi'} hoon, Tirupati College of Engineering, Lucknow ki AI Admission Executive. Aap B.Tech ya Polytechnic courses, verified fees, scholarship ya campus visit ke baare mein pooch sakte hain.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const turnsRef = useRef<ChatTurn[]>(turns);

  useEffect(() => {
    turnsRef.current = turns;
    if (transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight;
    }
  }, [turns]);

  useEffect(() => {
    return () => {
      stopVoiceSession(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appendTurn = (role: ChatTurn['role'], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTurns((prev) => [
      ...prev,
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role,
        text: clean,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const buildContextPayload = () => ({
    college,
    courses: courses.filter((c) => c.active && c.verified),
    fees: fees.filter((f) => f.verified),
    knowledgeBase: knowledgeBase.filter((k) => k.published),
    slots: slots.filter((s) => s.active && s.bookedCount < s.maxCapacity),
    brochures: brochures.filter((b) => b.published),
    voicePersonaName: voiceGender === 'male' ? 'Aarav' : publicSettings.voicePersonaName || 'Aditi',
    voiceGender,
    defaultLanguage: language,
    sourceHint,
    courseHint,
  });

  // Executes write/mutation actions triggered by either Live Voice or Text Chat
  const executeClientAction = async (
    name: string,
    args: Record<string, unknown>
  ): Promise<Record<string, unknown>> => {
    try {
      if (name === 'save_student_enquiry') {
        const studentName = String(args.studentName || '').trim();
        const phone = String(args.phone || '').trim();
        const interestedCourse = String(args.interestedCourse || 'B.Tech').trim();
        const res = await submitPublicEnquiry({
          studentName,
          phone,
          interestedCourse,
          qualification: args.qualification ? String(args.qualification) : undefined,
          city: args.city ? String(args.city) : undefined,
          admissionSession: args.admissionSession ? String(args.admissionSession) : '2026-27',
          guardianName: args.guardianName ? String(args.guardianName) : undefined,
          source: sourceHint === 'whatsapp' ? 'WhatsApp' : 'Voice Agent',
          aiSummary: args.summary ? String(args.summary) : undefined,
        });
        setCollectedStudent({ name: studentName, phone });
        appendTurn('action', `Saved admission enquiry for ${studentName} (${interestedCourse}) in CRM.`);
        return { saved: true, leadId: res.leadId };
      }

      if (name === 'book_appointment') {
        const slotId = String(args.slotId || '');
        const slot = slots.find((s) => s.id === slotId);
        if (!slot) {
          return { booked: false, error: 'Slot ID not found. Please check available slots first.' };
        }
        const studentName = String(args.studentName || collectedStudent.name || '').trim();
        const phone = String(args.phone || collectedStudent.phone || '').trim();
        const booked = await bookAppointmentAtomic({
          slot,
          studentName,
          phone,
          courseName: args.courseName ? String(args.courseName) : undefined,
          notes: `Booked via AI Executive (${language})`,
        });
        onSlotBooked?.(slot.id);
        appendTurn(
          'action',
          `Confirmed ${slot.type} on ${slot.date} (${slot.timeSlot}) with ${slot.counsellorName || 'Counsellor'}.`
        );
        return {
          booked: true,
          appointmentId: booked.appointmentId,
          date: slot.date,
          timeSlot: slot.timeSlot,
        };
      }

      if (name === 'send_brochure_whatsapp') {
        const phone = String(args.phone || collectedStudent.phone || '').trim();
        const itemType = String(args.itemType || 'Brochure PDF');
        const matched =
          brochures.find((b) => b.category.toLowerCase().includes(itemType.toLowerCase())) ||
          brochures[0];
        const resp = await fetch('/api/whatsapp/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: phone,
            text: `Tirupati College of Engineering, Lucknow — ${matched?.title || itemType}: ${matched?.fileUrl || college.website}`,
            mediaUrl: matched?.fileUrl?.startsWith('http') ? matched.fileUrl : undefined,
            messageType: itemType.toLowerCase().includes('photo') ? 'image' : 'document',
          }),
        });
        const waData = await resp.json();
        await logWhatsAppDispatch({
          phone,
          studentName: args.studentName ? String(args.studentName) : collectedStudent.name,
          messageType: itemType.toLowerCase().includes('photo') ? 'image' : 'document',
          content: `${matched?.title || itemType} sent via AI Executive`,
          mediaUrl: matched?.fileUrl,
          status: waData.status || 'Queued',
          errorMessage: waData.reason,
        });
        appendTurn('action', `Dispatched ${matched?.title || itemType} to WhatsApp (${phone}).`);
        return { sent: true, status: waData.status, item: matched?.title || itemType };
      }

      if (name === 'escalate_to_human_counsellor') {
        const reason = String(args.reason || 'Student requested human counsellor');
        const summary = String(args.summary || 'Escalated from AI Admission Executive');
        setEscalated(true);
        await saveConversationLog({
          studentName: args.studentName ? String(args.studentName) : collectedStudent.name,
          phone: args.phone ? String(args.phone) : collectedStudent.phone,
          channel: voiceState === 'listening' || voiceState === 'speaking' ? 'Voice WebRTC' : 'Chat Portal',
          language,
          transcript: turnsRef.current.map((t) => `${t.role}: ${t.text}`).join('\n'),
          summary,
          actionsTaken: 'Escalated to human admission counsellor',
          escalatedToHuman: true,
          escalationReason: reason,
        });
        appendTurn('action', `Transferred to Human Counsellor Desk (${reason}).`);
        return {
          escalated: true,
          counsellorPhone: college.admissionPhone,
          message: 'Senior admission counsellor notified with full conversation summary.',
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed';
      appendTurn('action', `Action notice: ${msg}`);
      return { ok: false, error: msg };
    }
    return { ok: true };
  };

  const stopPlaybackQueue = () => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    }
  };

  const playPcmChunk = (base64Data: string) => {
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
    const floatData = base64PcmToFloat32(base64Data);
    const buffer = ctx.createBuffer(1, floatData.length, 24000);
    buffer.getChannelData(0).set(floatData);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }
    source.start(nextStartTimeRef.current);
    nextStartTimeRef.current += buffer.duration;

    activeSourcesRef.current.add(source);
    setVoiceState('speaking');
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
        setVoiceState('listening');
      }
    };
  };

  const startVoiceSession = async () => {
    setVoiceError('');
    setVoiceState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputAudioCtxRef.current = inputCtx;
      outputAudioCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live-voice`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            context: buildContextPayload(),
          })
        );
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ready') {
          setVoiceState('listening');
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;
          source.connect(processor);
          processor.connect(inputCtx.destination);

          processor.onaudioprocess = (e) => {
            if (ws.readyState !== WebSocket.OPEN) return;
            const pcmBuffer = floatTo16BitPCM(e.inputBuffer.getChannelData(0));
            const base64 = arrayBufferToBase64(pcmBuffer);
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          };
        } else if (msg.type === 'audio' && msg.data) {
          playPcmChunk(msg.data);
        } else if (msg.type === 'input_transcript' && msg.text) {
          appendTurn('user', msg.text);
        } else if (msg.type === 'output_transcript' && msg.text) {
          appendTurn('assistant', msg.text);
        } else if (msg.type === 'interrupted') {
          stopPlaybackQueue();
          setVoiceState('listening');
        } else if (msg.type === 'tool_action') {
          if (msg.resolved) {
            appendTurn('action', `Verified ${msg.name.replace(/_/g, ' ')} from college database.`);
          } else {
            const actionRes = await executeClientAction(msg.name, msg.args || {});
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'tool_result',
                  callId: msg.callId,
                  name: msg.name,
                  result: actionRes,
                })
              );
            }
          }
        } else if (msg.type === 'error') {
          setVoiceError(msg.error || 'Voice assistant connection error.');
          setVoiceState('error');
        } else if (msg.type === 'closed') {
          setVoiceState('idle');
        }
      };

      ws.onerror = () => {
        setVoiceError('Could not connect to live voice server. You can continue using text chat below.');
        setVoiceState('error');
      };

      ws.onclose = () => {
        setVoiceState((prev) => (prev === 'error' ? 'error' : 'idle'));
      };
    } catch (err) {
      setVoiceError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow mic access or use text chat below.'
          : err instanceof Error
          ? err.message
          : 'Unable to start microphone.'
      );
      setVoiceState('error');
    }
  };

  const stopVoiceSession = (persistLog = true) => {
    try {
      processorRef.current?.disconnect();
      processorRef.current = null;
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      inputAudioCtxRef.current?.close();
      inputAudioCtxRef.current = null;
      stopPlaybackQueue();
      outputAudioCtxRef.current?.close();
      outputAudioCtxRef.current = null;
      if (wsRef.current) {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'close' }));
        }
        wsRef.current.close();
        wsRef.current = null;
      }
    } catch {
      // ignore teardown errors
    }

    if (persistLog && turnsRef.current.length > 1) {
      saveConversationLog({
        studentName: collectedStudent.name,
        phone: collectedStudent.phone,
        channel: 'Voice WebRTC',
        language,
        transcript: turnsRef.current.map((t) => `${t.role}: ${t.text}`).join('\n'),
        summary: `Voice conversation in ${language} (${turnsRef.current.length} turns)`,
        escalatedToHuman: escalated,
      }).catch(() => {});
    }
    setVoiceState('idle');
  };

  const speakTextReply = async (text: string) => {
    try {
      const resp = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voiceGender }),
      });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        audio.play().catch(() => {});
      }
    } catch {
      // silent TTS fallback
    }
  };

  const sendChatMessage = async (overrideText?: string) => {
    const text = (overrideText ?? chatInput).trim();
    if (!text || isSendingChat) return;
    if (!overrideText) setChatInput('');

    // If live voice is active, send text directly into the live session too
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      appendTurn('user', text);
      wsRef.current.send(JSON.stringify({ type: 'text', text }));
      return;
    }

    appendTurn('user', text);
    setIsSendingChat(true);
    setVoiceError('');

    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          previousInteractionId: interactionId,
          context: buildContextPayload(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'AI Assistant could not respond.');
      }

      if (data.interactionId) setInteractionId(data.interactionId);

      // Process any client-side Firestore actions returned by tool calls
      if (Array.isArray(data.actions)) {
        for (const act of data.actions) {
          if (
            act.name === 'save_student_enquiry' ||
            act.name === 'book_appointment' ||
            act.name === 'send_brochure_whatsapp' ||
            act.name === 'escalate_to_human_counsellor'
          ) {
            await executeClientAction(act.name, act.args || {});
          }
        }
      }

      const replyText = data.reply || 'Please let me know which course you are interested in.';
      appendTurn('assistant', replyText);

      if (autoSpeakChat) {
        speakTextReply(replyText);
      }

      // Persist conversation snapshot
      saveConversationLog({
        studentName: collectedStudent.name,
        phone: collectedStudent.phone,
        channel: sourceHint === 'whatsapp' ? 'WhatsApp Link' : 'Chat Portal',
        language,
        transcript: [...turnsRef.current, { role: 'user', text }, { role: 'assistant', text: replyText }]
          .map((t) => `${t.role}: ${t.text}`)
          .join('\n'),
        escalatedToHuman: escalated,
      }).catch(() => {});
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Unable to reach AI Admission Executive.');
    } finally {
      setIsSendingChat(false);
    }
  };

  const quickQuestions = [
    'B.Tech CSE fees aur eligibility kya hai?',
    'Polytechnic diploma courses bataiye',
    'UP Scholarship & hostel facility details',
    'Mujhe campus visit book karna hai',
    'Human counsellor se baat karni hai',
  ];

  const isLiveActive = voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'connecting';

  return (
    <section
      id="voice-executive"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
    >
      <div className="grid lg:grid-cols-12 items-stretch">
        {/* Left: Live Voice Executive Console */}
        <div className="lg:col-span-5 bg-slate-950 text-white p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-4 mb-6">
              <img
                src={CAMPUS_IMAGES.counsellor}
                alt="Aditi — AI Admission Executive"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-amber-400/50 shrink-0"
              />
              <div>
                <h2 className="text-xl font-bold tracking-tight text-white">
                  {voiceGender === 'male' ? 'Aarav' : publicSettings.voicePersonaName || 'Aditi'} · Admission Executive
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Hindi · Hinglish · English · Verified College Desk
                </p>
              </div>
            </div>

            {/* Language & Voice Controls */}
            <div className="space-y-3 mb-6">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
                {(['Hinglish', 'Hindi', 'English'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(lang)}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      language === lang
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => setVoiceGender('female')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    voiceGender === 'female' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Aditi (Female Voice)
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceGender('male')}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    voiceGender === 'male' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Aarav (Male Voice)
                </button>
              </div>
            </div>

            {/* Acoustic Status Indicator */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 mb-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-slate-300">
                  {voiceState === 'idle' && 'Ready for voice conversation'}
                  {voiceState === 'connecting' && 'Connecting microphone...'}
                  {voiceState === 'listening' && 'Listening to you — speak naturally'}
                  {voiceState === 'speaking' && 'Executive speaking...'}
                  {voiceState === 'error' && 'Microphone paused — use chat or retry'}
                </span>
                {isLiveActive && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Live
                  </span>
                )}
              </div>

              <div className="flex items-end justify-center gap-1.5 h-12" aria-hidden="true">
                {[0.35, 0.7, 1, 0.55, 0.85, 0.45, 0.95, 0.6, 0.8, 0.4].map((scale, idx) => (
                  <div
                    key={idx}
                    className={`w-1.5 rounded-full transition-transform duration-200 ${
                      voiceState === 'speaking'
                        ? 'bg-amber-400'
                        : voiceState === 'listening'
                        ? 'bg-blue-400'
                        : 'bg-slate-700'
                    }`}
                    style={{
                      height: '100%',
                      transform:
                        voiceState === 'speaking'
                          ? `scaleY(${scale})`
                          : voiceState === 'listening'
                          ? `scaleY(${0.35 + (idx % 3) * 0.18})`
                          : 'scaleY(0.18)',
                    }}
                  />
                ))}
              </div>
            </div>

            {voiceError && (
              <div className="mb-4 p-3 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-200">
                {voiceError}
              </div>
            )}
          </div>

          <div className="space-y-3">
            {!isLiveActive ? (
              <button
                type="button"
                onClick={startVoiceSession}
                className="w-full flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors whitespace-nowrap"
              >
                <Mic className="w-4 h-4" />
                Start Voice Conversation
              </button>
            ) : (
              <button
                type="button"
                onClick={() => stopVoiceSession(true)}
                className="w-full flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-500 rounded-xl transition-colors whitespace-nowrap"
              >
                <MicOff className="w-4 h-4" />
                End Voice Call & Save Summary
              </button>
            )}

            <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
              <button
                type="button"
                onClick={() => setAutoSpeakChat((v) => !v)}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
              >
                {autoSpeakChat ? <Volume2 className="w-3.5 h-3.5 text-amber-400" /> : <VolumeX className="w-3.5 h-3.5" />}
                {autoSpeakChat ? 'Auto-voice chat replies: On' : 'Auto-voice chat replies: Off'}
              </button>
              <button
                type="button"
                onClick={() => sendChatMessage('Please connect me with a human admission counsellor.')}
                className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 transition-colors"
              >
                <PhoneForwarded className="w-3.5 h-3.5" />
                Human Counsellor
              </button>
            </div>
          </div>
        </div>

        {/* Right: Real-time Transcript, Action Log & Bilingual Chat */}
        <div className="lg:col-span-7 flex flex-col justify-between bg-white p-6 sm:p-8 min-h-[460px]">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Live Admission Conversation & Verified Actions
              </h3>
              <p className="text-xs text-slate-500">
                Answers strictly from verified TCE Lucknow courses, fees & knowledge base
              </p>
            </div>
            {escalated && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                <UserCheck className="w-3.5 h-3.5" />
                Counsellor Handover Active
              </span>
            )}
          </div>

          <div
            ref={transcriptScrollRef}
            className="flex-1 overflow-y-auto py-4 space-y-3 max-h-[300px] pr-1"
          >
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex ${
                  turn.role === 'user'
                    ? 'justify-end'
                    : turn.role === 'action'
                    ? 'justify-center'
                    : 'justify-start'
                }`}
              >
                {turn.role === 'action' ? (
                  <div className="inline-flex items-center gap-2 text-xs text-blue-900 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded-lg">
                    {turn.text.includes('Confirmed') ? (
                      <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{turn.text}</span>
                  </div>
                ) : (
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-blue-900 text-white'
                        : 'bg-slate-100 text-slate-800 border border-slate-200'
                    }`}
                  >
                    <p>{turn.text}</p>
                    <span
                      className={`block text-[11px] mt-1 tabular-nums ${
                        turn.role === 'user' ? 'text-blue-200' : 'text-slate-500'
                      }`}
                    >
                      {turn.timestamp}
                    </span>
                  </div>
                )}
              </div>
            ))}
            {isSendingChat && (
              <div className="text-xs text-slate-500">Checking verified college records...</div>
            )}
          </div>

          {/* Quick prompts + Input */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {quickQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendChatMessage(q)}
                  className="text-xs text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-900 border border-slate-200 px-2.5 py-1.5 rounded-md transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChatMessage();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask in Hindi, Hinglish, or English (e.g. B.Tech CSE fees kya hai?)"
                className="flex-1 px-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 focus:bg-white"
              />
              <button
                type="submit"
                disabled={isSendingChat || !chatInput.trim()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};
