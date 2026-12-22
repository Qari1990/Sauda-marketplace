// Creates an account with email + password while email sending is not set up yet.
// The email is NOT verified, so accounts are marked email_checked: false for a later clean-up.
// Access: the app's publishable key is required, and sign-ups are rate limited in the database.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const APP_KEY = 'sb_publishable_aWZQplNayppEBKrAkaOVPg_aWjwdrUS';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Not allowed' });
  if (req.headers.get('apikey') !== APP_KEY) return reply(401, { error: 'Not allowed' });
  let email = '', password = '';
  try {
    const b = await req.json();
    email = String(b.email ?? '').trim().toLowerCase();
    password = String(b.password ?? '');
  } catch {
    return reply(400, { error: 'Bad request' });
  }
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return reply(400, { error: 'Enter a valid email address.' });
  if (password.length < 8 || password.length > 72) return reply(400, { error: 'Password must be 8 to 72 characters.' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const ip = (req.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sauda:' + ip));
  const hash = [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
  const { data: ok, error: e1 } = await admin.rpc('signup_allowed', { p_ip_hash: hash });
  if (e1) { console.error(e1.message); return reply(500, { error: 'Something went wrong. Please try again.' }); }
  if (!ok) return reply(429, { error: 'Too many new accounts right now. Please try again later.' });

  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { email_checked: false } });
  if (error) {
    if ((error as any).code === 'email_exists') return reply(409, { error: 'This email already has an account. Please log in.' });
    if ((error as any).code === 'weak_password') return reply(400, { error: 'Please choose a stronger password.' });
    console.error(error.message);
    return reply(500, { error: 'Could not create the account. Please try again.' });
  }
  return reply(200, { ok: true });
});
