import { Science } from '@/api/dataSource'

interface MinorItem { science: Science }
type MajorChild =
  | { kind: 'intermediate'; intermediateId: number; intermediate: string; intermediateIcon: string; items: MinorItem[] }
  | { kind: 'minor'; science: Science }
interface MajorGroup {
  majorId: number
  major: string
  majorIcon: string
  children: MajorChild[]
}

// One ordered `children` list per major (not separate intermediate and direct-item lists), in
// ScienceMinorId order: an intermediate group takes the position of its first item; its later
// items join it.
export function groupSciences(sciences: Science[]): MajorGroup[] {
  const majorMap = new Map<number, {
    major: string
    majorIcon: string
    children: MajorChild[]
    intPositions: Map<number, Extract<MajorChild, { kind: 'intermediate' }>>
  }>()

  for (const s of sciences) {
    // Explicit Number() coercion — Baserow may serialize these as strings
    // despite the TS type declaring `number` (see Section 4's callout).
    // Guarantees Map keys are genuine numbers regardless of runtime type.
    const majorKey = Number(s.ScienceMajorId)
    if (!majorMap.has(majorKey)) {
      majorMap.set(majorKey, {
        major: s.ScienceMajor_Ar,
        majorIcon: s.ScienceMajorIcon ?? '',
        children: [],
        intPositions: new Map(),
      })
    }
    const majorEntry = majorMap.get(majorKey)!
    const intId = s.ScienceIntermediateId != null ? Number(s.ScienceIntermediateId) : null
    if (intId) {
      let intChild = majorEntry.intPositions.get(intId)
      if (!intChild) {
        intChild = {
          kind: 'intermediate',
          intermediateId: intId,
          intermediate: s.ScienceIntermediate_Ar,
          intermediateIcon: s.ScienceIntermediateIcon ?? '',
          items: [],
        }
        majorEntry.intPositions.set(intId, intChild)
        majorEntry.children.push(intChild)
      }
      intChild.items.push({ science: s })
    } else {
      majorEntry.children.push({ kind: 'minor', science: s })
    }
  }

  return Array.from(majorMap.entries()).map(([majorId, entry]) => ({
    majorId,
    major: entry.major,
    majorIcon: entry.majorIcon,
    children: entry.children,
  }))
}
