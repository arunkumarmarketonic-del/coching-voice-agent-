import React, { useState } from 'react';
import { BookOpen, FileText, Plus, Trash2 } from 'lucide-react';
import {
  deleteCollectionDoc,
  makeId,
  saveBrochureItem,
  saveCourseAndFee,
  saveKnowledgeArticle,
} from '../../services/firestoreService';
import type {
  BrochureItem,
  CourseFeeItem,
  CourseItem,
  KnowledgeBaseArticle,
} from '../../types';

interface CrmCatalogKnowledgeProps {
  mode: 'courses' | 'knowledge';
  courses: CourseItem[];
  fees: CourseFeeItem[];
  knowledgeBase: KnowledgeBaseArticle[];
  brochures: BrochureItem[];
  actorEmail: string;
  onRefresh: () => void;
}

export const CrmCatalogKnowledge: React.FC<CrmCatalogKnowledgeProps> = ({
  mode,
  courses,
  fees,
  knowledgeBase,
  brochures,
  actorEmail,
  onRefresh,
}) => {
  // Course & Fee Form
  const [cName, setCName] = useState('');
  const [cCode, setCCode] = useState('');
  const [cLevel, setCLevel] = useState<CourseItem['level']>('B.Tech');
  const [cDuration, setCDuration] = useState('4 Years');
  const [cElig, setCElig] = useState('10+2 (PCM) with min 45% aggregate');
  const [cSpec, setCSpec] = useState('');
  const [cTuition, setCTuition] = useState('60500');
  const [cHostel, setCHostel] = useState('55000');

  // Knowledge Base Form
  const [kbTitle, setKbTitle] = useState('');
  const [kbCat, setKbCat] = useState<KnowledgeBaseArticle['category']>('Admission Guidelines');
  const [kbContent, setKbContent] = useState('');
  const [kbPublished, setKbPublished] = useState(true);

  // Brochure Form
  const [bTitle, setBTitle] = useState('');
  const [bCat, setBCat] = useState<BrochureItem['category']>('Brochure PDF');
  const [bUrl, setBUrl] = useState('');
  const [bDesc, setBDesc] = useState('');

  const [msg, setMsg] = useState('');

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = makeId('course');
    await saveCourseAndFee(
      {
        id,
        code: cCode.trim().toUpperCase(),
        name: cName.trim(),
        level: cLevel,
        duration: cDuration.trim(),
        specializations: cSpec.trim() || undefined,
        eligibility: cElig.trim(),
        intakeSeats: 60,
        affiliation: cLevel.includes('Diploma') ? 'BTEUP Lucknow · AICTE' : 'AKTU Lucknow · AICTE',
        active: true,
        verified: true,
      },
      {
        id: `fee_${id}`,
        courseId: id,
        courseName: cName.trim(),
        session: '2026-27',
        annualTuitionFee: Number(cTuition) || 0,
        registrationFee: 2500,
        hostelAnnualFee: Number(cHostel) || 0,
        transportAnnualFee: 18000,
        verified: true,
      },
      actorEmail
    );
    setCName('');
    setCCode('');
    setCSpec('');
    setMsg('Course and verified fee structure saved to Firestore.');
    onRefresh();
  };

  const handleSaveKb = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveKnowledgeArticle(
      {
        id: makeId('kb'),
        title: kbTitle.trim(),
        category: kbCat,
        content: kbContent.trim(),
        published: kbPublished,
        verifiedBy: actorEmail,
      },
      actorEmail
    );
    setKbTitle('');
    setKbContent('');
    setMsg('Knowledge base article saved.');
    onRefresh();
  };

  const handleToggleKbPublish = async (article: KnowledgeBaseArticle) => {
    await saveKnowledgeArticle({ ...article, published: !article.published }, actorEmail);
    onRefresh();
  };

  const handleSaveBrochure = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveBrochureItem(
      {
        id: makeId('broch'),
        title: bTitle.trim(),
        category: bCat,
        fileUrl: bUrl.trim(),
        description: bDesc.trim() || undefined,
        published: true,
      },
      actorEmail
    );
    setBTitle('');
    setBUrl('');
    setBDesc('');
    setMsg('Media / brochure asset added to library.');
    onRefresh();
  };

  if (mode === 'courses') {
    return (
      <div className="space-y-6">
        {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">{msg}</div>}

        <form onSubmit={handleSaveCourse} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Add Verified Course & Fee Structure</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              required
              value={cCode}
              onChange={(e) => setCCode(e.target.value)}
              placeholder="Course Code (e.g. BTECH-AI)"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Course Name *"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg sm:col-span-2"
            />
            <select
              value={cLevel}
              onChange={(e) => setCLevel(e.target.value as CourseItem['level'])}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            >
              <option value="B.Tech">B.Tech</option>
              <option value="B.Tech Lateral">B.Tech Lateral</option>
              <option value="Diploma / Polytechnic">Diploma / Polytechnic</option>
              <option value="PG / Other">PG / Other</option>
            </select>
            <input
              required
              value={cDuration}
              onChange={(e) => setCDuration(e.target.value)}
              placeholder="Duration (e.g. 4 Years)"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              required
              type="number"
              value={cTuition}
              onChange={(e) => setCTuition(e.target.value)}
              placeholder="Annual Tuition INR"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
            <input
              required
              value={cElig}
              onChange={(e) => setCElig(e.target.value)}
              placeholder="Eligibility criteria *"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg sm:col-span-2"
            />
            <input
              type="number"
              value={cHostel}
              onChange={(e) => setCHostel(e.target.value)}
              placeholder="Annual Hostel INR"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
            />
          </div>
          <input
            value={cSpec}
            onChange={(e) => setCSpec(e.target.value)}
            placeholder="Specializations (optional)"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Save Verified Course & Fee
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-3 px-4">Course</th>
                <th className="py-3 px-4">Duration & Level</th>
                <th className="py-3 px-4 text-right">Annual Tuition</th>
                <th className="py-3 px-4 text-right">Hostel Fee</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {courses.map((c) => {
                const fee = fees.find((f) => f.courseId === c.id);
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{c.name}</div>
                      <div className="text-slate-500 mt-0.5">{c.eligibility}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                      {c.level} · {c.duration}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-950">
                      ₹{(fee?.annualTuitionFee ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      ₹{(fee?.hostelAnnualFee ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCollectionDoc('courses', c.id, actorEmail);
                          onRefresh();
                        }}
                        className="text-red-600 hover:text-red-800 p-1"
                        title="Delete course"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">{msg}</div>}

      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveKb} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BookOpen className="w-4 h-4 text-blue-900" />
            Add Verified AI Knowledge Base Article
          </div>
          <input
            required
            value={kbTitle}
            onChange={(e) => setKbTitle(e.target.value)}
            placeholder="Article title (e.g. B.Tech Admission Dates 2026)"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <select
            value={kbCat}
            onChange={(e) => setKbCat(e.target.value as KnowledgeBaseArticle['category'])}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          >
            {[
              'College Profile',
              'Courses & Eligibility',
              'Fee Structure',
              'Scholarships',
              'Placements',
              'Hostel & Transport',
              'Facilities',
              'Admission Guidelines',
              'Important Dates',
              'FAQs',
            ].map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <textarea
            required
            rows={4}
            value={kbContent}
            onChange={(e) => setKbContent(e.target.value)}
            placeholder="Verified policy, dates, scholarship criteria, or FAQ answer..."
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={kbPublished}
              onChange={(e) => setKbPublished(e.target.checked)}
            />
            Publish to AI Executive immediately (Admin Verified)
          </label>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            Save Knowledge Article
          </button>
        </form>

        <form onSubmit={handleSaveBrochure} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText className="w-4 h-4 text-amber-700" />
            Upload / Link Brochure PDF or Campus Media
          </div>
          <input
            required
            value={bTitle}
            onChange={(e) => setBTitle(e.target.value)}
            placeholder="Document or photo title *"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <select
            value={bCat}
            onChange={(e) => setBCat(e.target.value as BrochureItem['category'])}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          >
            <option value="Brochure PDF">Brochure PDF</option>
            <option value="Fee Structure">Fee Structure</option>
            <option value="Admission Form">Admission Form</option>
            <option value="Campus Photo">Campus Photo</option>
            <option value="Campus Video">Campus Video</option>
          </select>
          <input
            required
            value={bUrl}
            onChange={(e) => setBUrl(e.target.value)}
            placeholder="Document / Image URL (https://...)"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <textarea
            rows={2}
            value={bDesc}
            onChange={(e) => setBDesc(e.target.value)}
            placeholder="Short description for students"
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg"
          >
            Save to Media Library
          </button>
        </form>
      </div>

      {/* Knowledge Base List */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {knowledgeBase.map((kb) => (
          <div key={kb.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-amber-700">
                {kb.category} · {kb.published ? 'Published to AI' : 'Draft (Hidden from AI)'}
              </div>
              <h4 className="text-sm font-bold text-slate-900">{kb.title}</h4>
              <p className="text-xs text-slate-600 leading-relaxed">{kb.content}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleToggleKbPublish(kb)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-md hover:bg-slate-50"
              >
                {kb.published ? 'Unpublish' : 'Verify & Publish'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteCollectionDoc('knowledge_base', kb.id, actorEmail);
                  onRefresh();
                }}
                className="text-red-600 hover:text-red-800 p-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Brochures List */}
      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {brochures.map((b) => (
          <div key={b.id} className="p-4 flex items-center justify-between gap-4 text-xs">
            <div>
              <div className="font-bold text-slate-900">{b.title}</div>
              <div className="text-slate-500 mt-0.5">
                {b.category} · {b.fileUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await deleteCollectionDoc('brochures', b.id, actorEmail);
                onRefresh();
              }}
              className="text-red-600 hover:text-red-800 p-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
