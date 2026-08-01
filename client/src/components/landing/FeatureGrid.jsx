/**
 * `FeatureGrid` — "Why learners choose us" section.
 *
 * Four equal tiles that reinforce the marketing pillars derived from the
 * product feature set: video lessons, auto-graded quizzes, progress
 * tracking, downloadable certificates. Each tile is intentionally short
 * (one icon + one headline + one line) so it scans during a quick scroll.
 */

import { motion } from 'framer-motion';

import { Icon } from '../ui/index.js';
import { Reveal } from '../layout/index.js';
import { stagger, staggerItem } from '../../utils/motion.js';

const FEATURES = [
  {
    icon: 'Video',
    title: '高清视频课程',
    description: '专业制作的清晰课程，在各类设备上都能流畅播放。',
    accent: 'text-primary bg-primary/10',
  },
  {
    icon: 'ClipboardCheck',
    title: '自动批改测验',
    description: '每学完一个小节即可获得即时反馈，巩固所学内容。',
    accent: 'text-info bg-info/10',
  },
  {
    icon: 'TrendingUp',
    title: '学习进度追踪',
    description: '随时了解每门课程学到哪里、已经走了多远。',
    accent: 'text-success bg-success/10',
  },
  {
    icon: 'Award',
    title: '可验证证书',
    description: '完成课程后即可下载可分享证书——非常适合展示到 LinkedIn。',
    accent: 'text-warning bg-warning/10',
  },
];

export function FeatureGrid() {
  return (
    <section
      aria-labelledby="features-heading"
      className="bg-bg-subtle border-y border-border"
    >
      <div className="mx-auto max-w-7xl px-6 py-16 lg:py-20">
        <Reveal className="max-w-2xl mb-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            为什么选择 Lumen
          </p>
          <h2
            id="features-heading"
            className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-text"
          >
            为真正想学完课程的人而设计
          </h2>
          <p className="mt-3 text-text-muted">
            每一项功能都围绕在线课程最容易让人放弃的环节打磨——
            从「看完」到「做出来」之间的那段空白。
          </p>
        </Reveal>

        <motion.ul
          {...stagger(0.05)}
          initial="initial"
          whileInView="animate"
          viewport={{ once: true, margin: '-80px' }}
          className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {FEATURES.map((feature) => (
            <motion.li
              key={feature.title}
              variants={staggerItem}
              className="rounded-2xl border border-border bg-bg p-6 transition-all
                duration-200 hover:-translate-y-0.5 hover:shadow-md
                hover:border-border-strong"
            >
              <span
                className={`inline-flex h-11 w-11 items-center justify-center
                  rounded-xl ${feature.accent}`}
              >
                <Icon name={feature.icon} size={22} />
              </span>
              <h3 className="mt-4 text-base font-semibold text-text">
                {feature.title}
              </h3>
              <p className="mt-2 text-sm text-text-muted leading-relaxed">
                {feature.description}
              </p>
            </motion.li>
          ))}
        </motion.ul>
      </div>
    </section>
  );
}

export default FeatureGrid;
