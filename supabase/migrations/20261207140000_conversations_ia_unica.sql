-- Uma conversa de IA por (agente, contato). Antes, mensagens em rajada de um contato novo criavam várias.
-- 1) Une as duplicatas: o histórico das repetidas passa para a conversa "vencedora" (mais mensagens; empate = mais recente).
with ranq as (
  select c.id, c.ai_id, c.contact_id,
         row_number() over (
           partition by c.ai_id, c.contact_id
           order by (select count(*) from public.messages_ia m where m.conversation_id = c.id) desc, c.last_message_at desc, c.id desc
         ) as rn
  from public.conversations_ia c
  where c.contact_id is not null
), vencedoras as (select ai_id, contact_id, id as vencedora from ranq where rn = 1),
perdedoras as (select r.id, v.vencedora from ranq r join vencedoras v using (ai_id, contact_id) where r.rn > 1)
update public.messages_ia m set conversation_id = p.vencedora from perdedoras p where m.conversation_id = p.id;

delete from public.conversations_ia c
using (
  select id from (
    select id, row_number() over (partition by ai_id, contact_id order by (select count(*) from public.messages_ia m where m.conversation_id = conversations_ia.id) desc, last_message_at desc, id desc) rn
    from public.conversations_ia where contact_id is not null
  ) t where rn > 1
) d
where c.id = d.id;

-- 2) Garante que não volta a acontecer.
create unique index if not exists uq_conversations_ia_ai_contact
  on public.conversations_ia (ai_id, contact_id) where contact_id is not null;
