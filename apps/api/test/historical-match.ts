import { eq } from 'drizzle-orm';
import type { MatchInput } from '@idg/shared';
import type { openDatabase } from '../src/db/client.js';
import { matches } from '../src/db/schema.js';
import { effectiveKeepers } from '../src/domain/rating.js';
import type { Management } from '../src/domain/service.js';

// Simula um banco antigo sem liberar a criação de novas atuações parciais pela API.
export function historicalMatch(database: ReturnType<typeof openDatabase>, management: Management, input: MatchInput) {
  const draft = management.saveMatch({ ...input, status: 'draft', result: null });
  const result = input.result!;
  database.db.update(matches).set({ status: 'finalized', result: { ...result, keepers: effectiveKeepers(result) } })
    .where(eq(matches.id, draft.id)).run();
  management.prepareHistory();
  return management.match(draft.id);
}
