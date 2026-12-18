import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicPortal } from './components/PublicPortal';
import { AdminCrmShell } from './components/crm/AdminCrmShell';
import {
  buildInitialSlots,
  INITIAL_BROCHURES,
  INITIAL_COLLEGE_INFO,
  INITIAL_COURSES,
  INITIAL_FEES,
  INITIAL_KB,
  INITIAL_PUBLIC_SETTINGS,
} from './data/seedData';
import { auth } from './firebase';
import { fetchPublicPortalData } from './services/firestoreService';
import type {
  AppointmentSlot,
  BrochureItem,
  CollegeInformation,
  CourseFeeItem,
  CourseItem,
  KnowledgeBaseArticle,
  PublicSetting,
} from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [view, setView] = useState<'portal' | 'crm'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'crm' ? 'crm' : 'portal';
  });

  const [college, setCollege] = useState<CollegeInformation>(INITIAL_COLLEGE_INFO);
  const [courses, setCourses] = useState<CourseItem[]>(INITIAL_COURSES);
  const [fees, setFees] = useState<CourseFeeItem[]>(INITIAL_FEES);
  const [knowledgeBase, setKnowledgeBase] = useState<KnowledgeBaseArticle[]>(INITIAL_KB);
  const [brochures, setBrochures] = useState<BrochureItem[]>(INITIAL_BROCHURES);
  const [slots, setSlots] = useState<AppointmentSlot[]>(buildInitialSlots);
  const [publicSettings, setPublicSettings] = useState<PublicSetting>(INITIAL_PUBLIC_SETTINGS);

  const urlParams = new URLSearchParams(window.location.search);
  const sourceHint = urlParams.get('source') || undefined;
  const courseHint = urlParams.get('course') || undefined;

  const refreshPublicCatalog = async () => {
    const data = await fetchPublicPortalData();
    setCollege(data.college);
    setCourses(data.courses);
    setFees(data.fees);
    setKnowledgeBase(data.knowledgeBase);
    setBrochures(data.brochures);
    setSlots(data.slots);
    setPublicSettings(data.publicSettings);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    refreshPublicCatalog();
    return unsub;
  }, []);

  const handleSlotMutated = (slotId: string) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, bookedCount: s.bookedCount + 1 } : s))
    );
  };

  return (
    <ErrorBoundary>
      {view === 'crm' ? (
        <AdminCrmShell
          user={user}
          authReady={authReady}
          onBackToPortal={() => setView('portal')}
          onCatalogUpdated={refreshPublicCatalog}
        />
      ) : (
        <PublicPortal
          college={college}
          courses={courses}
          fees={fees}
          knowledgeBase={knowledgeBase}
          slots={slots}
          brochures={brochures}
          publicSettings={publicSettings}
          sourceHint={sourceHint}
          courseHint={courseHint}
          onSlotsMutated={handleSlotMutated}
          onOpenCrm={() => setView('crm')}
        />
      )}
    </ErrorBoundary>
  );
}
