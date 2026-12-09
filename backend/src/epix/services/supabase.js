/**
 * Epix Supabase REST client.
 *
 * Raw fetch against PostgREST with the service-role key — same pattern as
 * src/ext/mirror.js. No @supabase/supabase-js dependency.
 *
 * All Epix backend routes go through this module so credentials, base URL
 * and error handling live in one place.
 */

const SUPABASE_URL = (process.env.PICPEAK_SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_ROLE_KEY = process.env.PICPEAK_SUPABASE_SERVICE_ROLE_KEY;

/** True when both env vars are present. */
function isConfigured() {
  return Boolean(SUPABASE_URL && SERVICE_ROLE_KEY);
}

/** Build a PostgREST URL for `table` with an optional query string. */
function restUrl(table, query = '') {
  const base = `${SUPABASE_URL}/rest/v1/${table}`;
  return query ? `${base}?${query}` : base;
}

/**
 * Low-level REST fetch. Returns `{ data, error, status }`.
 * Never throws — callers decide how to handle failures.
 */
async function restFetch(url, options = {}) {
  const headers = {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
    ...options.headers,
  };

  try {
    const res = await fetch(url, { ...options, headers });
    const status = res.status;

    if (status === 204) return { data: null, error: null, status };

    let body;
    const text = await res.text();
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }

    if (!res.ok) {
      const message =
        (body && typeof body === 'object' && (body.message || body.error || body.hint)) ||
        `HTTP ${status}`;
      return { data: null, error: message, status };
    }

    return { data: body, error: null, status };
  } catch (err) {
    return { data: null, error: err.message || 'Network error', status: 0 };
  }
}

/** SELECT rows. `query` is a PostgREST query string (e.g. `id=eq.1&select=*`). */
async function select(table, query = 'select=*') {
  return restFetch(restUrl(table, query), { method: 'GET' });
}

/** INSERT one row. Returns inserted row(s) via `Prefer: return=representation`. */
async function insert(table, row) {
  return restFetch(restUrl(table), {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(row),
  });
}

/** INSERT many rows. */
async function insertMany(table, rows) {
  return restFetch(restUrl(table), {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(rows),
  });
}

/** UPDATE rows matching `query`. */
async function update(table, query, patch) {
  return restFetch(restUrl(table, query), {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(patch),
  });
}

/** DELETE rows matching `query`. */
async function remove(table, query) {
  return restFetch(restUrl(table, query), {
    method: 'DELETE',
    headers: { Prefer: 'return=representation' },
  });
}

/** Call a Postgres RPC function. */
async function rpc(fnName, params = {}) {
  return restFetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

module.exports = {
  isConfigured,
  restUrl,
  restFetch,
  select,
  insert,
  insertMany,
  update,
  remove,
  rpc,
  SUPABASE_URL,
};
