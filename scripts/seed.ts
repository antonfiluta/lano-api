import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../src/config/env.js';
import {
  boardMembers,
  boards,
  comments,
  tasks,
  users,
} from '../src/db/schema/index.js';
import type {
  TaskPriority,
  TaskStatus,
} from '../src/modules/tasks/tasks.types.js';

const EMAIL = 'william.defoe@example.com';
const PASSWORD = 'Password123!';
const RESET = process.argv.includes('--reset');

if (env.NODE_ENV === 'production') {
  throw new Error('The seed script must never run in production.');
}

// ---------- date helpers ----------
const now = new Date();
const TODAY_DOW = now.getUTCDay(); // 0 = Sunday, 6 = Saturday (UTC, matches daysAgo)

const daysAgo = (days: number, hourUtc = 12): Date =>
  new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - days,
      hourUtc,
    ),
  );

// 'YYYY-MM-DD' of the LOCAL calendar day (offset 0 = today, -2 = two days ago)
const localIsoDate = (offsetDays: number): string => {
  const date = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offsetDays,
  );
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

// Is "d days ago" a Saturday or Sunday?
const isWeekendOffset = (d: number): boolean => {
  const dow = (((TODAY_DOW - d) % 7) + 7) % 7;
  return dow === 0 || dow === 6;
};

// Snap "done" to the nearest weekend (±2 days), if one exists.
// Preference order: unchanged → -1 → +1 → -2 → +2 (min shift wins).
const snapToWeekend = (d: number): number => {
  for (const offset of [0, -1, 1, -2, 2]) {
    const candidate = d + offset;
    if (candidate >= 0 && isWeekendOffset(candidate)) return candidate;
  }
  return d;
};

// ---------- seed data ----------
interface TaskSeed {
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  description?: string;
  due?: number | null;
  done?: number;
  weekend?: boolean;
  assigned?: boolean;
  hidden?: boolean;
  comments?: string[];
  removedComment?: string;
}

interface BoardSeed {
  title: string;
  icon: string;
  description: string;
  ageDays: number;
  favorite?: boolean;
  tasks: TaskSeed[];
}

const t = (
  title: string,
  status: TaskStatus,
  priority: TaskPriority,
  extra: Omit<TaskSeed, 'title' | 'status' | 'priority'> = {},
): TaskSeed => ({ title, status, priority, ...extra });

const BOARDS: BoardSeed[] = [
  // ═══════════════════════════════════════════════════════════
  // 1. Osborn Industries — Green Goblin
  // ═══════════════════════════════════════════════════════════
  {
    title: 'Osborn Industries (Confidential)',
    icon: 'flask',
    description:
      'Green Goblin comeback project. Everything here is "for a friend."',
    ageDays: 72,
    favorite: true,
    tasks: [
      t(
        "Rehearse 'I'm something of a scientist myself' line",
        'in-progress',
        'high',
        {
          due: 1,
          description:
            'Delivery is key. Light menace, slight smile, hint of a cackle at the end.',
        },
      ),
      t(
        'Order bulk green face paint (industrial quantity)',
        'to-do',
        'medium',
        {
          due: 7,
          description:
            'Regular stores will not have enough. Try theatrical supply in Queens.',
        },
      ),
      t(
        'Design new glider prototype (safety harness included)',
        'in-progress',
        'high',
        {
          due: 14,
          description: 'Last one failed QA. Twice. Insurance premiums rising.',
        },
      ),
      t('Buy pumpkin-shaped grenades (non-lethal only!)', 'to-do', 'low', {
        due: 5,
        description: 'Fireworks shop. Ask for "the theatrical ones."',
      }),
      t('Practice maniacal laugh in recording booth', 'in-progress', 'medium', {
        comments: [
          'Attempt 47: too theatrical. Need more madness, less Broadway.',
          'Attempt 62: closer. Kept it under 3 seconds.',
          'Attempt 80: finally got it. Sent clip to director.',
        ],
      }),
      t(
        'Watch all three Spider-Man films for continuity',
        'completed',
        'medium',
        {
          done: 15,
          weekend: true,
          comments: ['Two films on Saturday, one on Sunday. Sobbed twice.'],
        },
      ),
      t('Reconcile with Peter Parker (again)', 'to-do', 'low', {
        due: 20,
        description: 'Maybe this time it sticks? Probably not.',
      }),
      t('Renew Oscorp insurance policy', 'to-do', 'medium', { due: 3 }),
      t('Send birthday card to Harry Osborn', 'completed', 'low', {
        done: 2,
        weekend: true,
      }),
      t('Record cameo for Spider-Man 4 (if asked)', 'to-do', 'medium', {
        due: 30,
        description: "I'm something of a cameo myself.",
      }),
      t('Sign autographs at Comic-Con', 'completed', 'low', { done: 8 }),
      t('Get fitted for Goblin costume (round 2)', 'completed', 'medium', {
        done: 5,
        weekend: true,
      }),
      t('Shoot Green Goblin unmasking scene', 'completed', 'high', {
        done: 12,
        weekend: true,
        comments: ['Took 47 takes. Director wanted "more sorrowful eyes."'],
      }),
      t('Film Willem Dafoe cameo in No Way Home', 'completed', 'medium', {
        done: 3,
        weekend: true,
      }),
      t('Meditate on why villains always monologue', 'completed', 'low', {
        done: 20,
        description: 'Conclusion: because plot requires it.',
        weekend: true,
      }),
      t('Argue with producer about Goblin suit color', 'completed', 'medium', {
        done: 18,
        comments: [
          'They wanted emerald. I said forest. We compromised on chartreuse.',
        ],
      }),
      t('Sign Green Goblin action figures', 'completed', 'low', {
        done: 23,
        description: 'Two hundred boxes. Hand cramped. Worth it.',
      }),
      t('Take selfie with Spider-Man cardboard cutout', 'completed', 'low', {
        done: 10,
      }),
      t(
        'Deny rumors about Goblin return (lie convincingly)',
        'completed',
        'medium',
        {
          done: 6,
          comments: ['Interviewer did not believe me. Neither did I.'],
        },
      ),
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // 2. At Eternity's Gate — Van Gogh
  // ═══════════════════════════════════════════════════════════
  {
    title: "At Eternity's Gate (Van Gogh prep)",
    icon: 'palette',
    description: 'Method acting, or madness? Yes.',
    ageDays: 58,
    tasks: [
      t("Study Van Gogh's letters (all 900 of them)", 'in-progress', 'medium', {
        due: 7,
        description:
          'Currently on letter #213. "Starry night" mentioned already.',
      }),
      t('Practice Dutch accent with dialect coach', 'in-progress', 'high', {
        due: 2,
      }),
      t('Visit Van Gogh Museum in Amsterdam', 'to-do', 'low', { due: 25 }),
      t('Cut off ear (method acting simulation only)', 'completed', 'high', {
        done: 22,
        description:
          'Simulated. With prosthetics. Please do not call the police.',
        comments: [
          'Insurance refused. Understandable.',
          "Director said 'very committed.' I'll take it.",
        ],
      }),
      t('Paint sunflowers (badly, intentionally)', 'in-progress', 'low', {
        description:
          'The goal is passion, not technique. Very much not technique.',
      }),
      t('Read biography of Vincent van Gogh', 'completed', 'medium', {
        done: 18,
      }),
      t('Master yellow period color palette', 'to-do', 'medium', { due: 10 }),
      t('Film Auvers-sur-Oise scene (wheat field)', 'completed', 'high', {
        done: 15,
        weekend: true,
        comments: ['The crows were actually CGI. Do not tell anyone.'],
      }),
      t('Learn to paint with real brush in 1890 style', 'completed', 'medium', {
        done: 11,
        weekend: true,
      }),
      t('Cry in front of a real Van Gogh painting', 'completed', 'high', {
        done: 6,
        weekend: true,
        description: 'The museum guard offered tissues. Said it happens a lot.',
      }),
      t(
        "Rehearse 'I want to paint what I feel' monologue",
        'in-progress',
        'high',
      ),
      t('Debate whether Van Gogh was murdered or suicide', 'to-do', 'low', {
        due: 14,
        description: 'Dinner table topic. Risky.',
      }),
      t('Learn to walk the way Vincent did', 'completed', 'low', {
        done: 9,
      }),
      t(
        'Study Japanese woodblock prints (Van Gogh was obsessed)',
        'completed',
        'low',
        {
          done: 12,
          weekend: true,
        },
      ),
      t('Watch Lust for Life (1956 film) for research', 'completed', 'medium', {
        done: 29,
        weekend: true,
        description:
          'Kirk Douglas was too cheerful. But I respect the attempt.',
      }),
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // 3. The Lighthouse
  // ═══════════════════════════════════════════════════════════
  {
    title: "The Lighthouse: Keeper's Log",
    icon: 'eye',
    description: "Why'd ya spill yer beans?",
    ageDays: 45,
    tasks: [
      t('Learn 1890s New England accent', 'in-progress', 'high', { due: 3 }),
      t('Lose 15 pounds for role (Pattinson diet)', 'in-progress', 'medium', {
        due: 21,
      }),
      t('Practice staring at camera menacingly', 'completed', 'high', {
        done: 14,
      }),
      t("Memorize 'Why'd ya spill yer beans' line", 'completed', 'medium', {
        done: 10,
        weekend: true,
        comments: ['Kept forgetting "yer" vs "your".'],
      }),
      t('Rehearse mermaid hallucination stare', 'completed', 'high', {
        done: 7,
        weekend: true,
      }),
      t('Read Moby Dick for inspiration', 'to-do', 'medium', { due: 5 }),
      t('Film storm scene (5 days in freezing rain)', 'completed', 'high', {
        done: 20,
        description: 'Pneumonia was not in the contract.',
      }),
      t('Argue with Pattinson about the ending', 'completed', 'low', {
        done: 4,
        weekend: true,
        comments: [
          'I said ambiguous. He said ambiguous. We still argued for 3 hours.',
        ],
      }),
      t('Learn to row a boat (for opening scene)', 'to-do', 'low', { due: 8 }),
      t('Grow uneven beard for authentic look', 'completed', 'medium', {
        done: 2,
        weekend: true,
      }),
      t("Master the sailor's drinking song", 'in-progress', 'low'),
      t('Get seasick medication prescription', 'completed', 'medium', {
        done: 17,
        comments: ['Doctor asked why. I said "acting." He nodded.'],
      }),
      t('Practice the stare that won an Oscar nod', 'completed', 'high', {
        done: 1,
        weekend: true,
      }),
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // 4. John Wick
  // ═══════════════════════════════════════════════════════════
  {
    title: 'Assassin Consultancy & Continental',
    icon: 'suitcase',
    description: 'John Wick cameo. Serious business.',
    ageDays: 50,
    tasks: [
      t('Buy a very nice tailored suit', 'completed', 'medium', {
        done: 9,
        description: 'Kevlar lining. Discreet.',
      }),
      t('Learn to reload gun in under 2 seconds', 'in-progress', 'high', {
        due: 6,
      }),
      t('Book room at The Continental (fictional)', 'completed', 'low', {
        done: 16,
        weekend: true,
      }),
      t('Update will: give cat to John Wick', 'to-do', 'medium', { due: 10 }),
      t('Purchase gold coins (Continental currency)', 'to-do', 'low'),
      t("Practice that dramatic 'Oh.' response", 'completed', 'low', {
        done: 5,
        weekend: true,
        description:
          'Delivered in one take. Six times. Director kept saying "again."',
      }),
      t('Film rooftop sniper scene', 'completed', 'high', { done: 11 }),
      t('Meet Keanu Reeves for coffee', 'completed', 'high', {
        done: 25,
        description: 'Nicest man alive. Confusing for an assassin character.',
      }),
      t('Train with a real weapon master', 'in-progress', 'medium', {
        due: 14,
      }),
      t('Learn breathing exercises for stoic assassin role', 'to-do', 'low', {
        due: 18,
      }),
      t(
        'Discuss character motivation with Chad Stahelski',
        'completed',
        'medium',
        {
          done: 3,
          weekend: true,
        },
      ),
      t('Watch all John Wick films back-to-back', 'completed', 'low', {
        done: 13,
      }),
      t('Buy very nice watch (Continental dress code)', 'completed', 'low', {
        done: 19,
        description: 'Not that it tells time. It tells status.',
      }),
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // 5. Career, Awards & Press
  // ═══════════════════════════════════════════════════════════
  {
    title: 'Career, Awards & Press',
    icon: 'star',
    description: 'The glamorous side. Allegedly.',
    ageDays: 80,
    favorite: true,
    tasks: [
      t("Update IMDb bio (avoid 'Willem Defoe' spelling)", 'to-do', 'medium', {
        due: 3,
        description: 'It is D-A-F-O-E. Every. Single. Time.',
      }),
      t('Respond to fan mail (backlog: 400 letters)', 'in-progress', 'low', {
        due: 30,
      }),
      t('Prep for Oscars red carpet (2018 flashback)', 'completed', 'high', {
        done: 27,
        weekend: true,
      }),
      t('Rehearse acceptance speech (any year)', 'to-do', 'low', { due: 15 }),
      t('Interview with The Hollywood Reporter', 'completed', 'medium', {
        done: 6,
        weekend: true,
      }),
      t('Photo shoot for GQ cover', 'completed', 'medium', {
        done: 13,
        weekend: true,
        comments: [
          'They asked me to look "mysterious." I just looked confused.',
        ],
      }),
      t('Read scripts for 2027 projects', 'in-progress', 'medium', { due: 45 }),
      t('Call agent about Dune 3 cameo (manifesting)', 'to-do', 'medium', {
        due: 30,
      }),
      t('Attend Vanity Fair Oscar Party', 'completed', 'low', { done: 22 }),
      t('Charity gala for ocean conservation', 'completed', 'medium', {
        done: 9,
        weekend: true,
        description: 'In honour of Finding Nemo. Gill did his part.',
      }),
      t('Book flight to Prague for Nosferatu 2', 'to-do', 'high', { due: 4 }),
      t('Sign for Beetlejuice Beetlejuice sequel', 'completed', 'medium', {
        done: 1,
      }),
      t('Film Poor Things press tour', 'completed', 'medium', { done: 18 }),
      t('Screen test for Green Goblin in Spider-Man 4', 'to-do', 'low', {
        due: 45,
      }),
      t('Meet with dialect coach for next role', 'completed', 'medium', {
        done: 8,
        weekend: true,
      }),
      t('Discuss Nosferatu 2 script with Robert Eggers', 'to-do', 'high', {
        due: 2,
      }),
      t(
        'Announce new project on Instagram (algorithm demands it)',
        'completed',
        'low',
        {
          done: 2,
        },
      ),
      t('Shave mustache for period piece', 'completed', 'low', { done: 0 }),
      t('Record voiceover for Inside (again)', 'to-do', 'low', { due: 40 }),
      t('Decline Speed 2 sequel (again)', 'completed', 'high', {
        done: 17,
        description: 'Some things should stay in 1997.',
        comments: ['They offered. I said no. Everyone clapped (in my head).'],
      }),
      t('Watch old interviews with self (research)', 'completed', 'low', {
        done: 19,
        weekend: true,
        description: 'Always the same nervous laugh. Charming. Allegedly.',
      }),
      t('Sign poster for charity auction', 'completed', 'low', {
        done: 14,
        weekend: true,
      }),
      t('Record podcast with Marc Maron', 'completed', 'medium', {
        done: 11,
        comments: [
          'Told the ear story again. He laughed. I did too.',
          'Podcast airs next week.',
        ],
      }),
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // 6. Body & Mind
  // ═══════════════════════════════════════════════════════════
  {
    title: 'Body & Mind',
    icon: 'heart',
    description: 'Stamina for the next decade of villainy.',
    ageDays: 42,
    tasks: [
      t('Morning run along the Hudson (5km)', 'in-progress', 'medium', {
        due: 1,
      }),
      t('Yoga for actors (hip mobility)', 'to-do', 'low', { due: 3 }),
      t(
        'Read one book per month (currently: Blood Meridian)',
        'in-progress',
        'low',
        { due: 20 },
      ),
      t(
        'Weekly meditation session (clear mind, become the character)',
        'to-do',
        'medium',
        { due: 7 },
      ),
      t(
        'Swim 1km freestyle (method acting for The Lighthouse)',
        'completed',
        'medium',
        {
          done: 4,
          weekend: true,
          comments: ['Water was 14°C. Felt authentic.'],
        },
      ),
      t(
        'Journal about being one of the greatest living actors',
        'completed',
        'low',
        {
          done: 17,
          weekend: true,
          description: 'Page 47: "Still not sure. Will keep observing."',
        },
      ),
      t(
        'Meal prep for the week (no more craft services)',
        'completed',
        'medium',
        {
          done: 21,
          weekend: true,
        },
      ),
      t(
        'Annual physical (all good, ready for next villain)',
        'completed',
        'medium',
        {
          done: 12,
        },
      ),
      t(
        'Book massage for 40-year-old back pain (wait, 69 now)',
        'completed',
        'low',
        {
          done: 3,
          weekend: true,
        },
      ),
      t('Practice dialect exercises (daily)', 'in-progress', 'medium', {
        due: 30,
      }),
      t('Watch sunset over Manhattan (mindfulness)', 'completed', 'low', {
        done: 1,
        weekend: true,
        comments: ['Orange sky. Reminded me of Van Gogh. Cried a little.'],
      }),
      t('Sort through 30 years of scripts', 'to-do', 'low'),
      t('Call Mom (she is proud, says so every time)', 'completed', 'low', {
        done: 5,
        weekend: true,
      }),
      t('Buy new running shoes (again)', 'to-do', 'medium', { due: 6 }),
      t('Try cold plunge (Wim Hof method)', 'completed', 'medium', {
        done: 26,
        weekend: true,
        comments: ['Three minutes. Felt like three hours. Would recommend.'],
      }),
      t('Read one chapter of Marcus Aurelius', 'completed', 'low', {
        done: 24,
        weekend: true,
      }),
      t('Book annual eye exam', 'completed', 'low', { done: 10 }),
    ],
  },
];

// ---------- building the rows ----------
type TaskInsert = typeof tasks.$inferInsert;
type CommentInsert = typeof comments.$inferInsert;

function buildBoard(seed: BoardSeed, userId: string) {
  const boardId = randomUUID();
  const createdAt = daysAgo(seed.ageDays, 9);
  const kanbanCounters: Record<TaskStatus, number> = {
    'to-do': 0,
    'in-progress': 0,
    completed: 0,
  };

  const taskRows: TaskInsert[] = [];
  const commentRows: CommentInsert[] = [];

  seed.tasks.forEach((task, index) => {
    if (task.hidden && task.status === 'in-progress') {
      throw new Error(`"${task.title}": an in-progress task cannot be hidden`);
    }
    if (task.status === 'completed' && task.done === undefined) {
      throw new Error(`"${task.title}": a completed task needs "done"`);
    }
    if (task.weekend && task.status !== 'completed') {
      throw new Error(
        `"${task.title}": weekend flag is only for completed tasks`,
      );
    }

    const id = randomUUID();

    // Snap completion to the nearest weekend if requested (preserves the wave, biases weekends).
    const rawDone = task.done ?? 0;
    const effectiveDone =
      task.status === 'completed' && task.weekend
        ? snapToWeekend(rawDone)
        : rawDone;

    const createdDaysAgo =
      task.status === 'completed'
        ? effectiveDone + 3 + (index % 6)
        : 1 + ((index * 7) % 25);
    const taskCreatedAt = daysAgo(createdDaysAgo, 9);

    // "Completed today" = a few minutes ago, so it can never be in the future
    const completedAt =
      task.status === 'completed'
        ? effectiveDone === 0
          ? new Date(now.getTime() - 5 * 60_000)
          : daysAgo(effectiveDone, 12 + (index % 5))
        : null;

    taskRows.push({
      id,
      title: task.title,
      description: task.description ?? null,
      status: task.status,
      priority: task.priority,
      kanbanPosition: ++kanbanCounters[task.status],
      listPosition: 0, // set below
      assigneeId: task.assigned ? userId : null,
      createdById: userId,
      boardId,
      dueDate:
        task.due === undefined || task.due === null
          ? null
          : localIsoDate(task.due),
      completedAt,
      hiddenAt: task.hidden ? daysAgo(1, 10) : null,
      createdAt: taskCreatedAt,
      updatedAt: completedAt ?? taskCreatedAt,
    });

    // Comments: just after completion for completed tasks, spread over the last hours for active tasks.
    const texts = task.comments ?? [];
    texts.forEach((content, i) => {
      const baseTime = completedAt
        ? new Date(completedAt.getTime() + (i + 1) * 30 * 60_000) // +30 min each
        : new Date(now.getTime() - (texts.length - i) * 5 * 3_600_000);
      commentRows.push({
        taskId: id,
        authorId: userId,
        content,
        createdAt: baseTime,
        updatedAt: baseTime,
      });
    });

    if (task.removedComment) {
      commentRows.push({
        taskId: id,
        authorId: userId,
        content: task.removedComment,
        createdAt: new Date(now.getTime() - 3_600_000),
        updatedAt: new Date(now.getTime() - 3_600_000),
        deletedAt: new Date(now.getTime() - 1_800_000),
      });
    }
  });

  // List view: oldest task first (differs from kanban order — realistic)
  [...taskRows]
    .sort(
      (a, b) =>
        (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0) ||
        a.title!.localeCompare(b.title!),
    )
    .forEach((row, index) => {
      row.listPosition = index + 1;
    });

  return {
    board: {
      id: boardId,
      title: seed.title,
      icon: seed.icon,
      description: seed.description,
      createdAt,
      updatedAt: createdAt,
    },
    member: {
      userId,
      boardId,
      role: 'owner' as const,
      isFavorite: seed.favorite ?? false,
      joinedAt: createdAt,
    },
    taskRows,
    commentRows,
  };
}

// ---------- run ----------
const pool = new Pool({ connectionString: env.DATABASE_URL });
const db = drizzle({ client: pool, casing: 'snake_case' });

try {
  const passwordHash = await argon2.hash(PASSWORD);
  const userId = randomUUID();

  const built = BOARDS.map((seed) => buildBoard(seed, userId));

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${EMAIL}`)
      .limit(1);

    if (existing) {
      if (!RESET) {
        throw new Error(
          `${EMAIL} already exists. Run "npm run db:seed:reset" to create it again.`,
        );
      }

      // Deleting a board removes its members, tasks and comments (ON DELETE CASCADE)
      const owned = await tx
        .select({ id: boardMembers.boardId })
        .from(boardMembers)
        .where(
          and(
            eq(boardMembers.userId, existing.id),
            eq(boardMembers.role, 'owner'),
          ),
        );

      if (owned.length > 0) {
        await tx.delete(boards).where(
          inArray(
            boards.id,
            owned.map((row) => row.id),
          ),
        );
      }
      await tx.delete(users).where(eq(users.id, existing.id));
    }

    await tx.insert(users).values({
      id: userId,
      email: EMAIL,
      passwordHash,
      name: 'Willem Dafoe',
      occupation: 'Actor, occasional scientist, part-time villain',
      role: 'user',
    });

    for (const { board, member, taskRows, commentRows } of built) {
      await tx.insert(boards).values(board);
      await tx.insert(boardMembers).values(member);
      await tx.insert(tasks).values(taskRows);
      if (commentRows.length > 0) await tx.insert(comments).values(commentRows);
    }
  });

  const taskTotal = built.reduce((sum, item) => sum + item.taskRows.length, 0);
  const commentTotal = built.reduce(
    (sum, item) => sum + item.commentRows.length,
    0,
  );
  const completedTotal = built.reduce(
    (sum, item) => sum + item.taskRows.filter((t) => t.completedAt).length,
    0,
  );

  console.log('Seed finished.');
  console.log(`  boards:    ${built.length}`);
  console.log(`  tasks:     ${taskTotal} (${completedTotal} completed)`);
  console.log(`  comments:  ${commentTotal}`);
  console.log(`  login:     ${EMAIL}`);
  console.log(`  password:  ${PASSWORD}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
