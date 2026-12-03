import type {
  Asset,
  AssetType,
  Notification,
  Product,
  Review,
  ReviewDecision,
  Role,
  Task,
  User,
} from './types';

let currentUserId: string | null = null;

export function setApiUserId(userId: string | null): void {
  currentUserId = userId;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (currentUserId) {
    headers.set('x-user-id', currentUserId);
  }
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      error?: string;
      message?: string;
    };
    throw new ApiError(
      errObj.error || errObj.message || `Chyba požadavku (${response.status})`,
      response.status,
    );
  }

  return data as T;
}

function normalizeProduct(raw: unknown): Product {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (obj.product && typeof obj.product === 'object') {
    const base = obj.product as Record<string, unknown>;
    const reviews =
      (obj.reviews as Review[] | undefined) ?? (base.reviews as Review[] | undefined) ?? [];
    return {
      ...(base as unknown as Product),
      assets: (obj.assets as Asset[] | undefined) ?? (base.assets as Asset[] | undefined) ?? [],
      tasks: (obj.tasks as Task[] | undefined) ?? (base.tasks as Task[] | undefined) ?? [],
      reviews,
      latest_review:
        (obj.latest_review as Review | null | undefined) ??
        (base.latest_review as Review | null | undefined) ??
        reviews[0] ??
        null,
    };
  }
  const reviews = (obj.reviews as Review[] | undefined) ?? [];
  return {
    ...(obj as unknown as Product),
    assets: (obj.assets as Asset[] | undefined) ?? [],
    tasks: (obj.tasks as Task[] | undefined) ?? [],
    reviews,
    latest_review: (obj.latest_review as Review | null | undefined) ?? reviews[0] ?? null,
  };
}

export const api = {
  async health(): Promise<{ ok?: boolean; status?: string }> {
    return request('/api/health');
  },

  async login(email: string, password: string): Promise<User> {
    const data = await request<{ user?: User } | User>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    const user = (data && typeof data === 'object' && 'user' in data && data.user
      ? data.user
      : data) as User;
    return user;
  },

  async getUsers(): Promise<User[]> {
    const data = await request<User[] | { users: User[] }>('/api/users');
    return Array.isArray(data) ? data : data.users ?? [];
  },

  async createUser(payload: {
    name: string;
    email: string;
    password: string;
    role: Role;
  }): Promise<User> {
    const data = await request<{ user?: User } | User>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return ('user' in data && data.user ? data.user : data) as User;
  },

  async updateUser(
    id: string,
    payload: Partial<{ name: string; email: string; password: string; role: Role }>,
  ): Promise<User> {
    const data = await request<{ user?: User } | User>(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return ('user' in data && data.user ? data.user : data) as User;
  },

  async deleteUser(id: string): Promise<void> {
    await request(`/api/users/${id}`, { method: 'DELETE' });
  },

  async getProducts(): Promise<Product[]> {
    const data = await request<Product[] | { products: Product[] }>('/api/products');
    const list = Array.isArray(data) ? data : data.products ?? [];
    return list.map(normalizeProduct);
  },

  async getProduct(id: string): Promise<Product> {
    const data = await request<unknown>(`/api/products/${id}`);
    return normalizeProduct(data);
  },

  async createProduct(payload: {
    name: string;
    price?: number | null;
    dimensions?: string;
    description?: string;
    size_chart?: string;
  }): Promise<Product> {
    const data = await request<unknown>('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizeProduct(data);
  },

  async updateProduct(
    id: string,
    payload: Partial<{
      name: string;
      price: number | null;
      dimensions: string;
      description: string;
      size_chart: string;
    }>,
  ): Promise<Product> {
    const data = await request<unknown>(`/api/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return normalizeProduct(data);
  },

  async deleteProduct(id: string): Promise<void> {
    await request(`/api/products/${id}`, { method: 'DELETE' });
  },

  async testProduct(id: string, approved: boolean, note: string): Promise<Product> {
    const data = await request<unknown>(`/api/products/${id}/test`, {
      method: 'POST',
      body: JSON.stringify({ approved, note }),
    });
    return normalizeProduct(data);
  },

  async uploadProductAsset(
    id: string,
    payload: {
      file?: File | null;
      type: AssetType;
      description?: string;
      size_chart_text?: string;
    },
  ): Promise<{ product?: Product; asset?: Asset }> {
    const formData = new FormData();
    formData.append('type', payload.type);
    if (payload.file) {
      formData.append('file', payload.file);
    }
    if (payload.description !== undefined) {
      formData.append('description', payload.description);
    }
    if (payload.size_chart_text !== undefined) {
      formData.append('size_chart_text', payload.size_chart_text);
    }
    const data = await request<{ product?: unknown; asset?: Asset }>(`/api/products/${id}/assets`, {
      method: 'POST',
      body: formData,
    });
    return {
      asset: data.asset,
      product: data.product ? normalizeProduct(data.product) : undefined,
    };
  },

  async deleteAsset(productId: string, assetId: string): Promise<void> {
    await request(`/api/products/${productId}/assets/${assetId}`, { method: 'DELETE' });
  },

  async completeTask(productId: string, taskType: 'photos' | 'graphics'): Promise<Product> {
    const data = await request<unknown>(`/api/products/${productId}/tasks/${taskType}/complete`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return normalizeProduct(data);
  },

  async submitListing(
    productId: string,
    payload: { price: number; description: string; size_chart_text: string },
  ): Promise<Product> {
    const data = await request<unknown>(`/api/products/${productId}/listing`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizeProduct(data);
  },

  async reviewProduct(
    productId: string,
    decision: Extract<ReviewDecision, 'approved' | 'changes_requested'>,
    feedback_comment?: string,
  ): Promise<Product> {
    const data = await request<unknown>(`/api/products/${productId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, feedback_comment: feedback_comment ?? '' }),
    });
    return normalizeProduct(data);
  },

  async publishProduct(productId: string): Promise<Product> {
    const data = await request<unknown>(`/api/products/${productId}/publish`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return normalizeProduct(data);
  },

  async simulate24hReminder(reviewId: string): Promise<unknown> {
    return request(`/api/reviews/${reviewId}/simulate-24h`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async getNotifications(): Promise<Notification[]> {
    const data = await request<Notification[] | { notifications: Notification[] }>(
      '/api/notifications',
    );
    return Array.isArray(data) ? data : data.notifications ?? [];
  },

  async markNotificationRead(id: string): Promise<void> {
    await request(`/api/notifications/${id}/read`, { method: 'POST', body: JSON.stringify({}) });
  },

  async markAllNotificationsRead(): Promise<void> {
    await request('/api/notifications/read-all', { method: 'POST', body: JSON.stringify({}) });
  },

  async resetDemo(): Promise<void> {
    await request('/api/demo/reset', { method: 'POST', body: JSON.stringify({}) });
  },
};
