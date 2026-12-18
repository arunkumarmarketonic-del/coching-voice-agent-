export type LeadStatus =
  | 'New Enquiry'
  | 'Contacted'
  | 'Interested'
  | 'Counselling Scheduled'
  | 'Campus Visit Scheduled'
  | 'Application Started'
  | 'Admission Pending'
  | 'Admitted'
  | 'Not Interested'
  | 'Lost';

export const LEAD_STATUSES: LeadStatus[] = [
  'New Enquiry',
  'Contacted',
  'Interested',
  'Counselling Scheduled',
  'Campus Visit Scheduled',
  'Application Started',
  'Admission Pending',
  'Admitted',
  'Not Interested',
  'Lost',
];

export type LeadSource =
  | 'Voice Agent'
  | 'WhatsApp'
  | 'Website'
  | 'Inbound Call'
  | 'Walk-in'
  | 'Campaign';

export interface CollegeInformation {
  id: string;
  name: string;
  shortName?: string;
  address: string;
  city: string;
  state?: string;
  website: string;
  shikshaUrl?: string;
  admissionPhone: string;
  whatsappNumber?: string;
  admissionEmail?: string;
  affiliation?: string;
  approvals?: string;
  scholarshipsOverview?: string;
  placementsOverview?: string;
  hostelDetails?: string;
  transportDetails?: string;
  campusTimings?: string;
  updatedAt?: unknown;
}

export interface CourseItem {
  id: string;
  code: string;
  name: string;
  level: 'B.Tech' | 'B.Tech Lateral' | 'Diploma / Polytechnic' | 'PG / Other';
  duration: string;
  specializations?: string;
  eligibility: string;
  intakeSeats?: number;
  affiliation?: string;
  active: boolean;
  verified: boolean;
  updatedAt?: unknown;
}

export interface CourseFeeItem {
  id: string;
  courseId: string;
  courseName: string;
  session: string;
  annualTuitionFee: number;
  registrationFee?: number;
  hostelAnnualFee?: number;
  transportAnnualFee?: number;
  paymentSchedule?: string;
  scholarshipNotes?: string;
  verified: boolean;
  updatedAt?: unknown;
}

export interface LeadItem {
  id: string;
  studentName: string;
  phone: string;
  whatsappNumber?: string;
  guardianName?: string;
  city?: string;
  qualification?: string;
  passingYear?: string;
  interestedCourse: string;
  admissionSession?: string;
  source: LeadSource;
  status: LeadStatus;
  assignedCounsellorId?: string;
  assignedCounsellorName?: string;
  followUpDate?: string;
  aiSummary?: string;
  escalatedToHuman?: boolean;
  studentId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentItem {
  id: string;
  name: string;
  phone: string;
  whatsappNumber?: string;
  email?: string;
  guardianName?: string;
  city?: string;
  qualification?: string;
  passingYear?: string;
  interestedCourseId?: string;
  interestedCourseName: string;
  admissionSession: string;
  assignedCounsellorId?: string;
  optOutCalls?: boolean;
  consentRecorded?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppointmentSlot {
  id: string;
  date: string;
  timeSlot: string;
  type: 'Counselling' | 'Campus Visit';
  counsellorId?: string;
  counsellorName?: string;
  maxCapacity: number;
  bookedCount: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface AppointmentItem {
  id: string;
  slotId: string;
  leadId?: string;
  studentName: string;
  phone: string;
  courseName?: string;
  type: 'Counselling' | 'Campus Visit';
  date: string;
  timeSlot: string;
  counsellorId?: string;
  counsellorName?: string;
  status: 'Requested' | 'Confirmed' | 'Rescheduled' | 'Completed' | 'Cancelled';
  reminderSent?: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KnowledgeBaseArticle {
  id: string;
  title: string;
  category:
    | 'College Profile'
    | 'Courses & Eligibility'
    | 'Fee Structure'
    | 'Scholarships'
    | 'Placements'
    | 'Hostel & Transport'
    | 'Facilities'
    | 'Admission Guidelines'
    | 'Important Dates'
    | 'FAQs';
  content: string;
  sourceRef?: string;
  published: boolean;
  verifiedBy?: string;
  updatedAt?: unknown;
}

export interface BrochureItem {
  id: string;
  title: string;
  category: 'Brochure PDF' | 'Fee Structure' | 'Admission Form' | 'Campus Photo' | 'Campus Video';
  courseName?: string;
  fileUrl: string;
  description?: string;
  published: boolean;
  updatedAt?: unknown;
}

export interface ConversationItem {
  id: string;
  leadId?: string;
  studentName?: string;
  phone?: string;
  channel: 'Voice WebRTC' | 'Chat Portal' | 'WhatsApp Link' | 'Phone Call';
  language: 'Hindi' | 'Hinglish' | 'English';
  transcript: string;
  summary?: string;
  actionsTaken?: string;
  escalatedToHuman: boolean;
  escalationReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CallLogItem {
  id: string;
  leadId?: string;
  studentName?: string;
  phone: string;
  direction: 'inbound' | 'outbound';
  provider: 'Twilio' | 'Exotel' | 'Plivo' | 'SIP' | 'WebRTC';
  purpose?: string;
  status: 'Queued' | 'Ringing' | 'In Progress' | 'Completed' | 'Missed' | 'Failed' | 'Transferred';
  durationSeconds?: number;
  consentGiven: boolean;
  recordingUrl?: string;
  transcript?: string;
  aiSummary?: string;
  transferredToHuman?: boolean;
  campaignId?: string;
  createdAt?: unknown;
}

export interface WhatsAppMessageItem {
  id: string;
  leadId?: string;
  phone: string;
  studentName?: string;
  direction: 'outbound' | 'inbound';
  messageType: 'text' | 'template' | 'document' | 'image' | 'voice_link';
  content: string;
  mediaUrl?: string;
  status: 'Queued' | 'Sent' | 'Delivered' | 'Read' | 'Failed';
  retryCount?: number;
  errorMessage?: string;
  createdAt?: unknown;
}

export interface FollowupItem {
  id: string;
  leadId?: string;
  studentName: string;
  phone: string;
  dueDate: string;
  channel: 'WhatsApp' | 'Phone Call' | 'AI Call' | 'Counsellor';
  assignedTo?: string;
  notes?: string;
  status: 'Pending' | 'Completed' | 'Overdue' | 'Cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CallingCampaignItem {
  id: string;
  name: string;
  purpose: string;
  targetStatus?: string;
  provider: 'Twilio' | 'Exotel' | 'Plivo' | 'SIP';
  callingHours?: string;
  totalLeads?: number;
  completedCalls?: number;
  status: 'Draft' | 'Scheduled' | 'Running' | 'Paused' | 'Completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'New Lead' | 'Appointment' | 'Handover' | 'Campaign' | 'System';
  targetRole?: 'admin' | 'counsellor' | 'all';
  leadId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface ActivityLogItem {
  id: string;
  actor: string;
  actorType: 'Admin' | 'Counsellor' | 'AI Executive' | 'Automation' | 'Student';
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
  createdAt?: unknown;
}

export interface StaffMemberItem {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone?: string;
  role: 'counsellor' | 'senior_counsellor' | 'telecaller' | 'coordinator';
  department?: string;
  languages?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicSetting {
  activeSession: string;
  voicePersonaName: string;
  voiceGender: 'female' | 'male';
  defaultLanguage: 'Hinglish' | 'Hindi' | 'English';
  welcomeGreeting?: string;
  whatsappClickUrl?: string;
  counsellingHours?: string;
  updatedAt?: unknown;
}

export interface IntegrationSetting {
  n8nNewEnquiryWebhook?: string;
  n8nPostCallWebhook?: string;
  n8nMediaShareWebhook?: string;
  n8nReminderWebhook?: string;
  whatsappPhoneNumberId?: string;
  adminAlertWhatsapp?: string;
  telephonyProvider: 'Twilio' | 'Exotel' | 'Plivo' | 'SIP';
  callingHoursWindow: string;
  recordingConsentRequired: boolean;
  updatedAt?: unknown;
}

export interface AdmissionRecord {
  id: string;
  studentId?: string;
  leadId?: string;
  studentName: string;
  phone: string;
  courseName: string;
  session: string;
  status: 'Pending Verification' | 'Document Review' | 'Fee Paid' | 'Admitted' | 'Rejected';
  approvedBy?: string;
  remarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApplicationRecord {
  id: string;
  leadId?: string;
  studentName: string;
  phone: string;
  courseName: string;
  qualification?: string;
  percentageOrRank?: string;
  documentsSubmitted?: string;
  status: 'Started' | 'Submitted' | 'Approved' | 'Rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}
