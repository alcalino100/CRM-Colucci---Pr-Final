-- Novo perfil de acesso: atendente do setor de Relações Públicas (só o canal oficial do WhatsApp).
alter table public.usuarios drop constraint if exists usuarios_role_check;
alter table public.usuarios add constraint usuarios_role_check check (role = any (array[
  'corretor','gestor','gestor_master','corretor_vendas','gestor_vendas','corretor_locacao','gestor_locacao','visitante','relacoes_publicas'
]::text[]));
