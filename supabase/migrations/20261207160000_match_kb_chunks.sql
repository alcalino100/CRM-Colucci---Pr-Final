-- Busca semântica direto no banco (usa o índice vetorial) em vez de baixar embeddings e calcular no servidor.
create or replace function public.match_kb_chunks(p_kb_id text, p_query vector(1536), p_limit int default 3, p_min double precision default 0.5)
returns table (document_id text, chunk_text text, similarity double precision)
language sql stable
set search_path = public, extensions
as $$
  select e.document_id, e.chunk_text, (1 - (e.embedding <=> p_query))::double precision as similarity
  from public.document_embeddings e
  join public.documents d on d.id = e.document_id
  where d.knowledge_base_id = p_kb_id
    and (1 - (e.embedding <=> p_query)) >= p_min
  order by e.embedding <=> p_query
  limit greatest(p_limit, 1);
$$;
revoke all on function public.match_kb_chunks(text, vector, int, double precision) from public, anon, authenticated;
grant execute on function public.match_kb_chunks(text, vector, int, double precision) to service_role;
