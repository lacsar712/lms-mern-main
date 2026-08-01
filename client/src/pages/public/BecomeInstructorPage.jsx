/**
 * `BecomeInstructorPage` — `/teach`.
 *
 * Marketing pitch for prospective instructors. Surfaces the value
 * proposition (revenue share, audience, support), explains the
 * application flow, and CTAs into either the application form (when
 * one ships) or the existing register flow as a sensible fallback.
 *
 * Static, no data fetching — designed to be SEO-indexable and link-
 * shareable on social. Visual language mirrors the landing page so a
 * visitor arriving from the navbar feels at home.
 */

import { Link } from 'react-router-dom';

import { Seo } from '../../components/seo/index.js';
import { Button, Icon } from '../../components/ui/index.js';
import { useAuth } from '../../context/useAuth.js';
import { ROUTES } from '../../utils/constants.js';

const VALUE_PROPS = [
  {
    icon: 'CircleDollarSign',
    title: '大部分收益归你',
    body: '讲师最高可获得课程净收入的 85%。每月两次结算，并提供明细账单。',
  },
  {
    icon: 'Users',
    title: '触达积极主动的学员',
    body: '精选目录意味着你的课程会被真正在找它的人发现——而不是淹没在三万门相似内容里。',
  },
  {
    icon: 'Sparkles',
    title: '生产级工具，而非文书堆砌',
    body: '拖拽式大纲编辑器、自适应流媒体视频上传、测验编写、证书与数据分析——开箱即用。',
  },
  {
    icon: 'LifeBuoy',
    title: '上线前有编辑支持',
    body: '每门课程都会与学习团队友好复审——大纲反馈、课时长度建议，以及上线前的最终质检。',
  },
];

const STEPS = [
  {
    title: '提交课程构想',
    body: '告诉我们你想教什么、面向谁，以及学员学完后能做出什么。我们会在五个工作日内回复反馈或邀请你正式申请。',
  },
  {
    title: '用我们的工具搭建',
    body: '用大纲编辑器规划模块、上传视频并附加资料。想打磨多久都可以——在你发布之前，内容不会对外上线。',
  },
  {
    title: '审核与上线',
    body: '提交编辑审核。我们会在七天内给出可执行的修改意见；准备就绪后，我们会向相关学习班协调发布公告。',
  },
  {
    title: '赚钱、迭代、成长',
    body: '在仪表盘追踪报名、完成率与收益。随领域演进更新课时——学员会自动获得最新内容。',
  },
];

const FAQ = [
  {
    q: '我必须是专业教育者吗？',
    a: '不必。我们顶尖的讲师大多是实践者——工程师、设计师、创业者——教授他们在工作中真正交付的内容。编辑团队会协助节奏与结构，让你专注于实质内容。',
  },
  {
    q: '什么样的课程表现最好？',
    a: '以可交付成果收尾的项目制课程（已部署应用、作品集项目、可运行 API）持续优于开放式内容库。目标控制在 2 到 6 小时的聚焦视频——我们的畅销课大多落在这个区间。',
  },
  {
    q: '结算方式是怎样的？',
    a: '在讲师设置中配置收款方式（目前支持 Stripe Connect，PayPal 即将推出）。我们每月 1 日和 16 日结算，并提供涵盖报名、退款与平台费用的透明账单。',
  },
  {
    q: '有排他性要求吗？',
    a: 'Lumen LMS 不要求排他。你可以在其他平台发布相同内容；我们只希望 Lumen 版本功能完整（不要故意做缩水版）。',
  },
];

export default function BecomeInstructorPage() {
  const { isAuthenticated, isInstructor, isAdmin } = useAuth();
  const ctaTarget = isAuthenticated
    ? isInstructor || isAdmin
      ? ROUTES.instructor
      : ROUTES.dashboard
    : `${ROUTES.register}?next=${encodeURIComponent(ROUTES.teach)}`;
  const ctaLabel = isAuthenticated
    ? isInstructor || isAdmin
      ? '打开讲师工作台'
      : '在工作台中申请'
    : '申请授课';

  return (
    <>
      <Seo
        title="在 Lumen LMS 授课"
        description="分享你的专业经验，触达全球积极学员，并从课程中获得收益。加入 Lumen LMS 讲师计划。"
        url="/teach"
      />

      <div className="bg-bg">
        {/* Hero ------------------------------------------------------ */}
        <section className="relative isolate overflow-hidden border-b border-border">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-br from-primary/15 via-transparent to-info/10"
          />
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              在 Lumen LMS 授课
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-text sm:text-5xl">
              把你真正交付过的经验，变成数千学员真正能学完的课程。
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-text-muted">
              Lumen 讲师最高可获得 85% 的收益，享受编辑支持，
              并面向正在主动寻找相关内容的精选学员群体授课。
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to={ctaTarget}>
                <Button size="lg" rightIcon={<Icon name="ArrowRight" size={18} />}>
                  {ctaLabel}
                </Button>
              </Link>
              <a href="#how-it-works">
                <Button
                  size="lg"
                  variant="outline"
                  leftIcon={<Icon name="Workflow" size={18} />}
                >
                  了解运作方式
                </Button>
              </a>
            </div>
          </div>
        </section>

        {/* Value props ----------------------------------------------- */}
        <section className="border-b border-border">
          <div className="mx-auto max-w-5xl px-6 py-20">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
              为什么选择我们
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              为想真正交付内容的讲师而建——而不是让你跟 CMS 较劲。
            </h2>

            <ul className="mt-10 grid gap-6 sm:grid-cols-2">
              {VALUE_PROPS.map((item) => (
                <li
                  key={item.title}
                  className="rounded-xl border border-border bg-bg p-6"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon name={item.icon} size={20} />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-text">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-text-muted">
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Steps ----------------------------------------------------- */}
        <section
          id="how-it-works"
          className="scroll-mt-24 border-b border-border bg-bg-muted/40"
        >
          <div className="mx-auto max-w-3xl px-6 py-20">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
              运作方式
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              从提案到首次结算，四步完成。
            </h2>

            <ol className="mt-10 space-y-6">
              {STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="relative rounded-xl border border-border bg-bg p-6"
                >
                  <span className="absolute -top-3 left-6 inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-fg shadow">
                    {index + 1}
                  </span>
                  <h3 className="text-lg font-semibold text-text">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-text-muted">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Earnings hint --------------------------------------------- */}
        <section className="border-b border-border">
          <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 py-20 lg:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
                收益说明，一目了然
              </p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
                你最高可保留净收入的 85%。
              </h2>
              <p className="mt-4 leading-relaxed text-text-muted">
                净收入是扣除支付处理费与适用税费后到达你账户的金额。
                Lumen 收取固定 15% 的平台分成——没有会悄悄蚕食你收益的不透明促销折扣。
              </p>
              <ul className="mt-6 space-y-3 text-sm text-text-muted">
                <li className="flex items-start gap-2.5">
                  <Icon name="Check" size={16} className="mt-0.5 text-success" />
                  通过 Stripe Connect 每月结算两次
                </li>
                <li className="flex items-start gap-2.5">
                  <Icon name="Check" size={16} className="mt-0.5 text-success" />
                  明细账单单独列出退款与拒付
                </li>
                <li className="flex items-start gap-2.5">
                  <Icon name="Check" size={16} className="mt-0.5 text-success" />
                  无强制交叉推广或强制折扣条款
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-border bg-bg-muted/40 p-8">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
                月度结算示例
              </p>
              <dl className="mt-6 space-y-3 text-sm">
                <div className="flex justify-between border-b border-border pb-3">
                  <dt className="text-text-muted">报名（120 × $29）</dt>
                  <dd className="font-medium text-text">$3,480</dd>
                </div>
                <div className="flex justify-between border-b border-border pb-3">
                  <dt className="text-text-muted">退款（3 笔）</dt>
                  <dd className="font-medium text-text">- $87</dd>
                </div>
                <div className="flex justify-between border-b border-border pb-3">
                  <dt className="text-text-muted">支付处理费</dt>
                  <dd className="font-medium text-text">- $108</dd>
                </div>
                <div className="flex justify-between border-b border-border pb-3">
                  <dt className="text-text-muted">平台费用（15%）</dt>
                  <dd className="font-medium text-text">- $493</dd>
                </div>
                <div className="flex justify-between pt-2 text-base">
                  <dt className="font-semibold text-text">你收到</dt>
                  <dd className="font-semibold text-success">$2,792</dd>
                </div>
              </dl>
              <p className="mt-4 text-xs text-text-subtle">
                仅供示意——实际数字取决于定价、销量与适用税费。
              </p>
            </div>
          </div>
        </section>

        {/* FAQ ------------------------------------------------------- */}
        <section className="border-b border-border bg-bg-muted/40">
          <div className="mx-auto max-w-3xl px-6 py-20">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
              常见问题
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              讲师申请前常问的问题。
            </h2>

            <dl className="mt-10 space-y-6">
              {FAQ.map((item) => (
                <div
                  key={item.q}
                  className="rounded-xl border border-border bg-bg p-6"
                >
                  <dt className="text-base font-semibold text-text">
                    {item.q}
                  </dt>
                  <dd className="mt-2 text-sm leading-relaxed text-text-muted">
                    {item.a}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* CTA ------------------------------------------------------- */}
        <section className="bg-linear-to-br from-primary via-primary-hover to-info text-white">
          <div className="mx-auto max-w-3xl px-6 py-16 text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              准备好教授你真正交付过的内容了吗？
            </h2>
            <p className="mt-3 leading-relaxed text-white/85">
              申请大约需要十分钟。我们会在五个工作日内回复。
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to={ctaTarget}>
                <Button
                  size="lg"
                  variant="secondary"
                  rightIcon={<Icon name="ArrowRight" size={18} />}
                >
                  {ctaLabel}
                </Button>
              </Link>
              <a href="mailto:hello@lumen.lms?subject=Instructor%20application">
                <Button
                  size="lg"
                  variant="ghost"
                  className="text-white hover:bg-white/10"
                  leftIcon={<Icon name="Mail" size={18} />}
                >
                  发邮件给团队
                </Button>
              </a>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
