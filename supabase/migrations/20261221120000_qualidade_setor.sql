-- Qualidade por setor: avaliações por atendimento, alertas e configuração. Acesso só pela chave de serviço do servidor.
create table if not exists public.qualidade_config (
  id text primary key default 'main',
  ativo boolean not null default false,
  meta_nota integer not null default 80 check (meta_nota between 0 and 100),
  metas_setor jsonb not null default '{}'::jsonb,   -- {"financeiro": 85, ...} sobrepõe meta_nota
  usar_ia boolean not null default true,
  atualizado_em timestamptz not null default now()
);
insert into public.qualidade_config (id) values ('main') on conflict (id) do nothing;

create table if not exists public.qualidade_avaliacoes (
  id bigserial primary key,
  conversa_id uuid not null unique references public.assistente_conversas(id) on delete cascade,
  setor text not null,
  nota integer not null check (nota between 0 and 100),
  sentimento text not null default 'neutro' check (sentimento in ('positivo','neutro','negativo')),
  reclamacao boolean not null default false,
  risco boolean not null default false,
  resumo text not null default '',
  problemas text[] not null default '{}',
  origem text not null default 'regra' check (origem in ('regra','ia')),
  tokens integer not null default 0,
  avaliado_em timestamptz not null default now()
);
create index if not exists idx_qualidade_av_setor_data on public.qualidade_avaliacoes (setor, avaliado_em desc);

create table if not exists public.qualidade_alertas (
  id bigserial primary key,
  setor text not null,
  tipo text not null check (tipo in ('media_baixa','reclamacoes','risco_cliente')),
  severidade text not null default 'media' check (severidade in ('baixa','media','alta')),
  mensagem text not null,
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
-- um alerta ABERTO por setor e tipo
create unique index if not exists uq_qualidade_alerta_aberto on public.qualidade_alertas (setor, tipo) where resolvido_em is null;

alter table public.qualidade_config enable row level security;
alter table public.qualidade_avaliacoes enable row level security;
alter table public.qualidade_alertas enable row level security;
