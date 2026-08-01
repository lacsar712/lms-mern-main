/**
 * `PrivacyPage` — `/privacy`.
 *
 * Static, plain-language Privacy Policy. Mirrors the structure of the
 * Terms page so users can navigate both with the same muscle memory.
 * Copy is intentionally specific about the categories of data we collect
 * and the third-party processors involved (none beyond hosting today).
 */

import { Seo } from '../../components/seo/index.js';
import LegalPage from './_LegalPage.jsx';

const PRIVACY_SECTIONS = [
  {
    id: 'who-we-are',
    title: '我们是谁',
    body: 'Lumen LMS 是通过 lumen.lms 平台（以下简称“服务”）处理个人数据的控制者。在本政策中，“我们”均指 Lumen LMS 团队。如有任何隐私相关问题或行使数据主体权利，可通过 hello@lumen.lms 联系我们。',
  },
  {
    id: 'data-we-collect',
    title: '我们收集的个人数据',
    body: [
      '账号数据 — 你的姓名、电子邮箱、哈希后的密码、可选头像 URL，以及账号角色（学员、讲师、管理员）。',
      '学习活动 — 你报名的课程、标记完成的课时、测验尝试、证书 ID 以及这些事件的时间戳。我们用这些数据渲染仪表盘、计算进度并签发证书。',
      '技术数据 — IP 地址、浏览器 User-Agent 与设备类型，记录在标准服务器日志中，用于排查问题、防止滥用并生成汇总使用分析。',
      '沟通数据 — 你发送给客服的消息，以及你发布的评价或讨论帖内容。',
    ],
  },
  {
    id: 'how-we-use',
    title: '我们如何使用你的数据',
    body: [
      '运营服务 — 验证身份、交付课程内容、保存学习进度并签发结业证书。',
      '与你沟通 — 发送事务性邮件（验证、密码重置、证书就绪、账单回执），以及在你选择接收时发送偶尔的产品更新。你可随时在设置 → 通知中退订营销邮件。',
      '保障平台安全 — 检测欺诈注册、执行速率限制并响应安全事件。',
      '改进产品 — 分析汇总、匿名化的使用模式，以优先安排功能并修复体验问题。',
    ],
  },
  {
    id: 'legal-bases',
    title: '处理的法律依据',
    body: '我们依据 GDPR 及同等法规所列法律依据处理个人数据：你创建账号时订立合同的履行；我们运营、保护与改进服务的合法利益；可选功能（如营销邮件）的明确同意；以及遵守法律义务（如付费课程的税务记录）。',
  },
  {
    id: 'cookies',
    title: 'Cookie 与类似技术',
    body: [
      '我们使用少量严格必要的 Cookie 与 `localStorage` 条目，以保持登录状态并记住你的偏好（主题、字号、无障碍开关）。这些无需征得同意，因为没有它们服务无法运行。',
      '我们不运行第三方广告追踪器、分析脚本或指纹库。若未来增加分析服务商，会在设置任何可选 Cookie 前展示同意横幅。',
    ],
  },
  {
    id: 'sharing',
    title: '我们与谁共享数据',
    body: [
      '托管与基础设施 — 应用代码运行在 Render，数据库位于 MongoDB Atlas。静态资源由 Netlify 边缘网络分发。这些服务商仅在为我们交付所签约的基础设施服务时处理数据。',
      '邮件投递 — 事务性邮件通过第三方邮件服务商发送，其仅处理收件人地址以完成投递。',
      '法律披露 — 在收到有效法律请求时，或为捍卫我们的权利与用户安全时，我们可能披露数据。',
      '我们不出售个人数据，也不为第三方自身营销目的与其共享数据。',
    ],
  },
  {
    id: 'retention',
    title: '数据保留多久',
    body: '账号数据在账号存续期间保留，删除后最多再保留 30 天以便误删恢复。与已签发证书关联的学习历史保留 5 年，以便证书可核验。服务器日志保留 90 天。备份按滚动 30 天窗口保留。',
  },
  {
    id: 'security',
    title: '我们如何保护你的数据',
    body: '密码使用强现代哈希算法（带每密码盐值的 bcrypt）存储。所有传输流量使用 TLS 加密。刷新令牌存储在 HTTP-only、Secure、SameSite Cookie 中。生产系统访问受限、可审计，并受多因素认证保护。我们遵循成文的事件响应流程，并将在法律规定时限内通知受影响用户与主管机关。',
  },
  {
    id: 'rights',
    title: '你的权利',
    body: [
      '你有权访问我们持有的关于你的个人数据、更正、请求删除、限制或反对特定处理，并获取可移植副本。你也可随时撤回此前给予的同意，而不影响撤回前处理的合法性。',
      '多数权利可直接在设置中行使 — 个人资料（更正）、账号（删除）与通知（同意）。无法自助完成的请求，请发送邮件至 hello@lumen.lms，我们将在 30 日内回复。',
      '若你认为数据被不当处理，你有权向所在国数据保护机关投诉。',
    ],
  },
  {
    id: 'transfers',
    title: '国际数据传输',
    body: '我们的部分处理方位于你居住国以外。当个人数据传输至未提供充分保护水平的国家时，我们依赖欧盟委员会标准合同条款（或你所在司法辖区的等效机制）保障传输。',
  },
  {
    id: 'children',
    title: '儿童数据',
    body: 'Lumen LMS 不面向 13 岁以下儿童（或你所在司法辖区规定的更高最低数字同意年龄）。我们不会故意收集儿童个人数据。若你发现儿童在无父母可核实同意的情况下注册，请联系我们以便删除该账号。',
  },
  {
    id: 'changes',
    title: '本政策变更',
    body: '我们将随平台演进更新本隐私政策。重大变更将通过应用内通知公告，并在法律要求时至少提前 14 天通过邮件通知。本页顶部的“最近更新”日期始终反映当前版本。',
  },
];

export default function PrivacyPage() {
  return (
    <>
      <Seo
        title="隐私政策"
        description="Lumen LMS 如何收集、使用与保护你的个人数据 — 以通俗语言说明。"
        url="/privacy"
      />
      <LegalPage
        title="隐私政策"
        subtitle="我们收集什么、为何收集，以及你在 Lumen LMS 上对数据的控制权。"
        effectiveDate="2026-04-01"
        intro={
          '我们对待你的数据，就像我们希望别人对待我们的数据一样：仅在有明确理由时收集，仅在需要时保留，且绝不出售给任何人。本页说明具体细节。'
        }
        sections={PRIVACY_SECTIONS}
      />
    </>
  );
}
