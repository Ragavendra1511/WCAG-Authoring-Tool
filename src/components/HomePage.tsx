import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Download,
  Edit3,
  FileCode2,
  FileJson,
  KeyRound,
  Layers,
  LogOut,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { api } from '../api';
import { promptPwaInstall, usePwaState } from '../pwa';
import type { CourseSummary, User } from '../types';
import {
  downloadFullArchiveZip,
  downloadJsonBackup,
  downloadMarkdownForCourse
} from '../utils/courseBackup';
import { ActionDialog } from './ActionDialog';
import { BackupModal } from './BackupModal';
import { CourseAccessModal } from './CourseAccessModal';
import { CourseModal } from './CourseModal';

interface HomePageProps {
  user: User;
  courses: CourseSummary[];
  loading: boolean;
  onOpenCourse: (courseId: string, startEditing?: boolean) => void;
  onOpenUsers: () => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
  onRefreshCourses: () => Promise<void>;
  onCreateCourse: (values: {
    title: string;
    subtitle: string;
    category: string;
    description: string;
    coverImage: string;
  }) => Promise<void>;
  onUpdateCourse: (
    courseId: string,
    values: {
      title: string;
      subtitle: string;
      category: string;
      description: string;
      coverImage: string;
    }
  ) => Promise<void>;
  onDeleteCourse: (courseId: string) => Promise<void>;
}

export function HomePage({
  user,
  courses,
  loading,
  onOpenCourse,
  onOpenUsers,
  onOpenChangePassword,
  onLogout,
  onRefreshCourses,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse
}: HomePageProps) {
  const isAdmin = user.role === 'admin';
  const pwa = usePwaState();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [menuOpen, setMenuOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [exportMenuCourseId, setExportMenuCourseId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [accessCourse, setAccessCourse] = useState<CourseSummary | null>(null);
  const [deleteCourseTarget, setDeleteCourseTarget] = useState<CourseSummary | null>(null);
  const [modalState, setModalState] = useState<
    | { open: false }
    | { open: true; mode: 'create' }
    | { open: true; mode: 'edit'; course: CourseSummary }
  >({ open: false });

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen && !exportMenuCourseId) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
      if (!target.closest('.course-export-wrap')) {
        setExportMenuCourseId(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setExportMenuCourseId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen, exportMenuCourseId]);

  const handleCourseExport = async (
    courseId: string,
    format: 'json' | 'zip' | 'md'
  ) => {
    setExportMenuCourseId(null);
    setExportError(null);
    setExportStatus(
      format === 'zip' ? 'Preparing full ZIP archive (downloading media)...' : 'Exporting course...'
    );
    try {
      const payload = await api.exportCourse(courseId);
      if (format === 'json') {
        downloadJsonBackup(payload);
        setExportStatus(null);
      } else if (format === 'md') {
        if (payload.courses[0]) {
          downloadMarkdownForCourse(payload.courses[0]);
        }
        setExportStatus(null);
      } else {
        await downloadFullArchiveZip(payload, {
          onProgress: (_done, _total, label) => setExportStatus(label)
        });
        setExportStatus(null);
      }
    } catch (err) {
      setExportStatus(null);
      setExportError(err instanceof Error ? err.message : 'Unable to export course');
    }
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    courses.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    return ['All', ...Array.from(set)];
  }, [courses]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((course) => {
      const catOk = selectedCategory === 'All' || course.category === selectedCategory;
      const textOk =
        !q ||
        course.title.toLowerCase().includes(q) ||
        course.subtitle.toLowerCase().includes(q) ||
        course.description.toLowerCase().includes(q) ||
        course.category.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [courses, query, selectedCategory]);

  return (
    <div className="home-shell">
      <header className="home-header">
        <div className="home-header-inner">
          <div className="brand-block">
            <div className="brand-mark" aria-hidden="true">
              <BookOpen size={20} />
            </div>
            <div>
              <h1 className="home-title">Course Studio</h1>
              <p className="home-subtitle">
                Your personal library of structured courses, study guides, and multimedia lessons.
              </p>
            </div>
          </div>

          <div className="home-header-actions">
            {isAdmin ? (
              <button
                type="button"
                id="btn-new-course"
                className="btn btn-primary btn-sm"
                onClick={() => setModalState({ open: true, mode: 'create' })}
              >
                <Plus size={16} />
                <span>New Course</span>
              </button>
            ) : null}

            <div className="user-menu-wrap" ref={menuRef}>
              <button
                type="button"
                id="btn-user-menu"
                className="user-menu-trigger"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <span className="user-pill-name">{user.name}</span>
                <span className={`role-tag ${isAdmin ? 'admin' : 'learner'}`}>
                  {isAdmin ? 'Admin' : 'Learner'}
                </span>
                <ChevronDown size={14} className={`user-menu-caret ${menuOpen ? 'open' : ''}`} />
              </button>

              {menuOpen ? (
                <div className="user-dropdown" role="menu" aria-label="Account options">
                  <div className="user-dropdown-header">
                    <span className="user-dropdown-name">{user.name}</span>
                    <span className="user-dropdown-email">{user.email}</span>
                  </div>

                  {isAdmin ? (
                    <>
                      <button
                        type="button"
                        id="btn-manage-users"
                        className="user-dropdown-item"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenUsers();
                        }}
                      >
                        <Users size={15} />
                        <span>Manage Users</span>
                      </button>
                      <button
                        type="button"
                        id="btn-backup-restore"
                        className="user-dropdown-item"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setBackupModalOpen(true);
                        }}
                      >
                        <Archive size={15} />
                        <span>Backup &amp; Restore</span>
                      </button>
                    </>
                  ) : null}

                  <button
                    type="button"
                    id="btn-change-password"
                    className="user-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenChangePassword();
                    }}
                  >
                    <KeyRound size={15} />
                    <span>Change Password</span>
                  </button>

                  {!pwa.isInstalled ? (
                    <button
                      type="button"
                      id="btn-install-pwa"
                      className="user-dropdown-item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        void promptPwaInstall().then((outcome) => {
                          if (outcome === 'manual') {
                            setInstallHelpOpen(true);
                          }
                        });
                      }}
                    >
                      <Smartphone size={15} />
                      <span>Install App</span>
                    </button>
                  ) : null}

                  <div className="user-dropdown-divider" />

                  <button
                    type="button"
                    id="btn-logout"
                    className="user-dropdown-item danger"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut size={15} />
                    <span>Sign Out</span>
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <main className="home-main">
        {exportError ? (
          <div className="editor-error" role="alert">
            {exportError}
          </div>
        ) : null}
        {exportStatus ? (
          <div className="backup-progress-banner" role="status">
            <span>{exportStatus}</span>
          </div>
        ) : null}
        <section className="catalog-controls" aria-label="Filter courses">
          <div className="search-box">
            <Search size={16} className="search-icon" />
            <input
              id="course-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search courses by title, topic, or keyword..."
              aria-label="Search courses"
            />
          </div>

          <div className="category-pills" role="group" aria-label="Course categories">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`category-pill ${selectedCategory === cat ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </section>

        {loading ? (
          <div className="catalog-empty">Loading your courses...</div>
        ) : filtered.length === 0 ? (
          <div className="catalog-empty">
            <p>
              {courses.length === 0
                ? isAdmin
                  ? 'You have no courses yet. Create your first course to get started.'
                  : 'No courses have been assigned to your account yet. Contact your administrator for access.'
                : 'No courses matched your current filter.'}
            </p>
            {courses.length === 0 && isAdmin ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setModalState({ open: true, mode: 'create' })}
              >
                <Plus size={16} />
                <span>Create First Course</span>
              </button>
            ) : null}
          </div>
        ) : (
          <section className="course-grid" aria-label="Courses">
            {filtered.map((course) => (
              <article key={course.id} className="course-card">
                <div
                  className="course-card-cover"
                  onClick={() => onOpenCourse(course.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenCourse(course.id);
                    }
                  }}
                >
                  {course.coverImage ? (
                    <img src={course.coverImage} alt={course.title} loading="lazy" />
                  ) : (
                    <div className="course-cover-fallback">
                      <BookOpen size={28} />
                    </div>
                  )}
                  <span className="course-category-tag">{course.category || 'General'}</span>
                </div>

                <div className="course-card-body">
                  <div className="course-card-meta">
                    <span>
                      <Layers size={13} /> {course.stats.moduleCount}{' '}
                      {course.stats.moduleCount === 1 ? 'module' : 'modules'} ·{' '}
                      {course.stats.totalItems}{' '}
                      {course.stats.totalItems === 1 ? 'page' : 'pages'}
                    </span>
                    {isAdmin && typeof course.assignedLearnerCount === 'number' ? (
                      <span className="course-access-meta">
                        <Users size={12} /> {course.assignedLearnerCount}{' '}
                        {course.assignedLearnerCount === 1 ? 'learner' : 'learners'}
                      </span>
                    ) : null}
                  </div>

                  <h2 className="course-card-title" onClick={() => onOpenCourse(course.id)}>
                    {course.title}
                  </h2>

                  {course.subtitle ? (
                    <p className="course-card-subtitle">{course.subtitle}</p>
                  ) : null}

                  {course.description ? (
                    <p className="course-card-desc">{course.description}</p>
                  ) : null}

                  <div className="course-card-progress">
                    <div className="progress-label-row">
                      <span>
                        <strong>{course.stats.completionPercent}%</strong> Complete
                      </span>
                      <span className="muted">
                        {course.stats.completedItems}/{course.stats.totalItems}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${course.stats.completionPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="course-card-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm course-open-btn"
                      onClick={() => onOpenCourse(course.id)}
                    >
                      <span>{course.stats.completedItems > 0 ? 'Continue' : 'Open Course'}</span>
                      <ArrowRight size={14} />
                    </button>

                    {isAdmin ? (
                      <div className="course-card-secondary-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          title="Manage learner access"
                          aria-label={`Manage learner access for ${course.title}`}
                          onClick={() => setAccessCourse(course)}
                        >
                          <Users size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit course content"
                          aria-label={`Edit ${course.title} content`}
                          onClick={() => onOpenCourse(course.id, true)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Edit course metadata"
                          aria-label={`Edit ${course.title} metadata`}
                          onClick={() => setModalState({ open: true, mode: 'edit', course })}
                        >
                          <Layers size={15} />
                        </button>
                        <div className="course-export-wrap">
                          <button
                            type="button"
                            className="icon-btn"
                            title="Export or back up course"
                            aria-label={`Export or back up ${course.title}`}
                            aria-haspopup="menu"
                            aria-expanded={exportMenuCourseId === course.id}
                            onClick={() =>
                              setExportMenuCourseId((prev) =>
                                prev === course.id ? null : course.id
                              )
                            }
                          >
                            <Download size={15} />
                          </button>
                          {exportMenuCourseId === course.id ? (
                            <div
                              className="export-dropdown upward"
                              role="menu"
                              aria-label={`Export ${course.title}`}
                            >
                              <button
                                type="button"
                                className="user-dropdown-item"
                                role="menuitem"
                                onClick={() => void handleCourseExport(course.id, 'json')}
                              >
                                <FileJson size={15} />
                                <span>Backup (.json)</span>
                              </button>
                              <button
                                type="button"
                                className="user-dropdown-item"
                                role="menuitem"
                                onClick={() => void handleCourseExport(course.id, 'zip')}
                              >
                                <Archive size={15} />
                                <span>Full Archive (.zip + media)</span>
                              </button>
                              <button
                                type="button"
                                className="user-dropdown-item"
                                role="menuitem"
                                onClick={() => void handleCourseExport(course.id, 'md')}
                              >
                                <FileCode2 size={15} />
                                <span>Markdown (.md)</span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Delete course"
                          aria-label={`Delete ${course.title}`}
                          onClick={() => setDeleteCourseTarget(course)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>

      <CourseModal
        open={modalState.open}
        mode={modalState.open ? modalState.mode : 'create'}
        initialValues={
          modalState.open && modalState.mode === 'edit'
            ? {
                title: modalState.course.title,
                subtitle: modalState.course.subtitle,
                category: modalState.course.category,
                description: modalState.course.description,
                coverImage: modalState.course.coverImage
              }
            : undefined
        }
        onClose={() => setModalState({ open: false })}
        onSubmit={async (values) => {
          if (modalState.open && modalState.mode === 'edit') {
            await onUpdateCourse(modalState.course.id, values);
          } else {
            await onCreateCourse(values);
          }
        }}
      />

      <CourseAccessModal
        course={accessCourse}
        onClose={() => setAccessCourse(null)}
        onSaved={onRefreshCourses}
      />

      <BackupModal
        open={backupModalOpen}
        courseCount={courses.length}
        onClose={() => setBackupModalOpen(false)}
        onImported={onRefreshCourses}
      />

      <ActionDialog
        open={Boolean(deleteCourseTarget)}
        mode="confirm"
        danger
        title="Delete Course"
        description={
          deleteCourseTarget
            ? `Delete "${deleteCourseTarget.title}" and all of its modules and lessons? This action cannot be undone.`
            : undefined
        }
        confirmLabel="Delete Course"
        onClose={() => setDeleteCourseTarget(null)}
        onConfirm={async () => {
          if (deleteCourseTarget) {
            await onDeleteCourse(deleteCourseTarget.id);
          }
        }}
      />

      {installHelpOpen ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-help-title"
        >
          <div className="modal-card">
            <div className="modal-header">
              <div className="modal-title-with-icon">
                <Smartphone size={18} />
                <h2 id="install-help-title">Install Course Studio</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close modal"
                onClick={() => setInstallHelpOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-form">
              {pwa.isIos ? (
                <p className="muted-text">
                  In Safari on iPhone or iPad, tap the <strong>Share</strong> button at the bottom
                  of your screen, then choose <strong>Add to Home Screen</strong>.
                </p>
              ) : (
                <p className="muted-text">
                  In Chrome or Edge, click the <strong>Install</strong> icon in the address bar (or
                  open your browser menu and select <strong>Install Course Studio</strong>).
                </p>
              )}
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setInstallHelpOpen(false)}
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
