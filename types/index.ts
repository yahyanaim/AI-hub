// ============================================================
// AI Hunt — Core domain types
// ============================================================

export type ToolCategory =
  | 'writing'
  | 'coding'
  | 'image'
  | 'video'
  | 'audio'
  | 'productivity'
  | 'research'
  | 'marketing'
  | 'data'
  | 'agents'
  | 'sales-leads'
  | 'automation'
  | 'social-community'
  | 'design-ui-ux'
  | 'finance'
  | 'email'
  | 'api-backend'
  | 'engineering-data'
  | 'open-source'
  | 'open-source-ai'
  | 'seo'
  | 'education'
  | 'ai-skills'
  | 'for-creators'
  | 'no-code-platforms'
  | 'extension'
  | 'other'

export type DevToolCategory =
  | 'analytics'
  | 'api'
  | 'artifact'
  | 'auth'
  | 'baas'
  | 'cdn'
  | 'ci-cd'
  | 'cli'
  | 'cms'
  | 'code-quality'
  | 'collaboration'
  | 'commenting'
  | 'conception'
  | 'containers'
  | 'crash-reporting'
  | 'database'
  | 'debugging'
  | 'developer-tools'
  | 'dns'
  | 'domain'
  | 'email'
  | 'feature-flags'
  | 'forms'
  | 'framework'
  | 'freelancing'
  | 'help-desk'
  | 'hosting'
  | 'ide'
  | 'library'
  | 'logging'
  | 'low-code'
  | 'messaging'
  | 'mobile'
  | 'monitoring'
  | 'other'
  | 'paas'
  | 'payment'
  | 'project-management'
  | 'remote-desktop'
  | 'remote-work'
  | 'screenshot'
  | 'search'
  | 'security'
  | 'seo'
  | 'session-recording'
  | 'source-control'
  | 'starter-pack'
  | 'storage'
  | 'templates'
  | 'testing'
  | 'translation'
  | 'dev-extension'
  | 'programmer-websites'
  | 'repo'
  | 'websites'

export type EditToolCategory =
  | 'pdf'
  | 'image-editing'
  | 'photo'
  | 'converter'
  | 'design'
  | 'diagram'
  | 'cad'
  | 'color'
  | 'video'
  | 'animation'
  | 'audio'
  | '3d'
  | 'capture'
  | 'text'
  | 'file'
  | 'storage'
  | 'websites'
  | 'free-books'
  | 'browsers'
  | 'office'
  | 'other'

export type Pricing = 'free' | 'freemium' | 'paid' | 'open-source'

export type ItemType = 'tool' | 'devtool' | 'prompt' | 'repo' | 'course' | 'offer'
export type InteractionItemType = ItemType | 'kit'

export interface DevTool {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  url: string
  logoUrl: string
  category: DevToolCategory
  tags: string[]
  pricing: Pricing
  upvotes: number
  bookmarks: number
  submittedBy: string
  featured: boolean
  featuredDate?: string
  createdAt: string
  updatedAt: string
  tools?: string[]
}

export interface Tool {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  url: string
  logoUrl: string
  category: ToolCategory
  tags: string[]
  pricing: Pricing
  upvotes: number
  bookmarks: number
  submittedBy: string
  featured: boolean
  featuredDate?: string
  createdAt: string
  updatedAt: string
  screenshots?: string[]
  relatedDevTools?: string[]
  relatedRepos?: string[]
}

export type PromptCategory =
  | 'coding'
  | 'writing'
  | 'marketing'
  | 'design'
  | 'data'
  | 'productivity'
  | 'education'
  | 'other'

export interface Prompt {
  id: string
  slug: string
  title: string
  description: string
  promptText: string
  model: string[]
  category: PromptCategory
  tags: string[]
  upvotes: number
  copies: number
  submittedBy: string
  featured: boolean
  variables?: Array<{ name: string; description: string; defaultValue?: string }>
  exampleOutput?: string
  createdAt: string
  updatedAt: string
}

export type CourseCategory =
  | 'high-recommended'
  | 'fullstack'
  | 'backend'
  | 'frontend'
  | 'testing'
  | 'cloud'
  | 'data-science'
  | 'datacamp'
  | 'prompt-engineering'
  | 'ai-engineering'
  | 'python'
  | 'computer-science'
  | 'cybersecurity'
  | 'math'
  | 'writing'
  | 'automation'
  | 'learn-from-repos'
  | 'english'

export interface RoadmapStep {
  title: string
  topics: string[]
  duration: string
  url?: string
  description?: string
}

export interface Course {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  url: string
  logoUrl: string
  category: CourseCategory
  difficulty: 'beginner' | 'intermediate' | 'advanced'
  duration: string
  pricing: Pricing
  roadmap: RoadmapStep[]
  upvotes: number
  bookmarks: number
  submittedBy: string
  featured: boolean
  featuredDate?: string
  tags?: string[]
  createdAt: string
  updatedAt: string
  nameAr?: string
  taglineAr?: string
  descriptionAr?: string
  stepsAr?: RoadmapStep[]
}

export interface Repo {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  url: string
  logoUrl: string
  category: EditToolCategory
  tags: string[]
  pricing: Pricing
  upvotes: number
  bookmarks: number
  submittedBy: string
  featured: boolean
  featuredDate?: string
  createdAt: string
  updatedAt: string
}

export type OfferCategory =
  | 'learning'
  | 'fellowship'
  | 'scholarship'
  | 'api-access'
  | 'tool'
  | 'guide'
  | 'forstartups'
  | 'startup-discounts'
  | 'ai-perks'
  | 'student-perks'
  | 'edu'

export interface OfferStep {
  title: string
  description: string
  duration?: string
  url?: string
}

export interface Offer {
  id: string
  slug: string
  name: string
  tagline: string
  description: string
  url: string
  logoUrl: string
  partnerLogos?: { name: string; url: string }[]
  category: OfferCategory
  tags: string[]
  /** Omitted when the announcement does not specify a price. */
  pricing?: Pricing
  steps: OfferStep[]
  upvotes: number
  bookmarks: number
  submittedBy: string
  featured: boolean
  createdAt: string
  updatedAt: string
  /** Optional application deadline (ISO). Drives Ended / Ending-soon badges. */
  endsAt?: string
  // --- Paid guide (MVP: direct virement + WhatsApp delivery) ---
  /** Fixed price, e.g. 99. Undefined = free offer. */
  price?: number
  /** ISO currency, e.g. 'MAD'. Defaults to MAD for guides. */
  currency?: string
  /** Number of PDF pages shown on card/landing. */
  pages?: number
  /** Difficulty/level shown on card/landing. */
  level?: 'beginner' | 'intermediate' | 'advanced'
  /** Average rating 0-5 shown as stars. */
  rating?: number
  reviewsCount?: number
  /** Money-back / trust line, e.g. '7-day guarantee'. */
  guarantee?: string
  // Arabic (Option A - bilingual offers)
  nameAr?: string
  taglineAr?: string
  descriptionAr?: string
  stepsAr?: OfferStep[]
}

export interface User {
  id: string
  username: string
  displayName: string
  avatarUrl?: string
  bio?: string
  website?: string
  twitterHandle?: string
  githubHandle?: string
  upvotedItems: string[]
  bookmarkedItems: string[]
  submittedTools: string[]
  submittedDevTools: string[]
  submittedRepos: string[]
  submittedPrompts: string[]
  karma: number
  createdAt: string
  /** Sequential signup index from the server counter. */
  signupNumber?: number
  /** True only once the user verifies their email address via OTP. */
  emailVerified?: boolean
}

export type AnyItem = Tool | DevTool | Prompt | Repo | Course | Offer

export interface Comment {
  id: string
  itemId: string
  userId: string
  body: string
  createdAt: string
}

// ============================================================
// Label / display maps
// ============================================================

export const TOOL_CATEGORY_LABELS: Record<ToolCategory, string> = {
  writing: 'Writing',
  coding: 'Coding',
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
  productivity: 'Productivity',
  research: 'Research',
  marketing: 'Marketing',
  data: 'Data',
  agents: 'Agents',
  'sales-leads': 'Sales & Leads',
  automation: 'AI Automation',
  'social-community': 'Social Community',
  'design-ui-ux': 'Design UI/UX',
  finance: 'Finance',
  email: 'Email',
  'api-backend': 'API Backend',
  'engineering-data': 'Engineering & Data',
  'open-source': 'Open Source',
  'open-source-ai': 'Open Source AI',
  seo: 'SEO Tools',
  education: 'Education',
  'ai-skills': 'AI Skills',
  'for-creators': 'For Creators',
  'no-code-platforms': 'No Code Platforms',
  extension: 'Extensions',
  other: 'Other',
}

export const DEVTOOL_CATEGORY_LABELS: Record<DevToolCategory, string> = {
  analytics: 'Analytics',
  api: 'API',
  artifact: 'Artifact Repos',
  auth: 'Authentication',
  baas: 'BaaS',
  cdn: 'CDN & Protection',
  'ci-cd': 'CI/CD',
  cli: 'CLI',
  cms: 'CMS',
  'code-quality': 'Code Quality',
  collaboration: 'Collaboration',
  commenting: 'Commenting',
  conception: 'Conception',
  containers: 'Containers',
  'crash-reporting': 'Crash Reporting',
  database: 'Database',
  debugging: 'Debugging',
  'developer-tools': 'Developers Tools',
  dns: 'DNS',
  domain: 'Domain',
  email: 'Email',
  'feature-flags': 'Feature Flags',
  forms: 'Forms',
  framework: 'Framework',
  freelancing: 'Freelancing',
  'help-desk': 'Help Desk',
  hosting: 'Hosting & VPS',
  ide: 'IDE',
  library: 'Library',
  logging: 'Log Management',
  'low-code': 'Low-Code',
  messaging: 'Messaging & Streaming',
  mobile: 'Mobile',
  monitoring: 'Monitoring',
  other: 'Other',
  paas: 'PaaS',
  payment: 'Payment',
  'project-management': 'Project Management',
  'remote-desktop': 'Remote Desktop',
  'remote-work': 'Remote Work',
  screenshot: 'Screenshot APIs',
  search: 'Search',
  security: 'Security',
  seo: 'SEO Tools',
  'session-recording': 'Session Recording',
  'source-control': 'Source Control',
  'starter-pack': 'Starter Packs',
  storage: 'Storage & Media',
  templates: 'Templates',
  testing: 'Testing',
  translation: 'Translation',
  'dev-extension': 'Dev Extensions',
  'programmer-websites': 'Programmer Websites',
  repo: 'Repos',
  websites: 'Websites',
}

export const REPO_CATEGORY_LABELS: Record<EditToolCategory, string> = {
  pdf: 'PDF',
  'image-editing': 'Image',
  photo: 'Photo & RAW',
  converter: 'Converter',
  design: 'Design',
  diagram: 'Diagrams',
  cad: 'CAD & Engineering',
  color: 'Color Tools',
  video: 'Video',
  animation: 'Animation',
  audio: 'Audio & Music',
  '3d': '3D & Animation',
  capture: 'Record & Stream',
  text: 'Text',
  file: 'File',
  storage: 'Storage',
  websites: 'Websites',
  'free-books': 'Free Books',
  browsers: 'Browsers',
  office: 'Office',
  other: 'Other',
}

export const COURSE_CATEGORY_LABELS: Record<CourseCategory, string> = {
  'high-recommended': 'High Recommended',
  fullstack: 'Fullstack',
  backend: 'Back End',
  frontend: 'Front End',
  testing: 'Testing',
  cloud: 'Cloud (AWS & Oracle)',
  'data-science': 'Data Science',
  datacamp: 'DataCamp',
  'prompt-engineering': 'Prompt Engineering',
  'ai-engineering': 'AI Engineering',
  python: 'Python',
  'computer-science': 'Computer Science',
  cybersecurity: 'Cybersecurity',
  math: 'Math',
  writing: 'Writing & Communication',
  automation: 'Automation & No-Code',
  'learn-from-repos': 'Learn from Repos',
  english: 'English',
}

export const PRICING_LABELS: Record<Pricing, string> = {
  free: 'Free',
  freemium: 'Freemium',
  paid: 'Paid',
  'open-source': 'Open Source',
}

export const OFFER_CATEGORY_LABELS: Record<OfferCategory, string> = {
  learning: 'Learning',
  fellowship: 'Fellowship',
  scholarship: 'Scholarship',
  'api-access': 'Free API',
  tool: 'Tool',
  guide: 'Guide',
  forstartups: 'For Startups',
  'startup-discounts': 'Startups Perks',
  'ai-perks': 'AI Perks',
  'student-perks': 'Student Perks',
  edu: 'EDU',
}
