export type UserRole = 'admin' | 'learner';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt?: string;
  assignedCourseIds?: string[];
}

export type CalloutVariant = 'info' | 'tip' | 'note' | 'warning';

export type InteractivePreset = 'dyslexia' | 'vision' | 'comparison' | 'quiz';

export type LessonBlock =
  | {
      id: string;
      type: 'text';
      markdown: string;
    }
  | {
      id: string;
      type: 'callout';
      variant?: CalloutVariant;
      title: string;
      markdown: string;
      maxHeight?: number;
      collapsible?: boolean;
    }
  | {
      id: string;
      type: 'image';
      url: string;
      alt: string;
      caption?: string;
      decorative?: boolean;
      width?: number;
      height?: number;
    }
  | {
      id: string;
      type: 'video';
      url: string;
      title?: string;
      caption?: string;
    }
  | {
      id: string;
      type: 'file';
      url: string;
      fileName: string;
      fileSize?: number;
      mimeType?: string;
      description?: string;
    }
  | {
      id: string;
      type: 'interactive';
      preset: InteractivePreset;
      title: string;
      subtitle?: string;
      body?: string;
      speedMs?: number;
      sampleHeading?: string;
      sampleText?: string;
      imageUrl?: string;
      beforeLabel?: string;
      beforeContent?: string;
      afterLabel?: string;
      afterContent?: string;
      explanation?: string;
      question?: string;
      options?: string[];
      correctIndex?: number;
    }
  | {
      id: string;
      type: 'widget';
      title: string;
      height?: number;
      html: string;
    };

export interface LessonItem {
  id: string;
  moduleId: string;
  courseId: string;
  title: string;
  bannerImage: string;
  blocks: LessonBlock[];
  sortOrder: number;
}

export interface ModuleItem {
  id: string;
  courseId: string;
  title: string;
  bannerImage: string;
  blocks: LessonBlock[];
  sortOrder: number;
  lessons: LessonItem[];
}

export interface ProgressEntry {
  visited: boolean;
  completed: boolean;
  updatedAt: string;
}

export interface CourseStats {
  moduleCount: number;
  lessonCount: number;
  totalItems: number;
  completedItems: number;
  visitedItems: number;
  completionPercent: number;
}

export interface CourseSummary {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  coverImage: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  stats: CourseStats;
  assignedLearnerCount?: number;
}

export interface CourseDetail extends CourseSummary {
  modules: ModuleItem[];
  progress: Record<string, ProgressEntry>;
}

export type ActiveNode =
  | { kind: 'module'; moduleId: string }
  | { kind: 'lesson'; moduleId: string; lessonId: string };

export interface UploadResponse {
  url: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

export interface CourseBackupLesson {
  title: string;
  bannerImage: string;
  sortOrder?: number;
  blocks: LessonBlock[];
}

export interface CourseBackupModule {
  title: string;
  bannerImage: string;
  sortOrder?: number;
  blocks: LessonBlock[];
  lessons: CourseBackupLesson[];
}

export interface CourseBackupItem {
  title: string;
  subtitle: string;
  description: string;
  category: string;
  coverImage: string;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
  modules: CourseBackupModule[];
}

export interface CourseBackupPayload {
  format: 'course-studio-backup';
  version: number;
  exportedAt: string;
  courses: CourseBackupItem[];
}

export interface ImportCoursesResponse {
  importedCount: number;
  courses: CourseSummary[];
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export interface DictionaryResult {
  word: string;
  phonetic: string;
  partOfSpeech: string;
  definition: string;
  translation: string;
  inContext: string;
  example?: string;
  targetLanguage: string;
  cached?: boolean;
}

export interface UserAnnotation {
  id: string;
  userId: string;
  courseId: string;
  itemKey: string;
  blockId: string;
  quoteText: string;
  prefixText: string;
  suffixText: string;
  color: HighlightColor;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedWord {
  id: string;
  userId: string;
  courseId: string;
  itemKey: string;
  word: string;
  phonetic: string;
  partOfSpeech: string;
  targetLanguage: string;
  translation: string;
  definition: string;
  inContext: string;
  example: string;
  contextQuote: string;
  createdAt: string;
  updatedAt: string;
}
