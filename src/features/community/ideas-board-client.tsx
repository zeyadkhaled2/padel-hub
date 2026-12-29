'use client';

import { useActionState, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Award,
  CheckCircle2,
  ChevronUp,
  ClipboardList,
  Info,
  Plus,
  ThumbsDown,
  ThumbsUp,
  UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Link } from '@/i18n/navigation';
import { formatCairoDateTime } from '@/features/rewards/types';
import {
  submitCommunityIdeaAction,
  voteCommunityIdeaAction,
  type SubmitIdeaActionState,
} from './actions';
import {
  applyOptimisticVote,
  COMMUNITY_IDEA_MAX_CHARS,
  COMMUNITY_IDEA_MIN_CHARS,
  COMMUNITY_WEEKLY_SUBMISSION_LIMIT,
  formatRelativeTimeCompact,
  type CommunityVoteSnapshot,
  type MyCommunityIdeas,
  type PublicCommunityIdea,
} from './types';
import styles from './community.module.css';

function errorKeyForIdea(code: string | undefined): string {
  switch (code) {
    case 'tooShort':
      return 'errorTooShort';
    case 'tooLong':
      return 'errorTooLong';
    case 'weeklyLimitReached':
      return 'errorWeeklyLimit';
    case 'signinRequired':
      return 'errorSignin';
    default:
      return 'errorGeneric';
  }
}

export function IdeasBoardClient({
  initialIdeas,
  isAuthenticated,
  myIdeas,
}: {
  initialIdeas: PublicCommunityIdea[];
  isAuthenticated: boolean;
  myIdeas: MyCommunityIdeas | null;
}) {
  const t = useTranslations('community');
  const locale = useLocale();
  const [ideas, setIdeas] = useState<PublicCommunityIdea[]>(initialIdeas);
  const [voteNotice, setVoteNotice] = useState<string>('');
  const confirmedVotesRef = useRef<Map<string, CommunityVoteSnapshot>>(new Map());
  const pendingVoteTargetRef = useRef<Map<string, -1 | 0 | 1>>(new Map());
  const inFlightVotesRef = useRef<Set<string>>(new Set());
  const [body, setBody] = useState('');
  const [consentWhatsapp, setConsentWhatsapp] = useState(false);
  const [consentSocial, setConsentSocial] = useState(false);
  const [submissionsOpen, setSubmissionsOpen] = useState(false);
  const [mobileComposerOpen, setMobileComposerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [submitState, formAction, submitting] = useActionState<
    SubmitIdeaActionState,
    FormData
  >(async (prev, formData) => {
    const res = await submitCommunityIdeaAction(prev, formData);
    // Keep the mobile composer open on validation errors and after confirmation.
    setMobileComposerOpen(true);
    if (res.ok) {
      setBody('');
      setConsentWhatsapp(false);
      setConsentSocial(false);
    }
    return res;
  }, {});

  // Revalidation can add a public idea without remounting the composer.
  const [feed, setFeed] = useState(initialIdeas);
  if (feed !== initialIdeas) {
    setFeed(initialIdeas);
    setIdeas(initialIdeas);
  }

  async function drainVoteQueue(ideaId: string) {
    if (inFlightVotesRef.current.has(ideaId)) return;
    inFlightVotesRef.current.add(ideaId);

    try {
      while (pendingVoteTargetRef.current.has(ideaId)) {
        const desiredVote = pendingVoteTargetRef.current.get(ideaId)!;
        pendingVoteTargetRef.current.delete(ideaId);

        let result: Awaited<ReturnType<typeof voteCommunityIdeaAction>>;
        try {
          result = await voteCommunityIdeaAction(ideaId, desiredVote);
        } catch {
          result = { ok: false, error: 'generic' };
        }

        if (result.ok) {
          const confirmed: CommunityVoteSnapshot = {
            viewer_vote: result.viewerVote,
            upvotes_count: result.upvotes,
            downvotes_count: result.downvotes,
          };
          confirmedVotesRef.current.set(ideaId, confirmed);

          // Only overwrite UI with server snapshot when no newer user click is queued.
          if (!pendingVoteTargetRef.current.has(ideaId)) {
            setIdeas((curr) =>
              curr.map((item) => (item.id === result.ideaId ? { ...item, ...confirmed } : item)),
            );
          }
        } else {
          // If a newer click is already queued, let it run; otherwise roll back to last confirmed state.
          if (!pendingVoteTargetRef.current.has(ideaId)) {
            const rollback = confirmedVotesRef.current.get(ideaId);
            if (rollback) {
              setIdeas((curr) =>
                curr.map((item) => (item.id === ideaId ? { ...item, ...rollback } : item)),
              );
            }
            setVoteNotice(t(errorKeyForIdea(result.error)));
          }
        }
      }
    } finally {
      inFlightVotesRef.current.delete(ideaId);
    }
  }

  function handleVote(idea: PublicCommunityIdea, targetVote: -1 | 1) {
    if (!isAuthenticated) {
      setVoteNotice(t('voteSignInPrompt'));
      return;
    }

    if (!confirmedVotesRef.current.has(idea.id)) {
      confirmedVotesRef.current.set(idea.id, {
        viewer_vote: idea.viewer_vote,
        upvotes_count: idea.upvotes_count,
        downvotes_count: idea.downvotes_count,
      });
    }

    const { nextVote, nextIdea } = applyOptimisticVote(idea, targetVote);
    setVoteNotice('');
    setIdeas((curr) => curr.map((item) => (item.id === idea.id ? nextIdea : item)));
    pendingVoteTargetRef.current.set(idea.id, nextVote);
    void drainVoteQueue(idea.id);
  }

  function handleToggleMobileComposer() {
    setMobileComposerOpen((prev) => {
      const next = !prev;
      if (next) {
        window.requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
      }
      return next;
    });
  }

  const usedThisWeek = myIdeas?.submissions_this_week ?? 0;
  const weeklyLimit = myIdeas?.weekly_submission_limit ?? COMMUNITY_WEEKLY_SUBMISSION_LIMIT;
  const resetLabel = myIdeas?.next_submission_reset_at
    ? formatCairoDateTime(myIdeas.next_submission_reset_at, locale)
    : '';
  const limitReached = isAuthenticated && usedThisWeek >= weeklyLimit;
  const submissionsCount = myIdeas?.items.length ?? 0;
  const trimmedLength = body.trim().length;
  const lengthInvalid =
    trimmedLength < COMMUNITY_IDEA_MIN_CHARS || trimmedLength > COMMUNITY_IDEA_MAX_CHARS;

  return (
    <div className={styles.ideasLayout}>
      {/* Single Composer Instance: visible above feed on mobile (<960px, collapsed initially),
          and in the right/end side column on desktop (>=960px, always expanded). */}
      <div className={styles.composerArea}>
        <div
          className={`${styles.mobileComposerBar}${
            isAuthenticated && submissionsCount > 0 ? ` ${styles.mobileComposerBarPair}` : ''
          }`}
          data-mobile-composer-bar
        >
          {isAuthenticated ? (
            <Button
              type="button"
              variant={mobileComposerOpen ? 'secondary' : 'primary'}
              className={styles.mobileSuggestBtn}
              aria-expanded={mobileComposerOpen}
              aria-controls="community-idea-composer"
              data-mobile-suggest-btn
              onClick={handleToggleMobileComposer}
            >
              {mobileComposerOpen ? (
                <>
                  <ChevronUp size={16} aria-hidden />
                  <span>{t('hideIdeaFormCta')}</span>
                </>
              ) : (
                <>
                  <Plus size={16} aria-hidden />
                  <span>{t('suggestIdeaCta')}</span>
                </>
              )}
            </Button>
          ) : (
            <Button asChild variant="primary" className={styles.mobileSuggestBtn} data-mobile-suggest-btn>
              <Link href="/auth/signin">
                <Plus size={16} aria-hidden />
                <span>{t('suggestIdeaCta')}</span>
              </Link>
            </Button>
          )}

          {isAuthenticated && submissionsCount > 0 && (
            <Button
              id="my-submissions-toggle"
              type="button"
              variant="secondary"
              className={styles.submissionsTriggerBtn}
              aria-haspopup="dialog"
              aria-expanded={submissionsOpen}
              onClick={() => setSubmissionsOpen(true)}
            >
              <ClipboardList size={16} aria-hidden />
              <span>{t('mySubmissionsShort')}</span>
              <span className={`${styles.submissionsCountBadge} ${styles.tabular}`}>
                {submissionsCount.toLocaleString(locale)}
              </span>
            </Button>
          )}
        </div>

        {isAuthenticated && myIdeas && submissionsCount > 0 && (
          <Sheet open={submissionsOpen} onOpenChange={setSubmissionsOpen}>
            <SheetContent closeLabel={t('closeSubmissions')} className={styles.submissionsSheet}>
              <SheetHeader>
                <div className={styles.submissionsSheetTitleRow}>
                  <SheetTitle>{t('mySubmissionsHeading')}</SheetTitle>
                  <span className={`${styles.pill} ${styles.pillNeutral} ${styles.tabular}`}>
                    {usedThisWeek.toLocaleString(locale)} / {weeklyLimit.toLocaleString(locale)}
                  </span>
                </div>
                {resetLabel && (
                  <SheetDescription>
                    {limitReached
                      ? t('weeklyLimitReached', { reset: resetLabel })
                      : t('weeklyUsage', { used: usedThisWeek, limit: weeklyLimit, reset: resetLabel })}
                  </SheetDescription>
                )}
              </SheetHeader>

              <div id="my-submissions" className={styles.submissionsSheetBody}>
                <div className={styles.ideaList}>
                  {myIdeas.items.map((item) => {
                    const statusClass =
                      item.status === 'public'
                        ? styles.pillSuccess
                        : item.status === 'declined'
                          ? styles.pillDanger
                          : styles.pillWarn;
                    const statusLabel =
                      item.status === 'public'
                        ? t('statusPublic')
                        : item.status === 'declined'
                          ? t('statusDeclined')
                          : t('statusUnderReview');
                    return (
                      <article key={item.id} className={styles.submissionCard}>
                        <div className={styles.ideaMeta}>
                          <span className={`${styles.pill} ${statusClass}`}>{statusLabel}</span>
                          <time dateTime={item.created_at}>
                            <bdi>{formatRelativeTimeCompact(item.created_at, locale)}</bdi>
                          </time>
                        </div>
                        <p className={styles.ideaBody} dir="auto">
                          {item.body}
                        </p>
                        {item.rewarded && (
                          <span className={`${styles.pill} ${styles.pillAccent}`}>
                            <Award size={13} aria-hidden />
                            <bdi>{t('rewardedBadge', { points: item.rewarded_points || 150 })}</bdi>
                          </span>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            </SheetContent>
          </Sheet>
        )}

        <div
          id="community-idea-composer"
          className={styles.composerPanelWrap}
          data-mobile-open={mobileComposerOpen ? 'true' : 'false'}
        >
          {isAuthenticated ? (
            <section className={styles.card} aria-labelledby="submit-idea-heading">
              <div className={styles.composerHead}>
                <h2 id="submit-idea-heading" className={styles.sectionTitle}>
                  {t('submitHeading')}
                </h2>
                <p className={styles.composerDisclosureLine}>
                  <Info size={14} aria-hidden className="shrink-0" />
                  <span>{t('submitDisclosure')}</span>
                </p>
              </div>

              {resetLabel && (
                <p className={styles.mutedText}>
                  {limitReached
                    ? t('weeklyLimitReached', { reset: resetLabel })
                    : t('weeklyUsage', { used: usedThisWeek, limit: weeklyLimit, reset: resetLabel })}
                </p>
              )}

              {submitState.ok && (
                <div role="status" className={`${styles.statusMessage} ${styles.pillSuccess}`}>
                  <CheckCircle2 size={15} aria-hidden style={{ display: 'inline', marginInlineEnd: 6 }} />
                  {submitState.published ? t('submitPublished') : t('submitSuccess')}
                </div>
              )}

              {submitState.error && (
                <div role="alert" className={`${styles.statusMessage} ${styles.pillDanger}`}>
                  {t(errorKeyForIdea(submitState.error))}
                </div>
              )}

              <form action={formAction} className={styles.grid}>
                <div>
                  <label htmlFor="community-idea-body" className="field-label">
                    {t('bodyLabel')}
                  </label>
                  <textarea
                    ref={textareaRef}
                    id="community-idea-body"
                    name="body"
                    dir="auto"
                    className={styles.textarea}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    minLength={COMMUNITY_IDEA_MIN_CHARS}
                    maxLength={COMMUNITY_IDEA_MAX_CHARS}
                    aria-describedby="community-idea-length-hint"
                    placeholder={t('bodyPlaceholder')}
                    disabled={submitting || limitReached}
                    required
                  />
                  <p id="community-idea-length-hint" className={`${styles.mutedText} ${styles.tabular}`}>
                    <span>{t('minCharsHint', { min: COMMUNITY_IDEA_MIN_CHARS })}</span>
                    {' · '}
                    <bdi dir="ltr">{t('charCount', { count: trimmedLength })}</bdi>
                  </p>
                </div>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    name="consent_whatsapp_contact"
                    checked={consentWhatsapp}
                    onChange={(e) => setConsentWhatsapp(e.target.checked)}
                    disabled={submitting || limitReached}
                  />
                  <span>{t('consentWhatsappLabel')}</span>
                </label>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    name="consent_social_credit"
                    checked={consentSocial}
                    onChange={(e) => setConsentSocial(e.target.checked)}
                    disabled={submitting || limitReached}
                  />
                  <span>{t('consentSocialLabel')}</span>
                </label>

                <Button type="submit" variant="primary" disabled={submitting || limitReached || lengthInvalid}>
                  {submitting ? t('submitting') : t('submitCta')}
                </Button>
              </form>
            </section>
          ) : (
            <section className={styles.card} aria-labelledby="signin-idea-heading">
              <h2 id="signin-idea-heading" className={styles.sectionTitle}>
                {t('signInToSubmitTitle')}
              </h2>
              <p className={styles.mutedText}>{t('signInToSubmitBody')}</p>
              <Button asChild variant="primary">
                <Link href="/auth/signin">{t('signInCta')}</Link>
              </Button>
            </section>
          )}
        </div>
      </div>

      {/* Public Ideas Feed */}
      <section className={`${styles.ideaList} ${styles.feedArea}`} aria-labelledby="public-ideas-heading">
        <div className={styles.boardIntro}>
          <h2 id="public-ideas-heading" className={styles.sectionTitle}>
            {t('boardHeading')}
          </h2>
          <p className={styles.mutedText}>{t('boardSubtitle')}</p>
        </div>

        {voteNotice && (
          <div role="status" className={`${styles.statusMessage} ${styles.pillWarn}`}>
            {voteNotice}{' '}
            {!isAuthenticated && (
              <Link href="/auth/signin" className="text-link">
                {t('signInCta')}
              </Link>
            )}
          </div>
        )}

        {ideas.length === 0 ? (
          <div className={styles.cardSoft}>
            <p className={styles.mutedText}>{t('emptyBoard')}</p>
          </div>
        ) : (
          ideas.map((idea) => (
            <article key={idea.id} className={styles.ideaCard} data-community-idea>
              <div className={styles.ideaMeta}>
                <span className={styles.anonTag}>
                  <UserRound size={15} aria-hidden />
                  {t('anonymousLabel')}
                </span>
                <time dateTime={idea.published_at}>
                  <bdi>{formatRelativeTimeCompact(idea.published_at, locale)}</bdi>
                </time>
              </div>
              <p className={styles.ideaBody} dir="auto">
                {idea.body}
              </p>
              <div className={styles.voteRow}>
                <button
                  type="button"
                  className={styles.voteBtn}
                  aria-label={t('upvoteLabel')}
                  aria-pressed={idea.viewer_vote === 1}
                  onClick={() => handleVote(idea, 1)}
                >
                  <ThumbsUp
                    size={15}
                    fill={idea.viewer_vote === 1 ? 'currentColor' : 'none'}
                    aria-hidden
                  />
                  <bdi className={styles.tabular}>{idea.upvotes_count}</bdi>
                </button>
                <button
                  type="button"
                  className={styles.voteBtn}
                  aria-label={t('downvoteLabel')}
                  aria-pressed={idea.viewer_vote === -1}
                  onClick={() => handleVote(idea, -1)}
                >
                  <ThumbsDown
                    size={15}
                    fill={idea.viewer_vote === -1 ? 'currentColor' : 'none'}
                    aria-hidden
                  />
                  <bdi className={styles.tabular}>{idea.downvotes_count}</bdi>
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
