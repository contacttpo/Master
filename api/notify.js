/* Sends phone notifications (Web Push) to the students who turned them on.
 *
 * Called ONLY by your Apps Script (never by a browser): it posts the message and the list of
 * subscribed phones here, and this function delivers them. It needs three environment variables
 * in Vercel (Project > Settings > Environment Variables):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY   — made once with vapid-key-generator.html
 *   NOTIFY_SECRET                         — any long random text; the same value is stored in Apps Script
 * Optional: VAPID_SUBJECT  (a mailto: address, default below)
 */
const webpush = require('web-push');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  const secret = process.env.NOTIFY_SECRET;
  if (!secret || body.secret !== secret) return res.status(401).json({ error: 'Not allowed' });
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return res.status(500).json({ error: 'VAPID keys are not set in Vercel' });
  }

  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:contact.tpo@gmail.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );

  const note = body.notification || {};
  const payload = JSON.stringify({
    title: String(note.title || 'Placement Notice Board').slice(0, 120),
    body: String(note.body || '').slice(0, 300),
    tag: String(note.tag || 'notice-update').slice(0, 80),
    url: String(note.url || '/?page=notice&source=notification').slice(0, 300)
  });

  const subs = Array.isArray(body.subscriptions) ? body.subscriptions.slice(0, 200) : [];
  const results = await Promise.all(subs.map(async function (s) {
    try {
      await webpush.sendNotification(s.subscription, payload, { TTL: 60 * 60 * 24, urgency: 'high' });
      return { endpoint: s.endpoint, status: 201 };
    } catch (err) {
      // 404 / 410 = the student uninstalled the app or turned notifications off: Apps Script removes them.
      return { endpoint: s.endpoint, status: (err && err.statusCode) || 0 };
    }
  }));

  return res.status(200).json({ results: results });
};
