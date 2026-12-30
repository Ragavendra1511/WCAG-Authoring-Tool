import { useEffect, useState } from 'react';
import { api } from './api';
import { CourseWorkspace } from './components/CourseWorkspace';
import { HomePage } from './components/HomePage';
import type { CourseDetail, CourseSummary } from './types';

export function App() {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeCourse, setActiveCourse] = useState<CourseDetail | null>(null);
  const [startEditing, setStartEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    void loadCourses();
  }, []);

  // Support deep link hash (#course/<id>) so browser refresh stays in the same course
  useEffect(() => {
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
  }, []);

  const handleOpenCourse = async (courseId: string, edit = false) => {
    setError(null);
    try {
      const detail = await api.getCourse(courseId);
      setStartEditing(edit);
      setActiveCourse(detail);
      window.location.hash = `course/${encodeURIComponent(courseId)}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open course');
    }
  };

  const handleBackHome = () => {
    window.location.hash = '';
    setActiveCourse(null);
    setStartEditing(false);
    void loadCourses();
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

  if (activeCourse) {
    return (
      <CourseWorkspace
        course={activeCourse}
        initialEditing={startEditing}
        onBackHome={handleBackHome}
        onCourseUpdated={(updated) => setActiveCourse(updated)}
      />
    );
  }

  return (
    <>
      {error ? (
        <div className="global-error-banner" role="alert">
          {error}
        </div>
      ) : null}
      <HomePage
        courses={courses}
        loading={loadingList}
        onOpenCourse={(id, edit) => void handleOpenCourse(id, edit)}
        onCreateCourse={handleCreateCourse}
        onUpdateCourse={handleUpdateCourse}
        onDeleteCourse={handleDeleteCourse}
      />
    </>
  );
}

export default App;
