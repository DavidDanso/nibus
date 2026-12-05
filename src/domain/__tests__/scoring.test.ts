import { describe, expect, it } from 'vitest';
import {
  JOB_SEARCH_TAG,
  OFF_TARGET_TAG,
  SCORING_CONFIG,
  evaluateCareerDay,
  type ScoreInput,
} from '../scoring';

const CLOUD_SKILLS = [
  'AWS',
  'Linux',
  'Networking',
  'Terraform/IaC',
  'Docker/Containers',
  'CI/CD',
  'Scripting (Python/Bash)',
  'Cloud Security',
];

const EMPTY_PIPELINE = {
  applications: 0,
  cvUpdate: false,
  githubPublish: false,
  outreach: 0,
  interviewPrep: false,
  contentPost: false,
};

function makeInput(overrides: Partial<ScoreInput> = {}): ScoreInput {
  return {
    activities: [],
    pipelineActions: { ...EMPTY_PIPELINE },
    committedTaskDone: null,
    proofLinks: [],
    proofNote: '',
    artifactTypes: [],
    dailyTargetHours: 4,
    goalSkillTags: CLOUD_SKILLS,
    ...overrides,
  };
}

describe('domain/scoring — calibration fixtures (default SCORING_CONFIG)', () => {
  it('Fixture A: 4h Build on core skills, committed task done, link proof, specific description, one GitHub commit -> 80-95 (green)', () => {
    const evalResult = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'a1',
            skillTag: 'Terraform/IaC',
            mode: 'build',
            minutes: 150,
            description:
              'Built reusable Terraform VPC and ECS modules with private subnets and deployed staging environment with 0 drift.',
          },
          {
            id: 'a2',
            skillTag: 'AWS',
            mode: 'build',
            minutes: 90,
            description:
              'Configured IAM least-privilege roles and CloudWatch log alarms for 3 production-like API containers.',
          },
        ],
        committedTaskDone: 'yes',
        pipelineActions: { ...EMPTY_PIPELINE, githubPublish: true },
        proofLinks: ['https://github.com/example/nimbus-infra/commit/abc123'],
        artifactTypes: ['repo_commit'],
      })
    );

    expect(evalResult.score).toBeGreaterThanOrEqual(80);
    expect(evalResult.score).toBeLessThanOrEqual(95);
    expect(evalResult.result).toBe('green');
    expect(evalResult.breakdown.execution).toBe(40);
    expect(evalResult.breakdown.skillDepth).toBe(25);
    expect(evalResult.breakdown.pipeline).toBe(5);
    expect(evalResult.breakdown.specificity).toBe(15);
    expect(evalResult.score).toBe(85);
  });

  it('Fixture B: 2h Build + 1h Study + 1 application sent, link proof, specific description -> 72-85', () => {
    const evalResult = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'b1',
            skillTag: 'Docker/Containers',
            mode: 'build',
            minutes: 120,
            description:
              'Containerized Node microservice with multi-stage Docker build and reduced image size from 420MB to 95MB.',
          },
          {
            id: 'b2',
            skillTag: 'AWS',
            mode: 'study',
            minutes: 60,
            description:
              'Studied AWS ECS Fargate task definitions, IAM execution roles, and ALB health check timeout behavior.',
          },
        ],
        committedTaskDone: null,
        pipelineActions: { ...EMPTY_PIPELINE, applications: 1 },
        proofLinks: ['https://github.com/example/docker-service'],
        artifactTypes: ['application_sent'],
      })
    );

    expect(evalResult.score).toBeGreaterThanOrEqual(72);
    expect(evalResult.score).toBeLessThanOrEqual(85);
    expect(evalResult.breakdown.execution).toBe(26);
    expect(evalResult.breakdown.skillDepth).toBe(25);
    expect(evalResult.breakdown.pipeline).toBe(8);
    expect(evalResult.breakdown.specificity).toBe(15);
    expect(evalResult.score).toBe(74);
  });

  it('Fixture C: 4h Study only, no output, short description, no proof link -> 35-55 (red)', () => {
    const evalResult = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'c1',
            skillTag: 'AWS',
            mode: 'study',
            minutes: 240,
            description: 'Watched AWS videos',
          },
        ],
        committedTaskDone: null,
        pipelineActions: { ...EMPTY_PIPELINE },
        proofLinks: [],
        proofNote: '',
        artifactTypes: [],
      })
    );

    expect(evalResult.score).toBeGreaterThanOrEqual(35);
    expect(evalResult.score).toBeLessThanOrEqual(55);
    expect(evalResult.result).toBe('red');
    expect(evalResult.breakdown.execution).toBe(14);
    expect(evalResult.breakdown.skillDepth).toBe(25);
    expect(evalResult.breakdown.pipeline).toBe(0);
    expect(evalResult.breakdown.specificity).toBe(3);
    expect(evalResult.score).toBe(42);
  });

  it('Fixture D: 4h Practice (labs / practice exams), committed task done, link proof, specific description -> 74-85', () => {
    const evalResult = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'd1',
            skillTag: 'AWS',
            mode: 'practice',
            minutes: 150,
            description:
              'Completed AWS Solutions Architect practice exam #3 on VPC peering, IAM policies, and S3 replication and passed with 84%.',
          },
          {
            id: 'd2',
            skillTag: 'Linux',
            mode: 'practice',
            minutes: 90,
            description:
              'Completed 4 Linux systemd and firewall troubleshooting labs and fixed broken Nginx reverse proxy configs.',
          },
        ],
        committedTaskDone: 'yes',
        pipelineActions: { ...EMPTY_PIPELINE },
        proofLinks: ['https://labs.example.com/results/aws-saa-3'],
        artifactTypes: ['lab_completed'],
      })
    );

    expect(evalResult.score).toBeGreaterThanOrEqual(74);
    expect(evalResult.score).toBeLessThanOrEqual(85);
    expect(evalResult.result).toBe('green');
    expect(evalResult.breakdown.execution).toBe(37);
    expect(evalResult.breakdown.skillDepth).toBe(25);
    expect(evalResult.breakdown.pipeline).toBe(0);
    expect(evalResult.breakdown.specificity).toBe(15);
    expect(evalResult.score).toBe(77);
  });

  it('Fixture E: Off-target or empty day -> 0-25 (red)', () => {
    const emptyEval = evaluateCareerDay(makeInput());
    expect(emptyEval.score).toBe(0);
    expect(emptyEval.result).toBe('red');

    const offTargetEval = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'e1',
            skillTag: OFF_TARGET_TAG,
            mode: 'build',
            minutes: 120,
            description: 'Cleaned desktop folders',
          },
        ],
      })
    );
    expect(offTargetEval.score).toBeGreaterThanOrEqual(0);
    expect(offTargetEval.score).toBeLessThanOrEqual(25);
    expect(offTargetEval.result).toBe('red');
    expect(offTargetEval.breakdown.execution).toBe(0);
    expect(offTargetEval.breakdown.skillDepth).toBe(0);
  });
});

describe('domain/scoring — boundaries, invariants, caps & special tags', () => {
  it('enforces exact boundary: 74 is red and 75 is green', () => {
    // Construct exact 74: execution 26 + skillDepth 25 + pipeline 8 + specificity 15 = 74
    const score74 = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'b74a',
            skillTag: 'Docker/Containers',
            mode: 'build',
            minutes: 120,
            description:
              'Containerized API service with Docker Compose and verified 200 OK health endpoint across 3 replicas.',
          },
          {
            id: 'b74b',
            skillTag: 'AWS',
            mode: 'study',
            minutes: 60,
            description:
              'Reviewed AWS IAM role assumptions, ECS task networking modes, and CloudWatch retention policies thoroughly.',
          },
        ],
        pipelineActions: { ...EMPTY_PIPELINE, applications: 1 },
        proofLinks: ['https://github.com/example/service'],
        artifactTypes: ['repo_commit'],
      })
    );
    expect(score74.score).toBe(74);
    expect(score74.result).toBe('red');

    // Construct exact 75: execution 34 (28 effort + 6 partly) + skillDepth 25 + pipeline 4 (1 outreach) + specificity 12 (URL 6 + mid desc 2 + tech 3 -> wait: let's use URL 6 + high desc 4 + outcome 2 = 12, or execution 36 + 25 + 0 + 14)
    // Even cleaner: 240m Build (28) + committedTaskDone 'partly' (6) = 34; skillDepth = 25; pipeline = 4 (1 outreach); specificity = 6 (URL) + 4 (>=12 words) + 2 (concrete result, no tech term) -> wait better: 240m Build (28) + committedTaskDone 'yes' (12) = 40; skillDepth = 20 (15 focus + 5 mid block of 60m x 4 skills); pipeline = 0; specificity = 15 -> 40 + 20 + 0 + 15 = 75!
    const score75 = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'b75a',
            skillTag: 'AWS',
            mode: 'build',
            minutes: 60,
            description:
              'Configured S3 lifecycle archiving rules and verified 30-day transition into Glacier storage cleanly.',
          },
          {
            id: 'b75b',
            skillTag: 'Linux',
            mode: 'build',
            minutes: 60,
            description:
              'Automated Ubuntu firewall provisioning with Bash scripts and validated 5 inbound SSH rules.',
          },
          {
            id: 'b75c',
            skillTag: 'Terraform/IaC',
            mode: 'build',
            minutes: 60,
            description:
              'Refactored Terraform remote state backend with DynamoDB lock table and deployed zero errors.',
          },
          {
            id: 'b75d',
            skillTag: 'CI/CD',
            mode: 'build',
            minutes: 60,
            description:
              'Created GitHub Actions pipeline running lint, unit tests, and Docker builds on every PR.',
          },
        ],
        committedTaskDone: 'yes',
        pipelineActions: { ...EMPTY_PIPELINE },
        proofLinks: ['https://github.com/example/cloud-lab'],
      })
    );
    expect(score75.score).toBe(75);
    expect(score75.result).toBe('green');
  });

  it('guarantees the four pillars always sum to the total score', () => {
    const scenarios: ScoreInput[] = [
      makeInput(),
      makeInput({
        activities: [
          { id: '1', skillTag: 'AWS', mode: 'practice', minutes: 77, description: 'Practiced EC2 lab' },
          { id: '2', skillTag: OFF_TARGET_TAG, mode: 'study', minutes: 33, description: 'Read blog' },
        ],
        committedTaskDone: 'partly',
        pipelineActions: { ...EMPTY_PIPELINE, outreach: 2, cvUpdate: true },
        proofNote: 'Completed EC2 lab 1',
      }),
      makeInput({
        activities: [
          {
            id: '3',
            skillTag: JOB_SEARCH_TAG,
            mode: 'build',
            minutes: 100,
            description:
              'Tailored resume for 2 Cloud Engineer openings and sent 2 targeted LinkedIn messages to hiring engineers.',
          },
        ],
        pipelineActions: { ...EMPTY_PIPELINE, applications: 2, cvUpdate: true, outreach: 2 },
        proofLinks: ['https://linkedin.com/in/example'],
        artifactTypes: ['application_sent'],
      }),
    ];

    for (const scenario of scenarios) {
      const ev = evaluateCareerDay(scenario);
      const sum =
        ev.breakdown.execution +
        ev.breakdown.skillDepth +
        ev.breakdown.pipeline +
        ev.breakdown.specificity;
      expect(sum).toBe(ev.score);
    }
  });

  it('caps the hiring pipeline pillar strictly at 20', () => {
    const evalResult = evaluateCareerDay(
      makeInput({
        pipelineActions: {
          applications: 5, // 40 raw
          cvUpdate: true, // +5
          githubPublish: true, // +5
          interviewPrep: true, // +5
          outreach: 3, // +12
          contentPost: true, // +3 -> 70 raw
        },
      })
    );
    expect(evalResult.breakdown.pipeline).toBe(SCORING_CONFIG.pipeline.cap);
    expect(evalResult.breakdown.pipeline).toBe(20);
  });

  it('always treats "Job search & networking" as an on-target skill tag', () => {
    const evalResult = evaluateCareerDay(
      makeInput({
        activities: [
          {
            id: 'js1',
            skillTag: JOB_SEARCH_TAG,
            mode: 'build',
            minutes: 90,
            description:
              'Tailored portfolio README and submitted 2 Cloud Engineer job applications with custom AWS architecture notes.',
          },
        ],
        goalSkillTags: ['AWS', 'Linux', 'Docker/Containers', 'Terraform/IaC'],
      })
    );
    expect(evalResult.breakdown.skillDepth).toBe(25);
  });
});
