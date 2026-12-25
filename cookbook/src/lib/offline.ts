import type { Api, Membership } from '../api/api'
import type { Recipe } from '../domain/types'

/** The last known recipes and photos, kept on this device for reading without a network. */
const NAME = 'cookbook-offline'
export interface Snapshot { userId: string; me: Membership; recipes: Recipe[]; at: number }

const open = async () => ('caches' in globalThis ? caches.open(NAME) : null)
const url = (k: string) => `/offline/${encodeURIComponent(k)}`

export async function saveSnapshot(s: Snapshot) { try { await (await open())?.put(url('data'), new Response(JSON.stringify(s))) } catch { /* no room: reading online still works */ } }
export async function loadSnapshot(): Promise<Snapshot | null> { try { return (await (await (await open())?.match(url('data')))?.json()) ?? null } catch { return null } }
export async function forgetDevice() { if ('caches' in globalThis) await caches.delete(NAME) }

export async function loadPhoto(api: Api, path: string): Promise<Blob> {
  const cache = await open().catch(() => null), hit = await cache?.match(url(path))
  if (hit) return hit.blob()
  const b = await api.photo(path)
  await cache?.put(url(path), new Response(b)).catch(() => undefined)
  return b
}
