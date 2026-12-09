import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { downloadWeddingCalendar } from '../../shared/utils/calendar.utils';
import { APP_CONFIG } from '../../config/app.config';
import {
  GuestSearchService,
  shouldShowGuestLetterForMatch,
} from '../../shared/guest-search.service';
import { TranslatePipe } from '../../shared/translate.pipe';
import {
  injectIsInternationalGuest,
  timelineDescriptionKey,
} from '../../shared/international-guest';
import { WeddingDayService } from '../../shared/wedding-day.service';
import { TranslationService } from '../../shared/translation.service';

@Component({
  selector: 'app-hero',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './hero.component.html',
  styleUrl: './hero.component.scss',
})
export class HeroComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('backdropVideo') private backdropVideo!: ElementRef<HTMLVideoElement>;
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly route = inject(ActivatedRoute);
  private readonly guestSearch = inject(GuestSearchService);
  private readonly ts = inject(TranslationService);
  private readonly weddingDay = inject(WeddingDayService);
  private visibilityObserver?: IntersectionObserver;

  readonly config = APP_CONFIG;
  private readonly isInternational = injectIsInternationalGuest();
  readonly hasInvitationHash = signal(false);
  readonly guestHeadlineName = signal<string | null>(null);
  readonly guestNameLoading = signal(false);
  readonly guestAttended = signal(false);
  readonly shouldMoveRsvpCta = signal(false);
  readonly headlineTemplate = computed(() => this.ts.t('hero.headline'));
  readonly loadingHeadline = computed(() =>
    this.headlineTemplate().replace('{0}', this.ts.t('hero.loadingGreeting')),
  );
  readonly noInputHeadline = computed(() =>
    this.headlineTemplate().replace('{0}', this.ts.t('hero.noInputGreeting')),
  );
  readonly unpersonalizedHeadline = computed(() =>
    this.headlineTemplate().replace(/^\{0\},\s*/, ''),
  );
  readonly isWeddingDay = this.weddingDay.isWeddingDay;
  readonly isAfterWedding = this.weddingDay.isAfterWedding;
  readonly backdropWebm = this.isAfterWedding()
    ? this.config.assets.heroPostWeddingWebm
    : this.config.assets.heroBackdropWebm;
  readonly backdropMp4 = this.isAfterWedding()
    ? this.config.assets.heroPostWeddingMp4
    : this.config.assets.heroBackdropMp4;
  readonly showHeroCta = computed(
    () => !this.isWeddingDay() && !this.guestNameLoading() && !this.shouldMoveRsvpCta(),
  );
  readonly dateLine = computed(() => {
    const date = this.ts.t('couple.weddingDate');
    return this.isWeddingDay() ? this.ts.t('weddingDay.todayDate').replace('{0}', date) : date;
  });

  readonly afterMessage = computed(() => {
    const name = this.guestHeadlineName();
    if (!name) return this.ts.t('weddingDay.afterMessage');
    const key = this.guestAttended() ? 'afterMessageAttended' : 'afterMessageAbsent';
    return this.ts.t(`weddingDay.${key}`).replace('{0}', name);
  });

  readonly guide = computed(() => {
    if (!this.isWeddingDay()) return null;
    const events = this.config.weddingDay.events;
    const live = this.weddingDay.liveIndex();
    const next = this.weddingDay.nextIndex();
    const shown = events[live >= 0 ? live : 0];
    const venue = shown.venue
      ? this.ts.t(shown.venue === 'ceremony' ? 'couple.ceremonyVenue' : 'couple.receptionVenue')
      : '';
    return {
      isLive: live >= 0,
      id: shown.id,
      descriptionKey: timelineDescriptionKey(shown.id, this.isInternational()),
      time: this.weddingDay.formatTime(shown.start),
      venue,
      nextId: next >= 0 ? events[next].id : null,
      nextTime: next >= 0 ? this.weddingDay.formatTime(events[next].start) : '',
    };
  });

  ngOnInit(): void {
    const hashInput = this.route.snapshot.paramMap.get('rsvpHash')?.trim() ?? '';
    if (!hashInput) return;

    this.hasInvitationHash.set(true);
    this.guestNameLoading.set(true);
    this.guestSearch.findByHash(hashInput).subscribe({
      next: (result) => {
        if (result) {
          const letterAddress = result.row.letterAddress.trim();
          const shouldShowGuestLetter = shouldShowGuestLetterForMatch(result);
          const headlineName = shouldShowGuestLetter
            ? letterAddress
            : result.matchedName.trim().split(/\s+/)[0];

          const entries = result.row.rsvpRaw?.[result.row.fullName] ?? [];
          this.guestAttended.set(
            entries.some((entry) => entry.Guest === result.matchedName && entry.RSVP),
          );
          this.shouldMoveRsvpCta.set(shouldShowGuestLetter);
          if (headlineName) this.guestHeadlineName.set(headlineName);
        }
        this.guestNameLoading.set(false);
      },
      error: () => {
        this.guestNameLoading.set(false);
      },
    });
  }

  ngAfterViewInit(): void {
    const video = this.backdropVideo.nativeElement;
    video.muted = true;
    // Angular sets [src] on <source> elements after the video is in the DOM,
    // so the browser has already evaluated the sources (as empty) by the time
    // bindings run. load() tells it to re-read the now-populated sources.
    video.load();
    video.addEventListener(
      'canplay',
      () => {
        if (video.paused) video.play().catch(() => {});
      },
      { once: true },
    );
    // iOS Safari stops looping silently after 1-2 cycles without firing 'ended'.
    // Seeking back just before the video reaches its end preempts the stop
    // entirely, so the browser never gets a chance to exit the loop.
    video.addEventListener('timeupdate', () => {
      if (video.duration && video.currentTime >= video.duration - 0.2) {
        video.currentTime = 0;
      }
    });

    // The decorative backdrop keeps decoding off-screen (browsers don't auto-pause it), costing mobile CPU/GPU;
    // pause it while the hero is out of view and resume on return.
    if (typeof IntersectionObserver === 'undefined') return;
    this.visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0 },
    );
    this.visibilityObserver.observe(this.el.nativeElement);
  }

  ngOnDestroy(): void {
    this.visibilityObserver?.disconnect();
  }

  scrollDown(event: Event): void {
    event.preventDefault();
    const targetId = this.shouldMoveRsvpCta() ? 'guest-letter' : 'our-story';
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  seeTimeline(event: Event): void {
    event.preventDefault();
    const target =
      document.querySelector<HTMLElement>('.wedding-timeline__event--live') ??
      document.getElementById('wedding-timeline');
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  scrollToRsvp(event: Event): void {
    event.preventDefault();
    const rsvpContainer = document.querySelector<HTMLElement>('#rsvp .rsvp__container');
    rsvpContainer?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    window.setTimeout(() => {
      rsvpContainer?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 450);
  }

  addToCalendar(event: Event): void {
    event.preventDefault();
    downloadWeddingCalendar(this.ts.t('hero.calendarTitle'), this.ts.t('hero.calendarDescription'));
  }
}
