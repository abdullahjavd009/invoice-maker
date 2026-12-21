import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { calcTotals } from './state.js';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

export const getSession = async () => (await sb.auth.getSession()).data.session;
export const onAuth = (cb) => sb.auth.onAuthStateChange((_e, session) => cb(session));

export const signIn = (email, password) => sb.auth.signInWithPassword({ email, password });
export const signUp = (email, password) => sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
export const signOut = () => sb.auth.signOut();
export const signInGoogle = () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });

const summary = (inv) => ({
  number: inv.number || '',
  client_name: inv.to?.name || '',
  currency: inv.currency,
  total: Math.round(calcTotals(inv).total * 100) / 100,
});

export async function listInvoices() {
  const { data, error } = await sb.from('invoices').select('id,number,client_name,currency,status,total,created_at,updated_at,data').order('updated_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function getInvoice(id) {
  const { data, error } = await sb.from('invoices').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function createInvoice(inv, status = 'draft') {
  const { data, error } = await sb.from('invoices').insert({ ...summary(inv), status, data: inv }).select('id').single();
  if (error) throw error;
  return data.id;
}

export async function updateInvoice(id, inv, status) {
  const { error } = await sb.from('invoices').update({ ...summary(inv), status, data: inv }).eq('id', id);
  if (error) throw error;
}

export async function setStatus(id, status) {
  const { error } = await sb.from('invoices').update({ status }).eq('id', id);
  if (error) throw error;
}

export async function deleteInvoice(id) {
  const { error } = await sb.from('invoices').delete().eq('id', id);
  if (error) throw error;
}

export async function listClients() {
  const { data, error } = await sb.from('clients').select('id,name,email,phone,address').order('name');
  if (error) throw error;
  return data;
}
export async function upsertClient(c, id) {
  const row = { name: c.name || '', email: c.email || '', phone: c.phone || '', address: c.address || '' };
  const q = id ? sb.from('clients').update(row).eq('id', id) : sb.from('clients').insert(row);
  const { error } = await q;
  if (error) throw error;
}
export async function deleteClient(id) {
  const { error } = await sb.from('clients').delete().eq('id', id);
  if (error) throw error;
}

export async function listRecurring() {
  const { data, error } = await sb.from('recurring_invoices').select('id,frequency,next_run,end_date,active,runs,client_name,currency,total,data').order('next_run');
  if (error) throw error;
  return data;
}
export async function createRecurring(inv, { frequency, next_run, end_date }) {
  const { number: _n, ...sum } = summary(inv); // the number is kept inside `data`
  const { error } = await sb.from('recurring_invoices').insert({ ...sum, frequency, next_run, end_date: end_date || null, data: inv });
  if (error) throw error;
}
export async function setRecurringActive(id, active) {
  const { error } = await sb.from('recurring_invoices').update({ active }).eq('id', id);
  if (error) throw error;
}
export async function deleteRecurring(id) {
  const { error } = await sb.from('recurring_invoices').delete().eq('id', id);
  if (error) throw error;
}
