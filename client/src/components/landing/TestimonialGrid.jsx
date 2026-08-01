/**
 * `TestimonialGrid` — three social-proof quotes from placeholder learners.
 *
 * Static for v1. When real reviews ship later, swap the `TESTIMONIALS`
 * array for an API-backed list — the card markup is already shaped to
 * receive it.
 */

import { motion } from 'framer-motion';

import { Avatar, Icon } from '../ui/index.js';
import { Reveal } from '../layout/index.js';
import { stagger, staggerItem } from '../../utils/motion.js';

const TESTIMONIALS = [
  {
    name: 'Maya Patel',
    role: '前端开发者 · 柏林',
    quote:
      '在尝试 Lumen 之前，我用过四个其他平台。正是动手测验让课程真正记住了——三周内我就做出了第一个作品集网站。',
  },
  {
    name: 'Jordan Reyes',
    role: '转行学习者 · 多伦多',
    quote:
      '进度追踪在我几乎想放弃的那些天里撑住了我。拿到证书那一刻，真的像冲过终点线一样。',
  },
  {
    name: 'Aiko Tanaka',
    role: '产品设计师 · 东京',
    quote:
      '课程质量比我用过的任何平台都高出一截。讲师会认真回答问题，课程编排也很有章法。',
  },
];

export function TestimonialGrid() {
  return (
    <section
      aria-labelledby="testimonials-heading"
      className="bg-bg-subtle border-y border-border"
    >
      <div className="mx-auto max-w-7xl px-6 py-16 lg:py-20">
        <Reveal className="text-center max-w-2xl mx-auto mb-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">
            深受学员喜爱
          </p>
          <h2
            id="testimonials-heading"
            className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-text"
          >
            学完的人，用自己的话说
          </h2>
        </Reveal>

        <motion.ul
          {...stagger(0.07)}
          initial="initial"
          whileInView="animate"
          viewport={{ once: true, margin: '-80px' }}
          className="grid gap-5 md:grid-cols-3"
        >
          {TESTIMONIALS.map((testimonial) => (
            <motion.li
              key={testimonial.name}
              variants={staggerItem}
              className="relative rounded-2xl border border-border bg-bg p-6 shadow-xs"
            >
              <Icon
                name="Quote"
                size={28}
                className="absolute top-5 right-5 text-primary/20"
              />

              <blockquote className="text-sm text-text leading-relaxed">
                &ldquo;{testimonial.quote}&rdquo;
              </blockquote>

              <div className="mt-5 flex items-center gap-3">
                <Avatar name={testimonial.name} size="md" />
                <div>
                  <p className="text-sm font-semibold text-text">
                    {testimonial.name}
                  </p>
                  <p className="text-xs text-text-subtle">{testimonial.role}</p>
                </div>
              </div>
            </motion.li>
          ))}
        </motion.ul>
      </div>
    </section>
  );
}

export default TestimonialGrid;
