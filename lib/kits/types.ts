export type KitEngine =
  | 'text'
  | 'developer'
  | 'data'
  | 'calculator'
  | 'design'
  | 'image'
  | 'pdf'
  | 'files'
  | 'security'
  | 'media'
  | 'document'
  | 'recorder'
  | 'social-media'
  | 'clock'
export type KitField = {
  key: string
  label: string
  type: 'text' | 'number' | 'select' | 'color' | 'checkbox' | 'textarea' | 'password'
  value: string
  choices?: string[]
  min?: number
  max?: number
  step?: number
  hint?: string
}
export type Kit = {
  slug: string
  name: string
  category: string
  engine: KitEngine
  description: string
  keywords?: string[]
}
export type KitInput = {
  text: string
  secondary: string
  options: Record<string, string>
  files: File[]
}
export type KitFile = { name: string; blob: Blob }
export type KitResult = {
  text?: string
  files?: KitFile[]
  preview?: 'image' | 'audio' | 'video'
  html?: string
  markdown?: string
}
export type KitContext = { signal?: AbortSignal; progress?: (message: string) => void }
