-- =============================================================================
-- Migration 034: Jornada do Cliente (histórico de etapas por lead)
-- Executar no Supabase SQL Editor (idempotente)
-- Alimenta o painel /jornada-cliente. Antes desta migration o lead guardava só
-- a etapa atual; aqui cada mudança de etapa vira um evento com data e responsável.
-- =============================================================================

create table if not exists public.lead_jornada_eventos (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  tipo text not null default 'etapa',
  status_anterior text,
  status_novo text,
  responsavel_id uuid,
  detalhes jsonb not null default '{}'::jsonb,
  ocorrido_em timestamptz not null default now(),
  workspace_id text not null default 'main'
);

create index if not exists idx_jornada_eventos_lead
  on public.lead_jornada_eventos (lead_id, ocorrido_em);

-- Trigger: registra criação do lead e toda mudança de etapa automaticamente,
-- venha ela da UI, da IA, do worker ou do webhook.
create or replace function public.registrar_jornada_etapa() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_jornada_eventos (lead_id, tipo, status_novo, responsavel_id, workspace_id, ocorrido_em)
    values (new.id, 'etapa', new.status, new.corretor_id, new.workspace_id, coalesce(new.criado_em, now()));
  elsif new.status is distinct from old.status then
    insert into public.lead_jornada_eventos (lead_id, tipo, status_anterior, status_novo, responsavel_id, workspace_id)
    values (new.id, 'etapa', old.status, new.status, new.corretor_id, new.workspace_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_jornada_etapa on public.leads;
create trigger trg_jornada_etapa
  after insert or update of status on public.leads
  for each row execute function public.registrar_jornada_etapa();

alter table public.lead_jornada_eventos disable row level security;
