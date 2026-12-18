import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Bus,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  GraduationCap,
  MapPin,
  MessageSquareShare,
  Phone,
} from 'lucide-react';
import { CAMPUS_IMAGES } from '../data/seedData';
import {
  bookAppointmentAtomic,
  logWhatsAppDispatch,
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
import { VoiceExecutive } from './VoiceExecutive';

interface PublicPortalProps {
  college: CollegeInformation;
  courses: CourseItem[];
  fees: CourseFeeItem[];
  knowledgeBase: KnowledgeBaseArticle[];
  slots: AppointmentSlot[];
  brochures: BrochureItem[];
  publicSettings: PublicSetting;
  sourceHint?: string;
  courseHint?: string;
  onSlotsMutated: (slotId: string) => void;
  onOpenCrm: () => void;
}

export const PublicPortal: React.FC<PublicPortalProps> = ({
  college,
  courses,
  fees,
  knowledgeBase,
  slots,
  brochures,
  publicSettings,
  sourceHint,
  courseHint,
  onSlotsMutated,
  onOpenCrm,
}) => {
  const [levelFilter, setLevelFilter] = useState<'All' | 'B.Tech' | 'Diploma / Polytechnic'>('All');
  const [bookingTab, setBookingTab] = useState<'enquiry' | 'appointment'>('enquiry');

  // Enquiry Form State
  const [enqName, setEnqName] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [enqGuardian, setEnqGuardian] = useState('');
  const [enqCity, setEnqCity] = useState('');
  const [enqQual, setEnqQual] = useState('12th (PCM)');
  const [enqYear, setEnqYear] = useState('2026');
  const [enqCourse, setEnqCourse] = useState(courseHint || courses[0]?.name || 'B.Tech in Computer Science & Engineering');
  const [enqSubmitting, setEnqSubmitting] = useState(false);
  const [enqFeedback, setEnqFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Appointment Form State
  const [apptType, setApptType] = useState<'Counselling' | 'Campus Visit'>('Counselling');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [apptName, setApptName] = useState('');
  const [apptPhone, setApptPhone] = useState('');
  const [apptCourse, setApptCourse] = useState(courses[0]?.name || 'B.Tech in Computer Science & Engineering');
  const [apptSubmitting, setApptSubmitting] = useState(false);
  const [apptFeedback, setApptFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Brochure WhatsApp share state
  const [sharePhone, setSharePhone] = useState('');
  const [shareStatus, setShareStatus] = useState<string>('');

  const feeByCourseId = useMemo(() => {
    const map = new Map<string, CourseFeeItem>();
    fees.forEach((f) => map.set(f.courseId, f));
    return map;
  }, [fees]);

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      if (!c.active) return false;
      if (levelFilter === 'All') return true;
      return c.level === levelFilter;
    });
  }, [courses, levelFilter]);

  const openSlots = useMemo(() => {
    return slots.filter((s) => s.active && s.type === apptType && s.bookedCount < s.maxCapacity);
  }, [slots, apptType]);

  const campusPhotos = useMemo(
    () => brochures.filter((b) => b.category === 'Campus Photo' && b.published),
    [brochures]
  );

  const downloadableDocs = useMemo(
    () => brochures.filter((b) => b.category !== 'Campus Photo' && b.published),
    [brochures]
  );

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnqFeedback(null);
    setEnqSubmitting(true);
    try {
      await submitPublicEnquiry({
        studentName: enqName,
        phone: enqPhone,
        whatsappNumber: enqPhone,
        guardianName: enqGuardian,
        city: enqCity,
        qualification: enqQual,
        passingYear: enqYear,
        interestedCourse: enqCourse,
        admissionSession: publicSettings.activeSession || '2026-27',
        source: sourceHint === 'whatsapp' ? 'WhatsApp' : 'Website',
      });
      setEnqFeedback({
        type: 'ok',
        msg: 'Admission enquiry registered. Our admission counsellor and WhatsApp desk have been notified.',
      });
      setEnqName('');
      setEnqPhone('');
      setEnqGuardian('');
      setEnqCity('');
    } catch (err) {
      setEnqFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to submit enquiry.',
      });
    } finally {
      setEnqSubmitting(false);
    }
  };

  const handleAppointmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApptFeedback(null);
    const chosen = openSlots.find((s) => s.id === selectedSlotId) || openSlots[0];
    if (!chosen) {
      setApptFeedback({ type: 'err', msg: 'Please select an available date and time slot.' });
      return;
    }
    setApptSubmitting(true);
    try {
      const res = await bookAppointmentAtomic({
        slot: chosen,
        studentName: apptName,
        phone: apptPhone,
        courseName: apptCourse,
      });
      onSlotsMutated(chosen.id);
      setApptFeedback({
        type: 'ok',
        msg: `${chosen.type} confirmed for ${chosen.date} (${chosen.timeSlot}). Reference ID: ${res.appointmentId}`,
      });
      setApptName('');
      setApptPhone('');
    } catch (err) {
      setApptFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Could not book slot.',
      });
    } finally {
      setApptSubmitting(false);
    }
  };

  const handleShareBrochureWhatsApp = async (docItem: BrochureItem) => {
    if (!sharePhone.trim()) {
      setShareStatus('Enter your 10-digit WhatsApp number above to receive brochures directly.');
      return;
    }
    setShareStatus(`Sending ${docItem.title} to ${sharePhone}...`);
    try {
      const resp = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: sharePhone,
          text: `Tirupati College of Engineering, Lucknow — ${docItem.title}: ${docItem.fileUrl}`,
          mediaUrl: docItem.fileUrl.startsWith('http') ? docItem.fileUrl : undefined,
          messageType: 'document',
        }),
      });
      const data = await resp.json();
      await logWhatsAppDispatch({
        phone: sharePhone,
        messageType: 'document',
        content: `Shared ${docItem.title}`,
        mediaUrl: docItem.fileUrl,
        status: data.status || 'Queued',
        errorMessage: data.reason,
      });
      setShareStatus(
        data.delivered
          ? `Sent "${docItem.title}" to WhatsApp ${sharePhone}.`
          : `Queued "${docItem.title}" for WhatsApp ${sharePhone}.`
      );
    } catch {
      setShareStatus('Could not dispatch WhatsApp message right now.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Single Row, 3 Zones */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base sm:text-lg font-bold tracking-tight text-blue-950 whitespace-nowrap shrink-0"
          >
            Tirupati College of Engineering
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#voice-executive" className="hover:text-blue-900 transition-colors whitespace-nowrap shrink-0">
              AI Voice Executive
            </a>
            <a href="#courses" className="hover:text-blue-900 transition-colors whitespace-nowrap shrink-0">
              Courses & Fees
            </a>
            <a href="#facilities" className="hover:text-blue-900 transition-colors whitespace-nowrap shrink-0">
              Campus & Media
            </a>
            <a href="#apply" className="hover:text-blue-900 transition-colors whitespace-nowrap shrink-0">
              Counselling
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenCrm}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Admission CRM
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-16">
        {/* Hero Split Section */}
        <section className="grid lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-xs font-medium text-amber-700 mb-3">
                {college.approvals || 'AICTE Approved'} · {college.city}, {college.state || 'Uttar Pradesh'} · Session{' '}
                {publicSettings.activeSession || '2026-27'}
              </p>
              <h1
                className="font-bold tracking-tight text-slate-950 leading-[1.12] mb-5 text-balance"
                style={{ fontSize: 'clamp(2.15rem, 3.6vw, 3.25rem)' }}
              >
                Admissions & Student Support for {college.shortName || 'TCE Lucknow'}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl mb-8">
                Speak directly with our AI Admission Executive in Hindi, Hinglish, or English to verify B.Tech and
                Polytechnic eligibility, check official fees, receive brochures on WhatsApp, or book an on-campus
                counselling visit.
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="#voice-executive"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-xl transition-colors whitespace-nowrap"
                >
                  Start Voice Assistant
                  <ArrowRight className="w-4 h-4" />
                </a>
                <a
                  href="#apply"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:border-blue-900 rounded-xl transition-colors whitespace-nowrap"
                >
                  Book Campus Visit
                </a>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-6 border-t border-slate-200">
                <div>
                  <div className="text-xl font-bold text-slate-950 tabular-nums">{courses.length}</div>
                  <div className="text-xs text-slate-500">Engineering & Diploma Programs</div>
                </div>
                <div>
                  <div className="text-xl font-bold text-slate-950">AKTU / BTEUP</div>
                  <div className="text-xs text-slate-500">University & Board Affiliation</div>
                </div>
                <div>
                  <div className="text-xl font-bold text-slate-950">Mon–Sat</div>
                  <div className="text-xs text-slate-500">9:00 AM – 5:00 PM IST Visits</div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-900">
              <img
                src={CAMPUS_IMAGES.hero}
                alt="Tirupati College of Engineering, Lucknow Main Campus"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex flex-col justify-end p-6">
                <div className="text-xs font-medium text-amber-300 mb-1">
                  Lucknow Academic Campus · Official Admissions Portal
                </div>
                <div className="text-lg font-bold text-white">{college.name}</div>
                <div className="text-xs text-slate-200 mt-1 flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {college.address}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" />
                    {college.admissionPhone}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Live AI Voice & Chat Executive */}
        <VoiceExecutive
          college={college}
          courses={courses}
          fees={fees}
          knowledgeBase={knowledgeBase}
          slots={slots}
          brochures={brochures}
          publicSettings={publicSettings}
          sourceHint={sourceHint}
          courseHint={courseHint}
          onSlotBooked={onSlotsMutated}
        />

        {/* Verified Courses & Fee Structure Explorer */}
        <section id="courses" className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                Courses, Eligibility & Verified Fee Schedule
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Session {publicSettings.activeSession || '2026-27'} · Figures strictly synced with college fee records
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
              {(['All', 'B.Tech', 'Diploma / Polytechnic'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setLevelFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    levelFilter === tab ? 'bg-white text-blue-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'All' ? 'All Programmes' : tab}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-5">Programme & Code</th>
                    <th className="py-3.5 px-4">Duration & Seats</th>
                    <th className="py-3.5 px-4">Eligibility Norms</th>
                    <th className="py-3.5 px-4 text-right">Annual Tuition</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredCourses.map((course) => {
                    const fee = feeByCourseId.get(course.id);
                    return (
                      <tr key={course.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-4 px-5 align-top">
                          <div className="font-semibold text-slate-950">{course.name}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {course.code} · {course.level} · {course.affiliation || 'AICTE Approved'}
                          </div>
                          {course.specializations && (
                            <div className="text-xs text-slate-600 mt-1">{course.specializations}</div>
                          )}
                        </td>
                        <td className="py-4 px-4 align-top whitespace-nowrap">
                          <div className="text-slate-900 font-medium">{course.duration}</div>
                          <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                            Intake: {course.intakeSeats ?? 60} seats
                          </div>
                        </td>
                        <td className="py-4 px-4 align-top text-xs text-slate-600 max-w-xs leading-relaxed">
                          {course.eligibility}
                        </td>
                        <td className="py-4 px-4 align-top text-right whitespace-nowrap">
                          {fee ? (
                            <>
                              <div className="font-bold text-blue-950 tabular-nums">
                                ₹{fee.annualTuitionFee.toLocaleString('en-IN')}/yr
                              </div>
                              <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                                Reg: ₹{(fee.registrationFee ?? 0).toLocaleString('en-IN')}
                              </div>
                            </>
                          ) : (
                            <span className="text-xs text-slate-500">Verify with desk</span>
                          )}
                        </td>
                        <td className="py-4 px-5 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEnqCourse(course.name);
                              setApptCourse(course.name);
                              setBookingTab('enquiry');
                              document.getElementById('apply')?.scrollIntoView({ behavior: 'smooth' });
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                          >
                            Enquire
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-2">
                <GraduationCap className="w-4 h-4 text-blue-900" />
                Scholarships & Fee Guidelines
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{college.scholarshipsOverview}</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-2">
                <Building2 className="w-4 h-4 text-amber-700" />
                Hostel & Lucknow Transport
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                {college.hostelDetails} {college.transportDetails}
              </p>
            </div>
          </div>
        </section>

        {/* Campus Facilities, Photos & Brochure Library */}
        <section id="facilities" className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                Campus Facilities, Brochures & Prospectus
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Explore engineering workshops, central library, hostel blocks, or send brochures to your WhatsApp
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="tel"
                value={sharePhone}
                onChange={(e) => setSharePhone(e.target.value)}
                placeholder="WhatsApp No. (+91...)"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 w-44"
              />
              {shareStatus && <span className="text-xs text-blue-900">{shareStatus}</span>}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {campusPhotos.slice(0, 4).map((photo) => (
              <div
                key={photo.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                  <img
                    src={photo.fileUrl}
                    alt={photo.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{photo.title}</h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{photo.description}</p>
                  </div>
                  <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>{photo.courseName || 'Campus'}</span>
                    <button
                      type="button"
                      onClick={() => handleShareBrochureWhatsApp(photo)}
                      className="text-blue-900 font-medium hover:underline inline-flex items-center gap-1"
                    >
                      <MessageSquareShare className="w-3.5 h-3.5" />
                      WhatsApp
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Brochures & Admission PDFs */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {downloadableDocs.map((docItem) => (
              <div
                key={docItem.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="text-xs font-medium text-amber-700">
                    {docItem.category} · {docItem.courseName || 'All Courses'}
                  </div>
                  <h3 className="text-sm font-bold text-slate-950 mt-0.5">{docItem.title}</h3>
                  {docItem.description && (
                    <p className="text-xs text-slate-600 mt-1">{docItem.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleShareBrochureWhatsApp(docItem)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <MessageSquareShare className="w-3.5 h-3.5" />
                    Send to WhatsApp
                  </button>
                  <a
                    href={docItem.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Open
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Admission Enquiry & Appointment Booking Section */}
        <section id="apply" className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-950">
              Apply for Admission or Schedule a Campus Visit
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Submit your enquiry or reserve a verified counselling or campus tour slot. Double bookings are prevented
              in real time against live counsellor availability.
            </p>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-sm">
              <div className="flex items-start gap-3">
                <Bus className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900">Lucknow Campus & Bus Connectivity</div>
                  <div className="text-xs text-slate-600 mt-0.5">{college.transportDetails}</div>
                </div>
              </div>
              <div className="flex items-start gap-3 pt-3 border-t border-slate-100">
                <Calendar className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900">Counselling Hours</div>
                  <div className="text-xs text-slate-600 mt-0.5">{publicSettings.counsellingHours || college.campusTimings}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => setBookingTab('enquiry')}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  bookingTab === 'enquiry' ? 'bg-white text-blue-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                Admission Enquiry Form
              </button>
              <button
                type="button"
                onClick={() => setBookingTab('appointment')}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                  bookingTab === 'appointment' ? 'bg-white text-blue-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                Counselling / Campus Visit Slot
              </button>
            </div>

            {bookingTab === 'enquiry' ? (
              <form onSubmit={handleEnquirySubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Student Full Name *</label>
                    <input
                      required
                      value={enqName}
                      onChange={(e) => setEnqName(e.target.value)}
                      placeholder="e.g. Aarav Tiwari"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile / WhatsApp Number *</label>
                    <input
                      required
                      value={enqPhone}
                      onChange={(e) => setEnqPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Interested Course *</label>
                    <select
                      value={enqCourse}
                      onChange={(e) => setEnqCourse(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">City / District</label>
                    <input
                      value={enqCity}
                      onChange={(e) => setEnqCity(e.target.value)}
                      placeholder="e.g. Lucknow, Barabanki"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Qualification</label>
                    <input
                      value={enqQual}
                      onChange={(e) => setEnqQual(e.target.value)}
                      placeholder="12th PCM / 10th"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Passing Year</label>
                    <input
                      value={enqYear}
                      onChange={(e) => setEnqYear(e.target.value)}
                      placeholder="2026"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Parent/Guardian Name</label>
                    <input
                      value={enqGuardian}
                      onChange={(e) => setEnqGuardian(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                </div>

                {enqFeedback && (
                  <div
                    className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                      enqFeedback.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                        : 'bg-red-50 text-red-900 border border-red-200'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {enqFeedback.msg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={enqSubmitting}
                  className="w-full py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-xl transition-colors"
                >
                  {enqSubmitting ? 'Submitting Enquiry...' : 'Submit Admission Enquiry'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAppointmentSubmit} className="space-y-4">
                <div className="flex items-center gap-2">
                  {(['Counselling', 'Campus Visit'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setApptType(t);
                        setSelectedSlotId('');
                      }}
                      className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                        apptType === t
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    Available Time Slots ({openSlots.length} open)
                  </label>
                  <div className="grid sm:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
                    {openSlots.map((slot) => {
                      const remaining = slot.maxCapacity - slot.bookedCount;
                      const isSel = (selectedSlotId || openSlots[0]?.id) === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setSelectedSlotId(slot.id)}
                          className={`text-left p-3 rounded-lg border transition-colors ${
                            isSel
                              ? 'border-blue-900 bg-blue-50'
                              : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900 tabular-nums">
                            {slot.date} · {slot.timeSlot}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {slot.counsellorName || 'Admission Desk'} · {remaining} seats left
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Student Name *</label>
                    <input
                      required
                      value={apptName}
                      onChange={(e) => setApptName(e.target.value)}
                      placeholder="Student full name"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number *</label>
                    <input
                      required
                      value={apptPhone}
                      onChange={(e) => setApptPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Course Interest</label>
                  <select
                    value={apptCourse}
                    onChange={(e) => setApptCourse(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {apptFeedback && (
                  <div
                    className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                      apptFeedback.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                        : 'bg-red-50 text-red-900 border border-red-200'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {apptFeedback.msg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={apptSubmitting || openSlots.length === 0}
                  className="w-full py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-50 rounded-xl transition-colors"
                >
                  {apptSubmitting ? 'Confirming Slot...' : `Confirm ${apptType} Appointment`}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="bg-white border-t border-slate-200 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-semibold text-slate-800">{college.name}</span> · {college.address}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href={college.website} target="_blank" rel="noreferrer" className="hover:text-blue-900 inline-flex items-center gap-1">
              Official Website <ExternalLink className="w-3 h-3" />
            </a>
            {college.shikshaUrl && (
              <a href={college.shikshaUrl} target="_blank" rel="noreferrer" className="hover:text-blue-900 inline-flex items-center gap-1">
                Shiksha Profile <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <span>Admission Helpline: {college.admissionPhone}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
