import type { ImportFilterDetail, ImportFilterEntity, ImportFilterReason } from './storage/backupService';

const ENTITY_LABELS: Record<ImportFilterEntity, { zh: string; en: string }> = {
  goal: { zh: '目标', en: 'goals' },
  habit: { zh: '习惯', en: 'habits' },
  day: { zh: '日志', en: 'days' },
  task: { zh: '任务', en: 'tasks' },
};

const REASON_LABELS: Record<ImportFilterReason, { zh: string; en: string }> = {
  'malformed-record': { zh: '记录损坏', en: 'malformed record' },
  'missing-id': { zh: '缺少 ID', en: 'missing ID' },
  'duplicate-id': { zh: '重复 ID', en: 'duplicate ID' },
  'missing-name': { zh: '缺少名称', en: 'missing name' },
  'invalid-field-type': { zh: '字段类型错误', en: 'invalid field type' },
  'invalid-date': { zh: '日期无效', en: 'invalid date' },
  'invalid-value': { zh: '字段值无效', en: 'invalid value' },
  'date-mismatch': { zh: '日期归属不一致', en: 'date mismatch' },
};

/** Formats exact filtered record counts and reasons for preview/confirmation copy. */
export const formatImportFilterReasons = (
  details: ImportFilterDetail[] | undefined,
  language: string,
): string => {
  if (!details?.length) return '';
  const zh = language === 'zh';
  const grouped = new Map<ImportFilterEntity, Array<{ reason: ImportFilterReason; count: number }>>();
  for (const detail of details) {
    const list = grouped.get(detail.entity) || [];
    const existing = list.find(item => item.reason === detail.reason);
    if (existing) existing.count += detail.count;
    else list.push({ reason: detail.reason, count: detail.count });
    grouped.set(detail.entity, list);
  }
  return Array.from(grouped.entries()).map(([entity, reasons]) => {
    const label = ENTITY_LABELS[entity][zh ? 'zh' : 'en'];
    const parts = reasons.map(({ reason, count }) => `${REASON_LABELS[reason][zh ? 'zh' : 'en']} x${count}`);
    return `${label}: ${parts.join(zh ? '、' : ', ')}`;
  }).join(zh ? '；' : '; ');
};
