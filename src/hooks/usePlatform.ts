import { useEffect } from 'react'
import { useAppState } from '@/store/appState'

import { detectOS, isDesktop, type OSType } from '@i360/platform'

// One copy of the device check, shared with the hub pages (hub/src/platform.js).
export { detectOS, isDesktop }

// On a genuine desktop browser there's no real "native app" identity to
// resolve to — but toggling useWeb off is meant to let a desktop developer
// preview mobile store-link behavior via the OSRow simulator cycle
// (Google → Huawei → Apple). simIOS picks which OS is being simulated:
// false → 'android' (Google/Huawei links), true → 'ios' (Apple links).
// Real mobile devices are never affected — this only kicks in when the
// genuine OS is 'web' and useWeb is off; simIOS is otherwise inert.
export function resolveEffectiveOS(useWeb: boolean, simIOS: boolean): OSType {
  const os = detectOS()
  if (os === 'web' && !useWeb) return simIOS ? 'ios' : 'android'
  return os
}

// Plain and synchronous, the only source: a stored copy would trail one render behind useWeb
// (ARCHITECTURE.md §3).
export function computeIsGMSorApple(useWeb: boolean, isChina: boolean, useHMS: boolean, simIOS: boolean): boolean {
  const os = resolveEffectiveOS(useWeb, simIOS)
  return ((os === 'android' && !(isChina || useHMS)) || os === 'ios') && !useWeb
}

// Whether Huawei-specific resources (BotSearch, VirtualKeyboard, CustomSearch) replace their
// Google/default counterparts. ⚠️ Gated on !useWeb: MobileServicesToggle, the only setter of
// useHMS, shows only then, so a stale useHMS must not apply on web. The one copy of this
// decision, used by ScienceGrid.tsx and SearchBar.tsx (ARCHITECTURE.md §3).
export function computeUseHuawei(useWeb: boolean, isChina: boolean, useHMS: boolean): boolean {
  return !useWeb && (isChina || useHMS)
}

export function usePlatform() {
  const { setState } = useAppState()

  // OS/HMS/China detection, once on mount; independent of useWeb. ⚠️ Call it from a component that
  // survives navigation (App.tsx): a remounted page would overwrite a manual MobileServicesToggle.
  useEffect(() => {
    const ua = navigator.userAgent
    const useHMS = /huawei|hmscore|harmony/i.test(ua)
    const isChina = /china/i.test(navigator.language) ||
      Intl.DateTimeFormat().resolvedOptions().timeZone.includes('Shanghai') ||
      Intl.DateTimeFormat().resolvedOptions().timeZone.includes('Urumqi')

    setState({ isChina, useHMS })
  }, [setState])
}

// ─── URL resolution ───────────────────────────────────────────────────────────
// inWebList  → comma-separated domains that force browser tab
// URIschemes → comma-separated schemes that force browser tab
// Default    → the in-app browser overlay ('in_app')

// Extracts the domain from a URL (used by matchesWebList below).
function getDomain(url: string): string {
  return url.split('/')[2]?.trim() ?? ''
}

// Checks a URL against inWebList/URIschemes only — no desktop handling, so
// callers with their own desktop policy (e.g. SearchBar's Bot context, which
// deliberately ignores isDesktop()) can still consult the same underlying
// data as resolveOpenMethod, without inheriting its desktop-always-tab rule.
export function matchesWebList(webUrl: string, uriSchemes: string, inWebList: string): boolean {
  const scheme = webUrl.split(':')[0]?.trim() ?? ''
  const domain = getDomain(webUrl)
  return !!(uriSchemes?.includes(scheme) || inWebList?.includes(domain))
}

export function resolveOpenMethod(
  webUrl: string,
  uriSchemes: string,
  inWebList: string
): 'tab' | 'in_app' {
  if (isDesktop()) return 'tab'
  return matchesWebList(webUrl, uriSchemes, inWebList) ? 'tab' : 'in_app'
}
