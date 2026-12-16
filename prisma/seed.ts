import { PrismaClient, type EventType, type RepoTier } from "@prisma/client";
import { DEFAULT_SCORING_WEIGHTS } from "../src/lib/scoring/config";
import { scoreContributionEvent } from "../src/lib/scoring/engine";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding SLIIT SESC Leaderboard database...");

  await prisma.scoringConfig.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      weights: JSON.parse(JSON.stringify(DEFAULT_SCORING_WEIGHTS)),
      updatedBy: "seed",
    },
    update: {},
  });

  const reposData: Array<{
    githubId: number;
    name: string;
    description: string;
    language: string;
    isPrivate: boolean;
    tier: RepoTier;
    tierWeight: number;
    starsCount: number;
    forksCount: number;
    openIssuesCount: number;
    openPrsCount: number;
  }> = [
    {
      githubId: 1001,
      name: "events-portal",
      description: "Official SLIIT SESC events registration and management portal",
      language: "TypeScript",
      isPrivate: false,
      tier: "PRODUCTION",
      tierWeight: 1.5,
      starsCount: 12,
      forksCount: 10,
      openIssuesCount: 9,
      openPrsCount: 2,
    },
    {
      githubId: 1002,
      name: "rheumaconnect-fe",
      description: "Frontend web application for RheumaConnect healthcare platform",
      language: "TypeScript",
      isPrivate: false,
      tier: "PRODUCTION",
      tierWeight: 1.5,
      starsCount: 6,
      forksCount: 5,
      openIssuesCount: 14,
      openPrsCount: 4,
    },
    {
      githubId: 1003,
      name: "rheumaconnect-be",
      description: "Backend API services for RheumaConnect",
      language: "TypeScript",
      isPrivate: false,
      tier: "PRODUCTION",
      tierWeight: 1.5,
      starsCount: 4,
      forksCount: 1,
      openIssuesCount: 2,
      openPrsCount: 1,
    },
    {
      githubId: 1004,
      name: "links",
      description: "SLIIT SESC unified links & community directory",
      language: "TypeScript",
      isPrivate: false,
      tier: "COMMUNITY",
      tierWeight: 1.0,
      starsCount: 2,
      forksCount: 1,
      openIssuesCount: 3,
      openPrsCount: 0,
    },
    {
      githubId: 1005,
      name: "Year3-Sem2",
      description: "SLIIT Software Engineering Year 3 Semester 2 academic resources",
      language: "Java",
      isPrivate: false,
      tier: "ACADEMIC",
      tierWeight: 0.5,
      starsCount: 13,
      forksCount: 17,
      openIssuesCount: 0,
      openPrsCount: 0,
    },
    {
      githubId: 1006,
      name: "sesc-internal-ops",
      description: "Private internal committee tooling and automation workflows",
      language: "TypeScript",
      isPrivate: true,
      tier: "PRODUCTION",
      tierWeight: 1.5,
      starsCount: 0,
      forksCount: 0,
      openIssuesCount: 1,
      openPrsCount: 1,
    },
  ];

  const repoMap = new Map<string, { id: string; isPrivate: boolean; tierWeight: number }>();
  for (const r of reposData) {
    const record = await prisma.repository.upsert({
      where: { githubId: r.githubId },
      create: {
        ...r,
        fullName: `sliitsesc/${r.name}`,
        htmlUrl: `https://github.com/sliitsesc/${r.name}`,
        lastPushedAt: new Date(Date.now() - 1000 * 60 * 60 * 12),
        lastSyncedAt: new Date(),
      },
      update: {
        tier: r.tier,
        tierWeight: r.tierWeight,
        lastSyncedAt: new Date(),
      },
    });
    repoMap.set(r.name, {
      id: record.id,
      isPrivate: record.isPrivate,
      tierWeight: record.tierWeight,
    });
  }

  const contributorsData = [
    { githubId: 2001, login: "kavindu-dev", name: "Kavindu Perera", orgRole: "owner" },
    { githubId: 2002, login: "nethmi-se", name: "Nethmi Fernando", orgRole: "member" },
    { githubId: 2003, login: "ravindu-codes", name: "Ravindu Silva", orgRole: "member" },
    { githubId: 2004, login: "thisuri-qa", name: "Thisuri Jayawardena", orgRole: "member" },
  ];

  const contributorMap = new Map<string, string>();
  for (const c of contributorsData) {
    const record = await prisma.contributor.upsert({
      where: { githubId: c.githubId },
      create: {
        ...c,
        avatarUrl: `https://avatars.githubusercontent.com/u/${c.githubId}?v=4`,
        htmlUrl: `https://github.com/${c.login}`,
      },
      update: { name: c.name, orgRole: c.orgRole },
    });
    contributorMap.set(c.login, record.id);
  }

  const sampleEvents: Array<{
    externalId: string;
    login: string;
    repoName: string;
    type: EventType;
    daysAgo: number;
    title: string;
    meaningfulLines?: number;
    hasTests?: boolean;
    ciPassed?: boolean | null;
    hasLinkedIssue?: boolean;
    prBodyLength?: number;
    reviewCommentsCount?: number;
    reviewState?: string;
    reviewBodyLength?: number;
    ledToChanges?: boolean;
    isConventionalCommit?: boolean;
    issueBodyLength?: number;
    isStructuredIssue?: boolean;
  }> = [
    {
      externalId: "seed-ev-1",
      login: "kavindu-dev",
      repoName: "events-portal",
      type: "PR_MERGED",
      daysAgo: 2,
      title: "PR #42: Add QR ticket check-in verification endpoint",
      meaningfulLines: 320,
      hasTests: true,
      ciPassed: true,
      hasLinkedIssue: true,
      prBodyLength: 180,
    },
    {
      externalId: "seed-ev-2",
      login: "nethmi-se",
      repoName: "events-portal",
      type: "CODE_REVIEW",
      daysAgo: 2,
      title: "Reviewed PR #42: Add QR ticket check-in verification endpoint",
      reviewCommentsCount: 4,
      reviewState: "CHANGES_REQUESTED",
      reviewBodyLength: 140,
      ledToChanges: true,
    },
    {
      externalId: "seed-ev-3",
      login: "nethmi-se",
      repoName: "rheumaconnect-fe",
      type: "PR_MERGED",
      daysAgo: 4,
      title: "PR #88: Implement accessible patient appointment calendar",
      meaningfulLines: 410,
      hasTests: true,
      ciPassed: true,
      hasLinkedIssue: true,
      prBodyLength: 210,
    },
    {
      externalId: "seed-ev-4",
      login: "ravindu-codes",
      repoName: "rheumaconnect-be",
      type: "PR_MERGED",
      daysAgo: 5,
      title: "PR #31: Rate-limit authentication routes and add audit logging",
      meaningfulLines: 220,
      hasTests: false,
      ciPassed: true,
      hasLinkedIssue: true,
      prBodyLength: 95,
    },
    {
      externalId: "seed-ev-5",
      login: "kavindu-dev",
      repoName: "sesc-internal-ops",
      type: "PR_MERGED",
      daysAgo: 1,
      title: "PR #12: Automate committee onboarding invite workflow",
      meaningfulLines: 190,
      hasTests: true,
      ciPassed: true,
      hasLinkedIssue: false,
      prBodyLength: 110,
    },
    {
      externalId: "seed-ev-6",
      login: "thisuri-qa",
      repoName: "rheumaconnect-fe",
      type: "ISSUE_OPENED",
      daysAgo: 3,
      title: "Issue #104: Mobile table horizontal scroll clips on 360px viewport",
      issueBodyLength: 240,
      isStructuredIssue: true,
    },
    {
      externalId: "seed-ev-7",
      login: "thisuri-qa",
      repoName: "links",
      type: "CODE_REVIEW",
      daysAgo: 1,
      title: "Reviewed PR #19: Update committee social links for 2026 term",
      reviewCommentsCount: 2,
      reviewState: "APPROVED",
      reviewBodyLength: 90,
    },
    {
      externalId: "seed-ev-8",
      login: "ravindu-codes",
      repoName: "Year3-Sem2",
      type: "COMMIT",
      daysAgo: 6,
      title: "docs: add Distributed Systems lab 04 reference notes",
      meaningfulLines: 85,
      isConventionalCommit: true,
    },
  ];

  for (const item of sampleEvents) {
    const contributorId = contributorMap.get(item.login);
    const repo = repoMap.get(item.repoName);
    if (!contributorId || !repo) continue;

    const occurredAt = new Date(Date.now() - item.daysAgo * 86400000);
    const scored = scoreContributionEvent(
      {
        type: item.type,
        repoTierWeight: repo.tierWeight,
        meaningfulLines: item.meaningfulLines ?? 0,
        hasTests: item.hasTests ?? false,
        ciPassed: item.ciPassed ?? null,
        hasLinkedIssue: item.hasLinkedIssue ?? false,
        prBodyLength: item.prBodyLength ?? 0,
        reviewCommentsCount: item.reviewCommentsCount ?? 0,
        reviewState: item.reviewState ?? null,
        reviewBodyLength: item.reviewBodyLength ?? 0,
        ledToChanges: item.ledToChanges ?? false,
        isConventionalCommit: item.isConventionalCommit ?? false,
        issueBodyLength: item.issueBodyLength ?? 0,
        isStructuredIssue: item.isStructuredIssue ?? false,
      },
      DEFAULT_SCORING_WEIGHTS
    );

    await prisma.contributionEvent.upsert({
      where: { externalId: item.externalId },
      create: {
        externalId: item.externalId,
        type: item.type,
        contributorId,
        repositoryId: repo.id,
        occurredAt,
        title: item.title,
        url: `https://github.com/sliitsesc/${item.repoName}`,
        isPrivateRepo: repo.isPrivate,
        meaningfulLines: item.meaningfulLines ?? 0,
        hasTests: item.hasTests ?? false,
        ciPassed: item.ciPassed ?? null,
        hasLinkedIssue: item.hasLinkedIssue ?? false,
        reviewCommentsCount: item.reviewCommentsCount ?? 0,
        reviewState: item.reviewState ?? null,
        reviewBodyLength: item.reviewBodyLength ?? 0,
        ledToChanges: item.ledToChanges ?? false,
        isConventionalCommit: item.isConventionalCommit ?? false,
        ...scored,
        qualityBreakdown: JSON.parse(JSON.stringify(scored.qualityBreakdown)),
      },
      update: {},
    });
  }

  await prisma.syncLog.create({
    data: {
      source: "seed",
      status: "SUCCESS",
      reposProcessed: reposData.length,
      eventsProcessed: sampleEvents.length,
      message: "Seeded sample sliitsesc repositories and contributions",
      finishedAt: new Date(),
    },
  });

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
