import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileJson,
  Menu,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  StickyNote,
  Trash2,
  X
} from 'lucide-react';
import { api } from '../api';
import type {
  ActiveNode,
  CourseDetail,
  HighlightColor,
  LessonBlock,
  ModuleItem,
  SavedWord,
  User,
  UserAnnotation
} from '../types';
import {
  courseDetailToBackupItem,
  downloadFullArchiveZip,
  downloadJsonBackup,
  downloadMarkdownForCourse
} from '../utils/courseBackup';
import { captureSelectionInside, type SelectionSnapshot } from '../utils/highlightDom';
import { BlockRenderer } from './BlockRenderer';
import { ActionDialog } from './ActionDialog';
import { CourseModal } from './CourseModal';
import { DictionaryDrawer } from './DictionaryDrawer';
import { LessonEditor } from './LessonEditor';
import { HIGHLIGHT_COLORS, NotesDrawer } from './NotesDrawer';

interface FlatNavItem {
  key: string;
  node: ActiveNode;
  title: string;
  bannerImage: string;
  blocks: LessonBlock[];
  kindLabel: string;
  moduleId: string;
}

interface CourseWorkspaceProps {
  user: User;
  course: CourseDetail;
  initialEditing?: boolean;
  onBackHome: () => void;
  onCourseUpdated: (course: CourseDetail) => void;
}

function getDefaultActiveNode(course: CourseDetail): ActiveNode | null {
  if (course.modules.length === 0) return null;
  // Prefer a module with sub-lessons (like "Captions" in the reference) if one exists and hasn't been overridden,
  // otherwise start on the first module
  const captionsLike = course.modules.find((m) => m.id === 'mod-captions');
  if (captionsLike) {
    return { kind: 'module', moduleId: captionsLike.id };
  }
  return { kind: 'module', moduleId: course.modules[0].id };
}

export function CourseWorkspace({
  user,
  course,
  initialEditing = false,
  onBackHome,
  onCourseUpdated
}: CourseWorkspaceProps) {
  const isAdmin = user.role === 'admin';
  const [editMode, setEditMode] = useState(isAdmin && initialEditing);
  const [activeNode, setActiveNode] = useState<ActiveNode | null>(() => getDefaultActiveNode(course));
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    course.modules.forEach((m) => {
      if (m.id === 'mod-captions' || course.modules.length <= 2) {
        init[m.id] = true;
      }
    });
    return init;
  });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [courseMetaOpen, setCourseMetaOpen] = useState(false);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Flatten all pages in reading order for Previous / Next pagination
  const flatItems: FlatNavItem[] = useMemo(() => {
    const list: FlatNavItem[] = [];
    for (const mod of course.modules) {
      list.push({
        key: `module:${mod.id}`,
        node: { kind: 'module', moduleId: mod.id },
        title: mod.title,
        bannerImage: mod.bannerImage,
        blocks: mod.blocks,
        kindLabel: mod.lessons.length > 0 ? 'Module Overview' : 'Lesson Page',
        moduleId: mod.id
      });
      for (const les of mod.lessons) {
        list.push({
          key: `lesson:${les.id}`,
          node: { kind: 'lesson', moduleId: mod.id, lessonId: les.id },
          title: les.title,
          bannerImage: les.bannerImage,
          blocks: les.blocks,
          kindLabel: 'Sub-Lesson',
          moduleId: mod.id
        });
      }
    }
    return list;
  }, [course.modules]);

  const activeKey = activeNode
    ? activeNode.kind === 'module'
      ? `module:${activeNode.moduleId}`
      : `lesson:${activeNode.lessonId}`
    : null;

  const activeIndex = flatItems.findIndex((item) => item.key === activeKey);
  const currentItem = activeIndex >= 0 ? flatItems[activeIndex] : flatItems[0] || null;
  const effectiveIndex = activeIndex >= 0 ? activeIndex : 0;

  // Keep activeNode valid if modules/lessons were deleted
  useEffect(() => {
    if (flatItems.length === 0) {
      if (activeNode !== null) setActiveNode(null);
      return;
    }
    if (activeIndex === -1) {
      setActiveNode(flatItems[0].node);
    }
  }, [flatItems, activeIndex, activeNode]);

  // Mark current page visited in SQLite when navigated in reader mode
  useEffect(() => {
    if (!currentItem || editMode) return;
    const existing = course.progress[currentItem.key];
    if (!existing?.visited) {
      void api.setProgress(course.id, currentItem.key, { visited: true }).then(onCourseUpdated);
    }
  }, [currentItem?.key, course.id, editMode]);

  const selectNode = (node: ActiveNode) => {
    setActiveNode(node);
    if (node.kind === 'lesson') {
      setExpandedModules((prev) => ({ ...prev, [node.moduleId]: true }));
    }
    setDetailsOpen(false);
    setMobileNavOpen(false);
    window.scrollTo(0, 0);
  };

  const toggleExpand = (moduleId: string) => {
    setExpandedModules((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }));
  };

  const goPrev = () => {
    if (effectiveIndex > 0) {
      selectNode(flatItems[effectiveIndex - 1].node);
    }
  };

  const goNext = () => {
    if (effectiveIndex < flatItems.length - 1) {
      selectNode(flatItems[effectiveIndex + 1].node);
    }
  };

  const currentCompleted = currentItem
    ? Boolean(course.progress[currentItem.key]?.completed)
    : false;

  const toggleComplete = async (itemKey: string, nextVal: boolean) => {
    const updated = await api.setProgress(course.id, itemKey, {
      visited: true,
      completed: nextVal
    });
    onCourseUpdated(updated);
  };

  type WorkspaceDialogState =
    | null
    | { kind: 'add-module' }
    | { kind: 'add-lesson'; moduleId: string; moduleTitle: string }
    | { kind: 'delete-module'; moduleId: string; title: string }
    | { kind: 'delete-lesson'; lessonId: string; title: string };

  const [dialogState, setDialogState] = useState<WorkspaceDialogState>(null);

  const handleAddModule = () => {
    setDialogState({ kind: 'add-module' });
  };

  const handleAddLesson = (moduleId: string, moduleTitle: string) => {
    setDialogState({ kind: 'add-lesson', moduleId, moduleTitle });
  };

  const handleReorderModules = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= course.modules.length) return;
    const ids = course.modules.map((m) => m.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    const updated = await api.reorderModules(course.id, ids);
    onCourseUpdated(updated);
  };

  const handleReorderLessons = async (mod: ModuleItem, index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= mod.lessons.length) return;
    const ids = mod.lessons.map((l) => l.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    const updated = await api.reorderLessons(mod.id, ids);
    onCourseUpdated(updated);
  };

  const commitRename = async (kind: 'module' | 'lesson', id: string) => {
    const trimmed = renameValue.trim();
    setRenamingKey(null);
    if (!trimmed) return;
    const updated =
      kind === 'module'
        ? await api.updateModule(id, { title: trimmed })
        : await api.updateLesson(id, { title: trimmed });
    onCourseUpdated(updated);
  };

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportBusyLabel, setExportBusyLabel] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [exportMenuOpen]);

  const handleExportMarkdown = () => {
    setExportMenuOpen(false);
    downloadMarkdownForCourse(course);
  };

  const handleExportJson = () => {
    setExportMenuOpen(false);
    downloadJsonBackup({
      format: 'course-studio-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      courses: [courseDetailToBackupItem(course)]
    });
  };

  const handleExportZip = async () => {
    setExportMenuOpen(false);
    setExportBusyLabel('Preparing archive...');
    try {
      await downloadFullArchiveZip(
        {
          format: 'course-studio-backup',
          version: 1,
          exportedAt: new Date().toISOString(),
          courses: [courseDetailToBackupItem(course)]
        },
        {
          onProgress: (_done, _total, label) => setExportBusyLabel(label)
        }
      );
    } finally {
      setExportBusyLabel(null);
    }
  };

  // AI Dictionary & Study Notes / Highlights state
  const lessonArticleRef = useRef<HTMLElement | null>(null);
  const [annotations, setAnnotations] = useState<UserAnnotation[]>([]);
  const [savedWords, setSavedWords] = useState<SavedWord[]>([]);
  const [selectionBar, setSelectionBar] = useState<SelectionSnapshot | null>(null);
  const [dictState, setDictState] = useState<{ open: boolean; word: string; context: string }>({
    open: false,
    word: '',
    context: ''
  });
  const [notesOpen, setNotesOpen] = useState(false);
  const [focusedAnnotationId, setFocusedAnnotationId] = useState<string | null>(null);
  const [pendingNoteSelection, setPendingNoteSelection] = useState<SelectionSnapshot | null>(null);

  const itemLabelsByKey = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of flatItems) {
      map[item.key] = item.title;
    }
    return map;
  }, [flatItems]);

  const currentPageAnnotations = useMemo(() => {
    if (!currentItem) return [];
    return annotations.filter((a) => a.itemKey === currentItem.key);
  }, [annotations, currentItem]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      api.listAnnotations(course.id),
      api.listVocabulary(course.id)
    ])
      .then(([annRows, vocabRows]) => {
        if (active) {
          setAnnotations(annRows);
          setSavedWords(vocabRows);
        }
      })
      .catch(() => {
        // Ignore transient fetch errors
      });
    return () => {
      active = false;
    };
  }, [course.id]);

  // Clear selection bar when navigating or entering edit mode
  useEffect(() => {
    setSelectionBar(null);
  }, [currentItem?.key, editMode]);

  // Capture text selection inside Reader View for Define / Highlight / Note toolbar
  useEffect(() => {
    if (editMode) return;
    let timer: number | undefined;
    const syncSelection = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const snap = captureSelectionInside(lessonArticleRef.current);
        setSelectionBar(snap);
      }, 120);
    };

    document.addEventListener('mouseup', syncSelection);
    document.addEventListener('keyup', syncSelection);
    document.addEventListener('touchend', syncSelection);
    document.addEventListener('selectionchange', syncSelection);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mouseup', syncSelection);
      document.removeEventListener('keyup', syncSelection);
      document.removeEventListener('touchend', syncSelection);
      document.removeEventListener('selectionchange', syncSelection);
    };
  }, [editMode, currentItem?.key]);

  const handleSaveWord = async (input: {
    itemKey?: string;
    word: string;
    phonetic?: string;
    partOfSpeech?: string;
    targetLanguage: string;
    translation?: string;
    definition?: string;
    inContext?: string;
    example?: string;
    contextQuote?: string;
  }) => {
    const saved = await api.saveVocabularyWord(course.id, input);
    setSavedWords((prev) => [saved, ...prev.filter((w) => w.id !== saved.id)]);
    return saved;
  };

  const handleDeleteWord = async (vocabId: string) => {
    await api.deleteVocabularyWord(vocabId);
    setSavedWords((prev) => prev.filter((w) => w.id !== vocabId));
  };

  const handleCreateAnnotation = async (input: {
    itemKey: string;
    blockId?: string;
    quoteText?: string;
    prefixText?: string;
    suffixText?: string;
    color?: HighlightColor;
    note?: string;
  }) => {
    const created = await api.createAnnotation(course.id, input);
    setAnnotations((prev) => [...prev, created]);
  };

  const handleUpdateAnnotation = async (
    annotationId: string,
    input: Partial<{ color: HighlightColor; note: string }>
  ) => {
    const updated = await api.updateAnnotation(annotationId, input);
    setAnnotations((prev) => prev.map((a) => (a.id === annotationId ? updated : a)));
  };

  const handleDeleteAnnotation = async (annotationId: string) => {
    await api.deleteAnnotation(annotationId);
    setAnnotations((prev) => prev.filter((a) => a.id !== annotationId));
  };

  const handleQuickHighlight = async (color: HighlightColor) => {
    if (!selectionBar || !currentItem) return;
    const snap = selectionBar;
    window.getSelection()?.removeAllRanges();
    setSelectionBar(null);
    await handleCreateAnnotation({
      itemKey: currentItem.key,
      blockId: snap.blockId,
      quoteText: snap.text,
      prefixText: snap.prefixText,
      suffixText: snap.suffixText,
      color,
      note: ''
    });
  };

  const handleDefineSelection = () => {
    if (!selectionBar) return;
    const snap = selectionBar;
    window.getSelection()?.removeAllRanges();
    setSelectionBar(null);
    setDictState({
      open: true,
      word: snap.text,
      context: snap.contextSentence
    });
  };

  const handleAddNoteFromSelection = () => {
    if (!selectionBar) return;
    const snap = selectionBar;
    window.getSelection()?.removeAllRanges();
    setSelectionBar(null);
    setFocusedAnnotationId(null);
    setPendingNoteSelection(snap);
    setNotesOpen(true);
  };

  const handleJumpToAnnotation = (ann: UserAnnotation) => {
    const targetItem = flatItems.find((item) => item.key === ann.itemKey);
    if (targetItem && targetItem.key !== currentItem?.key) {
      selectNode(targetItem.node);
    }
    setNotesOpen(false);
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(
        `mark.cs-highlight[data-annotation-id="${CSS.escape(ann.id)}"]`
      );
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
    }, 160);
  };

  return (
    <div className="workspace-shell">
      {/* Slim Workspace Top Bar */}
      <header className="workspace-topbar">
        <div className="workspace-topbar-left">
          <button
            type="button"
            className="btn btn-ghost btn-sm mobile-menu-btn"
            aria-label="Toggle table of contents"
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            <Menu size={16} />
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBackHome}>
            <ArrowLeft size={15} />
            <span>Courses</span>
          </button>
        </div>

        <div className="workspace-course-title-bar">
          <span className="topbar-divider" aria-hidden="true" />
          <span className="workspace-course-name" title={course.title}>
            {course.title}
          </span>
        </div>

        <div className="workspace-topbar-right">
          <button
            type="button"
            id="btn-open-dictionary"
            className="btn btn-ghost btn-sm"
            title="AI Dictionary (select text or click to look up any word)"
            aria-label="Open AI Dictionary"
            onClick={() =>
              setDictState({
                open: true,
                word: selectionBar?.text || '',
                context: selectionBar?.contextSentence || ''
              })
            }
          >
            <BookOpen size={14} />
            <span className="hide-sm">
              Dictionary{savedWords.length > 0 ? ` (${savedWords.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            id="btn-open-notes"
            className="btn btn-ghost btn-sm"
            title="Highlights & Study Notes"
            aria-label={`Open Highlights and Notes (${annotations.length})`}
            onClick={() => {
              setFocusedAnnotationId(null);
              setNotesOpen(true);
            }}
          >
            <StickyNote size={14} />
            <span className="hide-sm">
              Notes{annotations.length > 0 ? ` (${annotations.length})` : ''}
            </span>
          </button>

          {isAdmin ? (
            <div className="export-menu-wrap" ref={exportMenuRef}>
              <button
                type="button"
                id="btn-workspace-export"
                className="btn btn-ghost btn-sm"
                title="Export or back up this course"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                disabled={Boolean(exportBusyLabel)}
                onClick={() => setExportMenuOpen((v) => !v)}
              >
                <Download size={14} />
                <span className="hide-sm">{exportBusyLabel || 'Export'}</span>
                <ChevronDown size={13} />
              </button>

              {exportMenuOpen ? (
                <div className="export-dropdown" role="menu" aria-label="Export course options">
                  <button
                    type="button"
                    className="user-dropdown-item"
                    role="menuitem"
                    onClick={handleExportMarkdown}
                  >
                    <FileCode2 size={15} />
                    <span>Markdown (.md)</span>
                  </button>
                  <button
                    type="button"
                    className="user-dropdown-item"
                    role="menuitem"
                    onClick={handleExportJson}
                  >
                    <FileJson size={15} />
                    <span>Backup (.json)</span>
                  </button>
                  <button
                    type="button"
                    className="user-dropdown-item"
                    role="menuitem"
                    onClick={() => void handleExportZip()}
                  >
                    <Archive size={15} />
                    <span>Full Archive (.zip + media)</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="Export entire course as Markdown"
              onClick={handleExportMarkdown}
            >
              <Download size={14} />
              <span className="hide-sm">Export .md</span>
            </button>
          )}
          {isAdmin ? (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                title="Course settings"
                aria-label="Course settings"
                onClick={() => setCourseMetaOpen(true)}
              >
                <Settings size={14} />
                <span className="hide-sm">Settings</span>
              </button>
              <button
                type="button"
                id="btn-toggle-edit-mode"
                className={`btn btn-sm ${editMode ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setDetailsOpen(false);
                  setEditMode((v) => !v);
                }}
              >
                {editMode ? <Eye size={14} /> : <Edit3 size={14} />}
                <span>
                  {editMode ? (
                    <>
                      Reader<span className="hide-sm"> View</span>
                    </>
                  ) : (
                    <>
                      Edit<span className="hide-sm"> Course</span>
                    </>
                  )}
                </span>
              </button>
            </>
          ) : null}
        </div>
      </header>

      <div className="workspace-body">
        {mobileNavOpen ? (
          <div className="sidebar-backdrop" onClick={() => setMobileNavOpen(false)} />
        ) : null}

        {/* Left Sidebar matching reference layout */}
        <aside className={`course-sidebar ${mobileNavOpen ? 'open' : ''}`} aria-label="Course navigation">
          <div className="sidebar-progress-box">
            <div className="sidebar-progress-header">
              <span>
                <strong>{course.stats.completionPercent}%</strong> Complete.
              </span>
              <button
                type="button"
                className="link-btn"
                onClick={() => setDetailsOpen((v) => !v)}
              >
                Details
              </button>
              <button
                type="button"
                className="icon-btn mobile-close-btn"
                aria-label="Close navigation"
                onClick={() => setMobileNavOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="sidebar-progress-track" aria-label={`Course progress ${course.stats.completionPercent}%`}>
              <div
                className="sidebar-progress-fill"
                style={{ width: `${course.stats.completionPercent}%` }}
              />
            </div>

            {detailsOpen ? (
              <div className="progress-details-popover">
                <div className="progress-details-top">
                  <strong>Progress Summary</strong>
                  <button type="button" className="icon-btn" onClick={() => setDetailsOpen(false)}>
                    <X size={14} />
                  </button>
                </div>
                <p className="progress-details-stat">
                  Completed: <strong>{course.stats.completedItems}</strong> of{' '}
                  <strong>{course.stats.totalItems}</strong> pages ({course.stats.visitedItems} visited)
                </p>
                <div className="progress-details-modules">
                  {course.modules.map((mod) => {
                    const total = 1 + mod.lessons.length;
                    let done = course.progress[`module:${mod.id}`]?.completed ? 1 : 0;
                    mod.lessons.forEach((l) => {
                      if (course.progress[`lesson:${l.id}`]?.completed) done += 1;
                    });
                    return (
                      <div key={mod.id} className="progress-detail-row">
                        <span className="truncate">{mod.title}</span>
                        <span>
                          {done}/{total}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs reset-progress-btn"
                  onClick={() => {
                    void api.resetProgress(course.id).then((updated) => {
                      onCourseUpdated(updated);
                      setDetailsOpen(false);
                    });
                  }}
                >
                  <RotateCcw size={12} />
                  <span>Reset Progress</span>
                </button>
              </div>
            ) : null}
          </div>

          <nav className="sidebar-tree">
            {course.modules.map((mod, mIdx) => {
              const hasLessons = mod.lessons.length > 0;
              const isExpanded = Boolean(expandedModules[mod.id]);
              const isModuleActive = currentItem?.key === `module:${mod.id}`;
              const isModuleDone = Boolean(course.progress[`module:${mod.id}`]?.completed);
              const isRenaming = renamingKey === `module:${mod.id}`;

              return (
                <div key={mod.id} className="tree-module-group">
                  <div className={`tree-item-row ${isModuleActive ? 'active' : ''}`}>
                    {hasLessons ? (
                      <button
                        type="button"
                        className="tree-chevron-btn"
                        aria-label={isExpanded ? `Collapse ${mod.title}` : `Expand ${mod.title}`}
                        onClick={() => toggleExpand(mod.id)}
                      >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                    ) : (
                      <span
                        className={`tree-status-dot ${isModuleDone ? 'done' : ''}`}
                        title={isModuleDone ? 'Completed' : 'Not completed'}
                      >
                        {isModuleDone ? <Check size={11} strokeWidth={3} /> : <Circle size={6} fill="currentColor" />}
                      </span>
                    )}

                    {isRenaming ? (
                      <input
                        type="text"
                        className="tree-rename-input"
                        value={renameValue}
                        autoFocus
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={() => void commitRename('module', mod.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename('module', mod.id);
                          if (e.key === 'Escape') setRenamingKey(null);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="tree-item-link"
                        onClick={() => {
                          selectNode({ kind: 'module', moduleId: mod.id });
                          if (hasLessons && !isExpanded) {
                            setExpandedModules((prev) => ({ ...prev, [mod.id]: true }));
                          }
                        }}
                      >
                        <span>{mod.title}</span>
                      </button>
                    )}

                    {hasLessons && isModuleDone && !editMode ? (
                      <span className="tree-mini-check" title="Module overview completed">
                        <Check size={12} />
                      </span>
                    ) : null}

                    {editMode && !isRenaming ? (
                      <div className="tree-edit-actions">
                        <button
                          type="button"
                          className="tree-mini-btn"
                          title="Rename module"
                          onClick={() => {
                            setRenamingKey(`module:${mod.id}`);
                            setRenameValue(mod.title);
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="tree-mini-btn"
                          title="Move up"
                          disabled={mIdx === 0}
                          onClick={() => void handleReorderModules(mIdx, -1)}
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          className="tree-mini-btn"
                          title="Move down"
                          disabled={mIdx === course.modules.length - 1}
                          onClick={() => void handleReorderModules(mIdx, 1)}
                        >
                          <ArrowDown size={12} />
                        </button>
                        <button
                          type="button"
                          className="tree-mini-btn danger"
                          title="Delete module"
                          onClick={() =>
                            setDialogState({
                              kind: 'delete-module',
                              moduleId: mod.id,
                              title: mod.title
                            })
                          }
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {(hasLessons && isExpanded) || (editMode && isExpanded) ? (
                    <div className="tree-sublist">
                      {mod.lessons.map((les, lIdx) => {
                        const lesKey = `lesson:${les.id}`;
                        const isLessonActive = currentItem?.key === lesKey;
                        const isLessonDone = Boolean(course.progress[lesKey]?.completed);
                        const isLessonRenaming = renamingKey === lesKey;

                        return (
                          <div
                            key={les.id}
                            className={`tree-item-row tree-subitem ${isLessonActive ? 'active' : ''}`}
                          >
                            <span
                              className={`tree-status-dot ${isLessonDone ? 'done' : ''}`}
                              title={isLessonDone ? 'Completed' : 'Not completed'}
                            >
                              {isLessonDone ? (
                                <Check size={11} strokeWidth={3} />
                              ) : (
                                <Circle size={6} fill="currentColor" />
                              )}
                            </span>

                            {isLessonRenaming ? (
                              <input
                                type="text"
                                className="tree-rename-input"
                                value={renameValue}
                                autoFocus
                                onChange={(e) => setRenameValue(e.target.value)}
                                onBlur={() => void commitRename('lesson', les.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitRename('lesson', les.id);
                                  if (e.key === 'Escape') setRenamingKey(null);
                                }}
                              />
                            ) : (
                              <button
                                type="button"
                                className="tree-item-link"
                                onClick={() =>
                                  selectNode({
                                    kind: 'lesson',
                                    moduleId: mod.id,
                                    lessonId: les.id
                                  })
                                }
                              >
                                <span>{les.title}</span>
                              </button>
                            )}

                            {editMode && !isLessonRenaming ? (
                              <div className="tree-edit-actions">
                                <button
                                  type="button"
                                  className="tree-mini-btn"
                                  title="Rename lesson"
                                  onClick={() => {
                                    setRenamingKey(lesKey);
                                    setRenameValue(les.title);
                                  }}
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="tree-mini-btn"
                                  title="Move up"
                                  disabled={lIdx === 0}
                                  onClick={() => void handleReorderLessons(mod, lIdx, -1)}
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="tree-mini-btn"
                                  title="Move down"
                                  disabled={lIdx === mod.lessons.length - 1}
                                  onClick={() => void handleReorderLessons(mod, lIdx, 1)}
                                >
                                  <ArrowDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="tree-mini-btn danger"
                                  title="Delete lesson"
                                  onClick={() =>
                                    setDialogState({
                                      kind: 'delete-lesson',
                                      lessonId: les.id,
                                      title: les.title
                                    })
                                  }
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}

                      {editMode ? (
                        <button
                          type="button"
                          className="tree-add-sub-btn"
                          onClick={() => handleAddLesson(mod.id, mod.title)}
                        >
                          <Plus size={13} />
                          <span>Add Lesson</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {editMode && !isExpanded ? (
                    <div className="tree-sublist-collapsed-action">
                      <button
                        type="button"
                        className="tree-add-sub-btn"
                        onClick={() => handleAddLesson(mod.id, mod.title)}
                      >
                        <Plus size={13} />
                        <span>Add Lesson</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}

            {editMode ? (
              <div className="sidebar-add-module-wrap">
                <button
                  type="button"
                  id="btn-add-module"
                  className="btn btn-secondary btn-sm full-width"
                  onClick={handleAddModule}
                >
                  <Plus size={14} />
                  <span>Add Module</span>
                </button>
              </div>
            ) : null}
          </nav>
        </aside>

        {/* Main Content Area */}
        <main className="lesson-stage">
          {!currentItem ? (
            <div className="lesson-empty-course">
              <p>This course has no modules yet.</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAddModule}
              >
                <Plus size={16} />
                <span>Add First Module</span>
              </button>
            </div>
          ) : editMode ? (
            <div className="editor-stage-container">
              <LessonEditor
                itemKey={currentItem.key}
                initialTitle={currentItem.title}
                initialBannerImage={currentItem.bannerImage}
                initialBlocks={currentItem.blocks}
                nodeKindLabel={currentItem.kindLabel}
                onSave={async (payload) => {
                  const updated =
                    currentItem.node.kind === 'module'
                      ? await api.updateModule(currentItem.node.moduleId, payload)
                      : await api.updateLesson(currentItem.node.lessonId, payload);
                  onCourseUpdated(updated);
                }}
              />
            </div>
          ) : (
            <div className="reader-container">
              {/* Top Pagination Bar matching screenshot */}
              <div className="reader-pagination-bar">
                <div className="pagination-spacer" />
                <div className="pagination-buttons">
                  <button
                    type="button"
                    className="nav-pager-btn"
                    disabled={effectiveIndex === 0}
                    onClick={goPrev}
                  >
                    <ChevronLeft size={14} />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    className="nav-pager-btn"
                    disabled={effectiveIndex >= flatItems.length - 1}
                    onClick={goNext}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
                <div className="pagination-right">
                  <button
                    type="button"
                    className={`complete-pill-btn ${currentCompleted ? 'completed' : ''}`}
                    onClick={() => void toggleComplete(currentItem.key, !currentCompleted)}
                  >
                    <CheckCircle2 size={15} />
                    <span>{currentCompleted ? 'Completed' : 'Mark Complete'}</span>
                  </button>
                </div>
              </div>

              <article ref={lessonArticleRef} className="lesson-article">
                <h1 className="lesson-title">{currentItem.title}</h1>

                {currentItem.bannerImage ? (
                  <div className="lesson-banner">
                    <img src={currentItem.bannerImage} alt={currentItem.title} />
                  </div>
                ) : null}

                <BlockRenderer
                  blocks={currentItem.blocks}
                  annotations={currentPageAnnotations}
                  onHighlightClick={(annId) => {
                    setFocusedAnnotationId(annId);
                    setPendingNoteSelection(null);
                    setNotesOpen(true);
                  }}
                />
              </article>

              <footer className="reader-footer-bar">
                <button
                  type="button"
                  className={`btn ${currentCompleted ? 'btn-completed' : 'btn-secondary'}`}
                  onClick={() => void toggleComplete(currentItem.key, !currentCompleted)}
                >
                  <CheckCircle2 size={16} />
                  <span>{currentCompleted ? 'Completed' : 'Mark Page Complete'}</span>
                </button>

                <div className="pagination-buttons">
                  <button
                    type="button"
                    className="nav-pager-btn"
                    disabled={effectiveIndex === 0}
                    onClick={goPrev}
                  >
                    <ChevronLeft size={14} />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    className="nav-pager-btn"
                    disabled={effectiveIndex >= flatItems.length - 1}
                    onClick={goNext}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </footer>
            </div>
          )}
        </main>
      </div>

      {selectionBar && !editMode ? (
        <div
          className="selection-action-bar"
          role="toolbar"
          aria-label="Selected text actions"
          style={{
            '--sel-top': `${Math.max(56, selectionBar.rect.top - 48)}px`,
            '--sel-left': `${Math.max(
              16,
              Math.min(
                typeof window !== 'undefined' ? window.innerWidth - 290 : 400,
                selectionBar.rect.left + selectionBar.rect.width / 2 - 135
              )
            )}px`
          } as React.CSSProperties}
          onMouseDown={(e) => e.preventDefault()}
        >
          <button
            type="button"
            id="btn-sel-define"
            className="selection-action-btn"
            onClick={handleDefineSelection}
          >
            <BookOpen size={14} />
            <span>Define</span>
          </button>

          <span className="selection-action-divider" aria-hidden="true" />

          <div className="selection-color-group" role="group" aria-label="Highlight selection">
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className="color-dot-btn"
                style={{ backgroundColor: c.hex }}
                title={`Highlight ${c.label}`}
                aria-label={`Highlight ${c.label}`}
                onClick={() => void handleQuickHighlight(c.id)}
              />
            ))}
          </div>

          <span className="selection-action-divider" aria-hidden="true" />

          <button
            type="button"
            id="btn-sel-note"
            className="selection-action-btn"
            onClick={handleAddNoteFromSelection}
          >
            <StickyNote size={14} />
            <span>Note</span>
          </button>
        </div>
      ) : null}

      <DictionaryDrawer
        open={dictState.open}
        courseTitle={course.title}
        currentItemKey={currentItem?.key || null}
        itemLabelsByKey={itemLabelsByKey}
        initialWord={dictState.word}
        initialContext={dictState.context}
        savedWords={savedWords}
        annotations={annotations}
        onSaveWord={handleSaveWord}
        onDeleteWord={handleDeleteWord}
        onClose={() => setDictState((prev) => ({ ...prev, open: false }))}
      />

      <NotesDrawer
        open={notesOpen}
        courseTitle={course.title}
        currentItemKey={currentItem?.key || null}
        currentItemLabel={currentItem?.title || 'Lesson'}
        itemLabelsByKey={itemLabelsByKey}
        annotations={annotations}
        savedWords={savedWords}
        focusedAnnotationId={focusedAnnotationId}
        pendingSelection={pendingNoteSelection}
        onClearPendingSelection={() => setPendingNoteSelection(null)}
        onCreateAnnotation={handleCreateAnnotation}
        onUpdateAnnotation={handleUpdateAnnotation}
        onDeleteAnnotation={handleDeleteAnnotation}
        onJumpToAnnotation={handleJumpToAnnotation}
        onClose={() => {
          setNotesOpen(false);
          setFocusedAnnotationId(null);
        }}
      />

      <CourseModal
        open={courseMetaOpen}
        mode="edit"
        initialValues={{
          title: course.title,
          subtitle: course.subtitle,
          category: course.category,
          description: course.description,
          coverImage: course.coverImage
        }}
        onClose={() => setCourseMetaOpen(false)}
        onSubmit={async (values) => {
          const updated = await api.updateCourse(course.id, values);
          onCourseUpdated(updated);
        }}
      />

      <ActionDialog
        open={Boolean(dialogState)}
        mode={
          dialogState?.kind === 'add-module' || dialogState?.kind === 'add-lesson'
            ? 'prompt'
            : 'confirm'
        }
        danger={dialogState?.kind === 'delete-module' || dialogState?.kind === 'delete-lesson'}
        title={
          dialogState?.kind === 'add-module'
            ? 'Add New Module'
            : dialogState?.kind === 'add-lesson'
              ? 'Add New Lesson'
              : dialogState?.kind === 'delete-module'
                ? 'Delete Module'
                : 'Delete Lesson'
        }
        description={
          dialogState?.kind === 'add-lesson'
            ? `Inside module "${dialogState.moduleTitle}"`
            : dialogState?.kind === 'delete-module'
              ? `Delete module "${dialogState.title}" and all of its nested lessons?`
              : dialogState?.kind === 'delete-lesson'
                ? `Delete lesson "${dialogState.title}"?`
                : undefined
        }
        inputLabel={dialogState?.kind === 'add-module' ? 'Module Title' : 'Lesson Title'}
        placeholder={
          dialogState?.kind === 'add-module'
            ? 'e.g., Captions & Transcripts'
            : 'e.g., Live Event Captioning'
        }
        defaultValue={dialogState?.kind === 'add-module' ? 'New Module' : 'New Lesson'}
        confirmLabel={
          dialogState?.kind === 'add-module'
            ? 'Create Module'
            : dialogState?.kind === 'add-lesson'
              ? 'Create Lesson'
              : dialogState?.kind === 'delete-module'
                ? 'Delete Module'
                : 'Delete Lesson'
        }
        onClose={() => setDialogState(null)}
        onConfirm={async (value) => {
          if (!dialogState) return;
          if (dialogState.kind === 'add-module' && value) {
            const res = await api.createModule(course.id, value);
            onCourseUpdated(res.course);
            setExpandedModules((prev) => ({ ...prev, [res.createdModuleId]: true }));
            setActiveNode({ kind: 'module', moduleId: res.createdModuleId });
          } else if (dialogState.kind === 'add-lesson' && value) {
            const res = await api.createLesson(dialogState.moduleId, value);
            onCourseUpdated(res.course);
            setExpandedModules((prev) => ({ ...prev, [dialogState.moduleId]: true }));
            setActiveNode({
              kind: 'lesson',
              moduleId: dialogState.moduleId,
              lessonId: res.createdLessonId
            });
          } else if (dialogState.kind === 'delete-module') {
            const updated = await api.deleteModule(dialogState.moduleId);
            onCourseUpdated(updated);
          } else if (dialogState.kind === 'delete-lesson') {
            const updated = await api.deleteLesson(dialogState.lessonId);
            onCourseUpdated(updated);
          }
        }}
      />
    </div>
  );
}
