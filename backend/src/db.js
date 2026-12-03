import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(BACKEND_DIR, 'data');
export const UPLOADS_DIR = path.join(BACKEND_DIR, 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'db.json');

/**
 * Ensures required runtime directories (`data` and `uploads`) exist.
 */
export function ensureStorageDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

/**
 * Generates a unique identifier with the given prefix.
 */
export function generateId(prefix = 'id') {
  const shortUuid = crypto.randomUUID().split('-')[0];
  return `${prefix}-${Date.now().toString(36)}-${shortUuid}`;
}

/**
 * Builds the initial seed dataset for the fashion e-shop workflow demo.
 */
export function createSeedData() {
  const now = Date.now();
  const isoAgo = (hours) => new Date(now - hours * 60 * 60 * 1000).toISOString();

  const users = [
    {
      id: 'u-manager',
      name: 'Lukáš Kauler',
      email: 'manager@fashion.cz',
      password: '1234',
      role: 'Manager'
    },
    {
      id: 'u-photo',
      name: 'Petr Novák',
      email: 'fotograf@fashion.cz',
      password: '1234',
      role: 'Photographer'
    },
    {
      id: 'u-graph',
      name: 'Jaroslav Semerák',
      email: 'grafik@fashion.cz',
      password: '1234',
      role: 'Graphics team'
    },
    {
      id: 'u-web',
      name: 'Jana Dvořáková',
      email: 'webmaster@fashion.cz',
      password: '1234',
      role: 'Webmaster'
    }
  ];

  const products = [
    {
      id: 'p-1',
      name: 'Oversized Hoodie Black',
      price: 1490,
      dimensions: 'S-XL, délka 72 cm, šířka 60 cm',
      description: '',
      size_chart: '',
      test_approved: true,
      test_note: 'Kvalitní gramáž 420 gsm, testovací vzorek schválen.',
      assets_synced: false,
      shopify_published: false,
      shopify_url: null,
      status: 'waiting_for_assets',
      created_at: isoAgo(3)
    },
    {
      id: 'p-2',
      name: 'Cargo Pants Olive',
      price: 1890,
      dimensions: 'M-XL, pas 84 cm, délka 104 cm',
      description:
        'Moderní cargo kalhoty v olivovém odstínu ze 100% organické bavlny. Uvolněný střih s praktickými kapsami a nastavitelným pasem pro celodenní pohodlí.',
      size_chart:
        'M: pas 80 cm, délka 102 cm | L: pas 84 cm, délka 104 cm | XL: pas 88 cm, délka 106 cm',
      test_approved: true,
      test_note: 'Vzorek schválen bez připomínek.',
      assets_synced: true,
      shopify_published: false,
      shopify_url: null,
      status: 'in_review',
      created_at: isoAgo(8)
    }
  ];

  const assets = [
    {
      id: 'a-1',
      product_id: 'p-2',
      type: 'photo',
      file_name: 'cargo-pants-olive-studio.jpg',
      file_url: '',
      drive_url: 'https://drive.google.com/file/d/sim-a-1/view',
      synced: true,
      uploaded_by: 'u-photo',
      created_at: isoAgo(5)
    },
    {
      id: 'a-2',
      product_id: 'p-2',
      type: 'sizechart',
      file_name: 'cargo-pants-olive-sizechart.pdf',
      file_url: '',
      drive_url: 'https://drive.google.com/file/d/sim-a-2/view',
      synced: true,
      uploaded_by: 'u-graph',
      created_at: isoAgo(4)
    }
  ];

  const tasks = [
    {
      id: 't-1',
      product_id: 'p-1',
      role: 'Photographer',
      task_type: 'photos',
      is_done: false,
      completed_at: null
    },
    {
      id: 't-2',
      product_id: 'p-1',
      role: 'Graphics team',
      task_type: 'graphics',
      is_done: false,
      completed_at: null
    },
    {
      id: 't-3',
      product_id: 'p-1',
      role: 'Webmaster',
      task_type: 'listing',
      is_done: false,
      completed_at: null
    },
    {
      id: 't-4',
      product_id: 'p-2',
      role: 'Photographer',
      task_type: 'photos',
      is_done: true,
      completed_at: isoAgo(5)
    },
    {
      id: 't-5',
      product_id: 'p-2',
      role: 'Graphics team',
      task_type: 'graphics',
      is_done: true,
      completed_at: isoAgo(4)
    },
    {
      id: 't-6',
      product_id: 'p-2',
      role: 'Webmaster',
      task_type: 'listing',
      is_done: true,
      completed_at: isoAgo(2)
    }
  ];

  const reviews = [
    {
      id: 'r-1',
      product_id: 'p-2',
      requested_at: isoAgo(2),
      reminder_sent: false,
      decision: 'pending',
      feedback_comment: '',
      reviewed_at: null
    }
  ];

  const notifications = [
    {
      id: 'n-welcome-manager',
      recipient_id: 'u-manager',
      recipient_role: 'Manager',
      product_id: 'p-2',
      type: 'welcome',
      title: 'Vítejte v OMO Fashion Workflow',
      message:
        'Systém je připraven. Produkt "Cargo Pants Olive" čeká na schválení v Review page.',
      email_simulated: true,
      read: false,
      created_at: isoAgo(1)
    },
    {
      id: 'n-welcome-photo',
      recipient_id: 'u-photo',
      recipient_role: 'Photographer',
      product_id: 'p-1',
      type: 'welcome',
      title: 'Nový úkol: Nafocení produktu',
      message:
        'Produkt "Oversized Hoodie Black" prošel testem a čeká na nahrání fotografií.',
      email_simulated: true,
      read: false,
      created_at: isoAgo(1)
    },
    {
      id: 'n-welcome-graph',
      recipient_id: 'u-graph',
      recipient_role: 'Graphics team',
      product_id: 'p-1',
      type: 'welcome',
      title: 'Nový úkol: Grafika a popis',
      message:
        'Produkt "Oversized Hoodie Black" prošel testem a čeká na popis a size chart.',
      email_simulated: true,
      read: false,
      created_at: isoAgo(1)
    },
    {
      id: 'n-welcome-web',
      recipient_id: 'u-web',
      recipient_role: 'Webmaster',
      product_id: 'p-1',
      type: 'welcome',
      title: 'Přehled workflow připraven',
      message:
        'Produkt "Oversized Hoodie Black" čeká na podklady od fotografa a grafického týmu.',
      email_simulated: true,
      read: false,
      created_at: isoAgo(1)
    }
  ];

  return {
    users,
    products,
    assets,
    tasks,
    reviews,
    notifications
  };
}

/**
 * Atomically writes the database object to disk via a temporary file and rename.
 */
export function writeDb(db) {
  ensureStorageDirs();
  const payload = JSON.stringify(db, null, 2);
  const tmpPath = path.join(
    DATA_DIR,
    `.db.json.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`
  );
  fs.writeFileSync(tmpPath, payload, 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

/**
 * Reads the database from disk, initializing it with seed data if missing.
 */
export function readDb() {
  ensureStorageDirs();
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedData();
    writeDb(seed);
    return seed;
  }

  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const parsed = JSON.parse(raw);

  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    products: Array.isArray(parsed.products) ? parsed.products : [],
    assets: Array.isArray(parsed.assets) ? parsed.assets : [],
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : []
  };
}

/**
 * Resets the database back to the initial seed state.
 */
export function resetDb() {
  const seed = createSeedData();
  writeDb(seed);
  return seed;
}
