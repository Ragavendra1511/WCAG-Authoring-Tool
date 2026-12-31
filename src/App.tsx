import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { api } from './api';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { CourseWorkspace } from './components/CourseWorkspace';
import { HomePage } from './components/HomePage';
import { LoginPage } from './components/LoginPage';
import { UsersModal } from './components/UsersModal';
import { usePwaState } from './pwa';
import type { CourseDetail, CourseSummary, User } from './types';

export function App() {
  const pwa = usePwaState();
  const [user, setUser] = useState<User | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [activeCourse, setActiveCourse] = useState<CourseDetail | null>(null);
  const [startEditing, setStartEditing] = useState(false);
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.setupStatus().catch(() => ({ needsSetup: false })),
      api.me().catch(() => null)
    ])
      .then(([status, meRes]) => {
        setNeedsSetup(status.needsSetup);
        setUser(meRes ? meRes.user : null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const loadCourses = async () => {
    setLoadingList(true);
    try {
      const list = await api.listCourses();
      setCourses(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load courses');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (user) {
      void loadCourses();
    } else {
      setCourses([]);
      setActiveCourse(null);
    }
  }, [user?.id]);

  // Support deep link hash (#course/<id>) so browser refresh stays in the same course
  useEffect(() => {
    if (!user) return;
    const syncFromHash = () => {
      const hash = window.location.hash;
      if (hash.startsWith('#course/')) {
        const courseId = decodeURIComponent(hash.slice('#course/'.length));
        if (courseId) {
          void api
            .getCourse(courseId)
            .then((detail) => {
              setActiveCourse(detail);
            })
            .catch(() => {
              window.location.hash = '';
              setActiveCourse(null);
            });
        }
      } else {
        setActiveCourse(null);
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [user?.id]);

  const handleOpenCourse = async (courseId: string, edit = false) => {
    setError(null);
    try {
      const detail = await api.getCourse(courseId);
      setStartEditing(edit && user?.role === 'admin');
      setActiveCourse(detail);
      window.location.hash = `course/${encodeURIComponent(courseId)}`;
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open course');
    }
  };

  const handleBackHome = () => {
    window.location.hash = '';
    setActiveCourse(null);
    setStartEditing(false);
    window.scrollTo(0, 0);
    void loadCourses();
  };

  const handleLogout = async () => {
    await api.logout().catch(() => undefined);
    window.location.hash = '';
    setActiveCourse(null);
    setUsersModalOpen(false);
    setChangePasswordOpen(false);
    setUser(null);
  };

  const handleCreateCourse = async (values: {
    title: string;
    subtitle: string;
    category: string;
    description: string;
    coverImage: string;
  }) => {
    const created = await api.createCourse(values);
    await loadCourses();
    setStartEditing(true);
    setActiveCourse(created);
    window.location.hash = `course/${encodeURIComponent(created.id)}`;
  };

  const handleUpdateCourse = async (
    courseId: string,
    values: {
      title: string;
      subtitle: string;
      category: string;
      description: string;
      coverImage: string;
    }
  ) => {
    await api.updateCourse(courseId, values);
    await loadCourses();
  };

  const handleDeleteCourse = async (courseId: string) => {
    await api.deleteCourse(courseId);
    await loadCourses();
  };

  const offlineBanner = !pwa.isOnline ? (
    <div className="offline-banner" role="status">
      <WifiOff size={15} />
      <span>You are offline — reconnect to load or save course updates.</span>
    </div>
  ) : null;

  if (checkingAuth) {
    return (
      <>
        {offlineBanner}
        <div className="login-shell">
          <div className="catalog-empty">Loading Course Studio...</div>
        </div>
      </>
    );
  }

  if (!user) {
    return (
      <>
        {offlineBanner}
        <LoginPage
          needsSetup={needsSetup}
          onLoggedIn={(u) => {
            setNeedsSetup(false);
            setUser(u);
          }}
        />
      </>
    );
  }

  if (activeCourse) {
    return (
      <>
        {offlineBanner}
        <CourseWorkspace
          user={user}
          course={activeCourse}
          initialEditing={startEditing}
          onBackHome={handleBackHome}
          onCourseUpdated={(updated) => setActiveCourse(updated)}
        />
      </>
    );
  }

  return (
    <>
      {offlineBanner}
      {error ? (
        <div className="global-error-banner" role="alert">
          {error}
        </div>
      ) : null}
      <HomePage
        user={user}
        courses={courses}
        loading={loadingList}
        onOpenCourse={(id, edit) => void handleOpenCourse(id, edit)}
        onOpenUsers={() => setUsersModalOpen(true)}
        onOpenChangePassword={() => setChangePasswordOpen(true)}
        onLogout={() => void handleLogout()}
        onRefreshCourses={loadCourses}
        onCreateCourse={handleCreateCourse}
        onUpdateCourse={handleUpdateCourse}
        onDeleteCourse={handleDeleteCourse}
      />
      <ChangePasswordModal
        open={changePasswordOpen}
        userEmail={user.email}
        onClose={() => setChangePasswordOpen(false)}
      />
      {user.role === 'admin' ? (
        <UsersModal
          open={usersModalOpen}
          currentUserId={user.id}
          courses={courses}
          onClose={() => setUsersModalOpen(false)}
          onAccessUpdated={loadCourses}
        />
      ) : null}
    </>
  );
}

export default App;
