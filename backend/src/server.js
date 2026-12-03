import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import {
  BACKEND_DIR,
  UPLOADS_DIR,
  generateId,
  readDb,
  resetDb,
  writeDb
} from './db.js';
import {
  checkOverdueReviews,
  createNotification,
  startReminderScheduler
} from './reminders.js';

const PORT = Number(process.env.PORT) || 4000;
const VALID_ROLES = ['Manager', 'Photographer', 'Graphics team', 'Webmaster'];
const VALID_ASSET_TYPES = ['photo', 'sizechart', 'graphics'];
const ALLOWED_UPLOAD_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;
const FRONTEND_DIST_DIR = path.resolve(BACKEND_DIR, '../frontend/dist');
const FRONTEND_INDEX = path.join(FRONTEND_DIST_DIR, 'index.html');

const app = express();
app.use(cors());
app.use(express.json());

// Ensure database & uploads directory exist on boot
readDb();

// Serve uploaded asset files
app.use('/uploads', express.static(UPLOADS_DIR));

// Configure Multer disk storage for simulated Google Drive uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path
      .basename(file.originalname, ext)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 48);
    const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    cb(null, `${base || 'asset'}-${uniqueSuffix}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      const err = new Error(
        'Nepodporovaný formát souboru. Povolené formáty: .jpg, .jpeg, .png, .webp, .pdf'
      );
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  }
});

function sanitizeUser(user) {
  if (!user) return null;
  const { id, name, email, role } = user;
  return { id, name, email, role };
}

function enrichProduct(db, product) {
  const assets = db.assets.filter((a) => a.product_id === product.id);
  const tasks = db.tasks.filter((t) => t.product_id === product.id);
  const reviews = db.reviews
    .filter((r) => r.product_id === product.id)
    .sort((a, b) => new Date(b.requested_at) - new Date(a.requested_at));
  const latest_review = reviews[0] || null;

  return {
    ...product,
    assets,
    tasks,
    reviews,
    latest_review
  };
}

function createSlug(text) {
  const normalized = String(text || 'product')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'product';
}

function removeUploadedFileIfExists(fileUrl) {
  if (!fileUrl || !fileUrl.startsWith('/uploads/')) return;
  const filename = path.basename(fileUrl);
  const fullPath = path.join(UPLOADS_DIR, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

// Auth middleware: attaches req.user from x-user-id header or userId query param
app.use((req, _res, next) => {
  const userId = req.headers['x-user-id'] || req.query.userId;
  if (userId) {
    const db = readDb();
    req.user = db.users.find((u) => u.id === String(userId)) || null;
  } else {
    req.user = null;
  }
  next();
});

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: 'Neautorizovaný přístup. Přihlaste se prosím (chybí platné x-user-id).'
    });
  }
  return next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Neautorizovaný přístup. Přihlaste se prosím.'
      });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Přístup odepřen. Akce vyžaduje roli: ${roles.join(' nebo ')}.`
      });
    }
    return next();
  };
}

// ---------------------------------------------------------------------------
// Health & Auth
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'omo-fashion-backend',
    timestamp: new Date().toISOString()
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Zadejte e-mail i heslo.' });
  }

  const db = readDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === normalizedEmail && u.password === String(password)
  );

  if (!user) {
    return res.status(401).json({ error: 'Neplatný e-mail nebo heslo.' });
  }

  return res.json({ user: sanitizeUser(user) });
});

// ---------------------------------------------------------------------------
// Users CRUD (Manager only)
// ---------------------------------------------------------------------------

app.get('/api/users', requireAuth, requireRole('Manager'), (_req, res) => {
  const db = readDb();
  res.json(db.users.map(sanitizeUser));
});

app.post('/api/users', requireAuth, requireRole('Manager'), (req, res) => {
  const { name, email, password, role } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Jméno uživatele je povinné.' });
  }
  if (!email || !String(email).trim()) {
    return res.status(400).json({ error: 'E-mail uživatele je povinný.' });
  }
  if (!VALID_ROLES.includes(role)) {
    return res.status(400).json({
      error: `Neplatná role. Povolené role: ${VALID_ROLES.join(', ')}.`
    });
  }

  const db = readDb();
  const normalizedEmail = String(email).trim().toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return res.status(409).json({ error: 'Uživatel s tímto e-mailem již existuje.' });
  }

  const newUser = {
    id: generateId('u'),
    name: String(name).trim(),
    email: normalizedEmail,
    password: password && String(password).trim() ? String(password) : '1234',
    role
  };

  db.users.push(newUser);
  writeDb(db);
  return res.status(201).json(sanitizeUser(newUser));
});

app.put('/api/users/:id', requireAuth, requireRole('Manager'), (req, res) => {
  const { id } = req.params;
  const { name, email, password, role } = req.body || {};

  const db = readDb();
  const user = db.users.find((u) => u.id === id);
  if (!user) {
    return res.status(404).json({ error: 'Uživatel nenalezen.' });
  }

  if (role !== undefined) {
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({
        error: `Neplatná role. Povolené role: ${VALID_ROLES.join(', ')}.`
      });
    }
    if (user.role === 'Manager' && role !== 'Manager') {
      const managersCount = db.users.filter((u) => u.role === 'Manager').length;
      if (managersCount <= 1) {
        return res.status(400).json({
          error: 'Nelze změnit roli posledního uživatele s rolí Manager.'
        });
      }
    }
    user.role = role;
  }

  if (email !== undefined) {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!normalizedEmail) {
      return res.status(400).json({ error: 'E-mail nesmí být prázdný.' });
    }
    const duplicate = db.users.some(
      (u) => u.id !== id && u.email.toLowerCase() === normalizedEmail
    );
    if (duplicate) {
      return res.status(409).json({ error: 'E-mail je již používán jiným uživatelem.' });
    }
    user.email = normalizedEmail;
  }

  if (name !== undefined) {
    if (!String(name).trim()) {
      return res.status(400).json({ error: 'Jméno nesmí být prázdné.' });
    }
    user.name = String(name).trim();
  }

  if (password !== undefined && String(password).trim()) {
    user.password = String(password);
  }

  writeDb(db);
  return res.json(sanitizeUser(user));
});

app.delete('/api/users/:id', requireAuth, requireRole('Manager'), (req, res) => {
  const { id } = req.params;
  const db = readDb();
  const index = db.users.findIndex((u) => u.id === id);

  if (index === -1) {
    return res.status(404).json({ error: 'Uživatel nenalezen.' });
  }

  const targetUser = db.users[index];
  if (targetUser.role === 'Manager') {
    const managersCount = db.users.filter((u) => u.role === 'Manager').length;
    if (managersCount <= 1) {
      return res.status(400).json({
        error: 'Nelze smazat posledního uživatele s rolí Manager.'
      });
    }
  }

  db.users.splice(index, 1);
  writeDb(db);
  return res.json({ deleted: true, id });
});

// ---------------------------------------------------------------------------
// Products CRUD
// ---------------------------------------------------------------------------

app.get('/api/products', requireAuth, (_req, res) => {
  const db = readDb();
  const sorted = [...db.products].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );
  res.json(sorted.map((p) => enrichProduct(db, p)));
});

app.get('/api/products/:id', requireAuth, (req, res) => {
  const db = readDb();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ error: 'Produkt nenalezen.' });
  }
  return res.json(enrichProduct(db, product));
});

app.post('/api/products', requireAuth, requireRole('Manager'), (req, res) => {
  const { name, price, dimensions, description, size_chart } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Název produktu je povinný.' });
  }

  let numericPrice = null;
  if (price !== undefined && price !== null && price !== '') {
    numericPrice = Number(price);
    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ error: 'Cena musí být nezáporné číslo.' });
    }
  }

  const db = readDb();
  const product = {
    id: generateId('p'),
    name: String(name).trim(),
    price: numericPrice,
    dimensions: dimensions ? String(dimensions).trim() : '',
    description: description ? String(description).trim() : '',
    size_chart: size_chart ? String(size_chart).trim() : '',
    test_approved: null,
    test_note: '',
    assets_synced: false,
    shopify_published: false,
    shopify_url: null,
    status: 'test',
    created_at: new Date().toISOString()
  };

  db.products.push(product);
  writeDb(db);
  return res.status(201).json(enrichProduct(db, product));
});

app.put('/api/products/:id', requireAuth, requireRole('Manager', 'Webmaster'), (req, res) => {
  const db = readDb();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ error: 'Produkt nenalezen.' });
  }

  const { name, price, dimensions, description, size_chart, size_chart_text } =
    req.body || {};

  if (req.user.role === 'Manager') {
    if (name !== undefined) {
      if (!String(name).trim()) {
        return res.status(400).json({ error: 'Název produktu nesmí být prázdný.' });
      }
      product.name = String(name).trim();
    }
    if (dimensions !== undefined) {
      product.dimensions = String(dimensions).trim();
    }
  }

  if (price !== undefined) {
    if (price === null || price === '') {
      product.price = null;
    } else {
      const numericPrice = Number(price);
      if (Number.isNaN(numericPrice) || numericPrice < 0) {
        return res.status(400).json({ error: 'Cena musí být nezáporné číslo.' });
      }
      product.price = numericPrice;
    }
  }

  if (description !== undefined) {
    product.description = String(description);
  }

  const incomingSizeChart =
    size_chart_text !== undefined ? size_chart_text : size_chart;
  if (incomingSizeChart !== undefined) {
    product.size_chart = String(incomingSizeChart);
  }

  writeDb(db);
  return res.json(enrichProduct(db, product));
});

app.delete('/api/products/:id', requireAuth, requireRole('Manager'), (req, res) => {
  const { id } = req.params;
  const db = readDb();
  const index = db.products.findIndex((p) => p.id === id);

  if (index === -1) {
    return res.status(404).json({ error: 'Produkt nenalezen.' });
  }

  const productAssets = db.assets.filter((a) => a.product_id === id);
  for (const asset of productAssets) {
    removeUploadedFileIfExists(asset.file_url);
  }

  db.products.splice(index, 1);
  db.assets = db.assets.filter((a) => a.product_id !== id);
  db.tasks = db.tasks.filter((t) => t.product_id !== id);
  db.reviews = db.reviews.filter((r) => r.product_id !== id);
  db.notifications = db.notifications.filter((n) => n.product_id !== id);

  writeDb(db);
  return res.json({ deleted: true, id });
});

// ---------------------------------------------------------------------------
// TO-BE Workflow Endpoints
// ---------------------------------------------------------------------------

// 1. Manager: Test product (approve or cancel)
app.post('/api/products/:id/test', requireAuth, requireRole('Manager'), (req, res) => {
  const { approved, note } = req.body || {};
  if (typeof approved !== 'boolean') {
    return res.status(400).json({ error: 'Pole "approved" musí být boolean (true/false).' });
  }

  const db = readDb();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ error: 'Produkt nenalezen.' });
  }
  if (product.status !== 'test') {
    return res.status(400).json({
      error: `Produkt nelze testovat ve stavu "${product.status}".`
    });
  }

  product.test_approved = approved;
  product.test_note = note ? String(note).trim() : '';

  if (!approved) {
    product.status = 'canceled';
    writeDb(db);
    return res.json(enrichProduct(db, product));
  }

  product.status = 'waiting_for_assets';

  const existingTaskTypes = new Set(
    db.tasks.filter((t) => t.product_id === product.id).map((t) => t.task_type)
  );

  const taskDefinitions = [
    { role: 'Photographer', task_type: 'photos' },
    { role: 'Graphics team', task_type: 'graphics' },
    { role: 'Webmaster', task_type: 'listing' }
  ];

  for (const def of taskDefinitions) {
    if (!existingTaskTypes.has(def.task_type)) {
      db.tasks.push({
        id: generateId('t'),
        product_id: product.id,
        role: def.role,
        task_type: def.task_type,
        is_done: false,
        completed_at: null
      });
    }
  }

  createNotification(db, {
    recipientRole: 'Photographer',
    productId: product.id,
    type: 'task_assigned',
    title: 'Nový produkt ke zpracování: Fotografie',
    message: `Produkt "${product.name}" prošel testem. Nahrajte prosím produktové fotografie.`
  });

  createNotification(db, {
    recipientRole: 'Graphics team',
    productId: product.id,
    type: 'task_assigned',
    title: 'Nový produkt ke zpracování: Grafika a popis',
    message: `Produkt "${product.name}" prošel testem. Připravte prosím popis a size chart.`
  });

  createNotification(db, {
    recipientRole: 'Webmaster',
    productId: product.id,
    type: 'task_assigned',
    title: 'Nový produkt schválen v testu',
    message: `Produkt "${product.name}" čeká na podklady od fotografa a grafického týmu.`
  });

  writeDb(db);
  return res.json(enrichProduct(db, product));
});

// 2. Photographer / Graphics team: Upload assets & optional text fields
app.post(
  '/api/products/:id/assets',
  requireAuth,
  requireRole('Photographer', 'Graphics team', 'Manager'),
  upload.single('file'),
  (req, res) => {
    const db = readDb();
    const product = db.products.find((p) => p.id === req.params.id);

    if (!product) {
      if (req.file) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(404).json({ error: 'Produkt nenalezen.' });
    }

    const { type, description, size_chart_text } = req.body || {};
    let createdAsset = null;

    if (req.file) {
      const defaultType = req.user.role === 'Photographer' ? 'photo' : 'graphics';
      const assetType = type || defaultType;

      if (!VALID_ASSET_TYPES.includes(assetType)) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({
          error: `Neplatný typ assetu. Povolené hodnoty: ${VALID_ASSET_TYPES.join(', ')}.`
        });
      }

      const assetId = generateId('a');
      createdAsset = {
        id: assetId,
        product_id: product.id,
        type: assetType,
        file_name: req.file.originalname,
        file_url: `/uploads/${req.file.filename}`,
        drive_url: `https://drive.google.com/file/d/sim-${assetId}/view`,
        synced: false,
        uploaded_by: req.user.id,
        created_at: new Date().toISOString()
      };

      db.assets.push(createdAsset);
    }

    const hasDescription = description !== undefined;
    const hasSizeChart = size_chart_text !== undefined;

    if (hasDescription) {
      product.description = String(description);
    }
    if (hasSizeChart) {
      product.size_chart = String(size_chart_text);
    }

    if (!req.file && !hasDescription && !hasSizeChart) {
      return res.status(400).json({
        error: 'Je nutné nahrát soubor nebo vyplnit popis / size chart.'
      });
    }

    writeDb(db);
    return res.status(201).json({
      asset: createdAsset,
      product: enrichProduct(db, product)
    });
  }
);

// Delete uploaded asset before task completion
app.delete(
  '/api/products/:id/assets/:assetId',
  requireAuth,
  requireRole('Photographer', 'Graphics team', 'Manager'),
  (req, res) => {
    const { id, assetId } = req.params;
    const db = readDb();
    const product = db.products.find((p) => p.id === id);

    if (!product) {
      return res.status(404).json({ error: 'Produkt nenalezen.' });
    }

    const assetIndex = db.assets.findIndex(
      (a) => a.id === assetId && a.product_id === id
    );
    if (assetIndex === -1) {
      return res.status(404).json({ error: 'Asset nenalezen.' });
    }

    const asset = db.assets[assetIndex];
    const photosTask = db.tasks.find(
      (t) => t.product_id === id && t.task_type === 'photos'
    );
    const graphicsTask = db.tasks.find(
      (t) => t.product_id === id && t.task_type === 'graphics'
    );

    if (asset.type === 'photo' && photosTask?.is_done) {
      return res.status(400).json({
        error: 'Nelze smazat fotografii po dokončení úkolu fotografa.'
      });
    }
    if (
      (asset.type === 'sizechart' || asset.type === 'graphics') &&
      graphicsTask?.is_done
    ) {
      return res.status(400).json({
        error: 'Nelze smazat grafický soubor po dokončení úkolu grafického týmu.'
      });
    }

    removeUploadedFileIfExists(asset.file_url);
    db.assets.splice(assetIndex, 1);
    writeDb(db);

    return res.json({
      deleted: true,
      id: assetId,
      product: enrichProduct(db, product)
    });
  }
);

// 3. Photographer / Graphics team: Complete task + automatic sync when both done
app.post('/api/products/:id/tasks/:taskType/complete', requireAuth, (req, res) => {
  const { id, taskType } = req.params;
  if (taskType !== 'photos' && taskType !== 'graphics') {
    return res.status(400).json({
      error: 'Neplatný typ úkolu. Povolené hodnoty: photos, graphics.'
    });
  }

  if (taskType === 'photos' && !['Photographer', 'Manager'].includes(req.user.role)) {
    return res.status(403).json({
      error: 'Úkol "photos" může dokončit pouze role Photographer.'
    });
  }
  if (
    taskType === 'graphics' &&
    !['Graphics team', 'Manager'].includes(req.user.role)
  ) {
    return res.status(403).json({
      error: 'Úkol "graphics" může dokončit pouze role Graphics team.'
    });
  }

  const db = readDb();
  const product = db.products.find((p) => p.id === id);
  if (!product) {
    return res.status(404).json({ error: 'Produkt nenalezen.' });
  }

  const task = db.tasks.find((t) => t.product_id === id && t.task_type === taskType);
  if (!task) {
    return res.status(404).json({ error: 'Úkol pro tento produkt nebyl nalezen.' });
  }
  if (task.is_done) {
    return res.status(400).json({ error: 'Tento úkol je již dokončen.' });
  }

  const productAssets = db.assets.filter((a) => a.product_id === id);

  if (taskType === 'photos') {
    const hasPhoto = productAssets.some((a) => a.type === 'photo');
    if (!hasPhoto) {
      return res.status(400).json({
        error: 'Před dokončením úkolu je nutné nahrát alespoň 1 fotografii (type: photo).'
      });
    }

    task.is_done = true;
    task.completed_at = new Date().toISOString();

    createNotification(db, {
      recipientRole: 'Webmaster',
      productId: product.id,
      type: 'alert_photo_ready',
      title: 'alert: photo ready',
      message: `Fotograf dokončil focení produktu "${product.name}" (Send completion alert).`
    });
  } else {
    const hasDescription = Boolean(product.description && product.description.trim());
    const hasSizeChartText = Boolean(product.size_chart && product.size_chart.trim());
    const hasGraphicsOrSizeChartAsset = productAssets.some(
      (a) => a.type === 'sizechart' || a.type === 'graphics'
    );

    if (!hasDescription || (!hasSizeChartText && !hasGraphicsOrSizeChartAsset)) {
      return res.status(400).json({
        error:
          'Před dokončením úkolu musí být vyplněn popis produktu a size chart (text nebo soubor).'
      });
    }

    task.is_done = true;
    task.completed_at = new Date().toISOString();

    createNotification(db, {
      recipientRole: 'Webmaster',
      productId: product.id,
      type: 'alert_assets_ready',
      title: 'alert: assets ready',
      message: `Grafický tým dokončil podklady a popis pro "${product.name}" (Send completion alert).`
    });
  }

  // Check if both photos & graphics tasks are completed -> automatic Google Drive sync
  const photosTask = db.tasks.find((t) => t.product_id === id && t.task_type === 'photos');
  const graphicsTask = db.tasks.find(
    (t) => t.product_id === id && t.task_type === 'graphics'
  );

  if (photosTask?.is_done && graphicsTask?.is_done) {
    for (const asset of db.assets) {
      if (asset.product_id === id) {
        asset.synced = true;
      }
    }
    product.assets_synced = true;
    if (product.status === 'waiting_for_assets') {
      product.status = 'ready_for_listing';
    }

    createNotification(db, {
      recipientRole: 'Webmaster',
      productId: product.id,
      type: 'assets_synced',
      title: 'Sync files directly from connected storage dokončen',
      message: `Všechny soubory pro "${product.name}" byly automaticky synchronizovány z Google Drive. Můžete vytvořit listing.`
    });
  }

  writeDb(db);
  return res.json(enrichProduct(db, product));
});

// 4. Webmaster: Create / Update listing & Send review request
app.post(
  '/api/products/:id/listing',
  requireAuth,
  requireRole('Webmaster', 'Manager'),
  (req, res) => {
    const db = readDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Produkt nenalezen.' });
    }

    if (!['ready_for_listing', 'changes_requested'].includes(product.status)) {
      return res.status(400).json({
        error: `Listing nelze odeslat ke schválení ze stavu "${product.status}".`
      });
    }

    if (!product.assets_synced) {
      return res.status(400).json({
        error: 'Podklady ještě nebyly synchronizovány z připojeného úložiště.'
      });
    }

    const { price, description, size_chart_text, size_chart } = req.body || {};

    if (price !== undefined) {
      const numericPrice = Number(price);
      if (Number.isNaN(numericPrice) || numericPrice < 0) {
        return res.status(400).json({ error: 'Cena musí být nezáporné číslo.' });
      }
      product.price = numericPrice;
    }

    if (description !== undefined) {
      product.description = String(description).trim();
    }

    const incomingSizeChart =
      size_chart_text !== undefined ? size_chart_text : size_chart;
    if (incomingSizeChart !== undefined) {
      product.size_chart = String(incomingSizeChart).trim();
    }

    const hasPhoto = db.assets.some(
      (a) => a.product_id === product.id && a.type === 'photo'
    );
    if (!hasPhoto && !(product.assets_synced && product.description)) {
      return res.status(400).json({
        error: 'Produkt musí obsahovat alespoň jednu fotografii.'
      });
    }

    if (!product.description || !product.description.trim()) {
      return res.status(400).json({
        error: 'Popis produktu nesmí být prázdný.'
      });
    }

    const listingTask = db.tasks.find(
      (t) => t.product_id === product.id && t.task_type === 'listing'
    );
    if (listingTask) {
      listingTask.is_done = true;
      listingTask.completed_at = new Date().toISOString();
    } else {
      db.tasks.push({
        id: generateId('t'),
        product_id: product.id,
        role: 'Webmaster',
        task_type: 'listing',
        is_done: true,
        completed_at: new Date().toISOString()
      });
    }

    product.status = 'in_review';

    const review = {
      id: generateId('r'),
      product_id: product.id,
      requested_at: new Date().toISOString(),
      reminder_sent: false,
      decision: 'pending',
      feedback_comment: '',
      reviewed_at: null
    };
    db.reviews.push(review);

    createNotification(db, {
      recipientRole: 'Manager',
      productId: product.id,
      type: 'review_request',
      title: 'Send review request: Produkt připraven ke kontrole',
      message: `Webmaster připravil listing pro "${product.name}" a žádá o finální review.`
    });

    writeDb(db);
    return res.json(enrichProduct(db, product));
  }
);

// 5. Manager: Review decision (Send approval / Request changes)
app.post('/api/products/:id/review', requireAuth, requireRole('Manager'), (req, res) => {
  const { decision, feedback_comment } = req.body || {};
  if (!['approved', 'changes_requested'].includes(decision)) {
    return res.status(400).json({
      error: 'Neplatné rozhodnutí. Povolené hodnoty: approved, changes_requested.'
    });
  }

  const db = readDb();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ error: 'Produkt nenalezen.' });
  }

  if (product.status !== 'in_review') {
    return res.status(400).json({
      error: `Review nelze provést ve stavu "${product.status}".`
    });
  }

  const comment = feedback_comment ? String(feedback_comment).trim() : '';
  if (decision === 'changes_requested' && !comment) {
    return res.status(400).json({
      error: 'Při zamítnutí (Request changes) je povinný komentář se zpětnou vazbou.'
    });
  }

  const pendingReviews = db.reviews
    .filter((r) => r.product_id === product.id && r.decision === 'pending')
    .sort((a, b) => new Date(b.requested_at) - new Date(a.requested_at));

  const targetReview = pendingReviews[0];
  const nowIso = new Date().toISOString();

  if (targetReview) {
    targetReview.decision = decision;
    targetReview.feedback_comment = comment;
    targetReview.reviewed_at = nowIso;
  } else {
    db.reviews.push({
      id: generateId('r'),
      product_id: product.id,
      requested_at: nowIso,
      reminder_sent: false,
      decision,
      feedback_comment: comment,
      reviewed_at: nowIso
    });
  }

  if (decision === 'approved') {
    product.status = 'approved';
    createNotification(db, {
      recipientRole: 'Webmaster',
      productId: product.id,
      type: 'review_approved',
      title: 'Send approval: Produkt schválen',
      message: `Manager schválil listing produktu "${product.name}". Nyní jej můžete publikovat na Shopify.`
    });
  } else {
    product.status = 'changes_requested';
    const listingTask = db.tasks.find(
      (t) => t.product_id === product.id && t.task_type === 'listing'
    );
    if (listingTask) {
      listingTask.is_done = false;
      listingTask.completed_at = null;
    }
    createNotification(db, {
      recipientRole: 'Webmaster',
      productId: product.id,
      type: 'changes_requested',
      title: 'Request changes: Požadovány úpravy listingu',
      message: `Manager vrátil produkt "${product.name}" k úpravě: ${comment}`
    });
  }

  writeDb(db);
  return res.json(enrichProduct(db, product));
});

// 6. Webmaster: Publish product to simulated Shopify
app.post(
  '/api/products/:id/publish',
  requireAuth,
  requireRole('Webmaster', 'Manager'),
  (req, res) => {
    const db = readDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Produkt nenalezen.' });
    }

    if (product.status !== 'approved') {
      return res.status(400).json({
        error: 'Publikovat na Shopify lze pouze produkt schválený Managerem (stav "approved").'
      });
    }

    const slug = createSlug(product.name);
    product.shopify_published = true;
    product.shopify_url = `https://fashion-eshop.myshopify.com/products/${slug}`;
    product.status = 'published';

    createNotification(db, {
      recipientRole: 'Manager',
      productId: product.id,
      type: 'product_published',
      title: 'Produkt publikován na Shopify',
      message: `Webmaster publikoval produkt "${product.name}" na e-shop (${product.shopify_url}).`
    });

    writeDb(db);
    return res.json(enrichProduct(db, product));
  }
);

// 7. Simulate +24h on a pending review to trigger Automatic reminder
app.post('/api/reviews/:id/simulate-24h', requireAuth, (req, res) => {
  const db = readDb();
  const review = db.reviews.find((r) => r.id === req.params.id);
  if (!review) {
    return res.status(404).json({ error: 'Review záznam nenalezen.' });
  }

  if (review.decision !== 'pending') {
    return res.status(400).json({
      error: 'Simulovat +24h lze pouze u čekajícího review (decision: "pending").'
    });
  }

  review.requested_at = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  review.reminder_sent = false;
  writeDb(db);

  const remindersSent = checkOverdueReviews();
  const updatedDb = readDb();
  const updatedReview = updatedDb.reviews.find((r) => r.id === req.params.id);
  const product = updatedDb.products.find((p) => p.id === updatedReview.product_id);

  return res.json({
    simulated: true,
    reminders_sent: remindersSent,
    review: updatedReview,
    product: product ? enrichProduct(updatedDb, product) : null
  });
});

// ---------------------------------------------------------------------------
// Notifications & Demo Reset
// ---------------------------------------------------------------------------

function matchesRecipient(notification, user) {
  if (notification.recipient_id) {
    return notification.recipient_id === user.id;
  }
  if (notification.recipient_role) {
    return notification.recipient_role === user.role;
  }
  return true;
}

app.get('/api/notifications', requireAuth, (req, res) => {
  const db = readDb();
  const items = db.notifications
    .filter((n) => matchesRecipient(n, req.user))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  res.json(items);
});

app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  const db = readDb();
  const notification = db.notifications.find((n) => n.id === req.params.id);
  if (!notification) {
    return res.status(404).json({ error: 'Notifikace nenalezena.' });
  }
  if (!matchesRecipient(notification, req.user)) {
    return res.status(403).json({ error: 'Tato notifikace nepatří přihlášenému uživateli.' });
  }

  notification.read = true;
  writeDb(db);
  return res.json(notification);
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  const db = readDb();
  let updated = 0;

  for (const notification of db.notifications) {
    if (matchesRecipient(notification, req.user) && !notification.read) {
      notification.read = true;
      updated += 1;
    }
  }

  if (updated > 0) {
    writeDb(db);
  }
  return res.json({ updated });
});

app.post('/api/demo/reset', (_req, res) => {
  const db = resetDb();
  res.json({
    reset: true,
    products_count: db.products.length,
    users_count: db.users.length
  });
});

// ---------------------------------------------------------------------------
// Frontend static hosting (production / Render) & Error Handling
// ---------------------------------------------------------------------------

if (fs.existsSync(FRONTEND_INDEX)) {
  app.use(express.static(FRONTEND_DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    return res.sendFile(FRONTEND_INDEX);
  });
}

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'Soubor je příliš velký. Maximální povolená velikost je 10 MB.'
      });
    }
    return res.status(400).json({ error: `Chyba při nahrávání souboru: ${err.message}` });
  }

  const status = err.status || 500;
  return res.status(status).json({
    error: err.message || 'Interní chyba serveru.'
  });
});

startReminderScheduler();

app.listen(PORT, () => {
  console.log(`OMO Fashion Backend listening on http://localhost:${PORT}`);
});

export { app };
