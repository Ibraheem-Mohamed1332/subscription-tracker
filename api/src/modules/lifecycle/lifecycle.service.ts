import type { PoolClient } from "pg";
import { withTransaction } from "../../db/pool.js";
import { localDateAtInstant, localDateTimeToUtc } from "../../lib/date-time.js";
import {
  addCycles,
  nextChargeDateOnOrAfter,
} from "../../lib/billing-dates.js";
import {
  lifecycleRepository,
  type PaidRecord,
  type ReminderInsert,
  type TrialRecord,
} from "./lifecycle.repository.js";

export interface LifecycleResult {
  trialsConverted: number;
  renewalsAdvanced: number;
  remindersCreated: number;
  errors: number;
}

const REMINDER_HOUR_UTC = 9; // 09:00 user local time for renewal reminders

export class LifecycleService {
  async runLifecycleTick(now: Date): Promise<LifecycleResult> {
    const users = await lifecycleRepository.findUsers();
    let trialsConverted = 0;
    let renewalsAdvanced = 0;
    let remindersCreated = 0;
    let errors = 0;

    for (const user of users) {
      const todayLocal = localDateAtInstant(now, user.timezone);

      try {
        const result = await withTransaction(async (client) => {
          // 1. Convert expired trials (trial_ends_at <= now)
          const trials = await lifecycleRepository.findTrialsForConversion(
            client,
            now,
          );
          let converted = 0;
          const convertedSubscriptionIds: string[] = [];
          for (const trial of trials) {
            const anchorDate = localDateAtInstant(
              trial.trial_ends_at,
              user.timezone,
            );
            await lifecycleRepository.convertTrial(client, trial, anchorDate);
            convertedSubscriptionIds.push(trial.id);
            converted += 1;
          }

          // 2. Advance renewals for active paid subscriptions
          const paid = await lifecycleRepository.findPaidSubscriptionsForRenewal(
            client,
            user.id,
            todayLocal,
          );
          let advanced = 0;
          const advancedSubscriptionIds: string[] = [];
          for (const sub of paid) {
            const anchorDate = sub.billing_anchor_date;
            const nextPeriodEnd = nextChargeDateOnOrAfter(
              anchorDate,
              todayLocal,
              sub.billing_cycle,
            );
            await lifecycleRepository.advanceRenewal(
              client,
              sub,
              nextPeriodEnd,
            );
            advancedSubscriptionIds.push(sub.id);
            advanced += 1;
          }

          // 3. Generate reminders for all active subscriptions of this user
          const created = await generateRemindersForUser(
            client,
            user.id,
            user.timezone,
            todayLocal,
            now,
          );

          return { converted, advanced, created, ids: [...convertedSubscriptionIds, ...advancedSubscriptionIds] };
        });

        trialsConverted += result.converted;
        renewalsAdvanced += result.advanced;
        remindersCreated += result.created;
      } catch (error) {
        console.error(
          `Lifecycle tick failed for user ${user.id}:`,
          error instanceof Error ? error.message : String(error),
        );
        errors += 1;
      }
    }

    return { trialsConverted, renewalsAdvanced, remindersCreated, errors };
  }
}

interface PaidSubscriptionRow {
  id: string;
  is_trial: boolean;
  billing_cycle: "monthly" | "yearly" | null;
  trial_ends_at: Date | null;
  current_period_end: string;
  billing_anchor_date: string;
  post_trial_price_minor: string | null;
  post_trial_cycle: "monthly" | "yearly" | null;
}

async function generateRemindersForUser(
  client: PoolClient,
  userId: string,
  timezone: string,
  todayLocal: string,
  now: Date,
): Promise<number> {
  // Fetch all active subscriptions (paid + trial) for this user
  const subscriptions = await client.query<PaidSubscriptionRow>(
    `SELECT id, is_trial, billing_cycle, trial_ends_at,
            current_period_end::text AS current_period_end,
            billing_anchor_date::text AS billing_anchor_date,
            post_trial_price_minor, post_trial_cycle
     FROM subscriptions
     WHERE user_id = $2
       AND status = 'active'
       AND (is_trial = TRUE OR current_period_end >= $1::date)
     FOR UPDATE SKIP LOCKED`,
    [todayLocal, userId],
  );

  let created = 0;

  for (const sub of subscriptions.rows) {
    if (sub.is_trial && sub.trial_ends_at) {
      // Trial reminders: trial_48h and trial_24h
      const chargeInstant = sub.trial_ends_at;
      if (chargeInstant <= now) {
        // Charge is not ahead; skip trial reminders
        continue;
      }
      const trialReminders = buildTrialReminders(sub.id, chargeInstant);
      const inserted = await insertBestReminder(
        client,
        trialReminders,
        now,
        chargeInstant,
      );
      created += inserted;
    } else if (!sub.is_trial && sub.billing_cycle) {
      // Paid renewal reminders
      const chargeDate = sub.current_period_end;
      if (chargeDate <= todayLocal) {
        // Charge is not ahead; skip renewal reminders
        continue;
      }
      const renewalReminders = buildRenewalReminders(
        sub.id,
        chargeDate,
        sub.billing_cycle,
        timezone,
      );
      const inserted = await insertBestReminder(
        client,
        renewalReminders,
        now,
        new Date(`${chargeDate}T00:00:00.000Z`),
      );
      created += inserted;
    }
  }

  return created;
}

function buildTrialReminders(
  subscriptionId: string,
  trialEndsAt: Date,
): ReminderInsert[] {
  const reminders: ReminderInsert[] = [];
  for (const [offsetHours, type] of [
    [48, "trial_48h"],
    [24, "trial_24h"],
  ] as const) {
    const scheduledAt = new Date(trialEndsAt.getTime() - offsetHours * 60 * 60 * 1000);
    reminders.push({
      subscription_id: subscriptionId,
      reminder_type: type,
      target_cycle_date: localDateAtInstant(trialEndsAt, "UTC"),
      scheduled_at: scheduledAt,
    });
  }
  // Sort by scheduled_at descending so closest to charge (largest scheduled_at) is first
  reminders.sort((a, b) => b.scheduled_at.getTime() - a.scheduled_at.getTime());
  return reminders;
}

function buildRenewalReminders(
  subscriptionId: string,
  chargeDate: string,
  cycle: "monthly" | "yearly",
  timezone: string,
): ReminderInsert[] {
  const reminders: ReminderInsert[] = [];
  const [year, month, day] = chargeDate.split("-").map(Number);

  const offsets = cycle === "monthly" ? [2, 1] : [7, 1];
  for (const daysBefore of offsets) {
    const targetDate = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    targetDate.setUTCDate(targetDate.getUTCDate() - daysBefore);
    const targetLocalDate = localDateAtInstant(targetDate, timezone);
    const [ty, tm, td] = targetLocalDate.split("-").map(Number);
    const scheduledAt = localDateTimeToUtc(ty, tm, td, REMINDER_HOUR_UTC, timezone);

    reminders.push({
      subscription_id: subscriptionId,
      reminder_type: `renewal_${daysBefore}d` as
        | "renewal_7d"
        | "renewal_2d"
        | "renewal_1d",
      target_cycle_date: chargeDate,
      scheduled_at: scheduledAt,
    });
  }
  // Sort by scheduled_at descending so closest to charge is first
  reminders.sort((a, b) => b.scheduled_at.getTime() - a.scheduled_at.getTime());
  return reminders;
}

async function insertBestReminder(
  client: PoolClient,
  reminders: ReminderInsert[],
  now: Date,
  chargeInstant: Date,
): Promise<number> {
  let inserted = 0;
  for (const reminder of reminders) {
    // Insert only when scheduled_at <= now and the charge is still ahead
    if (reminder.scheduled_at > now) {
      continue;
    }
    if (chargeInstant <= now) {
      continue;
    }
    await lifecycleRepository.insertReminder(client, reminder);
    inserted += 1;
    // If two windows have already passed, insert only the closest
    break;
  }
  return inserted;
}

export const lifecycleService = new LifecycleService();
