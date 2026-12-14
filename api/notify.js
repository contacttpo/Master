/* Sends phone notifications (Web Push) to the students who turned them on.
 *
 * Called ONLY by your Apps Script (never by a browser): it posts the message and the list of
 * subscribed phones here, and this function delivers them. It needs three environment variables
 * in Vercel (Project > Settings > Environment Variables):
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY   — made once with vapid-key-generator.html
 *   NOTIFY_SECRET                         — any long random text; the same value is stored in Apps Script
 * Optional: VAPID_SUBJECT  (a mailto: address, default below)
 *
 * It also needs "web-push" listed in package.json (see package.json next to this project).
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  const secret = String(process.env.NOTIFY_SECRET || '').trim();
  if (!secret || String(body.secret || '').trim() !== secret) return res.status(401).json({ error: 'Not allowed' });

  const pub = String(process.env.VAPID_PUBLIC_KEY || '').replace(/[\s"']/g, '');
  const priv = String(process.env.VAPID_PRIVATE_KEY || '').replace(/[\s"']/g, '');
  if (!pub || !priv) {
    return res.status(500).json({ error: 'VAPID keys are not set in Vercel (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY). Add them and redeploy.' });
  }

  // Loaded here (not at the top) so a missing package is reported clearly instead of crashing the function.
  let webpush;
  try { webpush = require('web-push'); }
  catch (e) {
    return res.status(500).json({ error: 'The "web-push" package is not installed. Add package.json with web-push to the project root and redeploy. (' + e.message + ')' });
  }

  try {
    webpush.setVapidDetails(
      String(process.env.VAPID_SUBJECT || 'mailto:contact.tpo@gmail.com').trim(),
      pub,
      priv
    );
  } catch (e) {
    return res.status(500).json({ error: 'The VAPID keys in Vercel are not valid: ' + e.message });
  }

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
      return {
        endpoint: s.endpoint,
        status: (err && err.statusCode) || 0,
        message: String((err && (err.body || err.message)) || '').slice(0, 160)
      };
    }
  }));

  return res.status(200).json({ results: results });
};
