import type {
  ActivityMode,
  ArtifactType,
  CareerActivity,
  PipelineActions,
  ScoreBreakdown,
} from './types';

export const JOB_SEARCH_TAG = 'Job search & networking';
export const OFF_TARGET_TAG = 'Off-target';

/**
 * Single authoritative configuration for the deterministic 4-pillar Career scoring engine.
 * All weights, thresholds, and keyword dictionaries live here with zero magic numbers elsewhere.
 */
export const SCORING_CONFIG = {
  greenThreshold: 75,

  pillarMax: {
    execution: 40,
    skillDepth: 25,
    pipeline: 20,
    specificity: 15,
  },

  execution: {
    effortMax: 28,
    outputMax: 12,
    minutesPerHour: 60,
    modeWeights: {
      build: 1.0,
      practice: 0.9,
      study: 0.5,
      offTarget: 0,
    } as Record<ActivityMode | 'offTarget', number>,
    committedTaskPoints: {
      yes: 12,
      partly: 6,
      no: 0,
    },
    artifactWithProofMinOutput: 8,
  },

  skillDepth: {
    focusMax: 15,
    deepBlockMax: 10,
    deepBlockHighMinutes: 90,
    deepBlockMidMinutes: 45,
    deepBlockMidPoints: 5,
  },

  pipeline: {
    cap: 20,
    points: {
      application: 8,
      cvUpdate: 5,
      githubPublish: 5,
      interviewPrep: 5,
      outreach: 4,
      contentPost: 3,
    },
  },

  specificity: {
    proofUrlPoints: 6,
    proofNoteOnlyPoints: 3,
    descriptionHighAvgWords: 12,
    descriptionHighPoints: 4,
    descriptionMidAvgWords: 6,
    descriptionMidPoints: 2,
    techKeywordPoints: 3,
    concreteResultPoints: 2,
  },

  techDictionary: [
    'AWS',
    'EC2',
    'S3',
    'IAM',
    'VPC',
    'RDS',
    'Lambda',
    'ECS',
    'EKS',
    'Route53',
    'CloudFront',
    'CloudFormation',
    'CloudWatch',
    'DynamoDB',
    'Terraform',
    'IaC',
    'Docker',
    'Kubernetes',
    'K8s',
    'Helm',
    'Linux',
    'Ubuntu',
    'Bash',
    'Python',
    'GitHub Actions',
    'GitLab CI',
    'CI/CD',
    'Jenkins',
    'Ansible',
    'Prometheus',
    'Grafana',
    'Nginx',
    'PostgreSQL',
    'MySQL',
    'Redis',
    'SQL',
    'Git',
    'DNS',
    'SSH',
    'TLS',
    'SSL',
    'HTTP',
    'REST',
    'YAML',
    'JSON',
    'Azure',
    'GCP',
    'Networking',
    'Subnet',
    'Firewall',
    'Security Group',
    'Load Balancer',
    'ALB',
    'Auto Scaling',
    'CloudTrail',
    'KMS',
  ],

  outcomeVerbs: [
    'deployed',
    'fixed',
    'resolved',
    'configured',
    'created',
    'passed',
    'built',
    'shipped',
    'automated',
    'published',
    'migrated',
    'tested',
    'debugged',
    'completed',
    'launched',
    'provisioned',
    'merged',
    'implemented',
    'secured',
    'verified',
    'optimized',
    'submitted',
    'sent',
  ],
} as const;

export interface ScoreInput {
  activities: readonly CareerActivity[];
  pipelineActions: PipelineActions;
  committedTaskDone: 'yes' | 'partly' | 'no' | null;
  proofLinks: readonly string[];
  proofNote: string;
  artifactTypes: readonly ArtifactType[];
  dailyTargetHours: number;
  goalSkillTags: readonly string[];
}

export interface ScoreEvaluation {
  score: number;
  result: 'green' | 'red';
  breakdown: ScoreBreakdown;
}

export function isValidProofUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isOnTargetSkillTag(
  skillTag: string,
  goalSkillTags: readonly string[]
): boolean {
  if (!skillTag || skillTag === OFF_TARGET_TAG) return false;
  if (skillTag === JOB_SEARCH_TAG) return true;
  return goalSkillTags.some((t) => t.toLowerCase() === skillTag.toLowerCase());
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTechTerm(text: string, goalSkillTags: readonly string[]): boolean {
  if (!text.trim()) return false;
  const lower = text.toLowerCase();

  // Build candidate terms from both the goal's skill tags (splitting slash/parenthetical tokens)
  // and the built-in tech dictionary
  const terms = new Set<string>();
  for (const term of SCORING_CONFIG.techDictionary) {
    terms.add(term.toLowerCase());
  }
  for (const tag of goalSkillTags) {
    const cleaned = tag.toLowerCase().trim();
    if (cleaned) terms.add(cleaned);
    for (const part of cleaned.split(/[/(),]+/)) {
      const token = part.trim();
      if (token.length >= 2) terms.add(token);
    }
  }

  for (const term of terms) {
    if (term.includes('/') || term.includes(' ')) {
      if (lower.includes(term)) return true;
    } else {
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}($|[^a-z0-9])`, 'i');
      if (pattern.test(lower)) return true;
    }
  }
  return false;
}

function containsConcreteResult(text: string): boolean {
  if (!text.trim()) return false;
  if (/\d/.test(text)) return true;
  const lower = text.toLowerCase();
  for (const verb of SCORING_CONFIG.outcomeVerbs) {
    const pattern = new RegExp(`\\b${escapeRegExp(verb)}\\b`, 'i');
    if (pattern.test(lower)) return true;
  }
  return false;
}

/**
 * Pure deterministic 4-pillar Career score computation.
 * Invariant: breakdown.execution + breakdown.skillDepth + breakdown.pipeline + breakdown.specificity === score.
 */
export function evaluateCareerDay(input: ScoreInput): ScoreEvaluation {
  const cfg = SCORING_CONFIG;
  const missedPoints: string[] = [];

  const validActivities = input.activities.filter((a) => a.minutes > 0);
  const targetMinutes = Math.max(
    1,
    input.dailyTargetHours * cfg.execution.minutesPerHour
  );

  // --- Pillar 1: Execution & Tangible Output (0-40) ---
  let weightedMinutes = 0;
  let totalMinutes = 0;
  let onTargetMinutes = 0;
  const onTargetMinutesByTag = new Map<string, number>();

  for (const act of validActivities) {
    totalMinutes += act.minutes;
    const onTarget = isOnTargetSkillTag(act.skillTag, input.goalSkillTags);
    if (onTarget) {
      onTargetMinutes += act.minutes;
      const weight = cfg.execution.modeWeights[act.mode];
      weightedMinutes += act.minutes * weight;
      const key = act.skillTag.trim();
      onTargetMinutesByTag.set(key, (onTargetMinutesByTag.get(key) ?? 0) + act.minutes);
    }
  }

  const effortRaw =
    Math.min(weightedMinutes / targetMinutes, 1) * cfg.execution.effortMax;

  const hasValidUrl = input.proofLinks.some(isValidProofUrl);
  const hasProofNote = input.proofNote.trim().length > 0;
  const hasAnyProof = hasValidUrl || hasProofNote;

  const taskPoints =
    input.committedTaskDone === 'yes'
      ? cfg.execution.committedTaskPoints.yes
      : input.committedTaskDone === 'partly'
        ? cfg.execution.committedTaskPoints.partly
        : cfg.execution.committedTaskPoints.no;

  const artifactFloor =
    input.artifactTypes.length > 0 && hasAnyProof
      ? cfg.execution.artifactWithProofMinOutput
      : 0;

  const outputPoints = Math.max(taskPoints, artifactFloor);
  const execution = Math.min(
    cfg.pillarMax.execution,
    Math.round(effortRaw + outputPoints)
  );

  const effortRounded = Math.round(effortRaw);
  const executionReason =
    validActivities.length === 0
      ? 'No on-target work logged.'
      : `${Math.round(weightedMinutes)} weighted min (${effortRounded}/${cfg.execution.effortMax} effort) + ${outputPoints}/${cfg.execution.outputMax} output.`;

  if (effortRaw < cfg.execution.effortMax - 0.5) {
    const gap = Math.max(1, Math.round(cfg.execution.effortMax - effortRaw));
    missedPoints.push(
      `+${gap} pts: Log more Build/Practice time toward your ${input.dailyTargetHours}h daily target.`
    );
  }
  if (outputPoints < cfg.execution.outputMax) {
    const gap = cfg.execution.outputMax - outputPoints;
    missedPoints.push(
      `+${gap} pts: Finish yesterday's committed task or ship an artifact with proof.`
    );
  }

  // --- Pillar 2: Role-Aligned Skill Depth (0-25) ---
  const onTargetShare = totalMinutes > 0 ? onTargetMinutes / totalMinutes : 0;
  const focusRaw = onTargetShare * cfg.skillDepth.focusMax;

  let maxTagMinutes = 0;
  for (const mins of onTargetMinutesByTag.values()) {
    if (mins > maxTagMinutes) maxTagMinutes = mins;
  }

  const deepBlockPoints =
    maxTagMinutes >= cfg.skillDepth.deepBlockHighMinutes
      ? cfg.skillDepth.deepBlockMax
      : maxTagMinutes >= cfg.skillDepth.deepBlockMidMinutes
        ? cfg.skillDepth.deepBlockMidPoints
        : 0;

  const skillDepth = Math.min(
    cfg.pillarMax.skillDepth,
    Math.round(focusRaw + deepBlockPoints)
  );

  const skillDepthReason =
    totalMinutes === 0
      ? 'No role-aligned skill minutes logged.'
      : `${Math.round(onTargetShare * 100)}% on-target focus + ${maxTagMinutes}m longest single-skill block.`;

  if (totalMinutes === 0 || onTargetShare < 1) {
    const gap = Math.max(1, Math.round(cfg.skillDepth.focusMax - focusRaw));
    missedPoints.push(
      `+${gap} pts: Keep logged minutes focused on your core role skill tags.`
    );
  }
  if (deepBlockPoints < cfg.skillDepth.deepBlockMax) {
    const gap = cfg.skillDepth.deepBlockMax - deepBlockPoints;
    missedPoints.push(
      `+${gap} pts: Put ${cfg.skillDepth.deepBlockHighMinutes}+ minutes into one core skill tag for a full deep block.`
    );
  }

  // --- Pillar 3: Hiring Pipeline Momentum (0-20, capped) ---
  const pa = input.pipelineActions;
  const pCfg = cfg.pipeline.points;
  const rawPipeline =
    Math.max(0, Math.floor(pa.applications)) * pCfg.application +
    (pa.cvUpdate ? pCfg.cvUpdate : 0) +
    (pa.githubPublish ? pCfg.githubPublish : 0) +
    (pa.interviewPrep ? pCfg.interviewPrep : 0) +
    Math.max(0, Math.floor(pa.outreach)) * pCfg.outreach +
    (pa.contentPost ? pCfg.contentPost : 0);

  const pipeline = Math.min(cfg.pipeline.cap, rawPipeline);

  const pipelineParts: string[] = [];
  if (pa.applications > 0) pipelineParts.push(`${pa.applications} app${pa.applications > 1 ? 's' : ''}`);
  if (pa.cvUpdate) pipelineParts.push('CV/LinkedIn');
  if (pa.githubPublish) pipelineParts.push('GitHub/portfolio');
  if (pa.interviewPrep) pipelineParts.push('interview prep');
  if (pa.outreach > 0) pipelineParts.push(`${pa.outreach} outreach`);
  if (pa.contentPost) pipelineParts.push('public post');

  const pipelineReason =
    pipelineParts.length === 0
      ? 'No hiring pipeline actions recorded.'
      : `${pipelineParts.join(', ')} (${pipeline}/${cfg.pipeline.cap}${rawPipeline > cfg.pipeline.cap ? ', capped' : ''}).`;

  if (pipeline < cfg.pipeline.cap) {
    const addable = Math.min(pCfg.application, cfg.pipeline.cap - pipeline);
    missedPoints.push(
      `+${addable} pts: Log a pipeline action (application sent, GitHub publish, or outreach).`
    );
  }

  // --- Pillar 4: Specificity & Clarity (0-15) ---
  const sCfg = cfg.specificity;
  const proofPoints = hasValidUrl
    ? sCfg.proofUrlPoints
    : hasProofNote
      ? sCfg.proofNoteOnlyPoints
      : 0;

  const avgWords =
    validActivities.length > 0
      ? validActivities.reduce((sum, a) => sum + countWords(a.description), 0) /
        validActivities.length
      : 0;

  const descPoints =
    avgWords >= sCfg.descriptionHighAvgWords
      ? sCfg.descriptionHighPoints
      : avgWords >= sCfg.descriptionMidAvgWords
        ? sCfg.descriptionMidPoints
        : 0;

  const combinedText = [
    ...validActivities.map((a) => a.description),
    input.proofNote,
  ].join(' ');

  const techPoints = containsTechTerm(combinedText, input.goalSkillTags)
    ? sCfg.techKeywordPoints
    : 0;

  const outcomePoints = containsConcreteResult(combinedText)
    ? sCfg.concreteResultPoints
    : 0;

  const specificity = Math.min(
    cfg.pillarMax.specificity,
    proofPoints + descPoints + techPoints + outcomePoints
  );

  const specificityReason = `Proof ${proofPoints}/${sCfg.proofUrlPoints}, detail ${descPoints}/${sCfg.descriptionHighPoints}, tech ${techPoints}/${sCfg.techKeywordPoints}, result ${outcomePoints}/${sCfg.concreteResultPoints}.`;

  if (proofPoints < sCfg.proofUrlPoints) {
    missedPoints.push(
      `+${sCfg.proofUrlPoints - proofPoints} pts: Attach a valid http(s) proof link.`
    );
  }
  if (descPoints < sCfg.descriptionHighPoints) {
    missedPoints.push(
      `+${sCfg.descriptionHighPoints - descPoints} pts: Expand activity descriptions to ${sCfg.descriptionHighAvgWords}+ words on average.`
    );
  }
  if (techPoints === 0) {
    missedPoints.push(
      `+${sCfg.techKeywordPoints} pts: Name specific tools or technologies used (e.g. EC2, Terraform, Docker).`
    );
  }
  if (outcomePoints === 0) {
    missedPoints.push(
      `+${sCfg.concreteResultPoints} pts: State a concrete result (a number or outcome verb like deployed, fixed, configured).`
    );
  }

  // Exact sum invariant: score === execution + skillDepth + pipeline + specificity
  const score = execution + skillDepth + pipeline + specificity;
  const result: 'green' | 'red' = score >= cfg.greenThreshold ? 'green' : 'red';

  return {
    score,
    result,
    breakdown: {
      execution,
      skillDepth,
      pipeline,
      specificity,
      reasons: {
        execution: executionReason,
        skillDepth: skillDepthReason,
        pipeline: pipelineReason,
        specificity: specificityReason,
      },
      missedPoints,
    },
  };
}
