/**
 * `FaqAccordion` — six common questions wrapped in the shared `Accordion`
 * primitive. Doubles as SEO surface (each answer is plain text in the
 * DOM even when the panel is collapsed, since `Accordion` mounts the
 * panel content lazily — but the section is structured so a future
 * static-render pass can swap in a JSON-LD FAQPage block effortlessly).
 */

import { Accordion } from '../ui/index.js';
import { Reveal } from '../layout/index.js';

const FAQS = [
  {
    id: 'free',
    title: '有免费课程吗？',
    content:
      '有——每个分类都精选了一批免费课程，许多付费课程也提供免费试听课时，让你在报名之前先了解讲师风格。',
  },
  {
    id: 'access',
    title: '报名后可以学习多久？',
    content:
      '一旦报名某门课程，你将获得终身访问权限。随时可以重温任意课时、再次下载证书，或从上次停下的地方继续——任何时间、任何设备。',
  },
  {
    id: 'certificates',
    title: '证书真的有用吗？',
    content:
      '每份证书都包含唯一验证编号，并关联你的公开资料，任何人都可以核实。许多学员将其用作作品集材料，或在绩效考核中展示。',
  },
  {
    id: 'devices',
    title: '可以在手机上学习吗？',
    content:
      'Lumen 是一套完全响应式的 Web 应用——课程、测验与进度可在桌面端、平板和手机之间同步。独立移动端 App 已在规划中。',
  },
  {
    id: 'instructors',
    title: '课程由谁授课？',
    content:
      '讲师均为经过审核的从业者——工程师、设计师、营销人员、数据科学家等。每门课程上线前都会经过人工审核，以保持教学质量稳定。',
  },
  {
    id: 'refunds',
    title: '如果课程不适合我怎么办？',
    content:
      '每门付费课程均享有 30 天无理由退款保障。如果不合适，请联系客服，我们将全额退款。',
  },
];

export function FaqAccordion() {
  return (
    <section
      aria-labelledby="faq-heading"
      className="mx-auto max-w-3xl px-6 py-16 lg:py-20"
    >
      <Reveal className="text-center mb-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          疑问解答
        </p>
        <h2
          id="faq-heading"
          className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-text"
        >
          常见问题
        </h2>
      </Reveal>

      <Reveal>
        <Accordion items={FAQS} type="single" />
      </Reveal>
    </section>
  );
}

export default FaqAccordion;
