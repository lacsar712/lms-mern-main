/**
 * Idempotent platform seeder.
 *
 * Run with:
 *   `npm run seed:admin`           → admin user only (default)
 *   `npm run seed:admin -- --demo` → admin + demo dataset (instructors,
 *                                     students, courses, sections,
 *                                     lessons, quizzes, enrollments)
 *
 * Behavior:
 *  - Connects to Mongo via the shared `connectDB` helper.
 *  - Always ensures the admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`
 *    exists (creates it if missing, force-promotes & re-activates an
 *    existing one, never rewrites the password).
 *  - When `--demo` (alias `--with-demo`) is passed, also seeds a
 *    deterministic demo catalog: 3 instructors, 5 students, 5 courses
 *    spanning every category, sections + video/text lessons + quizzes,
 *    and a handful of enrollments with partial progress.
 *  - All seed steps are idempotent — safe to run repeatedly in CI/CD as
 *    an "ensure baseline state" guard. Existing rows are detected by
 *    deterministic keys (email, course title) and never duplicated.
 *  - Demo data flows through the model layer (not raw inserts) so all
 *    pre/post hooks fire: passwords hash, course slugs generate,
 *    `totalLessons` / `totalDuration` / `enrollmentCount` /
 *    `progressPercent` / `Lesson.hasQuiz` stay consistent.
 */

import mongoose from 'mongoose';

import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { Course } from '../models/Course.model.js';
import { Enrollment } from '../models/Enrollment.model.js';
import { Lesson } from '../models/Lesson.model.js';
import { Quiz } from '../models/Quiz.model.js';
import { Section } from '../models/Section.model.js';
import { User } from '../models/User.model.js';

const log = (...args) => {
  // eslint-disable-next-line no-console
  console.log('[seed]', ...args);
};
const err = (...args) => {
  // eslint-disable-next-line no-console
  console.error('[seed]', ...args);
};

const args = new Set(process.argv.slice(2));
const SEED_DEMO = args.has('--demo') || args.has('--with-demo');

const exitWith = async (code, message) => {
  if (message) (code === 0 ? log : err)(message);
  await mongoose.connection.close().catch(() => {});
  process.exit(code);
};

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const seedAdmin = async () => {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    throw new Error(
      'ADMIN_EMAIL and ADMIN_PASSWORD must be set in your .env to seed an admin.',
    );
  }

  const email = env.ADMIN_EMAIL.toLowerCase().trim();
  const existing = await User.findOne({ email });

  if (existing) {
    let dirty = false;
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      dirty = true;
    }
    if (!existing.isActive) {
      existing.isActive = true;
      dirty = true;
    }
    if (!existing.isEmailVerified) {
      existing.isEmailVerified = true;
      dirty = true;
    }
    if (dirty) {
      await existing.save();
      log(`Promoted existing user "${email}" to admin.`);
    } else {
      log(`Admin user "${email}" already exists — nothing to do.`);
    }
    return existing;
  }

  const created = await User.create({
    name: env.ADMIN_NAME,
    email,
    password: env.ADMIN_PASSWORD,
    role: 'admin',
    isActive: true,
    isEmailVerified: true,
  });
  log(`Created admin user "${email}".`);
  return created;
};

// ---------------------------------------------------------------------------
// Dedicated local test accounts (always seeded — no email required)
// ---------------------------------------------------------------------------

/** Stable credentials shown on the login page and in README. */
export const TEST_ACCOUNTS = Object.freeze([
  {
    role: 'admin',
    name: '测试管理员',
    email: 'admin@test.com',
    password: 'Admin1234',
    label: '管理员',
  },
  {
    role: 'instructor',
    name: '测试讲师',
    email: 'instructor@test.com',
    password: 'Teach1234',
    label: '讲师',
  },
  {
    role: 'student',
    name: '测试学员',
    email: 'student@test.com',
    password: 'Student123',
    label: '学员',
  },
]);

const seedTestAccounts = async () => {
  log('Seeding local test accounts…');
  for (const account of TEST_ACCOUNTS) {
    const email = account.email.toLowerCase().trim();
    const existing = await User.findOne({ email }).select('+password');
    if (existing) {
      let dirty = false;
      if (existing.role !== account.role) {
        existing.role = account.role;
        dirty = true;
      }
      if (!existing.isActive) {
        existing.isActive = true;
        dirty = true;
      }
      if (!existing.isEmailVerified) {
        existing.isEmailVerified = true;
        dirty = true;
      }
      // Keep password in sync with the documented test credential so a
      // previously seeded DB still matches the login-page cheat sheet.
      existing.password = account.password;
      dirty = true;
      if (dirty) {
        await existing.save();
        log(`Updated test ${account.role} "${email}".`);
      } else {
        log(`Test ${account.role} "${email}" already exists.`);
      }
      continue;
    }

    await User.create({
      name: account.name,
      email,
      password: account.password,
      role: account.role,
      isActive: true,
      isEmailVerified: true,
    });
    log(`Created test ${account.role} "${email}".`);
  }
};

// ---------------------------------------------------------------------------
// Demo dataset
// ---------------------------------------------------------------------------

// Shared password for every demo account. Long enough to satisfy the
// `User.password` minlength (8 chars) and trivial to remember when
// logging in manually for QA.
const DEMO_PASSWORD = 'DemoPass1234!';

// HTTPS-hosted public sample videos — required by the `Lesson.videoUrl`
// validator (it rejects anything that isn't `https://…`).
const SAMPLE_VIDEO_BIG_BUCK_BUNNY =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';
const SAMPLE_VIDEO_ELEPHANTS_DREAM =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4';

/**
 * Find-or-create a user by email. Returns the persisted document so the
 * caller can reference its `_id` in subsequent inserts.
 */
const upsertUser = async ({ email, password = DEMO_PASSWORD, ...rest }) => {
  const normalized = email.toLowerCase().trim();
  const existing = await User.findOne({ email: normalized });
  if (existing) {
    log(`User "${normalized}" already exists — skipping.`);
    return existing;
  }
  const created = await User.create({
    ...rest,
    email: normalized,
    password,
    isActive: true,
    isEmailVerified: true,
  });
  log(`Created ${created.role} "${normalized}".`);
  return created;
};

/**
 * Create a course (with sections, lessons, optional quizzes) only if a
 * course with the same `title` doesn't already exist. The `Course`
 * pre-save hook generates the slug; the `Lesson` post-save hook keeps
 * `Course.totalLessons` / `Course.totalDuration` in sync; the `Quiz`
 * post-save hook flips `Lesson.hasQuiz` automatically.
 */
const seedCourse = async ({ instructor, course, sections }) => {
  const existing = await Course.findOne({ title: course.title });
  if (existing) {
    log(`Course "${course.title}" already exists — skipping curriculum.`);
    return existing;
  }

  const created = await Course.create({
    ...course,
    instructor: instructor._id,
  });
  log(`Created course "${created.title}" (/${created.slug}).`);

  for (const sectionData of sections) {
    const section = await Section.create({
      courseId: created._id,
      title: sectionData.title,
      order: sectionData.order,
    });

    for (const lessonData of sectionData.lessons) {
      const { quiz, ...lessonFields } = lessonData;
      const lesson = await Lesson.create({
        courseId: created._id,
        sectionId: section._id,
        ...lessonFields,
      });

      if (quiz) {
        await Quiz.create({
          lessonId: lesson._id,
          courseId: created._id,
          ...quiz,
        });
      }
    }
  }

  return created;
};

/**
 * Enroll a student in a course (idempotent), optionally pre-marking
 * lessons as completed by their title. The `Enrollment` pre-save hook
 * recomputes `progressPercent` and stamps `completedAt` automatically.
 */
const enrollStudent = async (student, course, completedLessonTitles = []) => {
  const existing = await Enrollment.findOne({
    userId: student._id,
    courseId: course._id,
  });
  if (existing) {
    log(`Enrollment "${student.email}" → "${course.title}" already exists.`);
    return existing;
  }

  let completedLessons = [];
  let lastAccessedLesson = null;

  if (completedLessonTitles.length > 0) {
    const lessons = await Lesson.find(
      { courseId: course._id, title: { $in: completedLessonTitles } },
      '_id title',
    );
    completedLessons = lessons.map((l) => l._id);
    lastAccessedLesson = completedLessons.at(-1) ?? null;
  }

  const enrollment = await new Enrollment({
    userId: student._id,
    courseId: course._id,
    completedLessons,
    lastAccessedLesson,
  }).save();

  log(
    `Enrolled "${student.email}" → "${course.title}" ` +
      `(${enrollment.progressPercent}% complete).`,
  );
  return enrollment;
};

const seedDemo = async () => {
  log('Seeding demo dataset…');

  // --- Instructors -------------------------------------------------------
  const ada = await upsertUser({
    name: '艾达·劳森',
    email: 'ada.instructor@demo.local',
    role: 'instructor',
    headline: '资深前端工程师 · JavaScript 与 React 导师',
    bio: '十年生产级 Web 应用开发经验。热衷于教授那些让高级技巧真正落地的扎实基础。',
  });

  const ben = await upsertUser({
    name: '本·卡特',
    email: 'ben.instructor@demo.local',
    role: 'instructor',
    headline: '数据科学家与 Python 讲师',
    bio: '应用统计学博士。写 Pandas 就像别人写母语一样自然。',
  });

  const clara = await upsertUser({
    name: '克拉拉·贝内特',
    email: 'clara.instructor@demo.local',
    role: 'instructor',
    headline: '产品设计师 · UX/UI 教育者',
    bio: '从用户研究到高保真原型——设计要能真正上线交付。',
  });

  // --- Students ----------------------------------------------------------
  const studentSeeds = [
    {
      name: '丹尼尔·里德',
      email: 'daniel.student@demo.local',
      headline: '计算机专业本科生，立志前端岗位',
      interests: ['programming', 'design'],
    },
    {
      name: '艾玛·福斯特',
      email: 'emma.student@demo.local',
      headline: '分析师转型数据科学',
      interests: ['data-science', 'business'],
    },
    {
      name: '菲利克斯·海斯',
      email: 'felix.student@demo.local',
      headline: '自学开发者，全职折腾爱好者',
      interests: ['programming'],
    },
    {
      name: '格蕾丝·摩根',
      email: 'grace.student@demo.local',
      headline: '市场营销人学习 UX',
      interests: ['design', 'marketing'],
    },
    {
      name: '亨利·沃尔什',
      email: 'henry.student@demo.local',
      headline: '终身学习者',
      interests: ['language', 'other'],
    },
  ];

  const students = [];
  for (const { interests, ...rest } of studentSeeds) {
    const student = await upsertUser({
      ...rest,
      role: 'student',
      preferences: {
        interests,
        onboardingCompletedAt: new Date(),
      },
    });
    students.push(student);
  }

  // --- Courses -----------------------------------------------------------
  const jsCourse = await seedCourse({
    instructor: ada,
    course: {
      title: 'JavaScript 基础入门',
      shortDescription:
        '变量、函数、异步——每位 Web 开发者日常都离不开的 JavaScript。',
      description:
        '现代 JavaScript 的务实导览。我们用短小可运行的示例覆盖语言核心，每节课都以动手练习收尾，让语法真正记牢。',
      price: 0,
      category: 'programming',
      level: 'beginner',
      tags: ['javascript', 'es6', 'web', 'fundamentals'],
      requirements: ['基本电脑操作能力', '现代浏览器'],
      learningOutcomes: [
        '自信地阅读与编写现代 ES6+ 语法',
        '正确使用函数、作用域与闭包',
        '用 Promise 与 async/await 处理异步任务',
      ],
      status: 'published',
    },
    sections: [
      {
        title: '开始学习',
        order: 0,
        lessons: [
          {
            title: '欢迎来到 JavaScript',
            type: 'text',
            order: 0,
            duration: 180,
            isFreePreview: true,
            content:
              '欢迎！本课程将从零构建 JavaScript 的心智模型——值、变量、控制流、函数，以及事件循环。',
          },
          {
            title: '搭建开发环境',
            type: 'video',
            order: 1,
            duration: 420,
            videoUrl: SAMPLE_VIDEO_BIG_BUCK_BUNNY,
            videoProvider: 'cloudinary',
          },
        ],
      },
      {
        title: '语言核心',
        order: 1,
        lessons: [
          {
            title: '变量与类型',
            type: 'text',
            order: 0,
            duration: 360,
            content:
              'JavaScript 有八种类型：七种原始类型（string、number、bigint、boolean、null、undefined、symbol）以及 object。优先使用 `const`；只有真正需要重新赋值时才用 `let`。',
          },
          {
            title: '控制流',
            type: 'text',
            order: 1,
            duration: 300,
            content:
              '条件、循环与短路运算符。现代 JavaScript 更偏爱表达式（三元、??、?.），而不是冗长的多行 `if` 语句。',
          },
          {
            title: '函数与作用域',
            type: 'video',
            order: 2,
            duration: 540,
            videoUrl: SAMPLE_VIDEO_ELEPHANTS_DREAM,
            videoProvider: 'cloudinary',
            quiz: {
              title: '函数与作用域自测',
              description:
                '三道小题，确认核心概念是否掌握。',
              passingScore: 70,
              timeLimitSeconds: 300,
              questions: [
                {
                  question: '哪个关键字创建块级作用域且不可重新赋值的绑定？',
                  options: ['var', 'let', 'const', 'function'],
                  correctIndex: 2,
                  explanation: '`const` 是块级作用域，且不允许重新赋值该绑定。',
                },
                {
                  question: '箭头函数自身没有哪个绑定？',
                  options: ['参数', 'this', '返回值', '名称'],
                  correctIndex: 1,
                  explanation: '箭头函数从外层词法作用域继承 `this`。',
                },
                {
                  question: '哪种写法会立即调用函数？',
                  options: ['fn', 'fn()', 'new fn', 'typeof fn'],
                  correctIndex: 1,
                  explanation: '括号是调用运算符。',
                },
              ],
            },
          },
        ],
      },
    ],
  });

  const reactCourse = await seedCourse({
    instructor: ada,
    course: {
      title: 'React 速成课',
      shortDescription:
        '周末内用 hooks、state 与 effects 搭建真正的 React 组件。',
      description:
        '面向已掌握 JavaScript 的开发者的务实 React 入门。聚焦现代函数组件 + hooks，跳过一切遗留类组件旁支。',
      price: 39.99,
      category: 'programming',
      level: 'intermediate',
      tags: ['react', 'hooks', 'frontend', 'spa'],
      requirements: ['熟悉现代 JavaScript（ES6+）'],
      learningOutcomes: [
        '用函数组件与 props 组合 UI',
        '用 `useState` 管理本地状态',
        '用 `useEffect` 同步副作用',
      ],
      status: 'published',
    },
    sections: [
      {
        title: 'React 基础',
        order: 0,
        lessons: [
          {
            title: '什么是 React？',
            type: 'text',
            order: 0,
            duration: 240,
            isFreePreview: true,
            content:
              'React 是一个将 UI 构建为小型可组合组件树的库。它不规定路由、数据请求或状态管理——这些需另行选择。',
          },
          {
            title: '组件与 Props',
            type: 'text',
            order: 1,
            duration: 360,
            content:
              '组件是返回 JSX 的函数。Props 是只读输入。状态上提，数据下传。',
          },
        ],
      },
      {
        title: 'Hooks 与状态',
        order: 1,
        lessons: [
          {
            title: 'useState 实战',
            type: 'video',
            order: 0,
            duration: 600,
            videoUrl: SAMPLE_VIDEO_BIG_BUCK_BUNNY,
          },
          {
            title: 'useEffect 模式',
            type: 'video',
            order: 1,
            duration: 660,
            videoUrl: SAMPLE_VIDEO_ELEPHANTS_DREAM,
            quiz: {
              title: 'Hooks 自测',
              passingScore: 70,
              timeLimitSeconds: 240,
              questions: [
                {
                  question: '`useEffect` 的依赖数组控制什么？',
                  options: [
                    'hooks 的执行顺序',
                    'effect 何时重新运行',
                    '组件是否重新渲染',
                    'effect 的返回类型',
                  ],
                  correctIndex: 1,
                  explanation:
                    '每当依赖数组中任一值在两次渲染之间发生变化时，effect 就会重新运行。',
                },
                {
                  question: '从 effect 返回的函数会在何时执行？',
                  options: [
                    '每次渲染时',
                    '卸载时以及下一次 effect 之前',
                    '仅在挂载时一次',
                    '从不执行——留给将来使用',
                  ],
                  correctIndex: 1,
                },
              ],
            },
          },
        ],
      },
    ],
  });

  const dataCourse = await seedCourse({
    instructor: ben,
    course: {
      title: 'Python 数据科学',
      shortDescription:
        'NumPy、Pandas，以及每位分析师都需要的数据整理能力。',
      description:
        '面向数据工作的动手 Python。从工具链（Jupyter、Pandas、NumPy）起步，再进入来自混乱生产数据集的真实清洗与重塑问题。',
      price: 59.99,
      category: 'data-science',
      level: 'intermediate',
      tags: ['python', 'pandas', 'numpy', 'analytics'],
      requirements: ['基本 Python 语法', '高中代数'],
      learningOutcomes: [
        '搭建可复现的 Python 数据环境',
        '自信地用 Pandas 重塑 DataFrame',
        '用 NumPy 向量化计算',
      ],
      status: 'published',
    },
    sections: [
      {
        title: '工具链',
        order: 0,
        lessons: [
          {
            title: 'Python 与 Jupyter 环境搭建',
            type: 'text',
            order: 0,
            duration: 300,
            isFreePreview: true,
            content:
              '我们将使用 Python 3.11+，用 `uv`（或 `pip`）管理环境，并以 Jupyter Lab 作为笔记本界面。',
          },
        ],
      },
      {
        title: '数据整理',
        order: 1,
        lessons: [
          {
            title: 'Pandas DataFrame',
            type: 'video',
            order: 0,
            duration: 720,
            videoUrl: SAMPLE_VIDEO_BIG_BUCK_BUNNY,
          },
          {
            title: 'NumPy 精要',
            type: 'text',
            order: 1,
            duration: 480,
            content:
              'NumPy 提供连续、有类型的数组——Pandas、scikit-learn 与 PyTorch 都建立在它之上。尽量向量化；这里写循环往往是代码坏味道。',
            quiz: {
              title: 'NumPy 快速自测',
              passingScore: 60,
              timeLimitSeconds: 180,
              questions: [
                {
                  question: 'NumPy 的基础结构是？',
                  options: ['list', 'tuple', 'ndarray', 'dict'],
                  correctIndex: 2,
                },
                {
                  question: '对 NumPy 数组的元素级运算称为…',
                  options: ['装箱', '向量化', '迭代', '递归'],
                  correctIndex: 1,
                },
              ],
            },
          },
        ],
      },
    ],
  });

  const uxCourse = await seedCourse({
    instructor: clara,
    course: {
      title: 'UX 设计基础',
      shortDescription:
        '从用户研究到线框图——每个团队都该跑通的设计流程。',
      description:
        '面向设计师、产品经理与工程师的基础课，帮助交付真正好用的产品。我们端到端完成一个小型产品：研究 → 人物画像 → 线框 → 原型。',
      price: 29.99,
      category: 'design',
      level: 'beginner',
      tags: ['ux', 'ui', 'figma', 'research'],
      requirements: ['无需先前设计经验'],
      learningOutcomes: [
        '执行基础用户访谈脚本',
        '将研究转化为可行动的人物画像',
        '绘制线框并在 Figma 中做成原型',
      ],
      status: 'published',
    },
    sections: [
      {
        title: '设计思维',
        order: 0,
        lessons: [
          {
            title: '同理心与研究',
            type: 'text',
            order: 0,
            duration: 300,
            isFreePreview: true,
            content:
              '设计从倾听开始。我们将介绍轻量、低成本、能融入真实产品节奏的研究方法。',
          },
          {
            title: '构建人物画像',
            type: 'text',
            order: 1,
            duration: 360,
            content:
              '人物画像是传达研究结果的工具，而非研究的替代品。我们将基于上一课的访谈构建一个画像。',
          },
        ],
      },
      {
        title: '线框图',
        order: 1,
        lessons: [
          {
            title: '低保真线框图',
            type: 'video',
            order: 0,
            duration: 540,
            videoUrl: SAMPLE_VIDEO_BIG_BUCK_BUNNY,
          },
          {
            title: '在 Figma 中做原型',
            type: 'video',
            order: 1,
            duration: 720,
            videoUrl: SAMPLE_VIDEO_ELEPHANTS_DREAM,
            quiz: {
              title: '线框图回顾',
              passingScore: 70,
              timeLimitSeconds: 240,
              questions: [
                {
                  question: '为什么要从低保真开始？',
                  options: [
                    '看起来更专业',
                    '便于快速迭代结构',
                    '客户更喜欢灰度',
                    '可以省去研究',
                  ],
                  correctIndex: 1,
                  explanation:
                    '低保真让讨论聚焦布局与流程，而不是像素细节。',
                },
                {
                  question: '原型主要用于…',
                  options: [
                    '替代生产代码',
                    '与真实用户验证流程',
                    '记录最终视觉规范',
                    '跟踪项目截止日期',
                  ],
                  correctIndex: 1,
                },
              ],
            },
          },
        ],
      },
    ],
  });

  // A draft course so the instructor dashboard / admin moderation queue
  // has something realistic to show.
  await seedCourse({
    instructor: clara,
    course: {
      title: '数字营销入门',
      shortDescription:
        '渠道、漏斗与指标——每位创始人都该懂的营销基础。',
      description:
        '仍在编写中的草稿课程，梳理现代数字营销栈：SEO、付费广告、邮件与分析。便于测试审核工作流。',
      price: 19.99,
      category: 'marketing',
      level: 'beginner',
      tags: ['marketing', 'seo', 'analytics'],
      requirements: ['无需先前营销经验'],
      learningOutcomes: [
        '绘制客户获取漏斗',
        '为不同阶段选择合适渠道',
      ],
      status: 'draft',
    },
    sections: [
      {
        title: '渠道概览',
        order: 0,
        lessons: [
          {
            title: 'SEO 基础',
            type: 'text',
            order: 0,
            duration: 240,
            content:
              'SEO 的核心是成为真实查询的最有用答案，从而赢得搜索引擎的关注。关键词重要；意图更重要。',
          },
        ],
      },
    ],
  });

  // --- Enrollments -------------------------------------------------------
  const [daniel, emma, felix, grace, henry] = students;

  await enrollStudent(daniel, jsCourse, [
    '欢迎来到 JavaScript',
    '搭建开发环境',
    '变量与类型',
  ]);
  await enrollStudent(daniel, reactCourse, ['什么是 React？']);

  await enrollStudent(emma, dataCourse, [
    'Python 与 Jupyter 环境搭建',
    'Pandas DataFrame',
  ]);
  await enrollStudent(emma, jsCourse, []);

  await enrollStudent(felix, jsCourse, [
    '欢迎来到 JavaScript',
    '搭建开发环境',
    '变量与类型',
    '控制流',
    '函数与作用域',
  ]);
  await enrollStudent(felix, reactCourse, [
    '什么是 React？',
    '组件与 Props',
    'useState 实战',
  ]);

  await enrollStudent(grace, uxCourse, [
    '同理心与研究',
    '构建人物画像',
  ]);

  await enrollStudent(henry, uxCourse, []);
  await enrollStudent(henry, dataCourse, []);

  log('Demo dataset complete.');
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const run = async () => {
  await connectDB();
  await seedAdmin();
  await seedTestAccounts();
  if (SEED_DEMO) await seedDemo();
  return exitWith(
    0,
    SEED_DEMO
      ? 'Admin + test accounts + demo seed finished.'
      : 'Admin + test accounts seed finished.',
  );
};

run().catch(async (e) => {
  err('Seeder failed:', e?.message || e);
  await exitWith(1);
});
