import React, { useState } from 'react';
import { RefreshCw, Save, Send, UserPlus, Webhook } from 'lucide-react';
import {
  logWhatsAppDispatch,
  makeId,
  saveCollegeInfoAndSettings,
  saveStaffMember,
} from '../../services/firestoreService';
import type {
  ActivityLogItem,
  CollegeInformation,
  ConversationItem,
  IntegrationSetting,
  PublicSetting,
  StaffMemberItem,
  WhatsAppMessageItem,
} from '../../types';

interface CrmAutomationSettingsProps {
  mode: 'conversations' | 'whatsapp' | 'settings' | 'logs';
  conversations: ConversationItem[];
  whatsappMessages: WhatsAppMessageItem[];
  activityLogs: ActivityLogItem[];
  staff: StaffMemberItem[];
  collegeInfo: CollegeInformation;
  publicSettings: PublicSetting;
  integrationSettings: IntegrationSetting;
  actorEmail: string;
  onRefresh: () => void;
}

export const CrmAutomationSettings: React.FC<CrmAutomationSettingsProps> = ({
  mode,
  conversations,
  whatsappMessages,
  activityLogs,
  staff,
  collegeInfo,
  publicSettings,
  integrationSettings,
  actorEmail,
  onRefresh,
}) => {
  // WhatsApp manual send
  const [waPhone, setWaPhone] = useState('');
  const [waText, setWaText] = useState('');
  const [msg, setMsg] = useState('');

  // Settings drafts
  const [colDraft, setColDraft] = useState<CollegeInformation>(collegeInfo);
  const [pubDraft, setPubDraft] = useState<PublicSetting>(publicSettings);
  const [intDraft, setIntDraft] = useState<IntegrationSetting>(integrationSettings);

  // Staff invite form
  const [stUid, setStUid] = useState('');
  const [stName, setStName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [stRole, setStRole] = useState<StaffMemberItem['role']>('counsellor');

  const handleSendWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: waPhone, text: waText }),
    });
    const data = await resp.json();
    await logWhatsAppDispatch({
      phone: waPhone,
      messageType: 'text',
      content: waText,
      status: data.status || 'Queued',
      errorMessage: data.reason,
    });
    setMsg(data.reason || 'WhatsApp message sent.');
    setWaText('');
    onRefresh();
  };

  const handleTestN8n = async (event: string, webhookUrl?: string) => {
    const resp = await fetch('/api/n8n/trigger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webhookUrl,
        event,
        payload: {
          college: colDraft.name,
          triggeredBy: actorEmail,
          sample: true,
        },
      }),
    });
    const data = await resp.json();
    setMsg(data.message || `n8n event "${event}" dispatched (HTTP ${data.statusCode || 200}).`);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCollegeInfoAndSettings(colDraft, pubDraft, intDraft, actorEmail);
    setMsg('College information, Voice Executive persona, and Integration settings saved to Firestore.');
    onRefresh();
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveStaffMember(
      {
        uid: stUid.trim() || makeId('staff'),
        name: stName.trim(),
        email: stEmail.trim(),
        role: stRole,
        department: 'Admissions',
        languages: 'Hindi, Hinglish, English',
        active: true,
      },
      actorEmail
    );
    setStUid('');
    setStName('');
    setStEmail('');
    setMsg('Counsellor added to admission team.');
    onRefresh();
  };

  if (mode === 'conversations') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        <div className="px-4 py-3 bg-slate-50 text-xs font-bold text-slate-700">
          Voice & Chat Transcripts ({conversations.length})
        </div>
        {conversations.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No voice or chat transcripts logged yet. Speak with Aditi on the public portal to test live logging.
          </div>
        ) : (
          conversations.map((c) => (
            <div key={c.id} className="p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900">
                  {c.studentName || 'Prospective Student'} · {c.phone || 'Unregistered phone'}
                </div>
                <div className="text-slate-500">
                  {c.channel} · {c.language}
                  {c.escalatedToHuman && (
                    <span className="ml-2 text-red-700 font-semibold">· Escalated: {c.escalationReason}</span>
                  )}
                </div>
              </div>
              {c.summary && <div className="text-blue-950 font-medium">Summary: {c.summary}</div>}
              <pre className="whitespace-pre-wrap font-sans text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-40 overflow-y-auto">
                {c.transcript}
              </pre>
            </div>
          ))
        )}
      </div>
    );
  }

  if (mode === 'whatsapp') {
    return (
      <div className="space-y-6">
        {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">{msg}</div>}

        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleSendWhatsApp} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="text-sm font-bold text-slate-900">Send WhatsApp Cloud API Message</div>
            <input
              required
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <textarea
              required
              rows={3}
              value={waText}
              onChange={(e) => setWaText(e.target.value)}
              placeholder="Write admission guidance, voice link, or reminder..."
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
            >
              <Send className="w-3.5 h-3.5" />
              Dispatch WhatsApp Message
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Webhook className="w-4 h-4 text-amber-700" />
              n8n Automation Triggers
            </div>
            <p className="text-xs text-slate-600">
              Test live webhook dispatches to your n8n workflows configured in Admin Settings.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleTestN8n('new_enquiry', intDraft.n8nNewEnquiryWebhook)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Test New Enquiry
              </button>
              <button
                type="button"
                onClick={() => handleTestN8n('post_ai_conversation', intDraft.n8nPostCallWebhook)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Test Post-AI Summary
              </button>
              <button
                type="button"
                onClick={() => handleTestN8n('media_share', intDraft.n8nMediaShareWebhook)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Test Media Share
              </button>
              <button
                type="button"
                onClick={() => handleTestN8n('appointment_reminder', intDraft.n8nReminderWebhook)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Test Reminder Flow
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
            WhatsApp Cloud API Dispatch Log ({whatsappMessages.length})
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-4">Recipient</th>
                <th className="py-2.5 px-4">Type & Message</th>
                <th className="py-2.5 px-4">Delivery Status</th>
                <th className="py-2.5 px-4 text-right">Retry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {whatsappMessages.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    No WhatsApp dispatches logged yet.
                  </td>
                </tr>
              ) : (
                whatsappMessages.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-800">{m.phone}</td>
                    <td className="py-3 px-4 text-slate-700">
                      <span className="font-semibold">{m.messageType}</span> · {m.content}
                    </td>
                    <td className="py-3 px-4 font-medium text-blue-900">
                      {m.status}
                      {m.errorMessage && <div className="text-[11px] text-slate-500">{m.errorMessage}</div>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {(m.status === 'Failed' || m.status === 'Queued') && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch('/api/whatsapp/send', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ to: m.phone, text: m.content }),
                            });
                            setMsg(`Retry sent for ${m.phone}.`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'logs') {
    return (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
          Immutable CRM & AI Activity Audit Trail ({activityLogs.length})
        </div>
        <div className="divide-y divide-slate-200 text-xs">
          {activityLogs.map((l) => (
            <div key={l.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-slate-900">{l.actor}</span>{' '}
                <span className="text-slate-500">({l.actorType})</span> ·{' '}
                <span className="text-blue-950 font-medium">{l.action}</span>
                {l.details && <div className="text-slate-600 mt-0.5">{l.details}</div>}
              </div>
              <div className="text-slate-500 font-mono text-[11px] shrink-0">{l.entityType}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">{msg}</div>}

      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-3">College Information & Contact Profile</h3>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <input
              value={colDraft.name}
              onChange={(e) => setColDraft({ ...colDraft, name: e.target.value })}
              placeholder="College Name"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              value={colDraft.admissionPhone}
              onChange={(e) => setColDraft({ ...colDraft, admissionPhone: e.target.value })}
              placeholder="Admission Helpline"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              value={colDraft.address}
              onChange={(e) => setColDraft({ ...colDraft, address: e.target.value })}
              placeholder="Campus Address"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg sm:col-span-2"
            />
            <textarea
              rows={2}
              value={colDraft.hostelDetails || ''}
              onChange={(e) => setColDraft({ ...colDraft, hostelDetails: e.target.value })}
              placeholder="Hostel details"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <textarea
              rows={2}
              value={colDraft.transportDetails || ''}
              onChange={(e) => setColDraft({ ...colDraft, transportDetails: e.target.value })}
              placeholder="Transport routes"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Voice Executive & Admission Session Settings</h3>
          <div className="grid sm:grid-cols-4 gap-3 text-xs">
            <input
              value={pubDraft.activeSession}
              onChange={(e) => setPubDraft({ ...pubDraft, activeSession: e.target.value })}
              placeholder="Active Session (2026-27)"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              value={pubDraft.voicePersonaName}
              onChange={(e) => setPubDraft({ ...pubDraft, voicePersonaName: e.target.value })}
              placeholder="Voice Persona Name"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <select
              value={pubDraft.voiceGender}
              onChange={(e) => setPubDraft({ ...pubDraft, voiceGender: e.target.value as 'female' | 'male' })}
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="female">Female Voice (Aditi / Kore)</option>
              <option value="male">Male Voice (Aarav / Puck)</option>
            </select>
            <select
              value={pubDraft.defaultLanguage}
              onChange={(e) =>
                setPubDraft({ ...pubDraft, defaultLanguage: e.target.value as 'Hinglish' | 'Hindi' | 'English' })
              }
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="Hinglish">Default: Hinglish</option>
              <option value="Hindi">Default: Hindi</option>
              <option value="English">Default: English</option>
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200">
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            n8n Webhooks, WhatsApp & Telephony Configuration (API secrets remain in server .env)
          </h3>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <input
              value={intDraft.n8nNewEnquiryWebhook || ''}
              onChange={(e) => setIntDraft({ ...intDraft, n8nNewEnquiryWebhook: e.target.value })}
              placeholder="n8n New Enquiry Webhook (https://...)"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              value={intDraft.n8nPostCallWebhook || ''}
              onChange={(e) => setIntDraft({ ...intDraft, n8nPostCallWebhook: e.target.value })}
              placeholder="n8n Post-AI Conversation Webhook (https://...)"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              value={intDraft.adminAlertWhatsapp || ''}
              onChange={(e) => setIntDraft({ ...intDraft, adminAlertWhatsapp: e.target.value })}
              placeholder="Admin Alert WhatsApp Number"
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            />
            <select
              value={intDraft.telephonyProvider}
              onChange={(e) =>
                setIntDraft({ ...intDraft, telephonyProvider: e.target.value as IntegrationSetting['telephonyProvider'] })
              }
              className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="Twilio">Telephony: Twilio</option>
              <option value="Exotel">Telephony: Exotel</option>
              <option value="Plivo">Telephony: Plivo</option>
              <option value="SIP">Telephony: SIP Trunk</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
        >
          <Save className="w-3.5 h-3.5" />
          Save All Settings
        </button>
      </form>

      {/* Staff / Counsellor Management */}
      <form onSubmit={handleAddStaff} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <UserPlus className="w-4 h-4 text-blue-900" />
          Admission Counsellors & Staff ({staff.length})
        </div>
        <div className="grid sm:grid-cols-4 gap-3 text-xs">
          <input
            value={stUid}
            onChange={(e) => setStUid(e.target.value)}
            placeholder="Firebase UID (optional)"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
          />
          <input
            required
            value={stName}
            onChange={(e) => setStName(e.target.value)}
            placeholder="Counsellor Name *"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
          />
          <input
            required
            type="email"
            value={stEmail}
            onChange={(e) => setStEmail(e.target.value)}
            placeholder="Google Email *"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
          />
          <select
            value={stRole}
            onChange={(e) => setStRole(e.target.value as StaffMemberItem['role'])}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
          >
            <option value="counsellor">Counsellor</option>
            <option value="senior_counsellor">Senior Counsellor</option>
            <option value="telecaller">Telecaller</option>
            <option value="coordinator">Campus Coordinator</option>
          </select>
        </div>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
        >
          Add Counsellor
        </button>

        {staff.length > 0 && (
          <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2 text-xs">
            {staff.map((s) => (
              <div key={s.uid} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900">{s.name}</span> · {s.email}
                </div>
                <span className="text-slate-600">{s.role}</span>
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  );
};
