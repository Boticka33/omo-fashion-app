import nodemailer from 'nodemailer';
import { generateId, readDb, writeDb } from './db.js';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const REMINDER_CHECK_INTERVAL_MS = 30000;

let cachedTransporter = null;

/**
 * Returns true if all required SMTP environment variables are configured.
 */
function hasSmtpConfig() {
  return Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  );
}

/**
 * Lazily initializes and caches a Nodemailer transporter when SMTP is configured.
 */
function getTransporter() {
  if (!hasSmtpConfig()) {
    return null;
  }

  if (!cachedTransporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }

  return cachedTransporter;
}

/**
 * Sends an e-mail via SMTP when configured; otherwise simulates sending safely.
 */
export async function sendOptionalEmail({ to, subject, text }) {
  if (!to || !hasSmtpConfig()) {
    return { sent: false, simulated: true };
  }

  try {
    const transporter = getTransporter();
    if (!transporter) {
      return { sent: false, simulated: true };
    }

    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text
    });

    return { sent: true, simulated: false };
  } catch (err) {
    console.warn('[reminders] Optional email failed, falling back to simulation:', err.message);
    return { sent: false, simulated: true };
  }
}

/**
 * Creates in-app notification(s) for a specific user or all users with a role,
 * and triggers background optional e-mail dispatch.
 */
export function createNotification(
  db,
  { recipientRole = null, recipientId = null, productId = null, type = 'info', title, message }
) {
  let recipients = [];

  if (recipientId) {
    const found = db.users.find((u) => u.id === recipientId);
    recipients = found ? [found] : [{ id: recipientId, role: recipientRole, email: null }];
  } else if (recipientRole) {
    const matched = db.users.filter((u) => u.role === recipientRole);
    recipients =
      matched.length > 0 ? matched : [{ id: null, role: recipientRole, email: null }];
  } else {
    recipients = [{ id: null, role: null, email: null }];
  }

  const created = [];
  const timestamp = new Date().toISOString();

  for (const recipient of recipients) {
    const notification = {
      id: generateId('n'),
      recipient_id: recipient.id || null,
      recipient_role: recipient.role || recipientRole || null,
      product_id: productId || null,
      type,
      title,
      message,
      email_simulated: true,
      read: false,
      created_at: timestamp
    };

    db.notifications.push(notification);
    created.push(notification);

    if (recipient.email) {
      void sendOptionalEmail({
        to: recipient.email,
        subject: title,
        text: message
      });
    }
  }

  return created;
}

/**
 * Checks pending reviews older than 24 hours and sends Automatic reminders to Managers.
 */
export function checkOverdueReviews() {
  const db = readDb();
  const now = Date.now();
  let sentCount = 0;

  for (const review of db.reviews) {
    if (review.decision !== 'pending' || review.reminder_sent) {
      continue;
    }

    const requestedMs = new Date(review.requested_at).getTime();
    if (Number.isNaN(requestedMs) || now - requestedMs < TWENTY_FOUR_HOURS_MS) {
      continue;
    }

    review.reminder_sent = true;
    const product = db.products.find((p) => p.id === review.product_id);
    const productName = product ? product.name : review.product_id;

    createNotification(db, {
      recipientRole: 'Manager',
      productId: review.product_id,
      type: 'automatic_reminder',
      title: 'Automatic reminder: Review čeká déle než 24 hodin',
      message: `Produkt "${productName}" čeká na vaše schválení v Review page již více než 24 hodin.`
    });

    sentCount += 1;
  }

  if (sentCount > 0) {
    writeDb(db);
  }

  return sentCount;
}

/**
 * Starts the periodic background check for overdue product reviews.
 */
export function startReminderScheduler() {
  return setInterval(() => {
    try {
      checkOverdueReviews();
    } catch (err) {
      console.error('[reminders] Error during checkOverdueReviews:', err);
    }
  }, REMINDER_CHECK_INTERVAL_MS);
}
