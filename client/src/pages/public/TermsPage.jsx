/**
 * `TermsPage` — `/terms`.
 *
 * Static, plain-language Terms of Service. Copy is maintained directly in
 * this file (no CMS) so policy changes go through code review and ship
 * with the rest of the app. The shared `LegalPage` shell handles the
 * surrounding chrome (table of contents, last-updated stamp, contact
 * footer) — keep new sections in the order they should appear.
 */

import { Seo } from '../../components/seo/index.js';
import LegalPage from './_LegalPage.jsx';

const TERMS_SECTIONS = [
  {
    id: 'acceptance',
    title: '接受本条款',
    body: [
      '当你创建账号、报名课程或以其他方式使用 Lumen LMS（以下简称“服务”）时，即表示你同意受本服务条款及我们的隐私政策约束。若你不同意，请勿使用本服务。',
      '本条款适用于学员、讲师以及浏览公开页面的访客。你确认自己至少年满 13 周岁，或达到你所在司法辖区的最低数字同意年龄（以较高者为准）。',
    ],
  },
  {
    id: 'accounts',
    title: '你的账号',
    body: [
      '你有责任妥善保管登录凭证，并对账号下的一切活动负责。如怀疑发生未经授权的访问，请立即通过 hello@lumen.lms 通知我们。',
      '对于违反本条款、侵犯其他用户权利，或使服务面临法律或安全风险的账号，我们可予以暂停或终止。',
    ],
  },
  {
    id: 'content',
    title: '课程内容与授权',
    body: [
      '讲师对其上传的原创课程材料保留所有权。在 Lumen LMS 上发布内容即表示，讲师授予我们一项全球、非独占许可，以便为运营服务之目的托管、流式传输与展示该内容。',
      '学员获得个人、不可转让、非商业性的许可以观看已报名内容。未经讲师书面许可，禁止下载、再分发或转售课程材料。',
      '你对提交的反馈、评价与讨论帖保留所有权，并授予我们在服务中与相关课程关联展示这些内容的权利。',
    ],
  },
  {
    id: 'acceptable-use',
    title: '合理使用',
    body: [
      '请勿上传或分享违法、诽谤、骚扰、仇恨、性剥削、抄袭或侵犯知识产权的内容。请勿试图破坏服务、在已发布的安全政策范围外探测漏洞，或大规模抓取数据。',
      '我们依靠社区举报与自动化检查执行上述规则。反复违规将导致账号终止且不予退款。',
    ],
  },
  {
    id: 'payments',
    title: '付款、退款与税费',
    body: [
      '如提供付费课程，结账时显示的价格即为你应支付的价格。适用的当地税费将在最后一步另行加算。',
      '学员可在报名后 14 日内申请退款，前提是课程完成进度低于 30%。退款将退回原支付方式。',
      '讲师通过账号设置中配置的结算方式收取收益。我们会在转账前扣除讲师协议中披露的平台费用。',
    ],
  },
  {
    id: 'certificates',
    title: '结业证书',
    body: 'Lumen LMS 签发的证书仅证明学员在特定日期完成了特定课程。除非证书本身明确注明，否则它们并非正式学历，也不受任何政府或大学认证。',
  },
  {
    id: 'availability',
    title: '服务可用性与变更',
    body: [
      '我们努力保持 Lumen LMS 全天候可用，但不保证不间断访问。计划内维护窗口将尽可能提前通知。',
      '我们可能随时新增、修改或移除功能。我们不会追溯性取消你已付费课程的访问权；若讲师下架课程，已报名学员至少可继续访问 12 个月。',
    ],
  },
  {
    id: 'liability',
    title: '免责声明与责任限制',
    body: [
      '服务及课程内容按“现状”提供，不作任何明示或暗示保证。我们不保证内容准确、完整或适用于特定目的。',
      '在法律允许的最大范围内，因你使用服务而产生的全部责任，以（a）你在过去 12 个月内向我们支付的金额，或（b）100 美元中的较高者为限。我们对间接、附带或后果性损害不承担责任。',
    ],
  },
  {
    id: 'termination',
    title: '终止',
    body: '你可随时在设置 → 账号中关闭账号。若你违反本条款、继续访问会使平台面临法律风险，或法律要求时，我们可暂停或终止访问。依其性质应在终止后继续有效的条款 — 例如已发布材料的内容许可、付款义务与责任限制 — 将继续适用。',
  },
  {
    id: 'governing-law',
    title: '适用法律与争议',
    body: '本条款受 Lumen LMS 注册地司法辖区法律管辖，不考虑其冲突法规则。任何争议应首先通过善意协商解决；若仍未解决，则由该司法辖区有管辖权的法院裁决。',
  },
  {
    id: 'changes',
    title: '条款变更',
    body: '我们可能不时更新本服务条款。重大变更将至少提前 14 天通过应用内通知与邮件公告。生效日后继续使用服务即视为接受修订后的条款。',
  },
];

export default function TermsPage() {
  return (
    <>
      <Seo
        title="服务条款"
        description="管理你使用 Lumen LMS 的规则 — 账号、内容、付款与平台政策。"
        url="/terms"
      />
      <LegalPage
        title="服务条款"
        subtitle="当你创建账号、报名课程或在平台发布内容时，你与 Lumen LMS 之间的协议。"
        effectiveDate="2026-04-01"
        intro="这是我们条款的通俗版本。我们尽量写得简短、具体、少用法言法语 — 但当某节使用了如“服务”这类已定义用语时，其含义贯穿全文。"
        sections={TERMS_SECTIONS}
      />
    </>
  );
}
