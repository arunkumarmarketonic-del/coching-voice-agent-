import React, { useEffect, useMemo, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  Activity,
  ArrowLeft,
  Bell,
  BookOpen,
  Calendar,
  Database,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { auth, googleProvider, PRIMARY_ADMIN_EMAIL } from '../../firebase';
import {
  fetchAllCrmCollections,
  markNotificationRead,
  seedInitialDatabaseAsAdmin,
} from '../../services/firestoreService';
import {
  LEAD_STATUSES,
  type ActivityLogItem,
  type AdmissionRecord,
  type ApplicationRecord,
  type AppointmentItem,
  type AppointmentSlot,
  type BrochureItem,
  type CallingCampaignItem,
  type CallLogItem,
  type CollegeInformation,
  type ConversationItem,
  type CourseFeeItem,
  type CourseItem,
  type FollowupItem,
  type IntegrationSetting,
  type KnowledgeBaseArticle,
  type LeadItem,
  type NotificationItem,
  type PublicSetting,
  type StaffMemberItem,
  type StudentItem,
  type WhatsAppMessageItem,
} from '../../types';
import { CrmAppointmentsCalls } from './CrmAppointmentsCalls';
import { CrmAutomationSettings } from './CrmAutomationSettings';
import { CrmCatalogKnowledge } from './CrmCatalogKnowledge';
import { CrmLeadsStudents } from './CrmLeadsStudents';

interface AdminCrmShellProps {
  user: User | null;
  authReady: boolean;
  onBackToPortal: () => void;
  onCatalogUpdated: () => void;
}

type CrmSection =
  | 'overview'
  | 'leads'
  | 'appointments'
  | 'conversations'
  | 'calls'
  | 'whatsapp'
  | 'courses'
  | 'knowledge'
  | 'settings'
  | 'logs';

export const AdminCrmShell: React.FC<AdminCrmShellProps> = ({
  user,
  authReady,
  onBackToPortal,
  onCatalogUpdated,
}) => {
  const [section, setSection] = useState<CrmSection>('overview');
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [authError, setAuthError] = useState('');
  const [data, setData] = useState<{
    leads: LeadItem[];
    students: StudentItem[];
    appointments: AppointmentItem[];
    slots: AppointmentSlot[];
    courses: CourseItem[];
    fees: CourseFeeItem[];
    knowledgeBase: KnowledgeBaseArticle[];
    brochures: BrochureItem[];
    conversations: ConversationItem[];
    calls: CallLogItem[];
    whatsappMessages: WhatsAppMessageItem[];
    followups: FollowupItem[];
    campaigns: CallingCampaignItem[];
    notifications: NotificationItem[];
    activityLogs: ActivityLogItem[];
    staff: StaffMemberItem[];
    admissions: AdmissionRecord[];
    applications: ApplicationRecord[];
    collegeInfo: CollegeInformation;
    publicSettings: PublicSetting;
    integrationSettings: IntegrationSetting;
  } | null>(null);

  const loadCrm = async () => {
    if (!user) return;
    setLoading(true);
    setAuthError('');
    try {
      const res = await fetchAllCrmCollections();
      setData(res);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'You do not have Admin/Staff permissions in Firestore for this account.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authReady && user) {
      loadCrm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleSeedDatabase = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedInitialDatabaseAsAdmin(
        user.uid,
        user.email || PRIMARY_ADMIN_EMAIL,
        user.displayName || 'Admission Admin'
      );
      await loadCrm();
      onCatalogUpdated();
    } finally {
      setSeeding(false);
    }
  };

  const funnelCounts = useMemo(() => {
    const map = new Map<string, number>();
    LEAD_STATUSES.forEach((s) => map.set(s, 0));
    data?.leads.forEach((l) => map.set(l.status, (map.get(l.status) || 0) + 1));
    return map;
  }, [data?.leads]);

  const courseCounts = useMemo(() => {
    const map = new Map<string, number>();
    data?.leads.forEach((l) => {
      map.set(l.interestedCourse, (map.get(l.interestedCourse) || 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [data?.leads]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Verifying authentication...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 space-y-6">
          <div>
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-blue-900 mb-4"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Public Admission Portal
            </button>
            <h1 className="text-xl font-bold text-slate-950">
              Tirupati College of Engineering — Admission CRM
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Sign in with an authorized Admin or Admission Counsellor Google account to manage leads, appointments,
              courses, verified fees, AI knowledge base, and WhatsApp/calling workflows.
            </p>
          </div>

          {authError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{authError}</div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-xl transition-colors"
          >
            <ShieldCheck className="w-4 h-4" />
            Sign in with Google
          </button>
          <p className="text-[11px] text-slate-500 text-center">
            Authorized Admin: {PRIMARY_ADMIN_EMAIL} or active staff UIDs
          </p>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: CrmSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Dashboard & Analytics', icon: LayoutDashboard },
    { id: 'leads', label: 'Leads & Students', icon: Users },
    { id: 'appointments', label: 'Appointments & Slots', icon: Calendar },
    { id: 'conversations', label: 'Voice & Conversations', icon: MessageSquare },
    { id: 'calls', label: 'AI Calling & Campaigns', icon: PhoneCall },
    { id: 'whatsapp', label: 'WhatsApp & n8n', icon: Bell },
    { id: 'courses', label: 'Courses & Fees', icon: GraduationCap },
    { id: 'knowledge', label: 'Knowledge Base & Media', icon: BookOpen },
    { id: 'settings', label: 'College Info & Settings', icon: Settings },
    { id: 'logs', label: 'Activity Audit Logs', icon: Activity },
  ];

  const unreadNotifs = (data?.notifications || []).filter((n) => !n.read);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 bg-slate-950 text-slate-200 flex flex-col justify-between shrink-0 border-r border-slate-800">
        <div>
          <div className="p-5 border-b border-slate-800">
            <div className="text-sm font-bold text-white">TCE Lucknow CRM</div>
            <div className="text-xs text-slate-400 mt-0.5 truncate">{user.email}</div>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors text-left ${
                    active
                      ? 'bg-blue-800 text-white'
                      : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <button
            type="button"
            onClick={onBackToPortal}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-slate-900 rounded-lg"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Student Voice Portal
          </button>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-300 hover:text-red-200 hover:bg-slate-900 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-slate-900">
            Admission CRM / {navItems.find((n) => n.id === section)?.label}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDatabase}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Syncing...' : 'Initialize College Data'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={loadCrm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </header>

        <main className="p-6 max-w-7xl w-full mx-auto space-y-6">
          {authError && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900">
              {authError}
            </div>
          )}

          {!data ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {loading ? 'Loading Admission CRM records...' : 'Click Refresh to load CRM data.'}
            </div>
          ) : (
            <>
              {section === 'overview' && (
                <div className="space-y-6">
                  {/* Top KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500">Total Admission Leads</div>
                      <div className="text-2xl font-bold text-slate-950 tabular-nums mt-1">
                        {data.leads.length}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500">Appointments Scheduled</div>
                      <div className="text-2xl font-bold text-blue-900 tabular-nums mt-1">
                        {data.appointments.length}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500">AI Voice & Chat Sessions</div>
                      <div className="text-2xl font-bold text-slate-950 tabular-nums mt-1">
                        {data.conversations.length}
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs text-slate-500">Admitted Students</div>
                      <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                        {funnelCounts.get('Admitted') || 0}
                      </div>
                    </div>
                  </div>

                  {/* Lead Funnel & Course-wise Breakdown */}
                  <div className="grid lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <h3 className="text-sm font-bold text-slate-900 mb-4">10-Stage Admission Pipeline</h3>
                      <div className="space-y-2.5">
                        {LEAD_STATUSES.map((status) => {
                          const count = funnelCounts.get(status) || 0;
                          const pct = data.leads.length ? Math.round((count / data.leads.length) * 100) : 0;
                          return (
                            <div key={status} className="space-y-1 text-xs">
                              <div className="flex justify-between">
                                <span className="text-slate-700 font-medium">{status}</span>
                                <span className="font-mono tabular-nums text-slate-900">{count}</span>
                              </div>
                              <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-900 rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 mb-3">Course-wise Enquiries</h3>
                        {courseCounts.length === 0 ? (
                          <p className="text-xs text-slate-500">No enquiries recorded yet.</p>
                        ) : (
                          <div className="space-y-2 text-xs">
                            {courseCounts.map(([cName, cnt]) => (
                              <div key={cName} className="flex justify-between py-1.5 border-b border-slate-100">
                                <span className="text-slate-700">{cName}</span>
                                <span className="font-mono tabular-nums font-semibold text-blue-900">{cnt}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-200">
                        <h3 className="text-sm font-bold text-slate-900 mb-3">
                          Unread Alerts ({unreadNotifs.length})
                        </h3>
                        {unreadNotifs.length === 0 ? (
                          <p className="text-xs text-slate-500">All alerts reviewed.</p>
                        ) : (
                          <div className="space-y-2">
                            {unreadNotifs.slice(0, 5).map((n) => (
                              <div
                                key={n.id}
                                className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs flex items-start justify-between gap-2"
                              >
                                <div>
                                  <div className="font-bold text-amber-950">{n.title}</div>
                                  <div className="text-amber-900 mt-0.5">{n.message}</div>
                                </div>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await markNotificationRead(n.id);
                                    loadCrm();
                                  }}
                                  className="text-[11px] font-semibold text-amber-900 underline shrink-0"
                                >
                                  Dismiss
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {section === 'leads' && (
                <CrmLeadsStudents
                  leads={data.leads}
                  students={data.students}
                  applications={data.applications}
                  followups={data.followups}
                  courses={data.courses}
                  staff={data.staff}
                  actorEmail={user.email || 'admin'}
                  integrationSettings={data.integrationSettings}
                  onRefresh={loadCrm}
                />
              )}

              {section === 'appointments' && (
                <CrmAppointmentsCalls
                  mode="appointments"
                  appointments={data.appointments}
                  slots={data.slots}
                  calls={data.calls}
                  campaigns={data.campaigns}
                  leads={data.leads}
                  actorEmail={user.email || 'admin'}
                  integrationSettings={data.integrationSettings}
                  onRefresh={loadCrm}
                />
              )}

              {section === 'calls' && (
                <CrmAppointmentsCalls
                  mode="calls"
                  appointments={data.appointments}
                  slots={data.slots}
                  calls={data.calls}
                  campaigns={data.campaigns}
                  leads={data.leads}
                  actorEmail={user.email || 'admin'}
                  integrationSettings={data.integrationSettings}
                  onRefresh={loadCrm}
                />
              )}

              {section === 'courses' && (
                <CrmCatalogKnowledge
                  mode="courses"
                  courses={data.courses}
                  fees={data.fees}
                  knowledgeBase={data.knowledgeBase}
                  brochures={data.brochures}
                  actorEmail={user.email || 'admin'}
                  onRefresh={() => {
                    loadCrm();
                    onCatalogUpdated();
                  }}
                />
              )}

              {section === 'knowledge' && (
                <CrmCatalogKnowledge
                  mode="knowledge"
                  courses={data.courses}
                  fees={data.fees}
                  knowledgeBase={data.knowledgeBase}
                  brochures={data.brochures}
                  actorEmail={user.email || 'admin'}
                  onRefresh={() => {
                    loadCrm();
                    onCatalogUpdated();
                  }}
                />
              )}

              {(section === 'conversations' ||
                section === 'whatsapp' ||
                section === 'settings' ||
                section === 'logs') && (
                <CrmAutomationSettings
                  mode={section}
                  conversations={data.conversations}
                  whatsappMessages={data.whatsappMessages}
                  activityLogs={data.activityLogs}
                  staff={data.staff}
                  collegeInfo={data.collegeInfo}
                  publicSettings={data.publicSettings}
                  integrationSettings={data.integrationSettings}
                  actorEmail={user.email || 'admin'}
                  onRefresh={() => {
                    loadCrm();
                    onCatalogUpdated();
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
