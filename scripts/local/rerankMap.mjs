import { createHash } from 'node:crypto';

export const MIN_MAP_PAIRS = 20;

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

export function fitIsotonic(pairs) {
    const clean = pairs.filter((pair) => finite(pair?.score) && typeof pair?.label === 'boolean');
    const sorted = [...clean].sort((left, right) => left.score - right.score);
    const blocks = [];
    for (const pair of sorted) {
        const last = blocks.at(-1);
        if (last && last.scoreMax === pair.score) {
            last.sum += pair.label ? 1 : 0;
            last.count += 1;
            last.scoreSum += pair.score;
        } else {
            blocks.push({ sum: pair.label ? 1 : 0, count: 1, scoreSum: pair.score, scoreMax: pair.score });
        }
        while (blocks.length > 1 && blocks.at(-2).sum / blocks.at(-2).count >= blocks.at(-1).sum / blocks.at(-1).count) {
            const top = blocks.pop();
            const under = blocks.at(-1);
            under.sum += top.sum;
            under.count += top.count;
            under.scoreSum += top.scoreSum;
            under.scoreMax = top.scoreMax;
        }
    }
    return { x: blocks.map((block) => block.scoreSum / block.count), y: blocks.map((block) => block.sum / block.count) };
}

export const TIE_BREAK = 1e-6;

const clamp = (value) => Math.min(1, Math.max(0, value));

export function applyScoreMap(map, raw) {
    if (map.kind === 'identity') return clamp(raw);
    return (1 - TIE_BREAK) * isotonicValue(map, raw) + TIE_BREAK * clamp(raw);
}

export function isotonicValue(map, raw) {
    const { x, y } = map;
    if (raw <= x[0]) return clamp(y[0]);
    if (raw >= x.at(-1)) return clamp(y.at(-1));
    const index = x.findIndex((value) => raw <= value);
    const [left, right] = [x[index - 1], x[index]];
    return clamp(right === left ? y[index] : y[index - 1] + ((raw - left) / (right - left)) * (y[index] - y[index - 1]));
}

export const scoreMapId = (fit) => `iso-${createHash('sha256').update(JSON.stringify({ x: fit.x, y: fit.y })).digest('hex').slice(0, 8)}`;

export function buildScoreMap(pairs, { fitOn, model }) {
    const clean = pairs.filter((pair) => finite(pair?.score) && typeof pair?.label === 'boolean');
    const positives = clean.filter((pair) => pair.label).length;
    if (clean.length < MIN_MAP_PAIRS) throw new Error(`a score map needs at least ${MIN_MAP_PAIRS} labelled scores, got ${clean.length}`);
    if (positives === 0 || positives === clean.length) throw new Error('a score map needs both needed and not-needed entries');
    if (!Array.isArray(fitOn) || !fitOn.length || fitOn.some((name) => /holdout/i.test(name))) throw new Error('a score map is fitted on the tuning split only: name its fixtures, none of them a held-out twin');
    const fit = fitIsotonic(clean);
    return { id: scoreMapId(fit), kind: 'isotonic', model, fitOn, pairs: clean.length, positives, ...fit };
}

export function rerankPairs(calls, cases, chunksOf, keyOf) {
    const byRequest = new Map();
    for (const entry of cases) {
        const needed = new Set(entry.needed);
        for (const chunk of chunksOf(entry)) byRequest.set(JSON.stringify(chunk.request), chunk.entries.map((item) => needed.has(keyOf(item))));
    }
    const pairs = [];
    let unmatched = 0;
    for (const call of calls) {
        const labels = byRequest.get(JSON.stringify(call.request));
        if (!labels || !call.scores) {
            unmatched += 1;
            continue;
        }
        labels.forEach((label, index) => {
            const score = call.scores[`e:${index}`];
            if (finite(score)) pairs.push({ score, label });
        });
    }
    return { pairs, unmatched };
}
