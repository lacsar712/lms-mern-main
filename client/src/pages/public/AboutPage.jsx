/**
 * `AboutPage` — `/about`.
 *
 * Brand / mission page linked from the footer. Stays purely static (no
 * data fetching) so it can render instantly and double as a high-trust
 * landing target from press, partnerships and email signatures.
 *
 * Layout: hero strip → mission → product pillars → team principles →
 * CTA back into the catalog. Composed from the same UI primitives used
 * by the marketing landing page so the visual language stays consistent.
 */

import { Link } from 'react-router-dom';

import { Seo } from '../../components/seo/index.js';
import { Button, Icon } from '../../components/ui/index.js';
import { ROUTES } from '../../utils/constants.js';

const PILLARS = [
  {
    icon: 'Sparkles',
    title: '默认采用项目制',
    body: '每门课程都以可展示的成果收尾：已部署的应用、可运行的 API、或作品集项目。课时服务于项目推进，而不是反过来。',
  },
  {
    icon: 'ShieldCheck',
    title: '价格透明、权限持久',
    body: '没有诱饵式促销，也没有「终身访问」的小字陷阱。若讲师下架课程，已付费学员至少可继续访问 12 个月。',
  },
  {
    icon: 'Users',
    title: '社区优于内容堆砌',
    body: '活跃的讨论区与每周学习班，远比三万门无人问津的课程更有价值。我们严格精选，保持目录聚焦。',
  },
  {
    icon: 'Award',
    title: '可验证证书',
    body: '每份证书都带有可在公开登记处核验的签名编号——你完成的无法造假，没完成的也无法冒领。',
  },
];

const PRINCIPLES = [
  {
    title: '无障碍不是附加功能。',
    body: 'WCAG 2.1 AA 是我们发版的底线，而不是下个季度才承诺的目标。键盘导航、屏幕阅读器标签与减少动效支持，是每个 PR 的标配。',
  },
  {
    title: '性能本身就是功能。',
    body: '中端手机在 4G 网络下，页面需在两秒内加载完成。我们持续测量、监控回退，并拒绝合并会破坏这一标准的改动。',
  },
  {
    title: '隐私是默认设置。',
    body: '没有广告追踪、没有指纹识别、不出售数据。我们设置的 Cookie，仅限于平台运行所必需的那些。',
  },
  {
    title: '开放是设计原则。',
    body: '公开路线图、公开更新日志、公开状态页。惊喜属于小说，不属于你职业生涯所依赖的软件。',
  },
];

const STATS = [
  { value: '12,400+', label: '活跃学员' },
  { value: '180+', label: '已发布课程' },
  { value: '94%', label: '课程完成满意度' },
  { value: '24/7', label: '自助学习随时可用' },
];

export default function AboutPage() {
  return (
    <>
      <Seo
        title="关于我们"
        description="了解 Lumen LMS 是什么、由谁打造，以及平台背后的使命——面向所有人的实用项目制学习。"
        url="/about"
      />

      <div className="bg-bg">
        {/* Hero ------------------------------------------------------ */}
        <section className="relative isolate overflow-hidden border-b border-border">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-br from-primary/10 via-transparent to-info/10"
          />
          <div className="mx-auto max-w-5xl px-6 py-20 sm:py-24">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              关于 Lumen LMS
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-text sm:text-5xl">
              实用的项目制学习——为人们真正想要的职业道路而建。
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-text-muted">
              我们创办 Lumen LMS，是因为「看完教程」与「真正做出东西」之间的鸿沟
              正在变大，而不是变小。我们的课程短小、观点鲜明，
              学完时你已经把东西做出来了。
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to={ROUTES.catalog}>
                <Button size="lg" rightIcon={<Icon name="ArrowRight" size={18} />}>
                  浏览课程
                </Button>
              </Link>
              <Link to={ROUTES.teach}>
                <Button
                  size="lg"
                  variant="outline"
                  leftIcon={<Icon name="GraduationCap" size={18} />}
                >
                  在 Lumen 授课
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Stats ----------------------------------------------------- */}
        <section className="border-b border-border bg-bg-muted/40">
          <div className="mx-auto grid max-w-5xl grid-cols-2 gap-8 px-6 py-12 sm:grid-cols-4">
            {STATS.map((stat) => (
              <div key={stat.label}>
                <p className="text-3xl font-semibold tracking-tight text-text sm:text-4xl">
                  {stat.value}
                </p>
                <p className="mt-1 text-sm text-text-muted">{stat.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Mission --------------------------------------------------- */}
        <section className="mx-auto max-w-3xl px-6 py-20">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
            我们的使命
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
            让任何有网络、有一个下午的人，都能获得高质量的技能升级。
          </h2>
          <p className="mt-5 leading-relaxed text-text-muted">
            我们不相信「永远学不完的课程库」模式。每门 Lumen 课程都足够精炼，
            可在数天内完成；结构清晰到足以做出真实成果，
            并由真正交付过同类工作的导师社区支持。
          </p>
          <p className="mt-4 leading-relaxed text-text-muted">
            我们是一支精干的分布式团队，由工程师、设计师和教育者组成——
            我们自己也在用这个平台学习、培训团队，以及和朋友一起开办学习班。
          </p>
        </section>

        {/* Pillars --------------------------------------------------- */}
        <section className="border-y border-border bg-bg-muted/40">
          <div className="mx-auto max-w-5xl px-6 py-20">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
              Lumen 的与众不同之处
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
              我们绝不妥协的四大产品支柱。
            </h2>

            <ul className="mt-10 grid gap-6 sm:grid-cols-2">
              {PILLARS.map((pillar) => (
                <li
                  key={pillar.title}
                  className="rounded-xl border border-border bg-bg p-6"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon name={pillar.icon} size={20} />
                  </span>
                  <h3 className="mt-4 text-lg font-semibold text-text">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-text-muted">
                    {pillar.body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Principles ------------------------------------------------ */}
        <section className="mx-auto max-w-3xl px-6 py-20">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-text-subtle">
            我们如何构建
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
            你可以拿来约束我们的四项原则。
          </h2>
          <ol className="mt-8 space-y-6">
            {PRINCIPLES.map((principle, index) => (
              <li key={principle.title} className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="text-base font-semibold text-text">
                    {principle.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-text-muted">
                    {principle.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* CTA ------------------------------------------------------- */}
        <section className="border-t border-border bg-linear-to-br from-primary via-primary-hover to-info text-white">
          <div className="mx-auto max-w-3xl px-6 py-16 text-center">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              准备好这个周末做出点东西了吗？
            </h2>
            <p className="mt-3 leading-relaxed text-white/85">
              浏览课程目录，选一门一个下午就能交付成果的课程，
              从你现在的位置开始。
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to={ROUTES.catalog}>
                <Button
                  size="lg"
                  variant="secondary"
                  rightIcon={<Icon name="ArrowRight" size={18} />}
                >
                  浏览课程
                </Button>
              </Link>
              <Link to={ROUTES.register}>
                <Button
                  size="lg"
                  variant="ghost"
                  className="text-white hover:bg-white/10"
                >
                  免费创建账号
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
