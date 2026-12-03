export type Role = 'Manager' | 'Photographer' | 'Graphics team' | 'Webmaster';

export type ProductStatus =
  | 'test'
  | 'canceled'
  | 'waiting_for_assets'
  | 'ready_for_listing'
  | 'in_review'
  | 'changes_requested'
  | 'approved'
  | 'published';

export type AssetType = 'photo' | 'sizechart' | 'graphics';

export type TaskType = 'photos' | 'graphics' | 'listing';

export type ReviewDecision = 'pending' | 'approved' | 'changes_requested';

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: Role;
}

export interface Asset {
  id: string;
  product_id: string;
  type: AssetType;
  file_name: string;
  file_url: string;
  drive_url: string;
  synced: boolean;
  uploaded_by: string;
  created_at: string;
}

export interface Task {
  id: string;
  product_id: string;
  role: Role;
  task_type: TaskType;
  is_done: boolean;
  completed_at: string | null;
}

export interface Review {
  id: string;
  product_id: string;
  requested_at: string;
  reminder_sent: boolean;
  decision: ReviewDecision;
  feedback_comment: string | null;
  reviewed_at: string | null;
}

export interface Product {
  id: string;
  name: string;
  price: number | null;
  dimensions: string;
  description: string;
  size_chart: string;
  test_approved: boolean | null;
  test_note: string | null;
  assets_synced: boolean;
  shopify_published: boolean;
  shopify_url: string | null;
  status: ProductStatus;
  created_at: string;
  assets?: Asset[];
  tasks?: Task[];
  reviews?: Review[];
  latest_review?: Review | null;
}

export interface Notification {
  id: string;
  recipient_id: string | null;
  recipient_role: Role | null;
  product_id: string | null;
  type: string;
  title: string;
  message: string;
  email_simulated: boolean;
  read: boolean;
  created_at: string;
}

export interface DemoAccount {
  role: Role;
  email: string;
  password: string;
  label: string;
  description: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    role: 'Manager',
    email: 'manager@fashion.cz',
    password: '1234',
    label: 'Manager',
    description: 'Správa produktů, testování, finální review a správa uživatelů',
  },
  {
    role: 'Photographer',
    email: 'fotograf@fashion.cz',
    password: '1234',
    label: 'Photographer',
    description: 'Focení produktů a nahrávání fotek na Google Drive',
  },
  {
    role: 'Graphics team',
    email: 'grafik@fashion.cz',
    password: '1234',
    label: 'Graphics team',
    description: 'Brand popisy, velikostní tabulky a grafické podklady',
  },
  {
    role: 'Webmaster',
    email: 'webmaster@fashion.cz',
    password: '1234',
    label: 'Webmaster',
    description: 'Synchronizace z Drive, příprava listingu a publikace na Shopify',
  },
];
