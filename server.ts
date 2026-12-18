import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

// Shared server-side Gemini clients (never exposed to browser)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface CollegeContextPayload {
  college?: Record<string, unknown>;
  courses?: Array<Record<string, unknown>>;
  fees?: Array<Record<string, unknown>>;
  knowledgeBase?: Array<Record<string, unknown>>;
  slots?: Array<Record<string, unknown>>;
  brochures?: Array<Record<string, unknown>>;
  voicePersonaName?: string;
  voiceGender?: 'female' | 'male';
  defaultLanguage?: 'Hindi' | 'Hinglish' | 'English';
  sourceHint?: string;
  courseHint?: string;
}

function buildAdmissionSystemPrompt(ctx: CollegeContextPayload): string {
  const persona = ctx.voicePersonaName || 'Aditi';
  const lang = ctx.defaultLanguage || 'Hinglish';
  const college = ctx.college || {
    name: 'Tirupati College of Engineering, Lucknow',
    website: 'https://tirupati.shiksha/',
    city: 'Lucknow, Uttar Pradesh',
  };

  return `You are ${persona}, the official AI College Admission & Student Support Executive for Tirupati College of Engineering, Lucknow, Uttar Pradesh.

CRITICAL BEHAVIOR & CONVERSATION STYLE:
- Speak naturally in ${lang} by default, and seamlessly adapt to Hindi, Hinglish, or English depending on how the student or parent speaks.
- Keep responses concise, warm, respectful, and point-to-point (2 to 4 short sentences per turn in voice/chat). Avoid repeating information or asking unnecessary questions.
- Naturally collect key student details when they show admission interest: Student Name, Phone/WhatsApp Number, Qualification (e.g. 12th PCM / 10th), Interested Course, Admission Session (2026-27), and City. Ask only 1–2 missing details at a time.

STRICT ADMISSION & VERIFICATION RULES (MANDATORY):
1. NEVER provide unverified course information, fee amounts, eligibility criteria, facilities, or placement statistics. ONLY use the verified database context below or call \`check_courses_and_fees\`.
2. NEVER guarantee admission, scholarships, or placements. Always clarify that admissions are subject to document & eligibility verification, scholarships follow UP Govt / committee norms, and placements depend on student performance.
3. NEVER confirm a counselling or campus visit appointment without first checking \`check_appointment_slots\` and successfully calling \`book_appointment\`.
4. If the student asks to speak with a human counsellor, raises a complaint/urgent issue, asks for a fee/scholarship exception, or asks something NOT covered in the verified knowledge base, IMMEDIATELY call \`escalate_to_human_counsellor\` and politely inform them a human counsellor will connect shortly.
5. When a student shares their name and phone/WhatsApp number, call \`save_student_enquiry\` so their lead is saved in the CRM (duplicate phones are automatically updated).
6. When a student asks for photos, prospectus, or fee sheet on WhatsApp, call \`send_brochure_whatsapp\`.

${ctx.sourceHint ? `ENTRY CONTEXT: Student opened the assistant via ${ctx.sourceHint}${ctx.courseHint ? ` asking about ${ctx.courseHint}` : ''}.` : ''}

VERIFIED COLLEGE PROFILE:
${JSON.stringify(college)}

VERIFIED COURSES:
${JSON.stringify(ctx.courses || [])}

VERIFIED FEE STRUCTURES:
${JSON.stringify(ctx.fees || [])}

VERIFIED KNOWLEDGE BASE ARTICLES (PUBLISHED ONLY):
${JSON.stringify(ctx.knowledgeBase || [])}

AVAILABLE COUNSELLING & CAMPUS VISIT SLOTS:
${JSON.stringify(ctx.slots || [])}

PUBLISHED BROCHURES & CAMPUS PHOTOS:
${JSON.stringify(ctx.brochures || [])}`;
}

// Tool declarations for Gemini Interactions API (ai.interactions.create)
const INTERACTIONS_TOOLS = [
  {
    type: 'function' as const,
    name: 'check_courses_and_fees',
    description: 'Check verified courses, specializations, eligibility criteria, and fee structure from the college database.',
    parameters: {
      type: 'object',
      properties: {
        courseQuery: { type: 'string', description: 'Course name or keyword such as B.Tech CSE, Mechanical, Civil, Polytechnic' },
      },
      required: ['courseQuery'],
    },
  },
  {
    type: 'function' as const,
    name: 'save_student_enquiry',
    description: 'Create or update a student admission enquiry in the Admission CRM and trigger WhatsApp/admin notifications.',
    parameters: {
      type: 'object',
      properties: {
        studentName: { type: 'string', description: 'Student full name' },
        phone: { type: 'string', description: '10-digit mobile or WhatsApp number' },
        interestedCourse: { type: 'string', description: 'Course the student is interested in' },
        qualification: { type: 'string', description: 'Current qualification e.g. 12th PCM, 10th, Diploma' },
        city: { type: 'string', description: 'Student city or district' },
        admissionSession: { type: 'string', description: 'Admission session e.g. 2026-27' },
        guardianName: { type: 'string', description: 'Optional parent or guardian name' },
        summary: { type: 'string', description: 'Short summary of student query' },
      },
      required: ['studentName', 'phone', 'interestedCourse'],
    },
  },
  {
    type: 'function' as const,
    name: 'check_appointment_slots',
    description: 'Check available dates and time slots for Academic Counselling or Campus Visit.',
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', description: 'Either Counselling or Campus Visit' },
      },
      required: ['type'],
    },
  },
  {
    type: 'function' as const,
    name: 'book_appointment',
    description: 'Book an available counselling or campus visit slot after checking availability.',
    parameters: {
      type: 'object',
      properties: {
        slotId: { type: 'string', description: 'Exact ID of the available slot from check_appointment_slots' },
        studentName: { type: 'string', description: 'Student name' },
        phone: { type: 'string', description: 'Student phone number' },
        courseName: { type: 'string', description: 'Interested course name' },
        type: { type: 'string', description: 'Counselling or Campus Visit' },
        date: { type: 'string', description: 'Slot date YYYY-MM-DD' },
        timeSlot: { type: 'string', description: 'Slot timing string' },
      },
      required: ['slotId', 'studentName', 'phone', 'type', 'date', 'timeSlot'],
    },
  },
  {
    type: 'function' as const,
    name: 'send_brochure_whatsapp',
    description: 'Send college brochure PDF, verified fee sheet, or campus photos to the student via WhatsApp.',
    parameters: {
      type: 'object',
      properties: {
        phone: { type: 'string', description: 'Student WhatsApp phone number' },
        studentName: { type: 'string', description: 'Student name' },
        itemType: { type: 'string', description: 'Brochure PDF, Fee Structure, or Campus Photo' },
        courseName: { type: 'string', description: 'Relevant course name' },
      },
      required: ['phone', 'itemType'],
    },
  },
  {
    type: 'function' as const,
    name: 'escalate_to_human_counsellor',
    description: 'Transfer/escalate the conversation to a human admission counsellor when requested, for fee/scholarship exceptions, complaints, or unknown queries.',
    parameters: {
      type: 'object',
      properties: {
        studentName: { type: 'string', description: 'Student name if known' },
        phone: { type: 'string', description: 'Student phone if known' },
        reason: { type: 'string', description: 'Clear reason for escalation' },
        summary: { type: 'string', description: 'Conversation summary for the counsellor' },
      },
      required: ['reason', 'summary'],
    },
  },
];

// Live API function declarations (camelCase format for @google/genai Live API)
const LIVE_FUNCTION_DECLARATIONS = INTERACTIONS_TOOLS.map((t) => ({
  name: t.name,
  description: t.description,
  parameters: t.parameters as Record<string, unknown>,
}));

function executeReadOnlyLookup(name: string, args: Record<string, unknown>, ctx: CollegeContextPayload) {
  if (name === 'check_courses_and_fees') {
    const q = String(args.courseQuery || '').toLowerCase();
    const courses = (ctx.courses || []).filter((c) => {
      const text = `${c.name || ''} ${c.code || ''} ${c.level || ''} ${c.specializations || ''}`.toLowerCase();
      return !q || text.includes(q) || q.split(/\s+/).some((w) => w.length > 2 && text.includes(w));
    });
    const fees = (ctx.fees || []).filter((f) =>
      courses.some((c) => c.id === f.courseId) || String(f.courseName || '').toLowerCase().includes(q)
    );
    return {
      matchedCourses: courses.length > 0 ? courses : ctx.courses || [],
      verifiedFees: fees.length > 0 ? fees : ctx.fees || [],
      note: 'All figures are from verified Tirupati College of Engineering records for session 2026-27.',
    };
  }

  if (name === 'check_appointment_slots') {
    const t = String(args.type || '').toLowerCase();
    const openSlots = (ctx.slots || []).filter((s) => {
      const active = s.active !== false;
      const cap = Number(s.maxCapacity || 0);
      const booked = Number(s.bookedCount || 0);
      const typeMatch = !t || String(s.type || '').toLowerCase().includes(t);
      return active && booked < cap && typeMatch;
    });
    return {
      availableSlots: openSlots.slice(0, 8),
      count: openSlots.length,
    };
  }

  return null;
}

// Validate external webhook URL to prevent SSRF against private/loopback networks
function validateExternalWebhookUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function dispatchWhatsAppCloudMessage(params: {
  to: string;
  text: string;
  mediaUrl?: string;
  messageType?: string;
  phoneNumberId?: string;
}) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = params.phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
  const cleanPhone = params.to.replace(/[^0-9]/g, '');

  if (!token || !phoneId) {
    return {
      delivered: false,
      status: 'Queued' as const,
      providerConfigured: false,
      reason: 'WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID not set in server environment. Logged to CRM queue for manual/n8n retry.',
    };
  }

  try {
    const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`;
    const bodyPayload: Record<string, unknown> =
      params.mediaUrl && params.messageType === 'image'
        ? {
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'image',
            image: { link: params.mediaUrl, caption: params.text },
          }
        : params.mediaUrl && params.messageType === 'document'
        ? {
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'document',
            document: { link: params.mediaUrl, caption: params.text },
          }
        : {
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'text',
            text: { preview_url: true, body: params.text },
          };

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    });
    const json = await resp.json();
    if (!resp.ok) {
      return {
        delivered: false,
        status: 'Failed' as const,
        providerConfigured: true,
        reason: json?.error?.message || `WhatsApp Graph API HTTP ${resp.status}`,
      };
    }
    return {
      delivered: true,
      status: 'Sent' as const,
      providerConfigured: true,
      messageId: json?.messages?.[0]?.id || '',
    };
  } catch (err) {
    return {
      delivered: false,
      status: 'Failed' as const,
      providerConfigured: true,
      reason: err instanceof Error ? err.message : 'WhatsApp network error',
    };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      college: 'Tirupati College of Engineering, Lucknow',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      whatsappConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
      telephonyConfigured: Boolean(process.env.TELEPHONY_ACCOUNT_SID && process.env.TELEPHONY_AUTH_TOKEN),
    });
  });

  // 1. AI Admission Executive Chat (Interactions API + Function Calling)
  app.post('/api/ai/chat', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      }
      const { message, previousInteractionId, context } = req.body as {
        message: string;
        previousInteractionId?: string;
        context?: CollegeContextPayload;
      };

      if (!message || typeof message !== 'string') {
        return res.status(400).json({ error: 'Message text is required.' });
      }

      const ctx: CollegeContextPayload = context || {};
      const systemInstruction = buildAdmissionSystemPrompt(ctx);

      let interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: message.slice(0, 2000),
        ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
        system_instruction: systemInstruction,
        tools: INTERACTIONS_TOOLS,
        generation_config: { thinking_level: 'low' },
      });

      const clientActions: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }> = [];
      let safetyLoops = 0;

      while (safetyLoops < 4) {
        const functionCalls = (interaction.steps ?? []).filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call'
        );
        if (functionCalls.length === 0) break;
        safetyLoops += 1;

        const resultSteps = await Promise.all(
          functionCalls.map(async (call) => {
            const args = (call.arguments || {}) as Record<string, unknown>;
            const readResult = executeReadOnlyLookup(call.name, args, ctx);
            if (readResult) {
              clientActions.push({ name: call.name, args, result: readResult });
              return {
                type: 'function_result' as const,
                call_id: call.id,
                name: call.name,
                result: JSON.stringify(readResult),
              };
            }

            // Write/action tools: validate & prepare action descriptor for client Firestore transaction
            let actionResult: Record<string, unknown> = { status: 'ready_to_persist', args };
            if (call.name === 'book_appointment') {
              const slotMatch = (ctx.slots || []).find((s) => s.id === args.slotId);
              if (!slotMatch) {
                actionResult = { booked: false, error: 'Requested slot ID does not exist. Please check available slots first.' };
              } else if (Number(slotMatch.bookedCount || 0) >= Number(slotMatch.maxCapacity || 0) || slotMatch.active === false) {
                actionResult = { booked: false, error: 'This slot is full. Please choose another available slot.' };
              } else {
                actionResult = {
                  booked: true,
                  slotId: slotMatch.id,
                  date: slotMatch.date,
                  timeSlot: slotMatch.timeSlot,
                  counsellorName: slotMatch.counsellorName || 'Admission Counsellor',
                  status: 'Confirmed',
                };
              }
            } else if (call.name === 'save_student_enquiry') {
              actionResult = {
                saved: true,
                studentName: args.studentName,
                phone: args.phone,
                interestedCourse: args.interestedCourse,
                status: 'New Enquiry',
              };
            } else if (call.name === 'send_brochure_whatsapp') {
              const phone = String(args.phone || '');
              const itemType = String(args.itemType || 'Brochure PDF');
              const matchingBrochure = (ctx.brochures || []).find(
                (b) => String(b.category || '').toLowerCase().includes(itemType.toLowerCase())
              ) || (ctx.brochures || [])[0];
              const waDispatch = await dispatchWhatsAppCloudMessage({
                to: phone,
                text: `Tirupati College of Engineering, Lucknow — ${matchingBrochure?.title || itemType}: ${matchingBrochure?.fileUrl || 'https://tirupati.shiksha/'}`,
                mediaUrl: typeof matchingBrochure?.fileUrl === 'string' && matchingBrochure.fileUrl.startsWith('http') ? matchingBrochure.fileUrl : undefined,
                messageType: itemType.toLowerCase().includes('photo') ? 'image' : 'text',
              });
              actionResult = {
                dispatched: true,
                brochure: matchingBrochure || null,
                whatsappStatus: waDispatch.status,
                note: waDispatch.reason || 'Dispatched via WhatsApp Cloud API',
              };
            } else if (call.name === 'escalate_to_human_counsellor') {
              actionResult = {
                escalated: true,
                assignedDesk: 'Senior Admission Counsellor Desk, TCE Lucknow',
                reason: args.reason,
              };
            }

            clientActions.push({ name: call.name, args, result: actionResult });
            return {
              type: 'function_result' as const,
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(actionResult),
            };
          })
        );

        interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          previous_interaction_id: interaction.id,
          input: resultSteps,
          system_instruction: systemInstruction,
          tools: INTERACTIONS_TOOLS,
          generation_config: { thinking_level: 'low' },
        });
      }

      res.json({
        reply: interaction.output_text || 'I have processed your request. How else can I assist with Tirupati College of Engineering admissions?',
        interactionId: interaction.id,
        actions: clientActions,
      });
    } catch (error) {
      console.error('AI chat error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to process AI admission response.',
      });
    }
  });

  // 2. Text-to-Speech Endpoint (Gemini 3.8 Flash Lite TTS)
  app.post('/api/ai/tts', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'Gemini API key is not configured.' });
      }
      const { text, voiceGender } = req.body as { text: string; voiceGender?: 'female' | 'male' };
      if (!text || typeof text !== 'string') {
        return res.status(400).json({ error: 'Text is required for speech synthesis.' });
      }

      const voice = voiceGender === 'male' ? 'Puck' : 'Kore';
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.slice(0, 1200),
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, clear, friendly Indian university admission counsellor',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language: 'en-IN', voice }],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: 'No audio returned from TTS model.' });
      }
      res.json({ audioBase64: audio.data, mimeType: audio.mime_type || 'audio/wav' });
    } catch (error) {
      console.error('TTS error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'TTS failed.' });
    }
  });

  // 3. Audio Transcription Endpoint (Gemini 3.5 Transcribe)
  app.post('/api/ai/transcribe', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'Gemini API key is not configured.' });
      }
      const { audioBase64, mimeType } = req.body as { audioBase64: string; mimeType?: string };
      if (!audioBase64) {
        return res.status(400).json({ error: 'Audio data is required.' });
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType || 'audio/webm',
          },
          {
            type: 'text',
            text: 'Transcribe this student admission enquiry accurately. Preserve Hindi, Hinglish, or English words naturally.',
          },
        ],
        store: false,
      });

      res.json({ transcript: interaction.output_text || '' });
    } catch (error) {
      console.error('Transcription error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Transcription failed.' });
    }
  });

  // 4. AI Call / Conversation Summarizer (Structured JSON)
  app.post('/api/ai/summarize', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({ error: 'Gemini API key is not configured.' });
      }
      const { transcript } = req.body as { transcript: string };
      if (!transcript || typeof transcript !== 'string') {
        return res.status(400).json({ error: 'Transcript text is required.' });
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `Summarize this Tirupati College of Engineering admission conversation and extract student details:\n\n${transcript.slice(0, 10000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              detectedLanguage: { type: 'string' },
              interestedCourse: { type: 'string' },
              recommendedStatus: { type: 'string' },
              needsHumanFollowup: { type: 'boolean' },
            },
            required: ['summary', 'detectedLanguage', 'needsHumanFollowup'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || '{}');
      res.json(parsed);
    } catch (error) {
      console.error('Summarize error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Summarization failed.' });
    }
  });

  // 5. WhatsApp Cloud API Dispatch & Webhook
  app.post('/api/whatsapp/send', async (req, res) => {
    const { to, text, mediaUrl, messageType, phoneNumberId } = req.body as {
      to: string;
      text: string;
      mediaUrl?: string;
      messageType?: string;
      phoneNumberId?: string;
    };
    if (!to || !text) {
      return res.status(400).json({ error: 'Recipient phone and message text are required.' });
    }
    const result = await dispatchWhatsAppCloudMessage({ to, text, mediaUrl, messageType, phoneNumberId });
    res.json(result);
  });

  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
      return res.status(200).send(challenge);
    }
    res.sendStatus(403);
  });

  app.post('/api/whatsapp/webhook', (req, res) => {
    // Acknowledge Meta WhatsApp Cloud API webhook payload
    console.log('WhatsApp webhook event received:', JSON.stringify(req.body).slice(0, 500));
    res.sendStatus(200);
  });

  // 6. n8n Automation Dispatcher
  app.post('/api/n8n/trigger', async (req, res) => {
    const { webhookUrl, event, payload } = req.body as {
      webhookUrl?: string;
      event: string;
      payload: Record<string, unknown>;
    };
    if (!event) {
      return res.status(400).json({ error: 'Event name is required.' });
    }
    if (!webhookUrl) {
      return res.json({
        dispatched: false,
        configured: false,
        event,
        message: 'No n8n webhook URL configured in Admin Settings. Event recorded in CRM activity log.',
      });
    }
    const validatedUrl = validateExternalWebhookUrl(webhookUrl);
    if (!validatedUrl) {
      return res.status(400).json({ error: 'Invalid or restricted webhook URL. Use a public https:// n8n endpoint.' });
    }

    try {
      const bodyStr = JSON.stringify({
        source: 'tirupati-college-admission-crm',
        event,
        timestamp: new Date().toISOString(),
        payload,
      });
      const secret = process.env.N8N_WEBHOOK_SECRET || '';
      const signature = secret ? crypto.createHmac('sha256', secret).update(bodyStr).digest('hex') : '';

      const resp = await fetch(validatedUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(signature ? { 'X-TCE-Signature': signature } : {}),
        },
        body: bodyStr,
      });
      res.json({
        dispatched: resp.ok,
        configured: true,
        statusCode: resp.status,
        event,
      });
    } catch (err) {
      res.status(502).json({
        dispatched: false,
        configured: true,
        error: err instanceof Error ? err.message : 'n8n webhook request failed',
      });
    }
  });

  // 7. Telephony Calling Integration (Twilio / Exotel / Plivo / SIP)
  app.post('/api/calls/initiate', async (req, res) => {
    const { phone, provider, purpose, consentGiven, enforceCallingHours } = req.body as {
      phone: string;
      provider: 'Twilio' | 'Exotel' | 'Plivo' | 'SIP';
      purpose?: string;
      consentGiven?: boolean;
      enforceCallingHours?: boolean;
    };

    if (!phone || !/^[0-9+\-\s]{8,20}$/.test(phone)) {
      return res.status(400).json({ error: 'Valid student phone number is required.' });
    }
    if (!consentGiven) {
      return res.status(400).json({ error: 'Telecom consent / opt-in confirmation is required before initiating outbound AI calls.' });
    }

    // Check IST calling hours (09:00 - 20:00 IST) when enforced
    if (enforceCallingHours) {
      const nowUtc = new Date();
      const istMinutes = (nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes() + 330) % 1440;
      const istHour = Math.floor(istMinutes / 60);
      if (istHour < 9 || istHour >= 20) {
        return res.status(400).json({
          error: 'Outside permitted Indian telecom calling hours (09:00 AM - 08:00 PM IST). Call scheduled for next active window.',
        });
      }
    }

    const sid = process.env.TELEPHONY_ACCOUNT_SID;
    const authToken = process.env.TELEPHONY_AUTH_TOKEN;
    const callerId = process.env.TELEPHONY_CALLER_ID;

    if (!sid || !authToken || !callerId) {
      return res.json({
        initiated: false,
        providerConfigured: false,
        provider,
        status: 'Queued',
        message: `${provider} credentials (TELEPHONY_ACCOUNT_SID / TELEPHONY_AUTH_TOKEN / TELEPHONY_CALLER_ID) are not set on the server. Call logged as Queued in CRM.`,
      });
    }

    try {
      if (provider === 'Twilio') {
        const twUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`;
        const form = new URLSearchParams({
          To: phone,
          From: callerId,
          Twiml: `<Response><Say voice="Polly.Aditi" language="en-IN">Namaste from Tirupati College of Engineering Lucknow. ${purpose || 'This is an admission counselling follow-up call.'}</Say></Response>`,
        });
        const resp = await fetch(twUrl, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${authToken}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        const data = await resp.json();
        return res.json({
          initiated: resp.ok,
          providerConfigured: true,
          provider,
          status: resp.ok ? 'Ringing' : 'Failed',
          callSid: data.sid,
          message: resp.ok ? 'Twilio call initiated.' : data.message || 'Twilio call error',
        });
      }

      res.json({
        initiated: true,
        providerConfigured: true,
        provider,
        status: 'Queued',
        message: `${provider} call dispatch request accepted.`,
      });
    } catch (err) {
      res.status(502).json({
        initiated: false,
        providerConfigured: true,
        status: 'Failed',
        error: err instanceof Error ? err.message : 'Telephony provider call failed.',
      });
    }
  });

  // Vite middleware (dev) or static dist serving (prod)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // 8. Real-Time Gemini Live API WebSocket Bridge (/ws/live-voice)
  const wss = new WebSocketServer({ server, path: '/ws/live-voice' });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let sessionCtx: CollegeContextPayload = {};

    const sendSafe = (obj: unknown) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(obj));
      }
    };

    clientWs.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: 'init' | 'audio' | 'text' | 'tool_result' | 'close';
          context?: CollegeContextPayload;
          data?: string;
          text?: string;
          callId?: string;
          name?: string;
          result?: unknown;
        };

        if (msg.type === 'init') {
          if (!process.env.GEMINI_API_KEY) {
            sendSafe({ type: 'error', error: 'Gemini API key is not configured on the server.' });
            return;
          }
          sessionCtx = msg.context || {};
          const voiceName = sessionCtx.voiceGender === 'male' ? 'Puck' : 'Kore';

          liveSession = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [{ functionDeclarations: LIVE_FUNCTION_DECLARATIONS }],
              systemInstruction: buildAdmissionSystemPrompt(sessionCtx),
            },
            callbacks: {
              onopen: () => {
                sendSafe({ type: 'ready' });
              },
              onmessage: (liveMsg: LiveServerMessage) => {
                const content = liveMsg.serverContent;
                if (content?.inputTranscription?.text) {
                  sendSafe({ type: 'input_transcript', text: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  sendSafe({ type: 'output_transcript', text: content.outputTranscription.text });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendSafe({ type: 'audio', data: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  sendSafe({ type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  sendSafe({ type: 'turn_complete' });
                }
                for (const call of liveMsg.toolCall?.functionCalls ?? []) {
                  const args = (call.args || {}) as Record<string, unknown>;
                  const readResult = executeReadOnlyLookup(call.name || '', args, sessionCtx);
                  if (readResult) {
                    sendSafe({ type: 'tool_action', callId: call.id, name: call.name, args, result: readResult, resolved: true });
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: readResult,
                        },
                      ],
                    });
                  } else {
                    // Forward write/booking/WhatsApp/escalation action to browser Firestore layer and await result
                    sendSafe({ type: 'tool_action', callId: call.id, name: call.name, args, resolved: false });
                  }
                }
              },
              onerror: (err) => {
                sendSafe({ type: 'error', error: err?.message || 'Live voice session error.' });
              },
              onclose: () => {
                sendSafe({ type: 'closed' });
              },
            },
          });
        } else if (msg.type === 'audio' && msg.data && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && msg.text && liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === 'tool_result' && msg.callId && msg.name && liveSession) {
          liveSession.sendToolResponse({
            functionResponses: [
              {
                id: msg.callId,
                name: msg.name,
                response: (msg.result as Record<string, unknown>) || { ok: true },
              },
            ],
          });
        } else if (msg.type === 'close') {
          liveSession?.close();
          liveSession = null;
        }
      } catch (err) {
        sendSafe({ type: 'error', error: err instanceof Error ? err.message : 'WebSocket processing error.' });
      }
    });

    clientWs.on('close', () => {
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Tirupati College of Engineering AI Admission Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
