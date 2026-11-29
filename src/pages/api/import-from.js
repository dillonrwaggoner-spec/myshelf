import { json, route } from '../../../server/util.js';
import { importRows, bggCollectionRows } from '../../../server/import-from.js';

// Import from Goodreads, Letterboxd and BoardGameGeek (Manage → Settings → Import from other apps).
// POST /api/import-from { rows, lookup, visibility } → saves a few rows: { results }
// POST /api/import-from { bgg: "username" }          → that BGG collection as rows: { rows } or { queued: true }
export const POST = route(async ({ request, env }) => {
  const body = await request.json().catch(() => ({}));
  if (body.bgg != null) return json(await bggCollectionRows(env, body.bgg));
  return json(await importRows(env, body.rows, { lookup: body.lookup !== false, visibility: body.visibility }));
});
