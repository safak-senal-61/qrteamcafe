import { DEFAULT_SCORING_RULES } from './schema';
import type { ScoringRule } from './types';

export type ScoreInput = {
  rating?: number | null;
  reviewCount?: number | null;
  website?: string | null;
  websiteStatus?: string | null;
  email?: string | null;
  phone?: string | null;
  instagram?: string | null;
};

export type ScoreResult = {
  score: number;
  tier: 'HIGH' | 'MEDIUM' | 'LOW';
  breakdown: Array<{ code: string; label: string; points: number }>;
};

let cache: { at: number; rules: ScoringRule[] } | null = null;

/** Kurallar veritabanından okunur (60 sn önbellek); tablo boşsa varsayılanlar. */
export async function loadScoringRules(sql: any, force = false): Promise<ScoringRule[]> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.rules;
  const rows = (await sql`
    select code, label, description, points, enabled from lead_scoring_rules order by code
  `) as any[];
  if (!rows.length) {
    const fallback = DEFAULT_SCORING_RULES.map((rule) => ({ ...rule, enabled: true }));
    cache = { at: Date.now(), rules: fallback };
    return fallback;
  }
  const rules = rows.map((row) => ({
    code: String(row.code),
    label: String(row.label),
    description: row.description ?? null,
    points: Number(row.points) || 0,
    enabled: row.enabled !== false,
  }));
  cache = { at: Date.now(), rules };
  return rules;
}

function ruleHit(code: string, input: ScoreInput): boolean {
  const website = String(input.website || '').trim();
  const status = String(input.websiteStatus || '').trim();
  switch (code) {
    case 'no_website':
      return !website;
    case 'outdated_website':
      return Boolean(website) && status === 'outdated';
    case 'unreachable_website':
      return Boolean(website) && status === 'unreachable';
    case 'reviews_100':
      return Number(input.reviewCount || 0) >= 100;
    case 'rating_4':
      return Number(input.rating || 0) >= 4;
    case 'has_email':
      return Boolean(String(input.email || '').trim());
    case 'has_phone':
      return Boolean(String(input.phone || '').trim());
    case 'has_instagram':
      return Boolean(String(input.instagram || '').trim());
    default:
      return false;
  }
}

/** 0–100 arası lead skoru ve potansiyel sınıfı. */
export function computeScore(input: ScoreInput, rules: ScoringRule[]): ScoreResult {
  const breakdown: ScoreResult['breakdown'] = [];
  let total = 0;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!ruleHit(rule.code, input)) continue;
    total += Number(rule.points) || 0;
    breakdown.push({ code: rule.code, label: rule.label, points: Number(rule.points) || 0 });
  }
  const score = Math.max(0, Math.min(100, Math.round(total)));
  const tier = score >= 60 ? 'HIGH' : score >= 35 ? 'MEDIUM' : 'LOW';
  return { score, tier, breakdown: breakdown.sort((a, b) => b.points - a.points) };
}
