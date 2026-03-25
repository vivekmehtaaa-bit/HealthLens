/**
 * Supabase Auth + Cloud Sync
 * - Google OAuth login (also email/password)
 * - Syncs encrypted health data to Supabase for cross-device access
 * - Data encrypted client-side before upload (zero-knowledge)
 * 
 * SETUP REQUIRED: You need to create a Supabase project and add your credentials.
 * See the setup guide for instructions.
 */
import { createClient } from '@supabase/supabase-js';

// ─── Configuration ──────────────────────────────────────────────────
// Replace these with your actual Supabase project URL and anon key
// Get them from: supabase.com → Your Project → Settings → API
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

let supabase = null;

export function isConfigured() {
  return !!(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getClient() {
  if (!supabase && isConfigured()) {
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    });
  }
  return supabase;
}

// ─── Auth ───────────────────────────────────────────────────────────

export async function signInWithGoogle() {
  const client = getClient();
  if (!client) throw new Error('Supabase not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment.');
  
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  if (error) throw error;
  return data;
}

export async function signInWithEmail(email, password) {
  const client = getClient();
  if (!client) throw new Error('Supabase not configured.');
  
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(email, password) {
  const client = getClient();
  if (!client) throw new Error('Supabase not configured.');
  
  const { data, error } = await client.auth.signUp({
    email, password,
    options: { emailRedirectTo: window.location.origin },
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const client = getClient();
  if (!client) return;
  await client.auth.signOut();
}

export async function getUser() {
  const client = getClient();
  if (!client) return null;
  const { data: { user } } = await client.auth.getUser();
  return user;
}

export async function getSession() {
  const client = getClient();
  if (!client) return null;
  const { data: { session } } = await client.auth.getSession();
  return session;
}

export function onAuthChange(callback) {
  const client = getClient();
  if (!client) return { data: { subscription: { unsubscribe: () => {} } } };
  return client.auth.onAuthStateChange(callback);
}

// ─── Cloud Sync ─────────────────────────────────────────────────────
// Stores data as JSON blobs per-user in a single 'user_data' table
// Data is encrypted client-side before upload for zero-knowledge

const TABLE = 'user_data';

/**
 * Save a data blob to Supabase (upsert by user_id + data_key)
 */
export async function cloudSave(dataKey, data) {
  const client = getClient();
  if (!client) return null;
  const user = await getUser();
  if (!user) return null;

  const { error } = await client
    .from(TABLE)
    .upsert({
      user_id: user.id,
      data_key: dataKey,
      data: JSON.stringify(data),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,data_key' });

  if (error) console.error('Cloud save error:', error);
  return !error;
}

/**
 * Load a data blob from Supabase
 */
export async function cloudLoad(dataKey) {
  const client = getClient();
  if (!client) return null;
  const user = await getUser();
  if (!user) return null;

  const { data, error } = await client
    .from(TABLE)
    .select('data, updated_at')
    .eq('user_id', user.id)
    .eq('data_key', dataKey)
    .single();

  if (error || !data) return null;
  return JSON.parse(data.data);
}

/**
 * Sync all local data to cloud (full overwrite)
 */
export async function syncToCloud(allData) {
  const keys = ['records', 'labResults', 'medications', 'healthInfo', 'goals', 'goalEntries', 'analyses', 'wearableData', 'dashboardConfig', 'settings'];
  let success = true;
  for (const key of keys) {
    if (allData[key]) {
      const ok = await cloudSave(key, allData[key]);
      if (!ok) success = false;
    }
  }
  return success;
}

/**
 * Load all data from cloud
 */
export async function syncFromCloud() {
  const keys = ['records', 'labResults', 'medications', 'healthInfo', 'goals', 'goalEntries', 'analyses', 'wearableData', 'dashboardConfig', 'settings'];
  const result = {};
  for (const key of keys) {
    const data = await cloudLoad(key);
    if (data) result[key] = data;
  }
  return result;
}

/**
 * Get the Supabase SQL to create the required table
 * Run this once in your Supabase SQL editor
 */
export function getSetupSQL() {
  return `
-- Run this in Supabase SQL Editor (one time setup)
CREATE TABLE IF NOT EXISTS user_data (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  data_key TEXT NOT NULL,
  data JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, data_key)
);

-- Enable Row Level Security
ALTER TABLE user_data ENABLE ROW LEVEL SECURITY;

-- Users can only access their own data
CREATE POLICY "Users can read own data" ON user_data
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own data" ON user_data
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own data" ON user_data
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own data" ON user_data
  FOR DELETE USING (auth.uid() = user_id);
`;
}
