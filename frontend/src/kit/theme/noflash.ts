import { CHOICE_KEY } from './choice.ts'
import { themeForScheme, themes } from './registry.ts'
import { themeToCssVars } from './cssvars.ts'

/**
 * Inline script for index.html. It runs before first paint: resolves the stored choice (or the OS
 * scheme) and writes that theme's CSS variables onto the root, so the page never flashes the wrong theme.
 * Generated from the registry, so a new theme needs no change here.
 */
export function noFlashScript(): string {
  const table = Object.fromEntries(
    themes.map((t) => [t.id, { scheme: t.scheme, vars: themeToCssVars(t, { reducedMotion: false }) }]),
  )
  const fallback = { light: themeForScheme(false).id, dark: themeForScheme(true).id }
  return `(function(){try{var T=${JSON.stringify(table)},F=${JSON.stringify(fallback)},c=null;` +
    `try{c=localStorage.getItem(${JSON.stringify(CHOICE_KEY)})}catch(e){}` +
    `var m=matchMedia('(prefers-color-scheme: dark)').matches;` +
    `var t=T[c]||T[F[m?'dark':'light']],s=document.documentElement.style;` +
    `for(var k in t.vars)s.setProperty(k,t.vars[k]);` +
    `if(matchMedia('(prefers-reduced-motion: reduce)').matches)s.setProperty('--motion-duration','0ms');` +
    `s.colorScheme=t.scheme}catch(e){}})()`
}
