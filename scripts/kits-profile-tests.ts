import assert from 'node:assert/strict'
import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
import { AppProvider, useApp } from '../lib/store'
import { invalidateAuthMeCache } from '../lib/client/auth-me'
import { KitActions } from '../components/kits/KitActions'
import { KITS, kitHref } from '../lib/kits/catalog'
import { FAVORITE_KITS, useKitPreferences } from '../lib/kits/preferences'
import { kitItemId, kitUpvotes, kitsForActivity } from '../lib/kits/interactions'

// Exercise the real provider, buttons and preference migration without a browser,
// real accounts, external requests or changes to the developer's stored profile.
class MemoryStorage {
  private values = new Map<string, string>()
  getItem(key: string) {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.values.set(key, value)
  }
  removeItem(key: string) {
    this.values.delete(key)
  }
}
const storage = new MemoryStorage()
const mockWindow = Object.assign(new EventTarget(), {
  location: { href: 'https://kits-profile-tests.invalid/kits' },
  history: { replaceState() {} },
})
Object.defineProperty(globalThis, 'window', { configurable: true, value: mockWindow })
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
let serverUsername: string | null = null
globalThis.fetch = async (input) => {
  const url = String(input)
  if (url === '/api/auth/me')
    return Response.json({ user: serverUsername ? { username: serverUsername } : null })
  if (url === '/api/auth/logout') {
    serverUsername = null
    return Response.json({ ok: true })
  }
  throw new Error('Unexpected network request in Kits profile test: ' + url)
}

const photo = KITS.find((kit) => kit.slug === 'photo-editor')!
const photoId = kitItemId(photo.slug)
let app: ReturnType<typeof useApp>
let preferences: ReturnType<typeof useKitPreferences>
let renderer: ReactTestRenderer
let checks = 0
function check(condition: unknown, message: string) {
  assert.ok(condition, message)
  checks++
}
function Probe() {
  app = useApp()
  preferences = useKitPreferences()
  return createElement(KitActions, { kit: photo })
}
async function mount() {
  invalidateAuthMeCache()
  await act(async () => {
    renderer = create(
      createElement(
        PathnameContext.Provider,
        { value: '/kits' },
        createElement(AppProvider, null, createElement(Probe)),
      ),
    )
  })
}
function click(label: string) {
  const button = renderer.root
    .findAllByType('button')
    .find((node) => node.props['aria-label'] === label)
  assert.ok(button, 'Button exists: ' + label)
  button.props.onClick({ preventDefault() {}, stopPropagation() {} })
}

async function main() {
  storage.setItem(FAVORITE_KITS, JSON.stringify(['photo-editor', 'photo-editor', 'removed-kit']))
  await mount()
  check(app!.currentUser === null, 'A guest starts without an account')
  check(
    preferences!.favorites.includes(photo.slug),
    'Legacy guest favorites remain available before sign-in',
  )
  await act(async () => click('Upvote'))
  check(app!.authModalOpen, 'Guest upvote uses the existing authentication gate')
  check(
    app!.pendingAction?.itemType === 'kit' && app!.pendingAction.itemId === photoId,
    'Guest action retains the Kit identity through sign-in',
  )
  await act(async () => {
    serverUsername = 'kits_tester'
    app!.signIn(serverUsername, { skipSignupPing: true })
    app!.resolvePendingAction()
  })
  check(app!.hasUpvoted(photoId), 'Pending Kit upvote applies after sign-in')
  check(app!.hasBookmarked(photoId), 'Legacy favorite migrates into the signed-in profile')
  check(
    app!.currentUser!.bookmarkedItems.filter((id) => id === photoId).length === 1,
    'Duplicate legacy favorites import only once',
  )
  check(
    !app!.currentUser!.bookmarkedItems.includes('kit:removed-kit'),
    'Removed or unknown Kits are not migrated',
  )
  check(
    kitUpvotes(photo.slug, app!.users) === 1,
    'The displayed count reflects stored user upvotes',
  )
  check(
    kitsForActivity(app!.currentUser!.upvotedItems)[0]?.id === photoId,
    'The Upvoted profile section resolves the Kit',
  )
  check(
    kitHref(kitsForActivity(app!.currentUser!.bookmarkedItems)[0]!) === '/kits/images/photo-editor',
    'The Bookmarked profile section opens the canonical workspace',
  )
  await act(async () => click('Remove bookmark'))
  check(
    !app!.hasBookmarked(photoId) && !preferences!.favorites.includes(photo.slug),
    'Removing a bookmark updates both profile and Favorites filter',
  )
  await act(async () => click('Bookmark'))
  await act(async () => click('Remove upvote'))
  check(
    !app!.hasUpvoted(photoId) && kitUpvotes(photo.slug, app!.users) === 0,
    'Removing an upvote updates the profile and count',
  )
  await act(async () => click('Upvote'))
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250))
  })
  await act(async () => renderer.unmount())
  await mount()
  check(
    app!.hasUpvoted(photoId) && app!.hasBookmarked(photoId),
    'Kit reactions survive provider reload and auth rehydration',
  )
  await act(async () => app!.signOut())
  check(
    !app!.hasUpvoted(photoId) && !app!.hasBookmarked(photoId),
    'Signing out clears the active user reaction state',
  )
  await act(async () => {
    serverUsername = 'kits_other'
    app!.signIn(serverUsername, { skipSignupPing: true })
  })
  check(
    app!.currentUser!.bookmarkedItems.length === 0 && app!.currentUser!.upvotedItems.length === 0,
    'A second account does not inherit the first account reactions',
  )
  await act(async () =>
    app!.setPendingAction({ type: 'bookmark', itemType: 'kit', itemId: photoId }),
  )
  await act(async () => {
    app!.importKitBookmarks([photoId, photoId, 'not-a-kit'])
    app!.resolvePendingAction()
  })
  check(
    app!.hasBookmarked(photoId),
    'Migration and a pending bookmark in the same update do not cancel each other',
  )
  check(
    app!.currentUser!.bookmarkedItems.length === 1,
    'Repeated migration is idempotent and ignores unrelated identifiers',
  )
  check(
    kitsForActivity(['tool:photo-editor', 'kit:missing', photoId, photoId]).length === 1,
    'Profile mapping isolates Kit identifiers and deduplicates activity',
  )
  await act(async () => renderer.unmount())
  console.log(`Kits profile: ${checks} account, reaction, migration and persistence checks passed.`)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
