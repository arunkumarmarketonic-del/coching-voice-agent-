import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  buildInitialSlots,
  INITIAL_BROCHURES,
  INITIAL_COLLEGE_INFO,
  INITIAL_COURSES,
  INITIAL_FEES,
  INITIAL_INTEGRATION_SETTINGS,
  INITIAL_KB,
  INITIAL_PUBLIC_SETTINGS,
} from '../data/seedData';
import type {
  ActivityLogItem,
  AdmissionRecord,
  ApplicationRecord,
  AppointmentItem,
  AppointmentSlot,
  BrochureItem,
  CallingCampaignItem,
  CallLogItem,
  CollegeInformation,
  ConversationItem,
  CourseFeeItem,
  CourseItem,
  FollowupItem,
  IntegrationSetting,
  KnowledgeBaseArticle,
  LeadItem,
  LeadSource,
  LeadStatus,
  NotificationItem,
  PublicSetting,
  StaffMemberItem,
  StudentItem,
  WhatsAppMessageItem,
} from '../types';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (cleaned.length >= 8 && cleaned.length <= 20) return cleaned;
  return raw.replace(/[^0-9+\-\s]/g, '').trim().slice(0, 20);
}

// --- Public Catalog Reads (with verified defaults fallback if DB not yet seeded) ---
export async function fetchPublicPortalData(): Promise<{
  college: CollegeInformation;
  courses: CourseItem[];
  fees: CourseFeeItem[];
  knowledgeBase: KnowledgeBaseArticle[];
  brochures: BrochureItem[];
  slots: AppointmentSlot[];
  publicSettings: PublicSetting;
  fromFirestore: boolean;
}> {
  let college = INITIAL_COLLEGE_INFO;
  let courses = INITIAL_COURSES;
  let fees = INITIAL_FEES;
  let knowledgeBase = INITIAL_KB;
  let brochures = INITIAL_BROCHURES;
  let slots = buildInitialSlots();
  let publicSettings = INITIAL_PUBLIC_SETTINGS;
  let fromFirestore = false;

  try {
    const colSnap = await getDoc(doc(db, 'college_information', 'main_campus'));
    if (colSnap.exists()) {
      college = { id: colSnap.id, ...(colSnap.data() as Omit<CollegeInformation, 'id'>) };
      fromFirestore = true;
    }

    const coursesSnap = await getDocs(
      query(collection(db, 'courses'), where('active', '==', true), limit(50))
    );
    if (!coursesSnap.empty) {
      courses = coursesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseItem, 'id'>) }));
      fromFirestore = true;
    }

    const feesSnap = await getDocs(
      query(collection(db, 'course_fees'), where('verified', '==', true), limit(50))
    );
    if (!feesSnap.empty) {
      fees = feesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseFeeItem, 'id'>) }));
    }

    const kbSnap = await getDocs(
      query(collection(db, 'knowledge_base'), where('published', '==', true), limit(50))
    );
    if (!kbSnap.empty) {
      knowledgeBase = kbSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<KnowledgeBaseArticle, 'id'>),
      }));
    }

    const brochSnap = await getDocs(
      query(collection(db, 'brochures'), where('published', '==', true), limit(50))
    );
    if (!brochSnap.empty) {
      brochures = brochSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<BrochureItem, 'id'>),
      }));
    }

    const slotsSnap = await getDocs(
      query(collection(db, 'appointment_slots'), where('active', '==', true), limit(50))
    );
    if (!slotsSnap.empty) {
      slots = slotsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AppointmentSlot, 'id'>),
      }));
    }

    const pubSettingsSnap = await getDoc(doc(db, 'settings', 'public_config'));
    if (pubSettingsSnap.exists()) {
      publicSettings = pubSettingsSnap.data() as PublicSetting;
    }
  } catch (err) {
    console.warn('Public catalog read fallback to initial dataset:', err);
  }

  return { college, courses, fees, knowledgeBase, brochures, slots, publicSettings, fromFirestore };
}

// --- Public Intake Writes (Strictly validated by firestore.rules) ---
export async function submitPublicEnquiry(input: {
  studentName: string;
  phone: string;
  whatsappNumber?: string;
  guardianName?: string;
  city?: string;
  qualification?: string;
  passingYear?: string;
  interestedCourse: string;
  admissionSession?: string;
  source: 'Voice Agent' | 'WhatsApp' | 'Website';
  aiSummary?: string;
  escalatedToHuman?: boolean;
  isStaffAuthenticated?: boolean;
  integrationSettings?: IntegrationSetting | null;
}): Promise<{ leadId: string; updatedExisting: boolean }> {
  const cleanPhone = normalizePhone(input.phone);
  const safeName = input.studentName.trim().slice(0, 120);
  const safeCourse = input.interestedCourse.trim().slice(0, 160);

  if (safeName.length < 2 || cleanPhone.length < 8) {
    throw new Error('Please provide a valid student name and 10-digit mobile number.');
  }

  // If staff/admin is authenticated, check for duplicate phone and update existing lead
  if (input.isStaffAuthenticated) {
    try {
      const existingQ = query(collection(db, 'leads'), where('phone', '==', cleanPhone), limit(1));
      const existingSnap = await getDocs(existingQ);
      if (!existingSnap.empty) {
        const existingDoc = existingSnap.docs[0];
        await updateDoc(doc(db, 'leads', existingDoc.id), {
          interestedCourse: safeCourse,
          ...(input.city ? { city: input.city.slice(0, 80) } : {}),
          ...(input.qualification ? { qualification: input.qualification.slice(0, 80) } : {}),
          ...(input.aiSummary ? { aiSummary: input.aiSummary.slice(0, 2000) } : {}),
          ...(typeof input.escalatedToHuman === 'boolean' ? { escalatedToHuman: input.escalatedToHuman } : {}),
          updatedAt: serverTimestamp(),
        });
        await logActivity({
          actor: safeName,
          actorType: 'AI Executive',
          action: 'Updated existing enquiry on repeat contact',
          entityType: 'lead',
          entityId: existingDoc.id,
          details: `Matched phone ${cleanPhone} for ${safeCourse}`,
        });
        return { leadId: existingDoc.id, updatedExisting: true };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'leads');
    }
  }

  const leadId = makeId('lead');
  const notifId = makeId('notif');
  const logId = makeId('log');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'leads', leadId), {
      studentName: safeName,
      phone: cleanPhone,
      ...(input.whatsappNumber ? { whatsappNumber: normalizePhone(input.whatsappNumber).slice(0, 20) } : {}),
      ...(input.guardianName ? { guardianName: input.guardianName.trim().slice(0, 120) } : {}),
      ...(input.city ? { city: input.city.trim().slice(0, 80) } : {}),
      ...(input.qualification ? { qualification: input.qualification.trim().slice(0, 80) } : {}),
      ...(input.passingYear ? { passingYear: input.passingYear.trim().slice(0, 10) } : {}),
      interestedCourse: safeCourse,
      admissionSession: (input.admissionSession || '2026-27').slice(0, 20),
      source: input.source,
      status: 'New Enquiry' as LeadStatus,
      ...(input.aiSummary ? { aiSummary: input.aiSummary.slice(0, 2000) } : {}),
      ...(typeof input.escalatedToHuman === 'boolean' ? { escalatedToHuman: input.escalatedToHuman } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      title: input.escalatedToHuman ? 'Human Counsellor Escalation' : 'New Admission Enquiry',
      message: `${safeName} (${cleanPhone}) enquired for ${safeCourse} via ${input.source}.`,
      type: input.escalatedToHuman ? 'Handover' : 'New Lead',
      targetRole: 'all',
      leadId,
      read: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'activity_logs', logId), {
      actor: safeName,
      actorType: input.source === 'Voice Agent' ? 'AI Executive' : 'Student',
      action: 'Submitted admission enquiry',
      entityType: 'lead',
      entityId: leadId,
      details: `Course: ${safeCourse} | Source: ${input.source}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    // Fire n8n & WhatsApp notification asynchronously via server API
    triggerAutomationHooks('new_enquiry', {
      leadId,
      studentName: safeName,
      phone: cleanPhone,
      interestedCourse: safeCourse,
      source: input.source,
      webhookUrl: input.integrationSettings?.n8nNewEnquiryWebhook,
      adminPhone: input.integrationSettings?.adminAlertWhatsapp,
    });

    return { leadId, updatedExisting: false };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leads/${leadId}`);
  }
}

export async function bookAppointmentAtomic(input: {
  slot: AppointmentSlot;
  studentName: string;
  phone: string;
  courseName?: string;
  notes?: string;
  leadId?: string;
}): Promise<{ appointmentId: string }> {
  const cleanPhone = normalizePhone(input.phone);
  const safeName = input.studentName.trim().slice(0, 120);

  if (safeName.length < 2 || cleanPhone.length < 8) {
    throw new Error('Valid student name and mobile number are required to confirm booking.');
  }
  if (!input.slot.active || input.slot.bookedCount >= input.slot.maxCapacity) {
    throw new Error('Selected time slot is no longer available. Please pick another slot.');
  }

  // Re-verify live slot capacity from Firestore before confirming
  const slotRef = doc(db, 'appointment_slots', input.slot.id);
  const slotSnap = await getDoc(slotRef);
  if (!slotSnap.exists()) {
    throw new Error('Selected slot is not initialized in the database yet. Please contact admissions or sign in as Admin to initialize slots.');
  }
  const liveSlot = slotSnap.data() as AppointmentSlot;
  if (!liveSlot.active || liveSlot.bookedCount >= liveSlot.maxCapacity) {
    throw new Error('Slot capacity reached. Please select another time slot.');
  }

  const appointmentId = makeId('appt');
  const notifId = makeId('notif');
  const logId = makeId('log');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'appointments', appointmentId), {
      slotId: input.slot.id,
      ...(input.leadId ? { leadId: input.leadId } : {}),
      studentName: safeName,
      phone: cleanPhone,
      ...(input.courseName ? { courseName: input.courseName.slice(0, 160) } : {}),
      type: liveSlot.type,
      date: liveSlot.date,
      timeSlot: liveSlot.timeSlot,
      ...(liveSlot.counsellorId ? { counsellorId: liveSlot.counsellorId } : {}),
      ...(liveSlot.counsellorName ? { counsellorName: liveSlot.counsellorName } : {}),
      status: 'Confirmed',
      reminderSent: false,
      ...(input.notes ? { notes: input.notes.slice(0, 600) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(slotRef, {
      bookedCount: liveSlot.bookedCount + 1,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      title: `${liveSlot.type} Confirmed`,
      message: `${safeName} (${cleanPhone}) booked ${liveSlot.type} on ${liveSlot.date} (${liveSlot.timeSlot}).`,
      type: 'Appointment',
      targetRole: 'all',
      read: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'activity_logs', logId), {
      actor: safeName,
      actorType: 'Student',
      action: `Booked ${liveSlot.type}`,
      entityType: 'appointment',
      entityId: appointmentId,
      details: `${liveSlot.date} ${liveSlot.timeSlot}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { appointmentId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `appointments/${appointmentId}`);
  }
}

export async function saveConversationLog(input: {
  leadId?: string;
  studentName?: string;
  phone?: string;
  channel: ConversationItem['channel'];
  language: ConversationItem['language'];
  transcript: string;
  summary?: string;
  actionsTaken?: string;
  escalatedToHuman: boolean;
  escalationReason?: string;
}): Promise<string> {
  const convId = makeId('conv');
  try {
    await setDoc(doc(db, 'conversations', convId), {
      ...(input.leadId ? { leadId: input.leadId } : {}),
      ...(input.studentName ? { studentName: input.studentName.slice(0, 120) } : {}),
      ...(input.phone ? { phone: normalizePhone(input.phone).slice(0, 20) } : {}),
      channel: input.channel,
      language: input.language,
      transcript: input.transcript.slice(0, 12000) || 'Session started',
      ...(input.summary ? { summary: input.summary.slice(0, 2000) } : {}),
      ...(input.actionsTaken ? { actionsTaken: input.actionsTaken.slice(0, 1000) } : {}),
      escalatedToHuman: input.escalatedToHuman,
      ...(input.escalationReason ? { escalationReason: input.escalationReason.slice(0, 400) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (input.escalatedToHuman) {
      await setDoc(doc(db, 'notifications', makeId('notif')), {
        title: 'AI Human Handover Requested',
        message: `${input.studentName || 'Prospective student'} (${input.phone || 'No phone'}) requested human counsellor: ${input.escalationReason || 'Complex admission query'}`,
        type: 'Handover',
        targetRole: 'all',
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}`);
  }
}

export async function logWhatsAppDispatch(input: {
  leadId?: string;
  phone: string;
  studentName?: string;
  messageType: WhatsAppMessageItem['messageType'];
  content: string;
  mediaUrl?: string;
  status: WhatsAppMessageItem['status'];
  errorMessage?: string;
}) {
  const id = makeId('wa');
  try {
    await setDoc(doc(db, 'whatsapp_messages', id), {
      ...(input.leadId ? { leadId: input.leadId } : {}),
      phone: normalizePhone(input.phone),
      ...(input.studentName ? { studentName: input.studentName.slice(0, 120) } : {}),
      direction: 'outbound',
      messageType: input.messageType,
      content: input.content.slice(0, 2000),
      ...(input.mediaUrl ? { mediaUrl: input.mediaUrl.slice(0, 500) } : {}),
      status: input.status,
      retryCount: 0,
      ...(input.errorMessage ? { errorMessage: input.errorMessage.slice(0, 400) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `whatsapp_messages/${id}`);
  }
}

export async function logActivity(input: {
  actor: string;
  actorType: ActivityLogItem['actorType'];
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
}) {
  const id = makeId('log');
  try {
    await setDoc(doc(db, 'activity_logs', id), {
      actor: input.actor.slice(0, 120),
      actorType: input.actorType,
      action: input.action.slice(0, 160),
      entityType: input.entityType.slice(0, 60),
      ...(input.entityId ? { entityId: input.entityId.slice(0, 128) } : {}),
      ...(input.details ? { details: input.details.slice(0, 1000) } : {}),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log write skipped:', err);
  }
}

// --- Admin Database Bootstrap & Seed ---
export async function seedInitialDatabaseAsAdmin(adminUid: string, adminEmail: string, displayName: string): Promise<void> {
  try {
    const batch = writeBatch(db);

    batch.set(
      doc(db, 'admins', adminUid),
      {
        uid: adminUid,
        email: adminEmail,
        displayName: displayName || 'Admission Admin',
        role: 'super_admin',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    batch.set(doc(db, 'college_information', 'main_campus'), {
      name: INITIAL_COLLEGE_INFO.name,
      shortName: INITIAL_COLLEGE_INFO.shortName,
      address: INITIAL_COLLEGE_INFO.address,
      city: INITIAL_COLLEGE_INFO.city,
      state: INITIAL_COLLEGE_INFO.state,
      website: INITIAL_COLLEGE_INFO.website,
      shikshaUrl: INITIAL_COLLEGE_INFO.shikshaUrl,
      admissionPhone: INITIAL_COLLEGE_INFO.admissionPhone,
      whatsappNumber: INITIAL_COLLEGE_INFO.whatsappNumber,
      admissionEmail: INITIAL_COLLEGE_INFO.admissionEmail,
      affiliation: INITIAL_COLLEGE_INFO.affiliation,
      approvals: INITIAL_COLLEGE_INFO.approvals,
      scholarshipsOverview: INITIAL_COLLEGE_INFO.scholarshipsOverview,
      placementsOverview: INITIAL_COLLEGE_INFO.placementsOverview,
      hostelDetails: INITIAL_COLLEGE_INFO.hostelDetails,
      transportDetails: INITIAL_COLLEGE_INFO.transportDetails,
      campusTimings: INITIAL_COLLEGE_INFO.campusTimings,
      updatedAt: serverTimestamp(),
    });

    for (const c of INITIAL_COURSES) {
      batch.set(doc(db, 'courses', c.id), {
        code: c.code,
        name: c.name,
        level: c.level,
        duration: c.duration,
        specializations: c.specializations,
        eligibility: c.eligibility,
        intakeSeats: c.intakeSeats,
        affiliation: c.affiliation,
        active: c.active,
        verified: c.verified,
        updatedAt: serverTimestamp(),
      });
    }

    for (const f of INITIAL_FEES) {
      batch.set(doc(db, 'course_fees', f.id), {
        courseId: f.courseId,
        courseName: f.courseName,
        session: f.session,
        annualTuitionFee: f.annualTuitionFee,
        registrationFee: f.registrationFee,
        hostelAnnualFee: f.hostelAnnualFee,
        transportAnnualFee: f.transportAnnualFee,
        paymentSchedule: f.paymentSchedule,
        scholarshipNotes: f.scholarshipNotes,
        verified: f.verified,
        updatedAt: serverTimestamp(),
      });
    }

    for (const k of INITIAL_KB) {
      batch.set(doc(db, 'knowledge_base', k.id), {
        title: k.title,
        category: k.category,
        content: k.content,
        sourceRef: k.sourceRef,
        published: k.published,
        verifiedBy: k.verifiedBy || 'Admission Admin',
        updatedAt: serverTimestamp(),
      });
    }

    for (const b of INITIAL_BROCHURES) {
      batch.set(doc(db, 'brochures', b.id), {
        title: b.title,
        category: b.category,
        courseName: b.courseName,
        fileUrl: b.fileUrl,
        description: b.description,
        published: b.published,
        updatedAt: serverTimestamp(),
      });
    }

    for (const s of buildInitialSlots()) {
      batch.set(doc(db, 'appointment_slots', s.id), {
        date: s.date,
        timeSlot: s.timeSlot,
        type: s.type,
        counsellorId: s.counsellorId,
        counsellorName: s.counsellorName,
        maxCapacity: s.maxCapacity,
        bookedCount: s.bookedCount,
        active: s.active,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'settings', 'public_config'), {
      ...INITIAL_PUBLIC_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'settings', 'integrations'), {
      ...INITIAL_INTEGRATION_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'activity_logs', makeId('log')), {
      actor: adminEmail,
      actorType: 'Admin',
      action: 'Initialized verified Tirupati College of Engineering catalog & slots',
      entityType: 'system',
      details: 'Seeded college profile, 8 courses, verified fees, KB articles, brochures, and appointment slots.',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_seed');
  }
}

// --- Authenticated CRM Queries ---
export async function fetchAllCrmCollections(): Promise<{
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
}> {
  const safeList = async <T>(colName: string, orderField = 'createdAt'): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, colName), orderBy(orderField, 'desc'), limit(100)));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) })) as T[];
    } catch (err) {
      try {
        const fallback = await getDocs(query(collection(db, colName), limit(100)));
        return fallback.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) })) as T[];
      } catch (innerErr) {
        handleFirestoreError(innerErr, OperationType.LIST, colName);
      }
    }
  };

  const [
    leads,
    students,
    appointments,
    slots,
    courses,
    fees,
    knowledgeBase,
    brochures,
    conversations,
    calls,
    whatsappMessages,
    followups,
    campaigns,
    notifications,
    activityLogs,
    staff,
    admissions,
    applications,
  ] = await Promise.all([
    safeList<LeadItem>('leads'),
    safeList<StudentItem>('students'),
    safeList<AppointmentItem>('appointments'),
    safeList<AppointmentSlot>('appointment_slots', 'date'),
    safeList<CourseItem>('courses', 'updatedAt'),
    safeList<CourseFeeItem>('course_fees', 'updatedAt'),
    safeList<KnowledgeBaseArticle>('knowledge_base', 'updatedAt'),
    safeList<BrochureItem>('brochures', 'updatedAt'),
    safeList<ConversationItem>('conversations'),
    safeList<CallLogItem>('calls'),
    safeList<WhatsAppMessageItem>('whatsapp_messages'),
    safeList<FollowupItem>('followups'),
    safeList<CallingCampaignItem>('calling_campaigns'),
    safeList<NotificationItem>('notifications'),
    safeList<ActivityLogItem>('activity_logs'),
    safeList<StaffMemberItem>('staff'),
    safeList<AdmissionRecord>('admissions'),
    safeList<ApplicationRecord>('applications'),
  ]);

  let collegeInfo = INITIAL_COLLEGE_INFO;
  let publicSettings = INITIAL_PUBLIC_SETTINGS;
  let integrationSettings = INITIAL_INTEGRATION_SETTINGS;

  try {
    const colDoc = await getDoc(doc(db, 'college_information', 'main_campus'));
    if (colDoc.exists()) collegeInfo = { id: colDoc.id, ...(colDoc.data() as Omit<CollegeInformation, 'id'>) };
    const pubDoc = await getDoc(doc(db, 'settings', 'public_config'));
    if (pubDoc.exists()) publicSettings = pubDoc.data() as PublicSetting;
    const intDoc = await getDoc(doc(db, 'settings', 'integrations'));
    if (intDoc.exists()) integrationSettings = intDoc.data() as IntegrationSetting;
  } catch (err) {
    console.warn('Settings doc read notice:', err);
  }

  return {
    leads,
    students,
    appointments,
    slots,
    courses,
    fees,
    knowledgeBase,
    brochures,
    conversations,
    calls,
    whatsappMessages,
    followups,
    campaigns,
    notifications,
    activityLogs,
    staff,
    admissions,
    applications,
    collegeInfo,
    publicSettings,
    integrationSettings,
  };
}

// --- CRM Write Helpers ---
export async function updateLeadStatusAndAssign(
  leadId: string,
  updates: Partial<{
    status: LeadStatus;
    assignedCounsellorId: string;
    assignedCounsellorName: string;
    followUpDate: string;
    aiSummary: string;
    escalatedToHuman: boolean;
  }>,
  actorEmail: string
) {
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: `Updated lead (${updates.status || 'details'})`,
      entityType: 'lead',
      entityId: leadId,
      details: JSON.stringify(updates),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`);
  }
}

export async function upsertStudentFromLead(lead: LeadItem, actorEmail: string): Promise<string> {
  const cleanPhone = normalizePhone(lead.phone);
  try {
    const existingQ = query(collection(db, 'students'), where('phone', '==', cleanPhone), limit(1));
    const snap = await getDocs(existingQ);
    let studentId = '';
    if (!snap.empty) {
      studentId = snap.docs[0].id;
      await updateDoc(doc(db, 'students', studentId), {
        name: lead.studentName.slice(0, 120),
        interestedCourseName: lead.interestedCourse.slice(0, 160),
        admissionSession: lead.admissionSession || '2026-27',
        ...(lead.city ? { city: lead.city } : {}),
        ...(lead.qualification ? { qualification: lead.qualification } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      studentId = makeId('stu');
      await setDoc(doc(db, 'students', studentId), {
        name: lead.studentName.slice(0, 120),
        phone: cleanPhone,
        ...(lead.whatsappNumber ? { whatsappNumber: normalizePhone(lead.whatsappNumber) } : {}),
        ...(lead.guardianName ? { guardianName: lead.guardianName } : {}),
        ...(lead.city ? { city: lead.city } : {}),
        ...(lead.qualification ? { qualification: lead.qualification } : {}),
        ...(lead.passingYear ? { passingYear: lead.passingYear } : {}),
        interestedCourseName: lead.interestedCourse.slice(0, 160),
        admissionSession: lead.admissionSession || '2026-27',
        ...(lead.assignedCounsellorId ? { assignedCounsellorId: lead.assignedCounsellorId } : {}),
        optOutCalls: false,
        consentRecorded: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await updateDoc(doc(db, 'leads', lead.id), {
      studentId,
      status: 'Application Started',
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'applications', makeId('app')), {
      leadId: lead.id,
      studentName: lead.studentName.slice(0, 120),
      phone: cleanPhone,
      courseName: lead.interestedCourse.slice(0, 160),
      ...(lead.qualification ? { qualification: lead.qualification } : {}),
      status: 'Started',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Promoted lead to Student & Application',
      entityType: 'student',
      entityId: studentId,
      details: `${lead.studentName} (${cleanPhone})`,
    });
    return studentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'students');
  }
}

export async function saveCourseAndFee(
  course: Omit<CourseItem, 'updatedAt'>,
  fee: Omit<CourseFeeItem, 'updatedAt'>,
  actorEmail: string
) {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'courses', course.id), {
      code: course.code,
      name: course.name,
      level: course.level,
      duration: course.duration,
      ...(course.specializations ? { specializations: course.specializations } : {}),
      eligibility: course.eligibility,
      ...(typeof course.intakeSeats === 'number' ? { intakeSeats: course.intakeSeats } : {}),
      ...(course.affiliation ? { affiliation: course.affiliation } : {}),
      active: course.active,
      verified: course.verified,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'course_fees', fee.id), {
      courseId: course.id,
      courseName: course.name,
      session: fee.session,
      annualTuitionFee: fee.annualTuitionFee,
      ...(typeof fee.registrationFee === 'number' ? { registrationFee: fee.registrationFee } : {}),
      ...(typeof fee.hostelAnnualFee === 'number' ? { hostelAnnualFee: fee.hostelAnnualFee } : {}),
      ...(typeof fee.transportAnnualFee === 'number' ? { transportAnnualFee: fee.transportAnnualFee } : {}),
      ...(fee.paymentSchedule ? { paymentSchedule: fee.paymentSchedule } : {}),
      ...(fee.scholarshipNotes ? { scholarshipNotes: fee.scholarshipNotes } : {}),
      verified: fee.verified,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Saved course and verified fee structure',
      entityType: 'course',
      entityId: course.id,
      details: `${course.name} — ₹${fee.annualTuitionFee}/yr`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `courses/${course.id}`);
  }
}

export async function deleteCollectionDoc(colName: string, docId: string, actorEmail: string) {
  try {
    await deleteDoc(doc(db, colName, docId));
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: `Deleted record from ${colName}`,
      entityType: colName,
      entityId: docId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${colName}/${docId}`);
  }
}

export async function saveKnowledgeArticle(article: KnowledgeBaseArticle, actorEmail: string) {
  const id = article.id || makeId('kb');
  try {
    await setDoc(doc(db, 'knowledge_base', id), {
      title: article.title,
      category: article.category,
      content: article.content,
      ...(article.sourceRef ? { sourceRef: article.sourceRef } : {}),
      published: article.published,
      verifiedBy: article.verifiedBy || actorEmail,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: article.published ? 'Published KB article' : 'Saved KB draft',
      entityType: 'knowledge_base',
      entityId: id,
      details: article.title,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `knowledge_base/${id}`);
  }
}

export async function saveBrochureItem(item: BrochureItem, actorEmail: string) {
  const id = item.id || makeId('broch');
  try {
    await setDoc(doc(db, 'brochures', id), {
      title: item.title,
      category: item.category,
      ...(item.courseName ? { courseName: item.courseName } : {}),
      fileUrl: item.fileUrl,
      ...(item.description ? { description: item.description } : {}),
      published: item.published,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Updated college media / brochure',
      entityType: 'brochures',
      entityId: id,
      details: item.title,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `brochures/${id}`);
  }
}

export async function saveAppointmentSlot(slot: AppointmentSlot, actorEmail: string) {
  const id = slot.id || makeId('slot');
  try {
    await setDoc(doc(db, 'appointment_slots', id), {
      date: slot.date,
      timeSlot: slot.timeSlot,
      type: slot.type,
      ...(slot.counsellorId ? { counsellorId: slot.counsellorId } : {}),
      ...(slot.counsellorName ? { counsellorName: slot.counsellorName } : {}),
      maxCapacity: slot.maxCapacity,
      bookedCount: slot.bookedCount,
      active: slot.active,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Saved appointment slot',
      entityType: 'appointment_slots',
      entityId: id,
      details: `${slot.date} ${slot.timeSlot} (${slot.type})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `appointment_slots/${id}`);
  }
}

export async function updateAppointmentStatus(
  appt: AppointmentItem,
  nextStatus: AppointmentItem['status'],
  actorEmail: string,
  newDate?: string,
  newTimeSlot?: string
) {
  try {
    await updateDoc(doc(db, 'appointments', appt.id), {
      status: nextStatus,
      ...(newDate ? { date: newDate } : {}),
      ...(newTimeSlot ? { timeSlot: newTimeSlot } : {}),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: `Appointment ${nextStatus}`,
      entityType: 'appointments',
      entityId: appt.id,
      details: `${appt.studentName} (${appt.date} ${appt.timeSlot})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appt.id}`);
  }
}

export async function saveCollegeInfoAndSettings(
  college: CollegeInformation,
  publicSet: PublicSetting,
  integrationSet: IntegrationSetting,
  actorEmail: string
) {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'college_information', 'main_campus'), {
      name: college.name,
      ...(college.shortName ? { shortName: college.shortName } : {}),
      address: college.address,
      city: college.city,
      ...(college.state ? { state: college.state } : {}),
      website: college.website,
      ...(college.shikshaUrl ? { shikshaUrl: college.shikshaUrl } : {}),
      admissionPhone: college.admissionPhone,
      ...(college.whatsappNumber ? { whatsappNumber: college.whatsappNumber } : {}),
      ...(college.admissionEmail ? { admissionEmail: college.admissionEmail } : {}),
      ...(college.affiliation ? { affiliation: college.affiliation } : {}),
      ...(college.approvals ? { approvals: college.approvals } : {}),
      ...(college.scholarshipsOverview ? { scholarshipsOverview: college.scholarshipsOverview } : {}),
      ...(college.placementsOverview ? { placementsOverview: college.placementsOverview } : {}),
      ...(college.hostelDetails ? { hostelDetails: college.hostelDetails } : {}),
      ...(college.transportDetails ? { transportDetails: college.transportDetails } : {}),
      ...(college.campusTimings ? { campusTimings: college.campusTimings } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'settings', 'public_config'), {
      ...publicSet,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'settings', 'integrations'), {
      ...integrationSet,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Updated college information and system settings',
      entityType: 'settings',
      entityId: 'main_campus',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings');
  }
}

export async function createFollowupRecord(f: Omit<FollowupItem, 'id' | 'createdAt' | 'updatedAt'>, actorEmail: string) {
  const id = makeId('fu');
  try {
    await setDoc(doc(db, 'followups', id), {
      ...f,
      phone: normalizePhone(f.phone),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Scheduled follow-up',
      entityType: 'followups',
      entityId: id,
      details: `${f.studentName} on ${f.dueDate} via ${f.channel}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `followups/${id}`);
  }
}

export async function saveCallingCampaign(c: Omit<CallingCampaignItem, 'createdAt' | 'updatedAt'>, actorEmail: string) {
  const id = c.id || makeId('camp');
  try {
    await setDoc(doc(db, 'calling_campaigns', id), {
      name: c.name,
      purpose: c.purpose,
      ...(c.targetStatus ? { targetStatus: c.targetStatus } : {}),
      provider: c.provider,
      ...(c.callingHours ? { callingHours: c.callingHours } : {}),
      totalLeads: c.totalLeads ?? 0,
      completedCalls: c.completedCalls ?? 0,
      status: c.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Created/updated calling campaign',
      entityType: 'calling_campaigns',
      entityId: id,
      details: c.name,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `calling_campaigns/${id}`);
  }
}

export async function createCallLogRecord(c: Omit<CallLogItem, 'id' | 'createdAt'>, actorEmail: string) {
  const id = makeId('call');
  try {
    await setDoc(doc(db, 'calls', id), {
      ...c,
      phone: normalizePhone(c.phone),
      createdAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: `Initiated ${c.direction} call (${c.provider})`,
      entityType: 'calls',
      entityId: id,
      details: `${c.phone} — ${c.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `calls/${id}`);
  }
}

export async function saveStaffMember(s: Omit<StaffMemberItem, 'id' | 'createdAt' | 'updatedAt'>, actorEmail: string) {
  try {
    await setDoc(doc(db, 'staff', s.uid), {
      ...s,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      actor: actorEmail,
      actorType: 'Admin',
      action: 'Saved admission staff member',
      entityType: 'staff',
      entityId: s.uid,
      details: `${s.name} (${s.role})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff/${s.uid}`);
  }
}

export async function markNotificationRead(notifId: string) {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function triggerAutomationHooks(
  event: string,
  payload: Record<string, unknown> & { webhookUrl?: string; adminPhone?: string }
) {
  try {
    if (payload.webhookUrl) {
      await fetch('/api/n8n/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: payload.webhookUrl,
          event,
          payload,
        }),
      });
    }
    if (payload.adminPhone) {
      await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: payload.adminPhone,
          text: `[TCE Admission Alert] ${event}: ${payload.studentName || ''} (${payload.phone || ''}) - ${payload.interestedCourse || ''}`,
        }),
      });
    }
  } catch {
    // non-blocking automation hook
  }
}
