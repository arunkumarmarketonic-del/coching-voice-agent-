import React, { useState } from 'react';
import { Calendar, PhoneCall, PhoneOutgoing, Plus, Send } from 'lucide-react';
import {
  createCallLogRecord,
  logWhatsAppDispatch,
  makeId,
  saveAppointmentSlot,
  saveCallingCampaign,
  updateAppointmentStatus,
} from '../../services/firestoreService';
import type {
  AppointmentItem,
  AppointmentSlot,
  CallingCampaignItem,
  CallLogItem,
  IntegrationSetting,
  LeadItem,
} from '../../types';

interface CrmAppointmentsCallsProps {
  mode: 'appointments' | 'calls';
  appointments: AppointmentItem[];
  slots: AppointmentSlot[];
  calls: CallLogItem[];
  campaigns: CallingCampaignItem[];
  leads: LeadItem[];
  actorEmail: string;
  integrationSettings: IntegrationSetting;
  onRefresh: () => void;
}

export const CrmAppointmentsCalls: React.FC<CrmAppointmentsCallsProps> = ({
  mode,
  appointments,
  slots,
  calls,
  campaigns,
  leads,
  actorEmail,
  integrationSettings,
  onRefresh,
}) => {
  // Slot form
  const [slotDate, setSlotDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [slotTime, setSlotTime] = useState('11:00 AM - 12:00 PM');
  const [slotType, setSlotType] = useState<'Counselling' | 'Campus Visit'>('Counselling');
  const [slotCounsellor, setSlotCounsellor] = useState('Ananya Verma');
  const [slotCapacity, setSlotCapacity] = useState('5');

  // Call initiation state
  const [callPhone, setCallPhone] = useState('');
  const [callName, setCallName] = useState('');
  const [callProvider, setCallProvider] = useState<CallLogItem['provider']>(
    integrationSettings.telephonyProvider || 'Twilio'
  );
  const [callPurpose, setCallPurpose] = useState('Admission Counselling & Eligibility Follow-up');
  const [callConsent, setCallConsent] = useState(true);
  const [enforceHours, setEnforceHours] = useState(false);

  // Campaign form
  const [campName, setCampName] = useState('');
  const [campPurpose, setCampPurpose] = useState('');
  const [campTarget, setCampTarget] = useState('New Enquiry');

  const [msg, setMsg] = useState('');

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveAppointmentSlot(
      {
        id: makeId('slot'),
        date: slotDate,
        timeSlot: slotTime.trim(),
        type: slotType,
        counsellorName: slotCounsellor.trim(),
        maxCapacity: Number(slotCapacity) || 5,
        bookedCount: 0,
        active: true,
      },
      actorEmail
    );
    setMsg(`Created ${slotType} slot for ${slotDate} (${slotTime}).`);
    onRefresh();
  };

  const handleSendReminder = async (appt: AppointmentItem) => {
    const text = `Reminder: Your ${appt.type} at Tirupati College of Engineering, Lucknow is confirmed for ${appt.date} (${appt.timeSlot}).`;
    const resp = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: appt.phone, text }),
    });
    const data = await resp.json();
    await logWhatsAppDispatch({
      leadId: appt.leadId,
      phone: appt.phone,
      studentName: appt.studentName,
      messageType: 'template',
      content: text,
      status: data.status || 'Queued',
      errorMessage: data.reason,
    });
    setMsg(`Appointment reminder dispatched to ${appt.studentName} (${appt.phone}).`);
    onRefresh();
  };

  const handleInitiateCall = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const resp = await fetch('/api/calls/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: callPhone,
        provider: callProvider,
        purpose: callPurpose,
        consentGiven: callConsent,
        enforceCallingHours: enforceHours,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setMsg(data.error || 'Call validation failed.');
      return;
    }

    await createCallLogRecord(
      {
        studentName: callName || undefined,
        phone: callPhone,
        direction: 'outbound',
        provider: callProvider,
        purpose: callPurpose,
        status: data.status || 'Queued',
        consentGiven: callConsent,
        transferredToHuman: false,
        aiSummary: data.message,
      },
      actorEmail
    );
    setMsg(data.message || 'Outbound call logged.');
    setCallPhone('');
    setCallName('');
    onRefresh();
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const matchedLeads = leads.filter((l) => l.status === campTarget);
    await saveCallingCampaign(
      {
        id: makeId('camp'),
        name: campName.trim(),
        purpose: campPurpose.trim(),
        targetStatus: campTarget,
        provider: (callProvider === 'WebRTC' ? 'Twilio' : callProvider) as CallingCampaignItem['provider'],
        callingHours: integrationSettings.callingHoursWindow || '09:00 - 20:00 IST',
        totalLeads: matchedLeads.length,
        completedCalls: 0,
        status: 'Scheduled',
      },
      actorEmail
    );
    setCampName('');
    setCampPurpose('');
    setMsg(`Calling campaign scheduled for ${matchedLeads.length} leads in status "${campTarget}".`);
    onRefresh();
  };

  if (mode === 'appointments') {
    return (
      <div className="space-y-6">
        {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">{msg}</div>}

        <form onSubmit={handleCreateSlot} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Calendar className="w-4 h-4 text-blue-900" />
            Add Counselling / Campus Visit Slot
          </div>
          <div className="grid sm:grid-cols-5 gap-3">
            <input
              type="date"
              required
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              required
              value={slotTime}
              onChange={(e) => setSlotTime(e.target.value)}
              placeholder="10:30 AM - 11:30 AM"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <select
              value={slotType}
              onChange={(e) => setSlotType(e.target.value as 'Counselling' | 'Campus Visit')}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="Counselling">Counselling</option>
              <option value="Campus Visit">Campus Visit</option>
            </select>
            <input
              required
              value={slotCounsellor}
              onChange={(e) => setSlotCounsellor(e.target.value)}
              placeholder="Counsellor name"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={1}
              max={50}
              value={slotCapacity}
              onChange={(e) => setSlotCapacity(e.target.value)}
              placeholder="Capacity"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Publish Slot
          </button>
        </form>

        {/* Booked Appointments */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
            Scheduled Counselling & Campus Visits ({appointments.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-4">Type & Slot</th>
                  <th className="py-2.5 px-4">Course</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {appointments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No counselling or campus visit bookings yet.
                    </td>
                  </tr>
                ) : (
                  appointments.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{a.studentName}</div>
                        <div className="font-mono text-slate-500 tabular-nums">{a.phone}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{a.type}</div>
                        <div className="text-slate-500 tabular-nums">
                          {a.date} · {a.timeSlot}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{a.courseName || '-'}</td>
                      <td className="py-3 px-4">
                        <select
                          value={a.status}
                          onChange={async (e) => {
                            await updateAppointmentStatus(
                              a,
                              e.target.value as AppointmentItem['status'],
                              actorEmail
                            );
                            onRefresh();
                          }}
                          className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-md"
                        >
                          {(['Requested', 'Confirmed', 'Rescheduled', 'Completed', 'Cancelled'] as const).map(
                            (st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            )
                          )}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSendReminder(a)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md"
                        >
                          <Send className="w-3 h-3" />
                          WhatsApp Reminder
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Slot Capacity Grid */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h4 className="text-xs font-bold text-slate-700 mb-3">Live Slot Capacity ({slots.length} slots)</h4>
          <div className="grid sm:grid-cols-3 gap-3">
            {slots.map((s) => (
              <div key={s.id} className="p-3 border border-slate-200 rounded-lg text-xs">
                <div className="font-bold text-slate-900 tabular-nums">
                  {s.date} · {s.timeSlot}
                </div>
                <div className="text-slate-600 mt-0.5">
                  {s.type} · {s.counsellorName || 'Counsellor'}
                </div>
                <div className="text-blue-900 font-mono tabular-nums mt-1">
                  Booked: {s.bookedCount} / {s.maxCapacity}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">{msg}</div>}

      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={handleInitiateCall} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <PhoneOutgoing className="w-4 h-4 text-blue-900" />
            Initiate Compliant Outbound AI / Counsellor Call
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              value={callName}
              onChange={(e) => setCallName(e.target.value)}
              placeholder="Student name"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              required
              value={callPhone}
              onChange={(e) => setCallPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX *"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <select
              value={callProvider}
              onChange={(e) => setCallProvider(e.target.value as CallLogItem['provider'])}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="Twilio">Twilio</option>
              <option value="Exotel">Exotel</option>
              <option value="Plivo">Plivo</option>
              <option value="SIP">SIP Trunk</option>
            </select>
            <input
              value={callPurpose}
              onChange={(e) => setCallPurpose(e.target.value)}
              placeholder="Call purpose"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="space-y-1.5 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={callConsent} onChange={(e) => setCallConsent(e.target.checked)} />
              Student consent / non-DND verified for call & recording
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={enforceHours} onChange={(e) => setEnforceHours(e.target.checked)} />
              Strictly enforce 09:00 AM – 08:00 PM IST calling window
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            Trigger Outbound Call
          </button>
        </form>

        <form onSubmit={handleCreateCampaign} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="text-sm font-bold text-slate-900">Schedule Approved Calling Campaign</div>
          <input
            required
            value={campName}
            onChange={(e) => setCampName(e.target.value)}
            placeholder="Campaign name (e.g. July Counselling Reminder Drive)"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <input
            required
            value={campPurpose}
            onChange={(e) => setCampPurpose(e.target.value)}
            placeholder="Call script objective (e.g. Confirm campus visit & document checklist)"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <select
            value={campTarget}
            onChange={(e) => setCampTarget(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          >
            <option value="New Enquiry">Target: New Enquiry leads</option>
            <option value="Interested">Target: Interested leads</option>
            <option value="Counselling Scheduled">Target: Counselling Scheduled</option>
            <option value="Admission Pending">Target: Admission Pending</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            Create Calling Campaign
          </button>
        </form>
      </div>

      {/* Campaigns */}
      {campaigns.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
            Calling Campaigns ({campaigns.length})
          </div>
          <div className="divide-y divide-slate-200">
            {campaigns.map((c) => (
              <div key={c.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{c.name}</div>
                  <div className="text-slate-500 mt-0.5">
                    {c.purpose} · Provider: {c.provider} · Hours: {c.callingHours}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-semibold text-blue-900">{c.status}</div>
                  <div className="text-slate-500">{c.totalLeads ?? 0} target leads</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Call History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
          Call History & AI Summaries ({calls.length})
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2.5 px-4">Phone & Student</th>
              <th className="py-2.5 px-4">Direction & Provider</th>
              <th className="py-2.5 px-4">Purpose / Summary</th>
              <th className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {calls.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-500">
                  No telephony call records yet.
                </td>
              </tr>
            ) : (
              calls.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{c.studentName || 'Prospective Student'}</div>
                    <div className="font-mono text-slate-500 tabular-nums">{c.phone}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    {c.direction} · {c.provider}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{c.aiSummary || c.purpose}</td>
                  <td className="py-3 px-4 font-medium text-blue-900">{c.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
