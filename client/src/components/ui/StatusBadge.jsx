/**
 * `StatusBadge` — opinionated `Badge` that maps a course status enum to the
 * right variant + icon. Centralised so a status string never gets painted
 * with the wrong color in some far-flung table cell.
 */

import { Badge } from './Badge.jsx';
import { Icon } from './Icon.jsx';
import { COURSE_STATUS } from '../../utils/constants.js';

const STATUS_META = {
  [COURSE_STATUS.draft]: { variant: 'neutral', icon: 'PencilLine', label: '草稿' },
  [COURSE_STATUS.pending]: { variant: 'warning', icon: 'Clock', label: '待审核' },
  [COURSE_STATUS.published]: { variant: 'success', icon: 'CheckCircle2', label: '已发布' },
  [COURSE_STATUS.rejected]: { variant: 'danger', icon: 'XCircle', label: '已拒绝' },
  [COURSE_STATUS.archived]: { variant: 'neutral', icon: 'Archive', label: '已归档' },
};

export function StatusBadge({ status, size = 'sm', label, ...rest }) {
  const meta = STATUS_META[status] ?? STATUS_META[COURSE_STATUS.draft];
  return (
    <Badge
      variant={meta.variant}
      size={size}
      leftIcon={<Icon name={meta.icon} size={size === 'md' ? 14 : 12} />}
      {...rest}
    >
      {label ?? meta.label}
    </Badge>
  );
}

export default StatusBadge;
