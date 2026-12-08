declare module 'semver' {
  export interface SemVer {
    version: string
    major: number
    minor: number
    patch: number
    prerelease: (string | number)[]
    build: string[]
  }
  export function parse(version: string): SemVer | null
  export function compare(a: SemVer | string, b: SemVer | string): number
  export function diff(a: SemVer | string, b: SemVer | string): string | null
  export function validRange(range: string): string | null
  export function satisfies(
    version: SemVer | string,
    range: string,
    options?: { includePrerelease?: boolean },
  ): boolean
  export function inc(
    version: SemVer | string,
    release: 'major' | 'minor' | 'patch' | 'premajor' | 'preminor' | 'prepatch' | 'prerelease',
    identifier?: string,
  ): string | null
}
