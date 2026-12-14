# Relatório diário de faturamento Uno

O servidor de produção executa a rotina todos os dias às 09:00, no horário de Fortaleza, inclusive fins de semana e feriados. A agenda é verificada a cada minuto e permite retomada após reinício antes das 18:00.

## Configuração no ambiente de produção

- `UNO_USERNAME` e `UNO_PASSWORD`: credenciais existentes autorizadas. Não incluir no repositório ou em logs.
- `UNO_BILLING_ENABLED=true`: habilita o agendamento. Ausente/false mantém apenas as ações manuais administrativas.
- Reutiliza `MONGODB_URL`, `MONGODB_DB`, prefixo de coleções, `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` e `PYTHON_EXECUTABLE` existentes.

## Fonte e regras

Login novo a cada execução; seleção das empresas 1 e 4; relatório VDW0004 por data de emissão do primeiro dia do mês anterior até a data atual. Impressas, não impressas e reimpressas; canceladas excluídas. Valores brutos, sem deduzir retenções. Não é conciliação bancária nem cálculo de lucro.

Cada NF/serie, data e valor do CSV é conferida com a lista fiscal. Qualquer divergência bloqueia o envio. O comparativo confronta o mês anterior completo com o mês atual acumulado, explicitamente identificado no e-mail. Dois CSVs: comparativo por cliente e notas fiscais.

Destinatários consultados em `users` em cada execução: exclusivamente Admin ativos com e-mail válido. Remetente: RoboCV. Sem lista fixa de destinatários.

## Operação administrativa

- `GET /api/admin/uno-billing`: configuração não sigilosa, destinatários e últimas execuções.
- `POST /api/admin/uno-billing/run`, JSON `{"dryRun":true}`: coleta atual, validação e prévia, sem envio.
- `POST /api/admin/uno-billing/run`, JSON `{"test":true}`: envio real identificado como teste; consome a execução do dia para não duplicar o e-mail automático.
- Ambas as rotas exigem autenticação existente e papel Admin.

Mongo `unoBillingDailyRuns` preserva competência, notas, totais, hashes dos CSVs, destinatários, tentativas e aceite do Graph. Bloqueio persistente impede concorrência; um envio por dia, inclusive após reinício. Falhas de coleta têm até três tentativas, com intervalo de 15 minutos. Após a terceira, tenta avisar os administradores por e-mail. Falhas ambíguas no envio ficam `send_uncertain` e não são reenviadas automaticamente: conferir Itens Enviados antes de liberar nova tentativa.

Aceite HTTP 202 do Graph confirma submissão ao serviço; não comprova leitura ou entrega em todas as caixas. O teste de implantação deve confirmar a chegada na caixa do destinatário.

O Uno pode invalidar sessões simultâneas da mesma conta. A rotina realiza somente leitura e exportação; não altera notas, títulos, baixas ou cadastros. A aplicação precisa permanecer ativa e as credenciais/permissões devem continuar válidas.

Quando o Uno solicitar revisão das Condições de Uso ou exibir o Cadastro Inicial de Colaborador, o alerta informa a pendência. A pessoa responsável pela conta conclui a etapa no portal do Uno.

