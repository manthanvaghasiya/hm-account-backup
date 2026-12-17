import webpush from 'web-push';
import { Subscription } from '../models/subscription.model.js';

let vapidConfigured = false;
function ensureVapid() {
  if (vapidConfigured) return true;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(
      'mailto:hariramcars@gmail.com',
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );
    vapidConfigured = true;
    return true;
  }
  return false;
}

/**
 * Best-effort admin Web Push alert. Never throws if push isn't configured.
 */
export async function notifyAdminPush({ title, body, url = '/admin/dashboard' }) {
  if (!ensureVapid()) return;
  try {
    const subscriptions = await Subscription.find().lean();
    if (!subscriptions.length) return;
    const payload = JSON.stringify({ title, body, url });
    await Promise.all(
      subscriptions.map((sub) =>
        webpush.sendNotification(sub, payload).catch((err) => {
          if (err.statusCode === 410 || err.statusCode === 404) {
            return Subscription.deleteOne({ _id: sub._id });
          }
          return null;
        })
      )
    );
  } catch (err) {
    console.warn('Admin push notify skipped:', err.message);
  }
}
