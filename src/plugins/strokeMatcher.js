// Pure MakeMeAHanzi coordinate math, stroke matching, and animation timing helpers.

export const STROKE_VIEWBOX_SIZE = 1024;
export const STROKE_Y_OFFSET = 900;

export function clientToStrokePoint(clientX, clientY, rect) {
  if (!rect || !rect.width || !rect.height) return [0, 0];
  const svgX = ((clientX - rect.left) / rect.width) * STROKE_VIEWBOX_SIZE;
  const svgY = ((clientY - rect.top) / rect.height) * STROKE_VIEWBOX_SIZE;
  // Inverse of SVG transform scale(1, -1) translate(0, -900).
  return [svgX, STROKE_Y_OFFSET - svgY];
}

export function medianToSvgPath(median) {
  if (!Array.isArray(median) || !median.length) return '';
  const [first, ...rest] = median;
  const start = `M ${first[0]} ${first[1]}`;
  return rest.reduce((acc, pt) => `${acc} L ${pt[0]} ${pt[1]}`, start);
}

function dist(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function polylineLength(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += dist(points[i - 1], points[i]);
  }
  return total;
}

export function resamplePolyline(points, count = 16) {
  if (!Array.isArray(points) || !points.length) return [];
  if (points.length === 1 || count <= 1) return [points[0]];

  const total = polylineLength(points);
  if (total === 0) return Array.from({ length: count }, () => points[0]);

  const step = total / (count - 1);
  const out = [points[0]];
  let accum = 0;
  let segIdx = 1;
  let prev = points[0];

  while (out.length < count - 1 && segIdx < points.length) {
    const curr = points[segIdx];
    const segLen = dist(prev, curr);
    if (accum + segLen >= step && segLen > 0) {
      const t = (step - accum) / segLen;
      const next = [prev[0] + t * (curr[0] - prev[0]), prev[1] + t * (curr[1] - prev[1])];
      out.push(next);
      prev = next;
      accum = 0;
    } else {
      accum += segLen;
      prev = curr;
      segIdx += 1;
    }
  }

  while (out.length < count) out.push(points[points.length - 1]);
  return out;
}

export function pointToSegmentDist(pt, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(pt, a);
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lenSq));
  return dist(pt, [a[0] + t * dx, a[1] + t * dy]);
}

export function averageDistanceToPolyline(samplePts, refPts) {
  if (!samplePts.length || !refPts.length) return Infinity;
  if (refPts.length === 1) {
    return samplePts.reduce((sum, pt) => sum + dist(pt, refPts[0]), 0) / samplePts.length;
  }
  let sum = 0;
  for (const pt of samplePts) {
    let min = Infinity;
    for (let i = 1; i < refPts.length; i += 1) {
      const d = pointToSegmentDist(pt, refPts[i - 1], refPts[i]);
      if (d < min) min = d;
    }
    sum += min;
  }
  return sum / samplePts.length;
}

export function matchUserStroke(userPoints, medianPoints, options = {}) {
  if (!Array.isArray(userPoints) || userPoints.length < 2 || !Array.isArray(medianPoints) || medianPoints.length < 2) {
    return { matched: false, reason: 'too-short' };
  }

  const refLen = polylineLength(medianPoints);
  const userLen = polylineLength(userPoints);
  const minLen = Math.min(60, Math.max(20, refLen * 0.25));
  if (userLen < minLen) return { matched: false, reason: 'too-short' };

  const uStart = userPoints[0];
  const uEnd = userPoints[userPoints.length - 1];
  const mStart = medianPoints[0];
  const mEnd = medianPoints[medianPoints.length - 1];

  const isShortStroke = refLen < 140;
  const maxEndpoint = options.maxEndpoint ?? 280;
  const maxAvgDist = options.maxAvgDist ?? 195;
  const minCosSim = options.minCosSim ?? (isShortStroke ? -0.1 : 0.35);

  const uvx = uEnd[0] - uStart[0];
  const uvy = uEnd[1] - uStart[1];
  const mvx = mEnd[0] - mStart[0];
  const mvy = mEnd[1] - mStart[1];
  const uMag = Math.hypot(uvx, uvy);
  const mMag = Math.hypot(mvx, mvy);

  if (uMag > 0 && mMag > 0) {
    const cosSim = (uvx * mvx + uvy * mvy) / (uMag * mMag);
    const reversedCloser = dist(uStart, mEnd) < dist(uStart, mStart) && dist(uEnd, mStart) < dist(uEnd, mEnd);
    if (cosSim < minCosSim || (!isShortStroke && reversedCloser)) {
      return { matched: false, reason: 'wrong-direction' };
    }
  }

  const minRatio = isShortStroke ? 0.25 : 0.35;
  const maxRatio = isShortStroke ? 2.8 : 2.4;
  if (dist(uStart, mStart) > maxEndpoint || dist(uEnd, mEnd) > maxEndpoint) {
    return { matched: false, reason: 'off-path' };
  }
  if (userLen < refLen * minRatio || userLen > refLen * maxRatio) {
    return { matched: false, reason: 'off-path' };
  }

  const userSamples = resamplePolyline(userPoints, 16);
  const refSamples = resamplePolyline(medianPoints, 16);
  const avgDist = averageDistanceToPolyline(userSamples, refSamples);
  if (avgDist > maxAvgDist) return { matched: false, reason: 'off-path' };

  return { matched: true, reason: 'ok' };
}

export function buildStrokeDurations(medians, { speed = 1 } = {}) {
  const safeSpeed = Math.max(0.25, Number(speed) || 1);
  return (Array.isArray(medians) ? medians : []).map((median) => {
    const length = polylineLength(median);
    const baseMs = Math.min(620, Math.max(280, length * 0.55 + 220));
    return { durationMs: Math.round(baseMs / safeSpeed), length };
  });
}
