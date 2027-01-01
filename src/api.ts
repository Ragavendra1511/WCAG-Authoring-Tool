import type {
  CourseBackupPayload,
  CourseDetail,
  CourseSummary,
  DictionaryResult,
  HighlightColor,
  ImportCoursesResponse,
  LessonBlock,
  SavedWord,
  UploadResponse,
  User,
  UserAnnotation,
  UserRole
} from './types';

async function readErrorMessage(res: Response): Promise<string> {
  const fallback = `Request failed (${res.status})`;
  const text = await res.text().catch(() => '');
  if (!text) return fallback;
  try {
    const data = JSON.parse(text);
    if (data?.error) return String(data.error);
    if (data?.message) return String(data.message);
  } catch {
    const plain = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain) return `${fallback}: ${plain.slice(0, 140)}`;
  }
  return fallback;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {})
    }
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }
  return res.json() as Promise<T>;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export const api = {
  setupStatus: () => request<{ needsSetup: boolean }>('/api/auth/setup-status'),

  setupAdmin: (input: { name: string; email: string; password: string }) =>
    request<{ user: User }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  me: () => request<{ user: User }>('/api/auth/me'),

  login: (email: string, password: string) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST'
    }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    }),

  listUsers: () => request<User[]>('/api/users'),

  createUser: (input: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    courseIds?: string[];
  }) =>
    request<User>('/api/users', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  updateUser: (
    userId: string,
    input: Partial<{ name: string; role: UserRole; password: string }>
  ) =>
    request<User>(`/api/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),

  setUserCourses: (userId: string, courseIds: string[]) =>
    request<User>(`/api/users/${userId}/courses`, {
      method: 'PUT',
      body: JSON.stringify({ courseIds })
    }),

  deleteUser: (userId: string) =>
    request<{ ok: boolean }>(`/api/users/${userId}`, {
      method: 'DELETE'
    }),

  listCourses: () => request<CourseSummary[]>('/api/courses'),

  getCourseAccess: (courseId: string) =>
    request<{ courseId: string; assignedUserIds: string[] }>(`/api/courses/${courseId}/access`),

  setCourseAccess: (courseId: string, userIds: string[]) =>
    request<{ courseId: string; assignedUserIds: string[] }>(`/api/courses/${courseId}/access`, {
      method: 'PUT',
      body: JSON.stringify({ userIds })
    }),

  getCourse: (courseId: string) => request<CourseDetail>(`/api/courses/${courseId}`),

  createCourse: (input: {
    title: string;
    subtitle?: string;
    description?: string;
    category?: string;
    coverImage?: string;
  }) =>
    request<CourseDetail>('/api/courses', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  updateCourse: (
    courseId: string,
    input: Partial<{
      title: string;
      subtitle: string;
      description: string;
      category: string;
      coverImage: string;
    }>
  ) =>
    request<CourseDetail>(`/api/courses/${courseId}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),

  deleteCourse: (courseId: string) =>
    request<{ ok: boolean }>(`/api/courses/${courseId}`, {
      method: 'DELETE'
    }),

  exportCourses: () => request<CourseBackupPayload>('/api/courses/export'),

  exportCourse: (courseId: string) =>
    request<CourseBackupPayload>(`/api/courses/${courseId}/export`),

  importCourses: (backup: CourseBackupPayload) =>
    request<ImportCoursesResponse>('/api/courses/import', {
      method: 'POST',
      body: JSON.stringify({ backup })
    }),

  createModule: (courseId: string, title: string) =>
    request<{ createdModuleId: string; course: CourseDetail }>(`/api/courses/${courseId}/modules`, {
      method: 'POST',
      body: JSON.stringify({ title })
    }),

  updateModule: (
    moduleId: string,
    input: Partial<{ title: string; bannerImage: string; blocks: LessonBlock[]; sortOrder: number }>
  ) =>
    request<CourseDetail>(`/api/modules/${moduleId}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),

  deleteModule: (moduleId: string) =>
    request<CourseDetail>(`/api/modules/${moduleId}`, {
      method: 'DELETE'
    }),

  reorderModules: (courseId: string, orderedIds: string[]) =>
    request<CourseDetail>(`/api/courses/${courseId}/modules/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ orderedIds })
    }),

  createLesson: (moduleId: string, title: string) =>
    request<{ createdLessonId: string; course: CourseDetail }>(`/api/modules/${moduleId}/lessons`, {
      method: 'POST',
      body: JSON.stringify({ title })
    }),

  updateLesson: (
    lessonId: string,
    input: Partial<{ title: string; bannerImage: string; blocks: LessonBlock[]; sortOrder: number }>
  ) =>
    request<CourseDetail>(`/api/lessons/${lessonId}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),

  deleteLesson: (lessonId: string) =>
    request<CourseDetail>(`/api/lessons/${lessonId}`, {
      method: 'DELETE'
    }),

  reorderLessons: (moduleId: string, orderedIds: string[]) =>
    request<CourseDetail>(`/api/modules/${moduleId}/lessons/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ orderedIds })
    }),

  setProgress: (
    courseId: string,
    itemKey: string,
    input: { visited?: boolean; completed?: boolean }
  ) =>
    request<CourseDetail>(`/api/courses/${courseId}/progress`, {
      method: 'PUT',
      body: JSON.stringify({ itemKey, ...input })
    }),

  resetProgress: (courseId: string) =>
    request<CourseDetail>(`/api/courses/${courseId}/progress/reset`, {
      method: 'POST'
    }),

  lookupDictionary: (input: { word: string; context?: string; targetLanguage: string }) =>
    request<DictionaryResult>('/api/ai/dictionary', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  listAnnotations: (courseId: string, itemKey?: string) => {
    const qs = itemKey ? `?itemKey=${encodeURIComponent(itemKey)}` : '';
    return request<UserAnnotation[]>(`/api/courses/${courseId}/annotations${qs}`);
  },

  createAnnotation: (
    courseId: string,
    input: {
      itemKey: string;
      blockId?: string;
      quoteText?: string;
      prefixText?: string;
      suffixText?: string;
      color?: HighlightColor;
      note?: string;
    }
  ) =>
    request<UserAnnotation>(`/api/courses/${courseId}/annotations`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  updateAnnotation: (
    annotationId: string,
    input: Partial<{ color: HighlightColor; note: string }>
  ) =>
    request<UserAnnotation>(`/api/annotations/${annotationId}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),

  deleteAnnotation: (annotationId: string) =>
    request<{ ok: boolean }>(`/api/annotations/${annotationId}`, {
      method: 'DELETE'
    }),

  listVocabulary: (courseId: string, itemKey?: string) => {
    const qs = itemKey ? `?itemKey=${encodeURIComponent(itemKey)}` : '';
    return request<SavedWord[]>(`/api/courses/${courseId}/vocabulary${qs}`);
  },

  saveVocabularyWord: (
    courseId: string,
    input: {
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
    }
  ) =>
    request<SavedWord>(`/api/courses/${courseId}/vocabulary`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  deleteVocabularyWord: (vocabId: string) =>
    request<{ ok: boolean }>(`/api/vocabulary/${vocabId}`, {
      method: 'DELETE'
    }),

  uploadFile: async (file: File): Promise<UploadResponse> => {
    // 1. Check whether Cloudinary direct signed upload is configured
    try {
      const sign = await request<
        | { mode: 'local' }
        | {
            mode: 'cloudinary';
            cloudName: string;
            apiKey: string;
            timestamp: number;
            signature: string;
            folder: string;
          }
      >('/api/upload/sign', { method: 'POST', body: '{}' });

      if (sign.mode === 'cloudinary') {
        const cloudForm = new FormData();
        cloudForm.append('file', file);
        cloudForm.append('api_key', sign.apiKey);
        cloudForm.append('timestamp', String(sign.timestamp));
        cloudForm.append('signature', sign.signature);
        cloudForm.append('folder', sign.folder);

        const cloudRes = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(sign.cloudName)}/auto/upload`,
          { method: 'POST', body: cloudForm }
        );
        if (cloudRes.ok) {
          const data = (await cloudRes.json()) as { secure_url: string };
          return {
            url: data.secure_url,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type
          };
        }
      }
    } catch {
      // Fall through to server upload paths
    }

    // 2. Try standard multipart upload through our server
    const formData = new FormData();
    formData.append('file', file);
    const multipartRes = await fetch('/api/upload', {
      method: 'POST',
      credentials: 'same-origin',
      body: formData
    });
    if (multipartRes.ok) {
      return multipartRes.json() as Promise<UploadResponse>;
    }

    // 3. If a proxy/WAF blocked multipart/form-data (e.g., 403), fall back to JSON base64 upload
    if (file.size <= 16 * 1024 * 1024) {
      const dataBase64 = await fileToBase64(file);
      return request<UploadResponse>('/api/upload-base64', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataBase64
        })
      });
    }

    throw new Error(await readErrorMessage(multipartRes));
  }
};
