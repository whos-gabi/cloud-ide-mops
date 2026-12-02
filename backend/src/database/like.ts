import { ILike, type FindOperator } from 'typeorm'

// ILIKE '%term%': contains the term, ignoring letter case. A % or _ in the
// term is matched as itself, not as a wildcard.
export function containing(term: string): FindOperator<string> {
  return ILike(`%${term.replace(/[\\%_]/g, '\\$&')}%`)
}
