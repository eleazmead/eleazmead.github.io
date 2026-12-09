import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../shared/translate.pipe';
import {
  injectIsInternationalGuest,
  timelineDescriptionKey,
} from '../../shared/international-guest';
import { WeddingDayService } from '../../shared/wedding-day.service';
import { FadeUpDirective } from '../../shared/fade-up.directive';

export const WEDDING_TIMELINE_EVENT_IDS = [
  'partyAssembles',
  'ceremonyBegins',
  'massConcludes',
  'break',
  'guestArrival',
  'dinnerBegins',
  'sde',
  'receptionConcludes',
] as const;

export type WeddingTimelineEventId = (typeof WEDDING_TIMELINE_EVENT_IDS)[number];

@Component({
  selector: 'app-wedding-timeline',
  standalone: true,
  imports: [TranslatePipe, FadeUpDirective],
  templateUrl: './wedding-timeline.component.html',
  styleUrl: './wedding-timeline.component.scss',
})
export class WeddingTimelineComponent {
  private readonly weddingDay = inject(WeddingDayService);
  readonly eventIds = WEDDING_TIMELINE_EVENT_IDS;
  private readonly isInternational = injectIsInternationalGuest();

  descriptionKey(eventId: WeddingTimelineEventId): string {
    return timelineDescriptionKey(eventId, this.isInternational());
  }

  stateOf(index: number) {
    return this.weddingDay.stateOf(index);
  }

  textKey(eventId: WeddingTimelineEventId, field: 'time' | 'title'): string {
    return `weddingTimeline.events.${eventId}.${field}`;
  }
}
