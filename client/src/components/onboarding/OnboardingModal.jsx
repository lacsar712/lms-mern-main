/**
 * `OnboardingModal` — first-time experience after `/register` completes.
 *
 * Three guided steps that translate a brand-new account into a first
 * concrete next action:
 *   1. Welcome     — friendly hello with the account first name + brand mark.
 *   2. Interests   — multi-select chips (mapped 1:1 to course categories) so
 *                    the platform learns what to recommend without forcing
 *                    a long form.
 *   3. First course — pick the most popular published course in the user's
 *                    primary interest (falls back to the global most-popular
 *                    list if the user skipped interests). Surfaces a single
 *                    `CourseCard` plus a "Browse all courses" CTA.
 *
 * Behaviour rules:
 *   - A persistent "Skip for now" button lives in every step's footer so a
 *     learner can always escape — onboarding must never feel like a wall.
 *   - Both "Finish" and "Skip" stamp `preferences.onboardingCompletedAt`
 *     server-side via `PreferencesContext` so the flow doesn't re-trigger
 *     on the next login from a different device.
 *   - Modal is sized `lg` and uses an internal `<motion>` stage to keep
 *     step transitions feeling instant without a layout shift. The shared
 *     `Modal` primitive already handles focus-trap, scroll-lock and Esc.
 *
 * Render contract: the parent (currently `RegisterPage`) owns the `open`
 * boolean. We never read `auth.user` directly — the parent passes
 * `firstName` so we stay testable in the styleguide / Storybook.
 *
 * Navigation contract: `onClose({ skipped, interests, destination })` is
 * fired on every exit path. The optional `destination` field tells the
 * parent the user has already been routed elsewhere (e.g. the
 * recommended course page) so it should NOT issue its default redirect
 * to `/dashboard` and clobber the in-flight navigation.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { CourseCard, CourseCardSkeleton } from '../course/index.js';
import { Logo } from '../brand/index.js';
import {
  Alert,
  Badge,
  Button,
  Icon,
  Modal,
  toast,
} from '../ui/index.js';
import { usePreferences } from '../../context/usePreferences.js';
import { listCourses } from '../../services/course.service.js';
import { LEARNING_INTERESTS, ROUTES } from '../../utils/constants.js';
import { cn } from '../../utils/cn.js';

const TOTAL_STEPS = 3;

const RECOMMENDATION_LIMIT = 1;

/* -------------------------------------------------------------------------- */
/*  Welcome panel                                                             */
/* -------------------------------------------------------------------------- */

function WelcomeStep({ firstName }) {
  return (
    <div className="flex flex-col items-center text-center py-4">
      <div
        aria-hidden="true"
        className="relative mb-6 inline-flex h-24 w-24 items-center justify-center rounded-3xl
          bg-linear-to-br from-primary/20 via-info/15 to-bg-muted"
      >
        <Logo variant="mark" size={56} className="text-primary" decorative />
        <span
          className="absolute -bottom-2 -right-2 inline-flex h-9 w-9 items-center
            justify-center rounded-full bg-bg ring-2 ring-bg shadow-md text-warning"
        >
          <Icon name="Sparkles" size={18} />
        </span>
      </div>

      <h3 className="text-2xl font-semibold tracking-tight text-text">
        欢迎来到 Lumen LMS{firstName ? `，${firstName}` : ''}！
      </h3>
      <p className="mt-3 max-w-md text-sm text-text-muted">
        让我们用不到一分钟的时间个性化你的主页。我们会问问你想学什么，
        然后推荐一个不错的起点。
      </p>

      <ul className="mt-6 grid w-full max-w-md gap-2.5 text-left">
        {[
          { icon: 'Target', label: '选择你关心的主题' },
          { icon: 'BookOpen', label: '获得量身定制的首门课程建议' },
          { icon: 'Settings2', label: '随时可在设置中调整偏好' },
        ].map((item) => (
          <li
            key={item.label}
            className="flex items-center gap-3 rounded-xl border border-border bg-bg-subtle px-4 py-3"
          >
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon name={item.icon} size={16} />
            </span>
            <span className="text-sm text-text">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Interests panel                                                           */
/* -------------------------------------------------------------------------- */

function InterestsStep({ interests, onToggle }) {
  return (
    <div className="py-2">
      <header className="text-center">
        <h3 className="text-xl font-semibold text-text">
          是什么把你带到这里？
        </h3>
        <p className="mt-1.5 text-sm text-text-muted">
          选择几个主题——我们会在课程目录与推荐中优先展示它们。
        </p>
      </header>

      <ul className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {LEARNING_INTERESTS.map((interest) => {
          const selected = interests.includes(interest.value);
          return (
            <li key={interest.value}>
              <button
                type="button"
                role="checkbox"
                aria-checked={selected}
                onClick={() => onToggle(interest.value)}
                className={cn(
                  'group relative w-full rounded-xl border p-4 text-left transition-all',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  selected
                    ? 'border-primary bg-primary/5 shadow-xs'
                    : 'border-border bg-bg hover:border-border-strong hover:bg-bg-subtle',
                )}
              >
                <span
                  className={cn(
                    'inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors',
                    selected ? 'bg-primary text-primary-fg' : 'bg-bg-muted text-text-muted',
                  )}
                >
                  <Icon name={interest.icon} size={18} />
                </span>
                <p className="mt-3 text-sm font-medium text-text">
                  {interest.label}
                </p>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute right-2.5 top-2.5 inline-flex h-5 w-5 items-center
                      justify-center rounded-full bg-primary text-primary-fg"
                  >
                    <Icon name="Check" size={12} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 text-center text-xs text-text-subtle">
        {interests.length === 0
          ? '你可以随时在设置中更改这些选项。'
          : `已选择 ${interests.length} 个主题`}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Recommendation panel                                                      */
/* -------------------------------------------------------------------------- */

function FirstCourseStep({ interests, recommendation }) {
  const { status, course, error } = recommendation;
  const primaryInterest = interests[0]
    ? LEARNING_INTERESTS.find((entry) => entry.value === interests[0])
    : null;

  return (
    <div className="py-2">
      <header className="text-center">
        <h3 className="text-xl font-semibold text-text">
          {primaryInterest
            ? `${primaryInterest.label} 的不错起点`
            : '一个不错的起点'}
        </h3>
        <p className="mt-1.5 text-sm text-text-muted">
          {primaryInterest
            ? '这是该主题下最受欢迎的课程。现在打开，或浏览完整目录。'
            : '这是 Lumen 上最受欢迎的课程之一。现在打开，或浏览完整目录。'}
        </p>
      </header>

      <div className="mt-6">
        {status === 'loading' && <CourseCardSkeleton />}

        {status === 'error' && (
          <Alert variant="warning" title="无法加载推荐课程">
            {error ?? '没关系——可以直接前往课程目录探索。'}
          </Alert>
        )}

        {status === 'ready' && course && (
          <div className="mx-auto max-w-md">
            <Badge
              variant="primary"
              leftIcon={<Icon name="Sparkles" size={12} />}
              className="mb-3"
            >
              为你推荐
            </Badge>
            <CourseCard course={course} />
          </div>
        )}

        {status === 'ready' && !course && (
          <div className="rounded-xl border border-dashed border-border bg-bg-subtle p-6 text-center">
            <Icon
              name="Compass"
              size={28}
              className="mx-auto text-text-subtle"
            />
            <p className="mt-3 text-sm text-text">
              暂时还没有匹配的课程——课程目录是最好的探索入口。
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  ProgressDots                                                              */
/* -------------------------------------------------------------------------- */

function ProgressDots({ current, total }) {
  return (
    <ol
      aria-label={`第 ${current} 步，共 ${total} 步`}
      className="flex items-center justify-center gap-2"
    >
      {Array.from({ length: total }).map((_, index) => {
        const stepIndex = index + 1;
        const reached = stepIndex <= current;
        return (
          <li key={index}>
            <span
              aria-hidden="true"
              className={cn(
                'block h-1.5 rounded-full transition-all duration-300',
                stepIndex === current
                  ? 'w-8 bg-primary'
                  : reached
                    ? 'w-2 bg-primary/60'
                    : 'w-2 bg-bg-muted',
              )}
            />
          </li>
        );
      })}
    </ol>
  );
}

/* -------------------------------------------------------------------------- */
/*  OnboardingModal                                                           */
/* -------------------------------------------------------------------------- */

export function OnboardingModal({ open, onClose, firstName }) {
  const { updatePreference } = usePreferences();

  const [step, setStep] = useState(1);
  const [interests, setInterests] = useState([]);
  const [recommendation, setRecommendation] = useState({
    status: 'idle',
    course: null,
    error: null,
  });
  const [submitting, setSubmitting] = useState(false);

  // Reset internal state every time the modal opens so re-mounting on a
  // second registration in the same browser tab never inherits stale data.
  useEffect(() => {
    if (open) {
      setStep(1);
      setInterests([]);
      setRecommendation({ status: 'idle', course: null, error: null });
      setSubmitting(false);
    }
  }, [open]);

  const toggleInterest = (value) => {
    setInterests((prev) =>
      prev.includes(value) ? prev.filter((entry) => entry !== value) : [...prev, value],
    );
  };

  // Out-of-order guard for the recommendation fetch — the user can flip
  // back to the interests panel, change interests and reach the
  // recommendation panel again before the first request resolved. Only
  // the latest fetch wins.
  const recommendRequestId = useRef(0);

  useEffect(() => {
    if (!open || step !== 3) return;

    recommendRequestId.current += 1;
    const myId = recommendRequestId.current;
    setRecommendation({ status: 'loading', course: null, error: null });

    const params = { sort: 'popular', page: 1, limit: RECOMMENDATION_LIMIT };
    if (interests[0]) params.category = interests[0];

    listCourses(params)
      .then((payload) => {
        if (myId !== recommendRequestId.current) return;
        const items = payload?.data?.items ?? payload?.items ?? [];
        setRecommendation({
          status: 'ready',
          course: items[0] ?? null,
          error: null,
        });
      })
      .catch((error) => {
        if (myId !== recommendRequestId.current) return;
        setRecommendation({
          status: 'error',
          course: null,
          error: error?.message ?? '暂时无法加载推荐课程。',
        });
      });
  }, [open, step, interests]);

  const persistAndClose = async ({ skipped, destination = null }) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      // PreferencesContext debounces writes to the server; surfacing both
      // mutations through it (instead of a raw axios call) keeps the
      // optimistic state in lockstep with what the navbar / settings see.
      if (!skipped && interests.length > 0) {
        updatePreference('interests', interests);
      }
      updatePreference('onboardingCompletedAt', new Date().toISOString());

      if (!skipped) {
        toast.success('一切就绪——祝学习愉快！');
      }
      onClose?.({ skipped, interests, destination });
    } finally {
      setSubmitting(false);
    }
  };

  const stepTitle = useMemo(() => {
    if (step === 1) return '欢迎加入';
    if (step === 2) return '告诉我们你喜欢什么';
    return '你的第一门课程';
  }, [step]);

  const recommendedHref = recommendation.course?.slug
    ? ROUTES.courseDetail(recommendation.course.slug)
    : null;

  return (
    <Modal
      open={open}
      // Backdrop / Esc dismissal counts as "skip" so we still mark the
      // flow complete — otherwise the user would see this modal forever.
      onClose={() => persistAndClose({ skipped: true })}
      size="lg"
      showCloseButton={false}
      title={stepTitle}
      description={`第 ${step} 步，共 ${TOTAL_STEPS} 步`}
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button
            variant="ghost"
            onClick={() => persistAndClose({ skipped: true })}
            disabled={submitting}
          >
            暂时跳过
          </Button>

          <div className="flex items-center gap-2">
            {step > 1 && (
              <Button
                variant="outline"
                onClick={() => setStep((current) => current - 1)}
                disabled={submitting}
                leftIcon={<Icon name="ArrowLeft" size={16} />}
              >
                返回
              </Button>
            )}

            {step < TOTAL_STEPS && (
              <Button
                onClick={() => setStep((current) => current + 1)}
                disabled={submitting}
                rightIcon={<Icon name="ArrowRight" size={16} />}
              >
                {step === 1 ? '开始吧' : '继续'}
              </Button>
            )}

            {step === TOTAL_STEPS && (
              <>
                <Link to={ROUTES.catalog}>
                  <Button
                    variant="outline"
                    onClick={() =>
                      persistAndClose({
                        skipped: false,
                        destination: ROUTES.catalog,
                      })
                    }
                    disabled={submitting}
                  >
                    浏览全部课程
                  </Button>
                </Link>
                {recommendedHref ? (
                  <Link to={recommendedHref}>
                    <Button
                      onClick={() =>
                        persistAndClose({
                          skipped: false,
                          destination: recommendedHref,
                        })
                      }
                      loading={submitting}
                      rightIcon={<Icon name="ArrowRight" size={16} />}
                    >
                      打开课程
                    </Button>
                  </Link>
                ) : (
                  <Button
                    onClick={() => persistAndClose({ skipped: false })}
                    loading={submitting}
                  >
                    完成
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <ProgressDots current={step} total={TOTAL_STEPS} />

        {step === 1 && <WelcomeStep firstName={firstName} />}
        {step === 2 && (
          <InterestsStep interests={interests} onToggle={toggleInterest} />
        )}
        {step === 3 && (
          <FirstCourseStep
            interests={interests}
            recommendation={recommendation}
          />
        )}
      </div>
    </Modal>
  );
}

export default OnboardingModal;
