import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createFollowupRecord,
  submitPublicEnquiry,
  updateLeadStatusAndAssign,
  upsertStudentFromLead,
} from '../../services/firestoreService';
import {
  LEAD_STATUSES,
  type ApplicationRecord,
  type CourseItem,
  type FollowupItem,
  type IntegrationSetting,
  type LeadItem,
  type LeadStatus,
  type StaffMemberItem,
  type StudentItem,
} from '../../types';

interface CrmLeadsStudentsProps {
  leads: LeadItem[];
  students: StudentItem[];
  applications: ApplicationRecord[];
  followups: FollowupItem[];
  courses: CourseItem[];
  staff: StaffMemberItem[];
  actorEmail: string;
  integrationSettings: IntegrationSetting;
  onRefresh: () => void;
}

export const CrmLeadsStudents: React.FC<CrmLeadsStudentsProps> = ({
  leads,
  students,
  applications,
  followups,
  courses,
  staff,
  actorEmail,
  integrationSettings,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'leads' | 'students' | 'applications' | 'followups'>('leads');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [courseFilter, setCourseFilter] = useState<string>('All');
  const [selectedLead, setSelectedLead] = useState<LeadItem | null>(null);
  const [showAddLead, setShowAddLead] = useState(false);

  // Add lead form
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newQual, setNewQual] = useState('12th (PCM)');
  const [newCourse, setNewCourse] = useState(courses[0]?.name || 'B.Tech in Computer Science & Engineering');
  const [feedback, setFeedback] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Follow-up form inside drawer
  const [fuDate, setFuDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [fuChannel, setFuChannel] = useState<FollowupItem['channel']>('WhatsApp');
  const [fuNotes, setFuNotes] = useState('');

  const phoneCounts = useMemo(() => {
    const counts = new Map<string, number>();
    leads.forEach((l) => {
      const k = l.phone.replace(/[^\d]/g, '').slice(-10);
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    });
    return counts;
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter !== 'All' && l.status !== statusFilter) return false;
      if (courseFilter !== 'All' && l.interestedCourse !== courseFilter) return false;
      if (!q) return true;
      return (
        l.studentName.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        (l.city || '').toLowerCase().includes(q) ||
        l.interestedCourse.toLowerCase().includes(q)
      );
    });
  }, [leads, search, statusFilter, courseFilter]);

  const handleStatusChange = async (lead: LeadItem, nextStatus: LeadStatus) => {
    setBusyId(lead.id);
    try {
      await updateLeadStatusAndAssign(lead.id, { status: nextStatus }, actorEmail);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignCounsellor = async (lead: LeadItem, staffUid: string) => {
    const st = staff.find((s) => s.uid === staffUid);
    setBusyId(lead.id);
    try {
      await updateLeadStatusAndAssign(
        lead.id,
        {
          assignedCounsellorId: staffUid,
          assignedCounsellorName: st?.name || staffUid,
        },
        actorEmail
      );
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handlePromoteStudent = async (lead: LeadItem) => {
    setBusyId(lead.id);
    try {
      await upsertStudentFromLead(lead, actorEmail);
      setFeedback(`Registered ${lead.studentName} in Student Records & started Application.`);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback('');
    try {
      const res = await submitPublicEnquiry({
        studentName: newName,
        phone: newPhone,
        city: newCity,
        qualification: newQual,
        interestedCourse: newCourse,
        source: 'Website',
        isStaffAuthenticated: true,
        integrationSettings,
      });
      setFeedback(
        res.updatedExisting
          ? 'Existing student phone matched — updated existing lead record instead of creating duplicate.'
          : 'New admission enquiry added to CRM.'
      );
      setNewName('');
      setNewPhone('');
      setNewCity('');
      setShowAddLead(false);
      onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to create lead.');
    }
  };

  const handleScheduleFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
    await createFollowupRecord(
      {
        leadId: selectedLead.id,
        studentName: selectedLead.studentName,
        phone: selectedLead.phone,
        dueDate: fuDate,
        channel: fuChannel,
        assignedTo: selectedLead.assignedCounsellorName || actorEmail,
        notes: fuNotes || 'Admission follow-up',
        status: 'Pending',
      },
      actorEmail
    );
    await updateLeadStatusAndAssign(selectedLead.id, { followUpDate: fuDate }, actorEmail);
    setFuNotes('');
    setFeedback(`Follow-up scheduled for ${selectedLead.studentName} on ${fuDate}.`);
    onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              { id: 'leads', label: `Leads (${leads.length})` },
              { id: 'students', label: `Students (${students.length})` },
              { id: 'applications', label: `Applications (${applications.length})` },
              { id: 'followups', label: `Follow-ups (${followups.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                subTab === tab.id ? 'bg-white text-blue-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowAddLead((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Student Lead
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-blue-700 hover:text-blue-950">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showAddLead && (
        <form onSubmit={handleCreateLead} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Register New Lead (Auto-deduplicates by Mobile)</h3>
            <button type="button" onClick={() => setShowAddLead(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-5 gap-3">
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Student name *"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              required
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Mobile number *"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <select
              value={newCourse}
              onChange={(e) => setNewCourse(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              value={newCity}
              onChange={(e) => setNewCity(e.target.value)}
              placeholder="City"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              value={newQual}
              onChange={(e) => setNewQual(e.target.value)}
              placeholder="Qualification"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            Save Lead to CRM
          </button>
        </form>
      )}

      {subTab === 'leads' && (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student name, phone, city, or course..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="All">All Statuses</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg max-w-xs"
            >
              <option value="All">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Student & Contact</th>
                    <th className="py-3 px-4">Course & City</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Lead Status</th>
                    <th className="py-3 px-4">Counsellor</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredLeads.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No matching admission leads yet. Enquiries from the Voice Executive, WhatsApp, or Web form will appear here.
                      </td>
                    </tr>
                  ) : (
                    filteredLeads.map((lead) => {
                      const phoneKey = lead.phone.replace(/[^\d]/g, '').slice(-10);
                      const isDuplicate = (phoneCounts.get(phoneKey) || 0) > 1;
                      return (
                        <tr key={lead.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => setSelectedLead(lead)}
                              className="font-semibold text-blue-950 hover:underline text-left"
                            >
                              {lead.studentName}
                            </button>
                            <div className="text-slate-500 font-mono tabular-nums mt-0.5">{lead.phone}</div>
                            {isDuplicate && (
                              <div className="text-amber-700 inline-flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-3 h-3" /> Repeat contact
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800">{lead.interestedCourse}</div>
                            <div className="text-slate-500 mt-0.5">
                              {lead.city || 'UP'} · {lead.qualification || '12th'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {lead.source}
                            {lead.escalatedToHuman && (
                              <div className="text-red-700 font-medium mt-0.5">Human Escalation</div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              disabled={busyId === lead.id}
                              value={lead.status}
                              onChange={(e) => handleStatusChange(lead, e.target.value as LeadStatus)}
                              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
                            >
                              {LEAD_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              disabled={busyId === lead.id}
                              value={lead.assignedCounsellorId || ''}
                              onChange={(e) => handleAssignCounsellor(lead, e.target.value)}
                              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md max-w-[140px]"
                            >
                              <option value="">Unassigned</option>
                              {staff.map((st) => (
                                <option key={st.uid} value={st.uid}>
                                  {st.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            {!lead.studentId ? (
                              <button
                                type="button"
                                disabled={busyId === lead.id}
                                onClick={() => handlePromoteStudent(lead)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-md"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                Register Student
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Registered
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'students' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Phone / WhatsApp</th>
                <th className="py-3 px-4">Course & Session</th>
                <th className="py-3 px-4">Qualification & City</th>
                <th className="py-3 px-4">Consent / DND</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No registered students yet. Click "Register Student" on any qualified lead to promote them here.
                  </td>
                </tr>
              ) : (
                students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.name}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{s.phone}</td>
                    <td className="py-3 px-4 text-slate-800">
                      {s.interestedCourseName} · {s.admissionSession}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {s.qualification || '-'} · {s.city || '-'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {s.optOutCalls ? 'Opted Out of Calls' : 'Consent Recorded'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'applications' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-3 px-4">Applicant</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Programme</th>
                <th className="py-3 px-4">Qualification</th>
                <th className="py-3 px-4">Application Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {applications.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No active admission applications yet.
                  </td>
                </tr>
              ) : (
                applications.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{a.studentName}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{a.phone}</td>
                    <td className="py-3 px-4 text-slate-800">{a.courseName}</td>
                    <td className="py-3 px-4 text-slate-600">{a.qualification || '-'}</td>
                    <td className="py-3 px-4 font-medium text-blue-900">{a.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'followups' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Channel</th>
                <th className="py-3 px-4">Assigned To</th>
                <th className="py-3 px-4">Notes & Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {followups.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No follow-up tasks scheduled yet. Open any lead to schedule a follow-up.
                  </td>
                </tr>
              ) : (
                followups.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{f.studentName}</div>
                      <div className="font-mono text-slate-500 tabular-nums">{f.phone}</div>
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-800">{f.dueDate}</td>
                    <td className="py-3 px-4 text-slate-700">{f.channel}</td>
                    <td className="py-3 px-4 text-slate-600">{f.assignedTo || '-'}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {f.status} · {f.notes}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Lead Detail & Follow-up Drawer */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
          <div className="w-full max-w-md bg-white h-full overflow-y-auto p-6 border-l border-slate-200 space-y-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-950">{selectedLead.studentName}</h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">{selectedLead.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <span className="text-slate-500">Course:</span>{' '}
                <span className="font-semibold text-slate-900">{selectedLead.interestedCourse}</span>
              </div>
              <div>
                <span className="text-slate-500">City / Qualification:</span>{' '}
                <span className="text-slate-800">
                  {selectedLead.city || 'Not provided'} · {selectedLead.qualification || 'Not provided'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Status:</span>{' '}
                <span className="font-semibold text-blue-900">{selectedLead.status}</span>
              </div>
              {selectedLead.aiSummary && (
                <div className="pt-2">
                  <div className="text-slate-500 mb-1">AI Conversation Summary:</div>
                  <p className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 leading-relaxed">
                    {selectedLead.aiSummary}
                  </p>
                </div>
              )}
            </div>

            <form onSubmit={handleScheduleFollowup} className="pt-4 border-t border-slate-200 space-y-3">
              <h4 className="text-sm font-bold text-slate-900">Schedule Follow-up Reminder</h4>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  value={fuDate}
                  onChange={(e) => setFuDate(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
                <select
                  value={fuChannel}
                  onChange={(e) => setFuChannel(e.target.value as FollowupItem['channel'])}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                >
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="AI Call">AI Call</option>
                  <option value="Phone Call">Phone Call</option>
                  <option value="Counsellor">Counsellor</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={fuNotes}
                onChange={(e) => setFuNotes(e.target.value)}
                placeholder="Follow-up notes or scholarship documents to request..."
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
              >
                Save Follow-up Task
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
