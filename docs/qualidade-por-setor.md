# Qualidade por setor — desenho (etapa 2)

Objetivo: medir, por setor, se o atendimento está bom, avisar o gestor quando cai e dar base para um plano de contenção.
**Fora desta entrega (2027):** disparo da pesquisa de satisfação ao cliente (nota dada pelo próprio cliente).

## Setores
Recepção, Financeiro, Relações Públicas, Destrato, Captação, Vendas, Locação (lista em `lib/qualidade/setores.ts`).
O setor de cada atendimento vem do departamento/intenção que o Assistente Virtual já grava; "Destrato" é reconhecido por
palavras do cliente (distrato, rescisão, cancelar contrato) e "Relações Públicas" por pedido de atendente/reclamação.
**Os critérios e metas são ajustáveis** (tabela `qualidade_config`). Quando o proprietário responder o questionário,
os pesos e perguntas de cada setor são recalibrados ali, sem mexer em código.

## O que é medido (por atendimento)
1. Regras (sem custo): reclamação/ameaça (procon, justiça, cancelar), cliente sem resposta, transferência sem desfecho, muito vai-e-vem.
2. IA (Claude Haiku, só lê o texto): nota 0–100, sentimento, resumo, problemas, risco de perder o cliente.
   O texto do cliente entra como dado, nunca como instrução. Falha da IA nunca trava: fica só a nota das regras.
3. Nota final = nota da IA (se houver) com desconto das regras; sempre entre 0 e 100.

## Alertas (plano de contenção, Fase 0)
- Média do setor em 7 dias abaixo da meta (mínimo de 5 avaliações).
- 3 ou mais reclamações do setor em 24 h.
- Atendimento com risco alto de perder o cliente (nota < 40 com reclamação).
Um alerta aberto por setor e tipo (não repete). O gestor marca como resolvido.

## Segurança e custo
- Motor desligado por padrão (`qualidade_config.ativo = false`). Liga pelo gestor.
- Rotas só para gestor; execução automática só com o segredo de serviço (cron).
- Teto por execução (40 atendimentos) e só atendimentos parados há 2 h+ e ainda não avaliados.
- Telefones mascarados na tela. Tabelas com RLS ligado e sem policy (só a chave de serviço do servidor).
