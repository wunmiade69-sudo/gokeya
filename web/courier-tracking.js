import { createCourierApi, courierTrackingResult, escapeCourierHtml as esc } from './courier-api.js';

const STEPS = [
  ['assigned', 'Courier assigned', 'assigned_at'],
  ['accepted', 'Courier accepted', 'accepted_at'],
  ['package_collected', 'Package collected', 'collected_at'],
  ['on_the_way', 'On the way — delivery soon', 'on_the_way_at'],
  ['arriving', 'Arriving soon', 'arriving_at'],
  ['delivered', 'Delivered', 'ended_at'],
];
const dateLabel = (value) => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? date.toLocaleString('en-NG') : '';
};

export function validCourierPoint(point) {
  return Boolean(point && typeof point.latitude === 'number' && typeof point.longitude === 'number'
    && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180);
}

export function courierTrackingResult(raw) {
  if (!raw) return null;
  const steps = [];
  let latest = null;
  for (const [key, label, tsKey] of STEPS) {
    const v = raw[key];
    if (v) {
      steps.push({ key, label, at: v });
      if (!latest || v > latest.at) latest = { key, label, at: v };
    }
  }
  return { steps, latest };
}
