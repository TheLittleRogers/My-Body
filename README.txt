My Body — PWA

O que já funciona:
- Criar, editar e excluir metas com quantidade, unidade, período e cor individual.
- Registrar sessões com quantidade, data, tempo e carga opcionais.
- Círculo de progresso acumulado por meta.
- Histórico de sessões.
- Exportar e importar backup JSON.
- Dados armazenados localmente no navegador; não exige conta.
- Cache offline básico após a primeira abertura.

Como usar:
1. Hospede os arquivos em um serviço HTTPS (por exemplo, Vercel, Netlify ou GitHub Pages).
2. Abra o endereço no Chrome do Android.
3. Menu ⋮ > Instalar app / Adicionar à tela inicial.
4. Para trocar de aparelho, abra Dados > Exportar meus dados no aparelho antigo e importe o JSON no novo.

Importante:
- O app ainda é um protótipo inicial. Teste exportação/importação antes de guardar dados importantes.
- A instalação PWA exige hospedagem HTTPS (localhost também serve para desenvolvimento).
- Limpar os dados do navegador pode apagar metas e registros; mantenha backups.
- Ícones próprios podem ser adicionados na próxima etapa.

---
Integração com a nuvem + agente (Muse)

Arquitetura (mesmo padrão do Monetts, usuário único):
- Front estático (index.html) + funções serverless em api/ na Vercel,
  zero dependências, fetch nativo.
- Dados num documento único JSONB no Supabase (tabela mybody_store, linha
  id=1): { goals, logs }. O aparelho guarda uma cópia local como cache.
- Login com senha única: cookie de sessão httpOnly assinado (HMAC),
  válido por 30 dias. Sem senha não lê nem grava nada.
- API do agente com chave própria no header X-API-Key (comparada por hash
  SHA-256): GET /api/agent/summary, CRUD /api/agent/goals e
  /api/agent/logs (POST aceita Idempotency-Key para não duplicar).
- Ao abrir logado: nuvem vazia + dados no aparelho = migração automática
  dos dados locais. Sem rede/servidor, o app continua em modo local.
- Ícones: favicon.svg + PNGs gerados por api/icon.js (rewrites no
  vercel.json para /icon-192.png, /icon-512.png, /icon-maskable-512.png
  e /apple-touch-icon.png).
- Service worker network-first para a página (atualizações chegam),
  cache para estáticos e /api/ nunca é cacheado.

Para publicar:
1. Supabase: rode supabase/schema.sql uma vez no SQL Editor (pode ser o
   mesmo projeto do Monetts; a tabela mybody_store é separada).
2. Vercel: cadastre as variáveis de ambiente em Production (nomes em
   .env.example): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
   MYBODY_PASSWORD_HASH, AGENT_API_KEY_HASH, SESSION_SECRET.
   - SUPABASE_URL no formato exato https://<ref>.supabase.co (sem caminho).
   - SUPABASE_SERVICE_ROLE_KEY é a chave secreta sb_secret_... da aba
     Server do Connect do Supabase (não é a sb_publishable_...).
   - Hashes: gere com `node scripts/hash.mjs "valor"` ou pela página
     local de geração de chaves; na Vercel vai só o hash, nunca o valor.
   - SESSION_SECRET: um valor aleatório longo, só na Vercel.
   - Senha do app e chave do agente: use valores NOVOS, diferentes dos
     do Monetts, para poder revogar um sem mexer no outro.
3. Publique o repositório na Vercel (site estático + funções api/;
   não há script de build).
4. Abra o site, entre com a senha escolhida e confira se os dados do
   aparelho migraram. Depois conecte a chave do agente pela tela segura.

Testes: `npm test` (lógica pura de metas/registros/resumo e o gerador
de ícone). Nenhum segredo real fica neste repositório.
