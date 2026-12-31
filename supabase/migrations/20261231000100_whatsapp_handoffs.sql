-- DomiTacos · Pausa del chatbot cuando el cliente pide hablar con un humano
-- La usa el webhook de WhatsApp (Netlify Function) con la service role key.
-- Sin políticas de RLS: solo el backend con service role puede leer/escribir.

create table if not exists public.whatsapp_handoffs (
  phone text primary key,
  handoff_until timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_handoffs enable row level security;

comment on table public.whatsapp_handoffs is
  'Conversaciones de WhatsApp pausadas para atención humana. handoff_until indica hasta cuándo el bot no responde.';
