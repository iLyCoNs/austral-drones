-- Tabla de analítica SEO, GEO, LLM y atribución de leads para AustralDrone SpA
-- Ejecuta este script una sola vez en: Supabase Dashboard -> SQL Editor -> New Query

create table if not exists public.australdrone_analytics_events (
  id text primary key,
  session_id text not null,
  visitor_id text,
  event_type text not null,
  page_path text not null,
  page_title text,
  referrer_url text,
  referrer_host text,
  source_category text not null default 'direct',
  source_name text not null default 'Directo',
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  click_id_type text,
  cta_label text,
  cta_target text,
  duration_sec integer not null default 0,
  scroll_pct integer not null default 0,
  device_type text,
  os_name text,
  browser_name text,
  country_code text,
  region_name text,
  city_name text,
  latitude double precision,
  longitude double precision,
  landing_path text,
  journey_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ad_analytics_created_at
  on public.australdrone_analytics_events (created_at desc);

create index if not exists idx_ad_analytics_session
  on public.australdrone_analytics_events (session_id, created_at desc);

create index if not exists idx_ad_analytics_type
  on public.australdrone_analytics_events (event_type, created_at desc);

create index if not exists idx_ad_analytics_source
  on public.australdrone_analytics_events (source_category, created_at desc);

create index if not exists idx_ad_analytics_page
  on public.australdrone_analytics_events (page_path, created_at desc);

-- Seguridad: RLS activado sin políticas anónimas públicas (solo Service Role de Vercel escribe/lee)
alter table public.australdrone_analytics_events enable row level security;
