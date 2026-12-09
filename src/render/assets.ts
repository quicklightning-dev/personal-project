/**
 * Asset URL registry for Angular. Assets under `docs/assets` are copied to
 * `/assets/...` by `angular.json`, so URLs live in one place without relying
 * on Vite-specific `import.meta.glob` or `?url` imports.
 */
export function assetUrl(relativePath: string): string {
  const normalized = relativePath
    .replace(/^\/+/, '')
    .replace(/^docs\/assets\//, '')
  return `/assets/${normalized}`
}

export const playerSheetUrl = assetUrl('images/players/player.png')
export const loadingScreenUrl = assetUrl('images/loading-screen.png')

export const PLAYER_SHEET_URL = playerSheetUrl
export const LOADING_SCREEN_URL = loadingScreenUrl

export const pressStartUrl = assetUrl('fonts/PressStart2P-Regular.ttf')
export const fireRedUrl = assetUrl('fonts/Pokmon-FireRed--LeafGreen-Font-Recreation.ttf')

/** Pixel fonts (matching the legacy game) for crisp pixel-art text. */
export const FONT_PRESS_START = 'Press Start 2P'
export const FONT_FIRE_RED = 'PokemonFireRed'

/** Load the pixel fonts into document.fonts so Pixi Text can rasterize them. */
export async function loadFonts(): Promise<void> {
  const faces = [
    new FontFace(FONT_PRESS_START, `url(${pressStartUrl})`),
    new FontFace(FONT_FIRE_RED, `url(${fireRedUrl})`)
  ]
  await Promise.all(faces.map(async face => {
    await face.load()
    document.fonts.add(face)
  }))
}

function fileNameFromPath(assetPath: string): string {
  const cleanPath = assetPath.split('?')[0].split('#')[0]
  return decodeURIComponent(cleanPath.split('/').pop() ?? '')
}

/** Resolve a map URL from a level's data `path` (matches on basename). */
export function mapUrlForPath(jsonPath: string): string {
  const file = fileNameFromPath(jsonPath)
  if (!file) {
    throw new Error(`No map file found for "${jsonPath}"`)
  }
  return assetUrl(`images/maps/${file}`)
}

/** Resolve a character/NPC sprite URL from a data `path` (matches on basename). */
export function spriteUrlForPath(jsonPath: string): string {
  const file = fileNameFromPath(jsonPath)
  if (!file) {
    throw new Error(`No sprite file found for "${jsonPath}"`)
  }
  return assetUrl(`images/players/${file}`)
}

/** Resolve an audio URL from a data `path` (matches on basename). */
export function audioUrlForPath(jsonPath: string): string {
  const file = fileNameFromPath(jsonPath)
  if (!file) {
    throw new Error(`No audio file found for "${jsonPath}"`)
  }
  return assetUrl(`audio/${file}`)
}