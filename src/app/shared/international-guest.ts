import { Signal, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { GuestSearchService } from './guest-search.service';
import { GuestRow } from './models/guest.model';

/** Q&A items only overseas guests see. */
const INTERNATIONAL_ONLY_QA_IDS: readonly string[] = ['flightAccom'];

export function visibleQaItems<T extends string>(ids: readonly T[], international: boolean): T[] {
  return ids.filter((id) => international || !INTERNATIONAL_ONLY_QA_IDS.includes(id));
}

/** The break description mentions returning to accommodation, so local guests get their own wording. */
export function timelineDescriptionKey(eventId: string, international: boolean): string {
  const field = eventId === 'break' && !international ? 'descriptionLocal' : 'description';
  return `weddingTimeline.events.${eventId}.${field}`;
}

/** Sheet column V: only "1" is international; "0" or blank is local. */
export function isInternationalGuest(row: GuestRow | null | undefined): boolean {
  return row?.international.trim() === '1';
}

/** False until the invitation hash resolves, so overseas-only content never flashes for locals. */
export function injectIsInternationalGuest(): Signal<boolean> {
  const hash = inject(ActivatedRoute).snapshot.paramMap.get('rsvpHash')?.trim() ?? '';
  const guestSearch = inject(GuestSearchService);
  if (!hash) return signal(false).asReadonly();

  return toSignal(
    guestSearch.findByHash(hash).pipe(
      map((match) => isInternationalGuest(match?.row)),
      catchError(() => of(false)),
    ),
    { initialValue: false },
  );
}
