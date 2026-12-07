-- Memória de longo prazo da conversa de IA: resumo rolante das mensagens antigas (economiza tokens a cada resposta).
create table if not exists public.conversa_memoria (
  conversation_id text primary key references public.conversations_ia(id) on delete cascade,
  resumo text not null default '',
  ate_em timestamptz,            -- o resumo cobre mensagens até este instante
  msgs_resumidas integer not null default 0,
  atualizado_em timestamptz not null default now()
);
alter table public.conversa_memoria enable row level security; -- sem policies: só a chave de serviço do servidor acessa
