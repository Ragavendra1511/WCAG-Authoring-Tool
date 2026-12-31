import type { CourseDetail, CourseSummary, LessonBlock, UploadResponse, User, UserRole } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {})
    }
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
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

  uploadFile: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<UploadResponse>('/api/upload', {
      method: 'POST',
      body: formData
    });
  }
};
