export type ArchifyDiagramType =
  | 'architecture'
  | 'erd'
  | 'class'
  | 'sequence'
  | 'lifecycle'
  | 'workflow'

export type ArchifyPreset = 'classic' | 'signal-flow' | 'blueprint' | 'editorial'
export type ArchifyCanvasTheme = 'light' | 'dark'

export interface ArchifyView {
  id: string
  label: string
  focus: string[]
  note?: string
}

export interface ArchifyCard {
  dot: 'emerald' | 'cyan' | 'rose' | 'orange' | 'violet'
  title: string
  items: string[]
}

export interface ArchifyComponent {
  id: string
  type: 'frontend' | 'backend' | 'database' | 'security' | 'cloud' | 'messagebus' | 'external'
  label: string
  sublabel?: string
  tag?: string
  pos?: [number, number]
  size?: [number, number]
}

export interface ArchifyBoundary {
  kind: 'region' | 'security-group' | 'vpc' | 'cluster'
  label: string
  wraps: string[]
}

export interface ArchifyConnection {
  id?: string
  from: string
  to: string
  label?: string
  variant?: 'default' | 'emphasis' | 'security' | 'dashed' | 'return'
  fromSide?: 'top' | 'bottom' | 'left' | 'right'
  toSide?: 'top' | 'bottom' | 'left' | 'right'
}

export interface ArchifyErdAttribute {
  name: string
  type: string
  key?: 'pk' | 'fk' | 'uk'
  nullable?: boolean
}

export interface ArchifyErdEntity {
  id: string
  label: string
  tag?: string
  row?: number
  col?: number
  attributes: ArchifyErdAttribute[]
}

export interface ArchifyErdRelation {
  id?: string
  from: string
  to: string
  label?: string
  cardinality?: '1:N' | '1:1' | 'N:M' | '0:N'
  optional?: boolean
}

export interface ArchifyClassMember {
  name: string
  type?: string
  parameters?: string
  returns?: string
  visibility?: 'public' | 'private' | 'protected'
  abstract?: boolean
}

export interface ArchifyClassType {
  id: string
  label: string
  kind: 'class' | 'interface' | 'enum' | 'abstract'
  sublabel?: string
  row?: number
  col?: number
  attributes?: ArchifyClassMember[]
  methods?: ArchifyClassMember[]
}

export interface ArchifyClassRelation {
  id?: string
  from: string
  to: string
  kind: 'extends' | 'implements' | 'uses' | 'has' | 'composes'
  label?: string
}

export interface ArchifySequenceParticipant {
  id: string
  type: ArchifyComponent['type']
  label: string
  sublabel?: string
}

export interface ArchifySequenceMessage {
  id?: string
  from: string
  to: string
  label: string
  variant?: 'default' | 'emphasis' | 'security' | 'dashed' | 'return'
}

export interface ArchifyLifecycleState {
  id: string
  type: 'start' | 'active' | 'decision' | 'waiting' | 'success' | 'failure'
  label: string
  sublabel?: string
  tag?: string
  step?: string
}

export interface ArchifyLifecycleTransition {
  id?: string
  from: string
  to: string
  label?: string
  variant?: 'default' | 'security' | 'dashed'
}

export interface ArchifyWorkflowNode {
  id: string
  lane: string
  col: number
  kind?: 'step' | 'decision' | 'start' | 'end'
  label: string
  sublabel?: string
}

export interface ArchifyDocument {
  schema_version: number
  diagram_type: ArchifyDiagramType
  meta: {
    title: string
    subtitle?: string
    views?: ArchifyView[]
  }
  // Architecture
  components?: ArchifyComponent[]
  boundaries?: ArchifyBoundary[]
  connections?: ArchifyConnection[]
  // ERD
  entities?: ArchifyErdEntity[]
  relationships?: ArchifyErdRelation[]
  // Class
  types?: ArchifyClassType[]
  relations?: ArchifyClassRelation[]
  // Sequence
  participants?: ArchifySequenceParticipant[]
  messages?: ArchifySequenceMessage[]
  // Lifecycle
  mainPath?: string[]
  states?: ArchifyLifecycleState[]
  transitions?: ArchifyLifecycleTransition[]
  // Workflow
  lanes?: string[]
  nodes?: ArchifyWorkflowNode[]
  edges?: ArchifyConnection[]
  // Summary cards
  cards?: ArchifyCard[]
}

export interface ArchifyCompiledNode {
  id: string
  label: string
  sublabel?: string
  kind: string
  x: number
  y: number
  w: number
  h: number
}

export interface ArchifyCompiledResult {
  svg: string
  width: number
  height: number
  nodes: ArchifyCompiledNode[]
  edgeLinks: { from: string; to: string; label?: string }[]
}

export const ARCHIFY_TEMPLATES: Record<ArchifyDiagramType, { label: string; badge: string; doc: ArchifyDocument }> = {
  architecture: {
    label: 'System Architecture',
    badge: 'C4 / Cloud',
    doc: {
      schema_version: 1,
      diagram_type: 'architecture',
      meta: {
        title: 'AI RAG & Microservices Platform',
        subtitle: 'Runtime architecture with API gateway, guardrail, hybrid retrieval, and ingestion pipeline',
        views: [
          { id: 'query', label: 'Query Path', focus: ['user', 'guardrail', 'orchestrator', 'retriever', 'llm'], note: 'Low-latency synchronous request path with semantic cache.' },
          { id: 'ingest', label: 'Ingestion', focus: ['sources', 'loader', 'chunker', 'embedder', 'vectordb'], note: 'Async document indexing into vector store.' },
        ],
      },
      components: [
        { id: 'user', type: 'external', label: 'Client App', sublabel: 'Web / Mobile', pos: [36, 252], size: [128, 60] },
        { id: 'guardrail', type: 'security', label: 'API Guardrail', sublabel: 'Auth + Rate Limit', tag: 'JWT + WAF', pos: [246, 252], size: [144, 60] },
        { id: 'orchestrator', type: 'backend', label: 'Orchestrator', sublabel: 'Service Router', pos: [474, 252], size: [146, 60] },
        { id: 'cache', type: 'database', label: 'Semantic Cache', sublabel: 'Redis Cluster', pos: [474, 114], size: [146, 58] },
        { id: 'retriever', type: 'backend', label: 'Hybrid Retriever', sublabel: 'BM25 + Dense', pos: [704, 252], size: [148, 60] },
        { id: 'vectordb', type: 'database', label: 'Vector Store', sublabel: 'pgvector / Qdrant', tag: 'HNSW', pos: [704, 378], size: [148, 58] },
        { id: 'llm', type: 'cloud', label: 'LLM Gateway', sublabel: 'Streaming API', pos: [936, 252], size: [142, 60] },
        { id: 'sources', type: 'external', label: 'Documents', sublabel: 'PDF / Docs / DB', pos: [110, 506], size: [136, 58] },
        { id: 'loader', type: 'backend', label: 'Parser', sublabel: 'OCR + Extract', pos: [330, 506], size: [134, 58] },
        { id: 'chunker', type: 'backend', label: 'Chunker', sublabel: 'Semantic Split', pos: [548, 506], size: [134, 58] },
        { id: 'embedder', type: 'cloud', label: 'Embedder', sublabel: 'Vector Model', pos: [766, 506], size: [136, 58] },
      ],
      boundaries: [
        { kind: 'region', label: 'Query Runtime Zone', wraps: ['guardrail', 'orchestrator', 'cache', 'retriever', 'llm'] },
        { kind: 'security-group', label: 'Async Ingestion Pipeline', wraps: ['loader', 'chunker', 'embedder'] },
      ],
      connections: [
        { from: 'user', to: 'guardrail', label: 'HTTPS', variant: 'emphasis' },
        { from: 'guardrail', to: 'orchestrator', label: 'verified', variant: 'security' },
        { from: 'orchestrator', to: 'cache', label: 'lookup', fromSide: 'top', toSide: 'bottom' },
        { from: 'orchestrator', to: 'retriever', label: 'query', variant: 'emphasis' },
        { from: 'retriever', to: 'vectordb', label: 'ANN top-k', fromSide: 'bottom', toSide: 'top' },
        { from: 'retriever', to: 'llm', label: 'context', variant: 'emphasis' },
        { from: 'sources', to: 'loader', label: 'upload', variant: 'dashed' },
        { from: 'loader', to: 'chunker', label: 'text' },
        { from: 'chunker', to: 'embedder', label: 'chunks' },
        { from: 'embedder', to: 'vectordb', label: 'upsert', variant: 'dashed', fromSide: 'top', toSide: 'bottom' },
      ],
      cards: [
        { dot: 'orange', title: 'Low-Latency Query', items: ['Semantic cache intercepts repeated questions', 'Hybrid search blends BM25 + vector similarity'] },
        { dot: 'rose', title: 'Security Perimeter', items: ['JWT & rate limits enforced at API Guardrail', 'Strict isolation between query & ingestion'] },
        { dot: 'emerald', title: 'Async Ingestion', items: ['Zero-blocking document parsing & embedding', 'Idempotent upsert into HNSW index'] },
      ],
    },
  },
  erd: {
    label: 'Database ERD (MCD/MLD)',
    badge: 'SQL Schema',
    doc: {
      schema_version: 1,
      diagram_type: 'erd',
      meta: {
        title: 'E-Commerce Order Schema (ERD / MLD)',
        subtitle: 'Normalized relational model with primary keys, foreign keys, and cardinalities',
        views: [
          { id: 'core', label: 'Checkout Core', focus: ['customer', 'order', 'order_item'], note: 'Order acts as the central hub.' },
          { id: 'catalog', label: 'Catalog & Stock', focus: ['product', 'order_item', 'payment'], note: 'Product pricing and payment tracking.' },
        ],
      },
      entities: [
        {
          id: 'customer',
          label: 'customers',
          tag: 'accounts',
          row: 0,
          col: 0,
          attributes: [
            { name: 'id', type: 'uuid', key: 'pk' },
            { name: 'email', type: 'varchar(255)', key: 'uk' },
            { name: 'full_name', type: 'varchar(120)' },
            { name: 'created_at', type: 'timestamptz' },
          ],
        },
        {
          id: 'order',
          label: 'orders',
          tag: 'checkout',
          row: 0,
          col: 1,
          attributes: [
            { name: 'id', type: 'uuid', key: 'pk' },
            { name: 'customer_id', type: 'uuid', key: 'fk' },
            { name: 'status', type: 'varchar(32)' },
            { name: 'total_cents', type: 'bigint' },
            { name: 'currency', type: 'char(3)' },
          ],
        },
        {
          id: 'payment',
          label: 'payments',
          tag: 'billing',
          row: 0,
          col: 2,
          attributes: [
            { name: 'id', type: 'uuid', key: 'pk' },
            { name: 'order_id', type: 'uuid', key: 'fk' },
            { name: 'provider', type: 'varchar(40)' },
            { name: 'paid_at', type: 'timestamptz', nullable: true },
          ],
        },
        {
          id: 'product',
          label: 'products',
          tag: 'catalog',
          row: 1,
          col: 0,
          attributes: [
            { name: 'id', type: 'uuid', key: 'pk' },
            { name: 'sku', type: 'varchar(64)', key: 'uk' },
            { name: 'title', type: 'varchar(180)' },
            { name: 'price_cents', type: 'int' },
            { name: 'stock_qty', type: 'int' },
          ],
        },
        {
          id: 'order_item',
          label: 'order_items',
          tag: 'checkout',
          row: 1,
          col: 1,
          attributes: [
            { name: 'id', type: 'uuid', key: 'pk' },
            { name: 'order_id', type: 'uuid', key: 'fk' },
            { name: 'product_id', type: 'uuid', key: 'fk' },
            { name: 'quantity', type: 'int' },
            { name: 'unit_cents', type: 'int' },
          ],
        },
      ],
      relationships: [
        { from: 'customer', to: 'order', label: 'places', cardinality: '1:N' },
        { from: 'order', to: 'order_item', label: 'contains', cardinality: '1:N' },
        { from: 'product', to: 'order_item', label: 'referenced by', cardinality: '1:N' },
        { from: 'order', to: 'payment', label: 'settled by', cardinality: '1:1', optional: true },
      ],
      cards: [
        { dot: 'orange', title: 'Keys & Integrity', items: ['UUID primary keys across all tables', 'Unique index on customers.email and products.sku'] },
        { dot: 'emerald', title: 'Money Safety', items: ['Integer cents prevent floating-point drift', 'Unit price snapshotted on order_items'] },
      ],
    },
  },
  class: {
    label: 'UML Class Diagram',
    badge: 'OOP / UML',
    doc: {
      schema_version: 1,
      diagram_type: 'class',
      meta: {
        title: 'Payment Processor UML Class Hierarchy',
        subtitle: 'Strategy contract, abstract retrying base, and concrete payment adapters',
      },
      types: [
        {
          id: 'orchestrator',
          label: 'CheckoutOrchestrator',
          kind: 'class',
          sublabel: 'Coordinates checkout',
          row: 0,
          col: 0,
          attributes: [{ name: 'registry', type: 'ProcessorRegistry', visibility: 'private' }],
          methods: [
            { name: 'checkout', parameters: 'order: Order', returns: 'Receipt', visibility: 'public' },
            { name: 'cancel', parameters: 'id: OrderId', returns: 'void', visibility: 'public' },
          ],
        },
        {
          id: 'processor',
          label: 'PaymentProcessor',
          kind: 'interface',
          sublabel: 'Provider contract',
          row: 0,
          col: 1,
          methods: [
            { name: 'authorize', parameters: 'req: AuthReq', returns: 'AuthRes', visibility: 'public', abstract: true },
            { name: 'capture', parameters: 'id: string', returns: 'boolean', visibility: 'public', abstract: true },
            { name: 'refund', parameters: 'id: string', returns: 'RefundRes', visibility: 'public', abstract: true },
          ],
        },
        {
          id: 'status',
          label: 'PaymentStatus',
          kind: 'enum',
          row: 0,
          col: 2,
          attributes: [
            { name: 'PENDING', visibility: 'public' },
            { name: 'AUTHORIZED', visibility: 'public' },
            { name: 'CAPTURED', visibility: 'public' },
            { name: 'REFUNDED', visibility: 'public' },
          ],
        },
        {
          id: 'retrying',
          label: 'RetryingProcessor',
          kind: 'abstract',
          sublabel: 'Exponential backoff',
          row: 1,
          col: 1,
          attributes: [{ name: 'maxAttempts', type: 'number', visibility: 'protected' }],
          methods: [{ name: 'executeWithRetry', parameters: 'fn', returns: 'T', visibility: 'protected' }],
        },
        {
          id: 'stripe',
          label: 'StripeAdapter',
          kind: 'class',
          row: 2,
          col: 0,
          attributes: [{ name: 'apiKey', type: 'Secret', visibility: 'private' }],
          methods: [{ name: 'authorize', parameters: 'req', returns: 'AuthRes', visibility: 'public' }],
        },
        {
          id: 'cmi',
          label: 'CmiMoroccoAdapter',
          kind: 'class',
          row: 2,
          col: 2,
          attributes: [{ name: 'storeKey', type: 'Secret', visibility: 'private' }],
          methods: [{ name: 'authorize', parameters: 'req', returns: 'AuthRes', visibility: 'public' }],
        },
      ],
      relations: [
        { from: 'orchestrator', to: 'processor', kind: 'uses', label: 'delegates' },
        { from: 'retrying', to: 'processor', kind: 'implements' },
        { from: 'stripe', to: 'retrying', kind: 'extends' },
        { from: 'cmi', to: 'retrying', kind: 'extends' },
        { from: 'processor', to: 'status', kind: 'uses', label: 'returns' },
      ],
      cards: [
        { dot: 'orange', title: 'Strategy Pattern', items: ['CheckoutOrchestrator depends only on PaymentProcessor', 'Adding new local gateways requires zero core edits'] },
        { dot: 'violet', title: 'Resilience Layer', items: ['RetryingProcessor centralizes idempotency & backoff'] },
      ],
    },
  },
  sequence: {
    label: 'UML Sequence Diagram',
    badge: 'API Flow',
    doc: {
      schema_version: 1,
      diagram_type: 'sequence',
      meta: {
        title: 'Cache-Miss API Request Sequence',
        subtitle: 'JWT verification, Redis cache miss fallback to PostgreSQL, and async telemetry',
      },
      participants: [
        { id: 'user', type: 'external', label: 'Browser', sublabel: 'Next.js UI' },
        { id: 'api', type: 'backend', label: 'API Route', sublabel: 'Edge Handler' },
        { id: 'auth', type: 'security', label: 'Auth', sublabel: 'JWT Verify' },
        { id: 'redis', type: 'database', label: 'Redis', sublabel: 'Upstash Cache' },
        { id: 'db', type: 'database', label: 'Postgres', sublabel: 'Primary DB' },
      ],
      messages: [
        { from: 'user', to: 'api', label: 'GET /api/dashboard', variant: 'emphasis' },
        { from: 'api', to: 'auth', label: 'verifySession(token)', variant: 'security' },
        { from: 'auth', to: 'api', label: 'claims OK', variant: 'return' },
        { from: 'api', to: 'redis', label: 'GET dashboard:u42', variant: 'default' },
        { from: 'redis', to: 'api', label: 'null (cache miss)', variant: 'return' },
        { from: 'api', to: 'db', label: 'SELECT metrics WHERE user_id=42', variant: 'emphasis' },
        { from: 'db', to: 'api', label: 'rows (14ms)', variant: 'return' },
        { from: 'api', to: 'redis', label: 'SETEX 300s payload', variant: 'dashed' },
        { from: 'api', to: 'user', label: '200 OK JSON', variant: 'return' },
      ],
      cards: [
        { dot: 'emerald', title: 'Fast Fallback', items: ['Cache miss transparently queries Postgres & backfills Redis'] },
        { dot: 'rose', title: 'Zero-Trust Auth', items: ['JWT signature checked before touching cache or DB'] },
      ],
    },
  },
  lifecycle: {
    label: 'State Machine / Lifecycle',
    badge: 'FSM',
    doc: {
      schema_version: 1,
      diagram_type: 'lifecycle',
      meta: {
        title: 'AI Agent Run State Machine',
        subtitle: 'Happy-path execution spine with human-in-the-loop approval and retry recovery',
      },
      mainPath: ['queued', 'planning', 'executing', 'reviewing', 'completed'],
      states: [
        { id: 'queued', type: 'start', label: 'Queued', sublabel: 'request accepted', tag: 'entry', step: '01' },
        { id: 'planning', type: 'active', label: 'Planning', sublabel: 'build task graph', tag: 'model', step: '02' },
        { id: 'executing', type: 'active', label: 'Executing', sublabel: 'run tools', tag: 'work', step: '03' },
        { id: 'reviewing', type: 'decision', label: 'Reviewing', sublabel: 'quality gate', tag: 'check', step: '04' },
        { id: 'completed', type: 'success', label: 'Completed', sublabel: 'final output', tag: 'done', step: '05' },
        { id: 'approval', type: 'waiting', label: 'Needs Approval', sublabel: 'human gate', tag: 'pause' },
        { id: 'failed', type: 'failure', label: 'Failed', sublabel: 'retryable error', tag: 'retry' },
        { id: 'cancelled', type: 'failure', label: 'Cancelled', sublabel: 'terminal stop', tag: 'exit' },
      ],
      transitions: [
        { from: 'queued', to: 'planning', label: 'start' },
        { from: 'planning', to: 'executing', label: 'plan ready' },
        { from: 'executing', to: 'reviewing', label: 'steps done' },
        { from: 'reviewing', to: 'completed', label: 'pass' },
        { from: 'executing', to: 'approval', label: 'risky action', variant: 'security' },
        { from: 'approval', to: 'executing', label: 'approved' },
        { from: 'approval', to: 'cancelled', label: 'denied', variant: 'security' },
        { from: 'executing', to: 'failed', label: 'error', variant: 'security' },
        { from: 'failed', to: 'executing', label: 'retry', variant: 'dashed' },
      ],
      cards: [
        { dot: 'orange', title: 'Deterministic Spine', items: ['5 ordered stages from Queued to Completed'] },
        { dot: 'rose', title: 'Safe Guardrails', items: ['Risky actions pause in Needs Approval before execution'] },
      ],
    },
  },
  workflow: {
    label: 'Swimlane Workflow',
    badge: 'BPMN / CI',
    doc: {
      schema_version: 1,
      diagram_type: 'workflow',
      meta: {
        title: 'Production Release Swimlane Workflow',
        subtitle: 'Developer, CI Pipeline, and Production verification lanes',
      },
      lanes: ['Developer', 'CI / QA', 'Production'],
      nodes: [
        { id: 'pr', lane: 'Developer', col: 0, kind: 'start', label: 'Open Pull Request', sublabel: 'git push feature' },
        { id: 'tests', lane: 'CI / QA', col: 1, kind: 'step', label: 'Lint + Unit Tests', sublabel: 'TypeScript & Vitest' },
        { id: 'gate', lane: 'CI / QA', col: 2, kind: 'decision', label: 'All Checks Pass?', sublabel: 'Coverage >= 80%' },
        { id: 'fix', lane: 'Developer', col: 2, kind: 'step', label: 'Fix Failures', sublabel: 'Push patch' },
        { id: 'deploy', lane: 'Production', col: 3, kind: 'step', label: 'Deploy to Edge', sublabel: 'Vercel Build' },
        { id: 'smoke', lane: 'Production', col: 4, kind: 'end', label: 'Live Smoke Check', sublabel: '200 OK verified' },
      ],
      edges: [
        { from: 'pr', to: 'tests', label: 'trigger', variant: 'emphasis' },
        { from: 'tests', to: 'gate', label: 'report' },
        { from: 'gate', to: 'fix', label: 'no', variant: 'security' },
        { from: 'fix', to: 'tests', label: 're-run', variant: 'dashed' },
        { from: 'gate', to: 'deploy', label: 'yes', variant: 'emphasis' },
        { from: 'deploy', to: 'smoke', label: 'verify' },
      ],
      cards: [
        { dot: 'emerald', title: 'Automated Gates', items: ['No code reaches Production without green CI checks'] },
      ],
    },
  },
}

function esc(v: string): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

interface Palette {
  bg: string
  grid: string
  cardBg: string
  cardBorder: string
  text: string
  muted: string
  boundaryBg: string
  boundaryBorder: string
  edge: string
  edgeEmphasis: string
  edgeSecurity: string
  accent: string
  badgeBg: string
  types: Record<string, { fill: string; stroke: string; badge: string }>
}

function getPalette(preset: ArchifyPreset, theme: ArchifyCanvasTheme): Palette {
  if (preset === 'blueprint') {
    return {
      bg: '#0c1f3a',
      grid: 'rgba(147, 197, 253, 0.12)',
      cardBg: '#122b4f',
      cardBorder: '#60a5fa',
      text: '#eff6ff',
      muted: '#93c5fd',
      boundaryBg: 'rgba(59, 130, 246, 0.08)',
      boundaryBorder: '#3b82f6',
      edge: '#93c5fd',
      edgeEmphasis: '#ff8a33',
      edgeSecurity: '#fb7185',
      accent: '#ff8a33',
      badgeBg: 'rgba(96, 165, 250, 0.18)',
      types: {
        frontend: { fill: '#15345e', stroke: '#60a5fa', badge: '#38bdf8' },
        backend: { fill: '#173257', stroke: '#ff8a33', badge: '#ff8a33' },
        database: { fill: '#123850', stroke: '#34d399', badge: '#34d399' },
        security: { fill: '#2c1f40', stroke: '#fb7185', badge: '#fb7185' },
        cloud: { fill: '#1f2c5c', stroke: '#a78bfa', badge: '#a78bfa' },
        messagebus: { fill: '#2b2d47', stroke: '#fbbf24', badge: '#fbbf24' },
        external: { fill: '#162844', stroke: '#93c5fd', badge: '#cbd5e1' },
      },
    }
  }
  if (preset === 'editorial') {
    const dark = theme === 'dark'
    return {
      bg: dark ? '#191714' : '#fbf8f3',
      grid: dark ? 'rgba(255, 232, 204, 0.06)' : 'rgba(120, 90, 60, 0.08)',
      cardBg: dark ? '#24201b' : '#ffffff',
      cardBorder: dark ? '#4a3f34' : '#d9cfc1',
      text: dark ? '#f5efe6' : '#231f1a',
      muted: dark ? '#b8aa99' : '#6b6052',
      boundaryBg: dark ? 'rgba(255, 107, 0, 0.07)' : 'rgba(255, 107, 0, 0.05)',
      boundaryBorder: '#d97706',
      edge: dark ? '#a89a88' : '#7c6f5e',
      edgeEmphasis: '#ff6b00',
      edgeSecurity: '#dc2626',
      accent: '#ff6b00',
      badgeBg: dark ? 'rgba(255, 107, 0, 0.16)' : 'rgba(255, 107, 0, 0.11)',
      types: {
        frontend: { fill: dark ? '#28231e' : '#fffdf9', stroke: '#0284c7', badge: '#0284c7' },
        backend: { fill: dark ? '#2b221a' : '#fff8f2', stroke: '#ff6b00', badge: '#ff6b00' },
        database: { fill: dark ? '#1f2922' : '#f4fbf6', stroke: '#15803d', badge: '#15803d' },
        security: { fill: dark ? '#2e1f22' : '#fff5f5', stroke: '#e11d48', badge: '#e11d48' },
        cloud: { fill: dark ? '#262030' : '#faf5ff', stroke: '#7c3aed', badge: '#7c3aed' },
        messagebus: { fill: dark ? '#2c261a' : '#fffbeb', stroke: '#d97706', badge: '#d97706' },
        external: { fill: dark ? '#24221f' : '#f7f4ee', stroke: '#78716c', badge: '#78716c' },
      },
    }
  }
  const dark = theme === 'dark' || preset === 'signal-flow'
  return {
    bg: dark ? '#0f121a' : '#f7f8fc',
    grid: dark ? 'rgba(148, 163, 184, 0.09)' : 'rgba(15, 23, 42, 0.055)',
    cardBg: dark ? '#181d29' : '#ffffff',
    cardBorder: dark ? '#2d3548' : '#dce2ee',
    text: dark ? '#f4f6fb' : '#18181b',
    muted: dark ? '#98a2b8' : '#525866',
    boundaryBg: dark ? 'rgba(255, 107, 0, 0.06)' : 'rgba(255, 107, 0, 0.045)',
    boundaryBorder: dark ? 'rgba(255, 138, 51, 0.45)' : 'rgba(255, 107, 0, 0.4)',
    edge: dark ? '#64748b' : '#94a3b8',
    edgeEmphasis: '#ff6b00',
    edgeSecurity: '#f43f5e',
    accent: '#ff6b00',
    badgeBg: dark ? 'rgba(255, 107, 0, 0.16)' : 'rgba(255, 107, 0, 0.1)',
    types: {
      frontend: { fill: dark ? '#142033' : '#f0f7ff', stroke: '#3b82f6', badge: '#3b82f6' },
      backend: { fill: dark ? '#241a14' : '#fff5ec', stroke: '#ff6b00', badge: '#ff6b00' },
      database: { fill: dark ? '#122620' : '#effcf5', stroke: '#10b981', badge: '#10b981' },
      security: { fill: dark ? '#2b1520' : '#fff1f4', stroke: '#f43f5e', badge: '#f43f5e' },
      cloud: { fill: dark ? '#201833' : '#f6f2ff', stroke: '#8b5cf6', badge: '#8b5cf6' },
      messagebus: { fill: dark ? '#282012' : '#fffbeb', stroke: '#f59e0b', badge: '#f59e0b' },
      external: { fill: dark ? '#1b202c' : '#f4f6fa', stroke: '#64748b', badge: '#64748b' },
    },
  }
}

function edgePath(
  a: ArchifyCompiledNode,
  b: ArchifyCompiledNode,
  fromSide?: string,
  toSide?: string,
): { d: string; lx: number; ly: number } {
  const acx = a.x + a.w / 2
  const acy = a.y + a.h / 2
  const bcx = b.x + b.w / 2
  const bcy = b.y + b.h / 2
  const dx = bcx - acx
  const dy = bcy - acy

  const fs = fromSide || (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top')
  const ts = toSide || (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom')

  // Slight endpoint inset keeps arrowheads crisp right at the card border without overlapping stroke
  const pt = (n: ArchifyCompiledNode, side: string, pad = 0): [number, number] => {
    if (side === 'top') return [n.x + n.w / 2, n.y - pad]
    if (side === 'bottom') return [n.x + n.w / 2, n.y + n.h + pad]
    if (side === 'left') return [n.x - pad, n.y + n.h / 2]
    return [n.x + n.w + pad, n.y + n.h / 2]
  }
  const [x1, y1] = pt(a, fs, 1)
  const [x2, y2] = pt(b, ts, 3)

  // Clean horizontal routing (straight line when aligned, rounded orthogonal elbow when stepped)
  if (fs === 'right' || fs === 'left') {
    const midX = (x1 + x2) / 2
    if (Math.abs(y1 - y2) <= 4) {
      return {
        d: `M ${x1} ${y1} L ${x2} ${y2}`,
        lx: midX,
        ly: y1 - 12,
      }
    }
    const r = Math.min(10, Math.abs(x2 - x1) / 4, Math.abs(y2 - y1) / 2)
    const dirX = x2 >= x1 ? 1 : -1
    const dirY = y2 >= y1 ? 1 : -1
    return {
      d: `M ${x1} ${y1} L ${midX - dirX * r} ${y1} Q ${midX} ${y1} ${midX} ${y1 + dirY * r} L ${midX} ${y2 - dirY * r} Q ${midX} ${y2} ${midX + dirX * r} ${y2} L ${x2} ${y2}`,
      lx: midX,
      ly: (y1 + y2) / 2,
    }
  }

  // Clean vertical routing (straight line when aligned, rounded orthogonal elbow when stepped)
  const midY = (y1 + y2) / 2
  if (Math.abs(x1 - x2) <= 4) {
    return {
      d: `M ${x1} ${y1} L ${x2} ${y2}`,
      lx: x1,
      ly: midY,
    }
  }
  const r = Math.min(10, Math.abs(y2 - y1) / 4, Math.abs(x2 - x1) / 2)
  const dirY = y2 >= y1 ? 1 : -1
  const dirX = x2 >= x1 ? 1 : -1
  return {
    d: `M ${x1} ${y1} L ${x1} ${midY - dirY * r} Q ${x1} ${midY} ${x1 + dirX * r} ${midY} L ${x2 - dirX * r} ${midY} Q ${x2} ${midY} ${x2} ${midY + dirY * r} L ${x2} ${y2}`,
    lx: (x1 + x2) / 2,
    ly: midY - 12,
  }
}

function renderEdgeLabel(lx: number, ly: number, label: string, bg: string, border: string, color: string): string {
  const pillW = Math.max(36, Math.round(label.length * 6.4 + 14))
  return `<rect x="${lx - pillW / 2}" y="${ly - 9.5}" width="${pillW}" height="18" rx="6" fill="${bg}" stroke="${border}" stroke-width="0.9" /><text x="${lx}" y="${ly + 3}" text-anchor="middle" fill="${color}" font-size="10" font-weight="700">${esc(label)}</text>`
}

export function compileArchifyDiagram(
  doc: ArchifyDocument,
  options: {
    preset: ArchifyPreset
    theme: ArchifyCanvasTheme
    focusedIds?: string[]
  },
): ArchifyCompiledResult {
  const pal = getPalette(options.preset, options.theme)
  const focusSet = options.focusedIds?.length ? new Set(options.focusedIds) : null
  const isSignal = options.preset === 'signal-flow'
  const nodes: ArchifyCompiledNode[] = []
  const edgeLinks: { from: string; to: string; label?: string }[] = []
  const layers: string[] = []

  let width = 960
  let height = 560

  const opacityFor = (id: string) => (!focusSet || focusSet.has(id) ? 1 : 0.22)
  const edgeOpacityFor = (a: string, b: string) => (!focusSet || (focusSet.has(a) && focusSet.has(b)) ? 1 : 0.16)

  if (doc.diagram_type === 'architecture') {
    const comps = doc.components ?? []
    comps.forEach((c, idx) => {
      const col = idx % 4
      const row = Math.floor(idx / 4)
      const [x, y] = c.pos ?? [60 + col * 230, 114 + row * 145]
      const [w, h] = c.size ?? [144, 60]
      nodes.push({ id: c.id, label: c.label, sublabel: c.sublabel, kind: c.type, x, y, w, h })
    })
    const nodeMap = new Map(nodes.map((n) => [n.id, n]))

    // Guarantee safe vertical clearance below the title/subtitle header (even for saved or AI-generated docs)
    const minHeaderClearance = doc.meta.subtitle ? 74 : 52
    let minContentY = nodes.length ? Math.min(...nodes.map((n) => n.y)) : minHeaderClearance
    for (const b of doc.boundaries ?? []) {
      const wrapped = b.wraps.map((id) => nodeMap.get(id)).filter((n): n is ArchifyCompiledNode => Boolean(n))
      if (wrapped.length) {
        minContentY = Math.min(minContentY, Math.min(...wrapped.map((n) => n.y)) - 42)
      }
    }
    if (minContentY < minHeaderClearance) {
      const shiftY = Math.ceil(minHeaderClearance - minContentY)
      for (const n of nodes) n.y += shiftY
    }

    if (nodes.length) {
      width = Math.max(980, Math.max(...nodes.map((n) => n.x + n.w)) + 64)
      height = Math.max(560, Math.max(...nodes.map((n) => n.y + n.h)) + 64)
    }

    // Boundaries
    for (const b of doc.boundaries ?? []) {
      const wrapped = b.wraps.map((id) => nodeMap.get(id)).filter((n): n is ArchifyCompiledNode => Boolean(n))
      if (!wrapped.length) continue
      const pad = 26
      const minX = Math.min(...wrapped.map((n) => n.x)) - pad
      const minY = Math.min(...wrapped.map((n) => n.y)) - pad - 16
      const maxX = Math.max(...wrapped.map((n) => n.x + n.w)) + pad
      const maxY = Math.max(...wrapped.map((n) => n.y + n.h)) + pad
      layers.push(
        `<g class="archify-boundary">
          <rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" rx="16" fill="${pal.boundaryBg}" stroke="${pal.boundaryBorder}" stroke-width="1.5" stroke-dasharray="6 5" />
          <text x="${minX + 14}" y="${minY + 18}" fill="${pal.accent}" font-size="10.5" font-weight="800" letter-spacing="0.06em">${esc(b.label.toUpperCase())}</text>
        </g>`,
      )
    }

    // Connections
    for (const conn of doc.connections ?? []) {
      const a = nodeMap.get(conn.from)
      const b = nodeMap.get(conn.to)
      if (!a || !b) continue
      edgeLinks.push({ from: conn.from, to: conn.to, label: conn.label })
      const { d, lx, ly } = edgePath(a, b, conn.fromSide, conn.toSide)
      const stroke =
        conn.variant === 'emphasis'
          ? pal.edgeEmphasis
          : conn.variant === 'security'
            ? pal.edgeSecurity
            : pal.edge
      const dash = conn.variant === 'dashed' || conn.variant === 'return' ? '6 4' : ''
      const marker =
        conn.variant === 'emphasis'
          ? 'url(#arrow-accent)'
          : conn.variant === 'security'
            ? 'url(#arrow-sec)'
            : 'url(#arrow-default)'
      const op = edgeOpacityFor(conn.from, conn.to)
      layers.push(
        `<g opacity="${op}">
          <path d="${d}" fill="none" stroke="${stroke}" stroke-width="${conn.variant === 'emphasis' ? 2 : 1.6}" stroke-linecap="round" stroke-linejoin="round" ${dash ? `stroke-dasharray="${dash}"` : ''} marker-end="${marker}" ${isSignal ? 'class="signal-edge"' : ''} />
          ${conn.label ? renderEdgeLabel(lx, ly, conn.label, pal.cardBg, pal.cardBorder, pal.muted) : ''}
        </g>`,
      )
    }

    // Component cards
    for (const c of comps) {
      const n = nodeMap.get(c.id)!
      const style = pal.types[c.type] ?? pal.types.backend!
      const op = opacityFor(c.id)
      layers.push(
        `<g data-node-id="${esc(c.id)}" opacity="${op}" style="cursor:pointer">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="12" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.6" />
          <rect x="${n.x}" y="${n.y + 10}" width="4" height="${n.h - 20}" rx="2" fill="${style.badge}" />
          <text x="${n.x + 14}" y="${n.y + 24}" fill="${pal.text}" font-size="12.5" font-weight="700">${esc(c.label)}</text>
          ${c.sublabel ? `<text x="${n.x + 14}" y="${n.y + 41}" fill="${pal.muted}" font-size="10.5">${esc(c.sublabel)}</text>` : ''}
          ${c.tag ? `<rect x="${n.x + n.w - c.tag.length * 5.8 - 14}" y="${n.y - 9}" width="${c.tag.length * 5.8 + 12}" height="16" rx="8" fill="${style.badge}" /><text x="${n.x + n.w - 8}" y="${n.y + 2}" text-anchor="end" fill="#fff" font-size="9" font-weight="700">${esc(c.tag)}</text>` : ''}
        </g>`,
      )
    }
  } else if (doc.diagram_type === 'erd') {
    const entities = doc.entities ?? []
    const colW = 332
    const rowH = 232
    entities.forEach((ent, idx) => {
      const col = ent.col ?? idx % 3
      const row = ent.row ?? Math.floor(idx / 3)
      const h = 44 + Math.max(1, ent.attributes.length) * 24 + 10
      nodes.push({
        id: ent.id,
        label: ent.label,
        sublabel: ent.tag,
        kind: 'entity',
        x: 50 + col * colW,
        y: 80 + row * rowH,
        w: 224,
        h,
      })
    })
    const nodeMap = new Map(nodes.map((n) => [n.id, n]))
    if (nodes.length) {
      width = Math.max(920, Math.max(...nodes.map((n) => n.x + n.w)) + 60)
      height = Math.max(540, Math.max(...nodes.map((n) => n.y + n.h)) + 60)
    }

    for (const rel of doc.relationships ?? []) {
      const a = nodeMap.get(rel.from)
      const b = nodeMap.get(rel.to)
      if (!a || !b) continue
      edgeLinks.push({ from: rel.from, to: rel.to, label: `${rel.cardinality ?? '1:N'} ${rel.label ?? ''}`.trim() })
      const { d, lx, ly } = edgePath(a, b)
      const op = edgeOpacityFor(rel.from, rel.to)
      const lbl = [rel.cardinality, rel.label].filter(Boolean).join(' · ')
      layers.push(
        `<g opacity="${op}">
          <path d="${d}" fill="none" stroke="${pal.edgeEmphasis}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${rel.optional ? 'stroke-dasharray="5 4"' : ''} marker-end="url(#arrow-accent)" ${isSignal ? 'class="signal-edge"' : ''} />
          ${lbl ? renderEdgeLabel(lx, ly, lbl, pal.cardBg, pal.cardBorder, pal.accent) : ''}
        </g>`,
      )
    }

    for (const ent of entities) {
      const n = nodeMap.get(ent.id)!
      const op = opacityFor(ent.id)
      const attrRows = ent.attributes
        .map((a, i) => {
          const ay = n.y + 46 + i * 24
          const keyBadge = a.key
            ? `<rect x="${n.x + 10}" y="${ay - 10}" width="22" height="14" rx="4" fill="${a.key === 'pk' ? '#ff6b00' : a.key === 'fk' ? '#3b82f6' : '#10b981'}" /><text x="${n.x + 21}" y="${ay}" text-anchor="middle" fill="#fff" font-size="8.5" font-weight="800">${a.key.toUpperCase()}</text>`
            : ''
          return `<line x1="${n.x}" y1="${ay - 14}" x2="${n.x + n.w}" y2="${ay - 14}" stroke="${pal.cardBorder}" stroke-width="0.8" />
            ${keyBadge}
            <text x="${n.x + (a.key ? 38 : 12)}" y="${ay}" fill="${pal.text}" font-size="11.5" font-weight="${a.key === 'pk' ? '700' : '500'}">${esc(a.name)}${a.nullable ? '?' : ''}</text>
            <text x="${n.x + n.w - 10}" y="${ay}" text-anchor="end" fill="${pal.muted}" font-size="10.5" font-family="monospace">${esc(a.type)}</text>`
        })
        .join('')
      layers.push(
        `<g data-node-id="${esc(ent.id)}" opacity="${op}" style="cursor:pointer">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="12" fill="${pal.cardBg}" stroke="${pal.cardBorder}" stroke-width="1.5" />
          <path d="M ${n.x} ${n.y + 12} Q ${n.x} ${n.y} ${n.x + 12} ${n.y} H ${n.x + n.w - 12} Q ${n.x + n.w} ${n.y} ${n.x + n.w} ${n.y + 12} V ${n.y + 32} H ${n.x} Z" fill="${pal.accent}" />
          <text x="${n.x + 12}" y="${n.y + 21}" fill="#ffffff" font-size="12.5" font-weight="800">${esc(ent.label)}</text>
          ${ent.tag ? `<text x="${n.x + n.w - 10}" y="${n.y + 20}" text-anchor="end" fill="rgba(255,255,255,0.85)" font-size="9.5" font-weight="600">${esc(ent.tag)}</text>` : ''}
          ${attrRows}
        </g>`,
      )
    }
  } else if (doc.diagram_type === 'class') {
    const types = doc.types ?? []
    const colW = 290
    const rowH = 195
    types.forEach((t, idx) => {
      const col = t.col ?? idx % 3
      const row = t.row ?? Math.floor(idx / 3)
      const attrCount = t.attributes?.length ?? 0
      const methCount = t.methods?.length ?? 0
      const h = 48 + (attrCount ? attrCount * 18 + 10 : 0) + (methCount ? methCount * 18 + 10 : 0) + 8
      nodes.push({
        id: t.id,
        label: t.label,
        sublabel: t.kind,
        kind: t.kind,
        x: 48 + col * colW,
        y: 80 + row * rowH,
        w: 244,
        h: Math.max(82, h),
      })
    })
    const nodeMap = new Map(nodes.map((n) => [n.id, n]))
    if (nodes.length) {
      width = Math.max(920, Math.max(...nodes.map((n) => n.x + n.w)) + 60)
      height = Math.max(600, Math.max(...nodes.map((n) => n.y + n.h)) + 60)
    }

    for (const r of doc.relations ?? []) {
      const a = nodeMap.get(r.from)
      const b = nodeMap.get(r.to)
      if (!a || !b) continue
      edgeLinks.push({ from: r.from, to: r.to, label: r.label || r.kind })
      const { d, lx, ly } = edgePath(a, b)
      const dashed = r.kind === 'implements' || r.kind === 'uses'
      const marker = r.kind === 'extends' || r.kind === 'implements' ? 'url(#arrow-inherit)' : 'url(#arrow-accent)'
      layers.push(
        `<g opacity="${edgeOpacityFor(r.from, r.to)}">
          <path d="${d}" fill="none" stroke="${pal.edgeEmphasis}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${dashed ? 'stroke-dasharray="5 4"' : ''} marker-end="${marker}" ${isSignal ? 'class="signal-edge"' : ''} />
          ${r.label ? renderEdgeLabel(lx, ly, r.label, pal.cardBg, pal.cardBorder, pal.muted) : ''}
        </g>`,
      )
    }

    const vis = (v?: string) => (v === 'private' ? '−' : v === 'protected' ? '#' : '+')
    for (const t of types) {
      const n = nodeMap.get(t.id)!
      const headerColor =
        t.kind === 'interface' ? '#7c3aed' : t.kind === 'enum' ? '#059669' : t.kind === 'abstract' ? '#d97706' : '#ff6b00'
      let cy = n.y + 52
      const parts: string[] = []
      if (t.attributes?.length) {
        parts.push(`<line x1="${n.x}" y1="${cy - 10}" x2="${n.x + n.w}" y2="${cy - 10}" stroke="${pal.cardBorder}" />`)
        for (const a of t.attributes) {
          parts.push(
            `<text x="${n.x + 12}" y="${cy + 4}" fill="${pal.text}" font-size="10.5" font-family="monospace">${vis(a.visibility)} ${esc(a.name)}${a.type ? `: ${esc(a.type)}` : ''}</text>`,
          )
          cy += 18
        }
        cy += 6
      }
      if (t.methods?.length) {
        parts.push(`<line x1="${n.x}" y1="${cy - 10}" x2="${n.x + n.w}" y2="${cy - 10}" stroke="${pal.cardBorder}" />`)
        for (const m of t.methods) {
          parts.push(
            `<text x="${n.x + 12}" y="${cy + 4}" fill="${pal.text}" font-size="10.5" font-family="monospace" ${m.abstract ? 'font-style="italic"' : ''}>${vis(m.visibility)} ${esc(m.name)}(${esc(m.parameters ?? '')})${m.returns ? `: ${esc(m.returns)}` : ''}</text>`,
          )
          cy += 18
        }
      }
      layers.push(
        `<g data-node-id="${esc(t.id)}" opacity="${opacityFor(t.id)}" style="cursor:pointer">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="12" fill="${pal.cardBg}" stroke="${headerColor}" stroke-width="1.6" />
          <text x="${n.x + n.w / 2}" y="${n.y + 16}" text-anchor="middle" fill="${headerColor}" font-size="9.5" font-weight="700">&lt;&lt;${esc(t.kind)}&gt;&gt;</text>
          <text x="${n.x + n.w / 2}" y="${n.y + 33}" text-anchor="middle" fill="${pal.text}" font-size="13" font-weight="800">${esc(t.label)}</text>
          ${parts.join('')}
        </g>`,
      )
    }
  } else if (doc.diagram_type === 'sequence') {
    const participants = doc.participants ?? []
    const messages = doc.messages ?? []
    const spacing = 185
    const startX = 64
    width = Math.max(920, startX * 2 + Math.max(1, participants.length - 1) * spacing + 140)
    height = Math.max(500, 175 + messages.length * 44 + 50)

    participants.forEach((p, idx) => {
      nodes.push({
        id: p.id,
        label: p.label,
        sublabel: p.sublabel,
        kind: p.type,
        x: startX + idx * spacing,
        y: 78,
        w: 130,
        h: 52,
      })
    })
    const nodeMap = new Map(nodes.map((n) => [n.id, n]))

    // Lifelines
    for (const p of participants) {
      const n = nodeMap.get(p.id)!
      const cx = n.x + n.w / 2
      const style = pal.types[p.type] ?? pal.types.backend!
      layers.push(
        `<g data-node-id="${esc(p.id)}" opacity="${opacityFor(p.id)}" style="cursor:pointer">
          <line x1="${cx}" y1="${n.y + n.h}" x2="${cx}" y2="${height - 34}" stroke="${pal.cardBorder}" stroke-width="1.6" stroke-dasharray="5 5" />
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="11" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.6" />
          <text x="${cx}" y="${n.y + 23}" text-anchor="middle" fill="${pal.text}" font-size="12" font-weight="800">${esc(p.label)}</text>
          ${p.sublabel ? `<text x="${cx}" y="${n.y + 39}" text-anchor="middle" fill="${pal.muted}" font-size="10">${esc(p.sublabel)}</text>` : ''}
        </g>`,
      )
    }

    // Messages
    messages.forEach((m, idx) => {
      const a = nodeMap.get(m.from)
      const b = nodeMap.get(m.to)
      if (!a || !b) return
      edgeLinks.push({ from: m.from, to: m.to, label: m.label })
      const y = 166 + idx * 44
      const x1 = a.x + a.w / 2
      const x2 = b.x + b.w / 2
      const stroke =
        m.variant === 'emphasis'
          ? pal.edgeEmphasis
          : m.variant === 'security'
            ? pal.edgeSecurity
            : pal.edge
      const dashed = m.variant === 'return' || m.variant === 'dashed'
      const marker =
        m.variant === 'emphasis' ? 'url(#arrow-accent)' : m.variant === 'security' ? 'url(#arrow-sec)' : 'url(#arrow-default)'
      const mid = (x1 + x2) / 2
      layers.push(
        `<g opacity="${edgeOpacityFor(m.from, m.to)}">
          <circle cx="${x1}" cy="${y}" r="3.5" fill="${stroke}" />
          <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${stroke}" stroke-width="${m.variant === 'emphasis' ? 2 : 1.6}" ${dashed ? 'stroke-dasharray="5 4"' : ''} marker-end="${marker}" ${isSignal ? 'class="signal-edge"' : ''} />
          ${renderEdgeLabel(mid, y - 14, m.label, pal.cardBg, pal.cardBorder, pal.text)}
        </g>`,
      )
    })
  } else if (doc.diagram_type === 'lifecycle') {
    const states = doc.states ?? []
    const mainSet = new Set(doc.mainPath ?? [])
    const mainList = (doc.mainPath ?? []).map((id) => states.find((s) => s.id === id)).filter((s): s is ArchifyLifecycleState => Boolean(s))
    const branchList = states.filter((s) => !mainSet.has(s.id))

    mainList.forEach((s, idx) => {
      nodes.push({ id: s.id, label: s.label, sublabel: s.sublabel, kind: s.type, x: 54 + idx * 185, y: 110, w: 146, h: 66 })
    })
    branchList.forEach((s, idx) => {
      nodes.push({ id: s.id, label: s.label, sublabel: s.sublabel, kind: s.type, x: 240 + idx * 210, y: 290, w: 152, h: 66 })
    })
    const nodeMap = new Map(nodes.map((n) => [n.id, n]))
    if (nodes.length) {
      width = Math.max(960, Math.max(...nodes.map((n) => n.x + n.w)) + 60)
      height = Math.max(440, Math.max(...nodes.map((n) => n.y + n.h)) + 70)
    }

    for (const tr of doc.transitions ?? []) {
      const a = nodeMap.get(tr.from)
      const b = nodeMap.get(tr.to)
      if (!a || !b) continue
      edgeLinks.push({ from: tr.from, to: tr.to, label: tr.label })
      const { d, lx, ly } = edgePath(a, b)
      const stroke = tr.variant === 'security' ? pal.edgeSecurity : pal.edgeEmphasis
      layers.push(
        `<g opacity="${edgeOpacityFor(tr.from, tr.to)}">
          <path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.8" ${tr.variant === 'dashed' ? 'stroke-dasharray="5 4"' : ''} marker-end="${tr.variant === 'security' ? 'url(#arrow-sec)' : 'url(#arrow-accent)'}" ${isSignal ? 'class="signal-edge"' : ''} />
          ${tr.label ? `<rect x="${lx - tr.label.length * 3.3 - 5}" y="${ly - 10}" width="${tr.label.length * 6.6 + 10}" height="16" rx="5" fill="${pal.bg}" /><text x="${lx}" y="${ly + 2}" text-anchor="middle" fill="${pal.muted}" font-size="10" font-weight="600">${esc(tr.label)}</text>` : ''}
        </g>`,
      )
    }

    const stateColor: Record<string, string> = {
      start: '#3b82f6',
      active: '#ff6b00',
      decision: '#d97706',
      waiting: '#8b5cf6',
      success: '#10b981',
      failure: '#f43f5e',
    }
    for (const s of states) {
      const n = nodeMap.get(s.id)!
      const c = stateColor[s.type] ?? '#ff6b00'
      layers.push(
        `<g data-node-id="${esc(s.id)}" opacity="${opacityFor(s.id)}" style="cursor:pointer">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${s.type === 'start' || s.type === 'success' ? 24 : 12}" fill="${pal.cardBg}" stroke="${c}" stroke-width="2" />
          ${s.step ? `<text x="${n.x + 12}" y="${n.y + 18}" fill="${c}" font-size="9.5" font-weight="800">${esc(s.step)}</text>` : ''}
          <text x="${n.x + (s.step ? 32 : 14)}" y="${n.y + 28}" fill="${pal.text}" font-size="12.5" font-weight="800">${esc(s.label)}</text>
          ${s.sublabel ? `<text x="${n.x + 14}" y="${n.y + 47}" fill="${pal.muted}" font-size="10.5">${esc(s.sublabel)}</text>` : ''}
        </g>`,
      )
    }
  } else {
    // Workflow swimlanes
    const lanes = doc.lanes ?? Array.from(new Set((doc.nodes ?? []).map((n) => n.lane)))
    const laneH = 132
    const wNodes = doc.nodes ?? []
    wNodes.forEach((wn) => {
      const laneIdx = Math.max(0, lanes.indexOf(wn.lane))
      nodes.push({
        id: wn.id,
        label: wn.label,
        sublabel: wn.sublabel,
        kind: wn.kind ?? 'step',
        x: 150 + wn.col * 190,
        y: 56 + laneIdx * laneH + 34,
        w: 146,
        h: 62,
      })
    })
    const nodeMap = new Map(nodes.map((n) => [n.id, n]))
    width = Math.max(960, Math.max(...nodes.map((n) => n.x + n.w), 800) + 60)
    height = Math.max(420, 64 + lanes.length * laneH + 24)

    lanes.forEach((lane, idx) => {
      const ly = 56 + idx * laneH
      layers.push(
        `<g>
          <rect x="20" y="${ly}" width="${width - 40}" height="${laneH - 10}" rx="12" fill="${pal.boundaryBg}" stroke="${pal.cardBorder}" stroke-width="1.2" />
          <text x="36" y="${ly + 24}" fill="${pal.accent}" font-size="11" font-weight="800">${esc(lane.toUpperCase())}</text>
        </g>`,
      )
    })

    for (const e of doc.edges ?? []) {
      const a = nodeMap.get(e.from)
      const b = nodeMap.get(e.to)
      if (!a || !b) continue
      edgeLinks.push({ from: e.from, to: e.to, label: e.label })
      const { d, lx, ly } = edgePath(a, b)
      const stroke = e.variant === 'security' ? pal.edgeSecurity : pal.edgeEmphasis
      layers.push(
        `<g opacity="${edgeOpacityFor(e.from, e.to)}">
          <path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.8" ${e.variant === 'dashed' ? 'stroke-dasharray="5 4"' : ''} marker-end="${e.variant === 'security' ? 'url(#arrow-sec)' : 'url(#arrow-accent)'}" ${isSignal ? 'class="signal-edge"' : ''} />
          ${e.label ? `<rect x="${lx - e.label.length * 3.3 - 5}" y="${ly - 10}" width="${e.label.length * 6.6 + 10}" height="16" rx="5" fill="${pal.bg}" /><text x="${lx}" y="${ly + 2}" text-anchor="middle" fill="${pal.muted}" font-size="10" font-weight="600">${esc(e.label)}</text>` : ''}
        </g>`,
      )
    }

    for (const wn of wNodes) {
      const n = nodeMap.get(wn.id)!
      const stroke = wn.kind === 'decision' ? '#d97706' : wn.kind === 'start' ? '#3b82f6' : wn.kind === 'end' ? '#10b981' : '#ff6b00'
      layers.push(
        `<g data-node-id="${esc(wn.id)}" opacity="${opacityFor(wn.id)}" style="cursor:pointer">
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${wn.kind === 'start' || wn.kind === 'end' ? 24 : 11}" fill="${pal.cardBg}" stroke="${stroke}" stroke-width="1.8" />
          <text x="${n.x + 12}" y="${n.y + 26}" fill="${pal.text}" font-size="12" font-weight="700">${esc(wn.label)}</text>
          ${wn.sublabel ? `<text x="${n.x + 12}" y="${n.y + 44}" fill="${pal.muted}" font-size="10">${esc(wn.sublabel)}</text>` : ''}
        </g>`,
      )
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Inter, system-ui, -apple-system, sans-serif">
  <defs>
    <pattern id="archify-grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="${pal.grid}" stroke-width="1"/>
    </pattern>
    <marker id="arrow-default" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${pal.edge}"/>
    </marker>
    <marker id="arrow-accent" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${pal.edgeEmphasis}"/>
    </marker>
    <marker id="arrow-sec" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${pal.edgeSecurity}"/>
    </marker>
    <marker id="arrow-inherit" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="8.5" markerHeight="8.5" orient="auto-start-reverse">
      <path d="M 1 1 L 11 6 L 1 11 z" fill="${pal.bg}" stroke="${pal.edgeEmphasis}" stroke-width="1.5"/>
    </marker>
    ${isSignal ? `<style>.signal-edge { stroke-dasharray: 8 5; animation: archifyFlow 1.4s linear infinite; } @keyframes archifyFlow { from { stroke-dashoffset: 26; } to { stroke-dashoffset: 0; } }</style>` : ''}
  </defs>
  <rect width="100%" height="100%" fill="${pal.bg}" />
  <rect width="100%" height="100%" fill="url(#archify-grid)" />
  <g>
    <text x="24" y="28" fill="${pal.text}" font-size="15" font-weight="800">${esc(doc.meta.title)}</text>
    ${doc.meta.subtitle ? `<text x="24" y="45" fill="${pal.muted}" font-size="11">${esc(doc.meta.subtitle)}</text>` : ''}
  </g>
  ${layers.join('\n')}
</svg>`

  return { svg, width, height, nodes, edgeLinks }
}

export function buildStandaloneArchifyHtml(doc: ArchifyDocument, svg: string): string {
  const cardsHtml = (doc.cards ?? [])
    .map(
      (c) => `<div class="card"><h3>${esc(c.title)}</h3><ul>${c.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`,
    )
    .join('')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(doc.meta.title)} — Archify · AIHubTools</title>
<style>
  body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #0f121a; color: #f4f6fb; }
  header { padding: 14px 20px; border-bottom: 1px solid #262c3d; display: flex; justify-content: space-between; align-items: center; }
  header strong { font-size: 15px; }
  header span { font-size: 12px; color: #ff8a33; }
  main { padding: 16px; display: flex; flex-direction: column; gap: 16px; max-width: 1280px; margin: 0 auto; }
  .stage { border-radius: 14px; overflow: auto; border: 1px solid #262c3d; background: #141824; }
  .stage svg { display: block; width: 100%; height: auto; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
  .card { border-radius: 12px; padding: 14px; background: #181d29; border: 1px solid #262c3d; }
  .card h3 { margin: 0 0 8px; font-size: 13px; color: #ff8a33; }
  .card ul { margin: 0; padding-left: 18px; font-size: 12px; color: #cbd5e1; line-height: 1.55; }
</style>
</head>
<body>
  <header><strong>${esc(doc.meta.title)}</strong><span>Archify Diagram · AIHubTools</span></header>
  <main>
    <div class="stage">${svg}</div>
    ${cardsHtml ? `<div class="cards">${cardsHtml}</div>` : ''}
  </main>
</body>
</html>`
}
