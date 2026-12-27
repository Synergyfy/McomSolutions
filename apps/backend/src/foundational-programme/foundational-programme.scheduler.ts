import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FoundationalEnrolmentService } from './services/foundational-enrolment.service';

/**
 * Idempotent schedulers for the Foundational Access Programme. All sweeps use
 * conditional updates so multiple API instances can run them safely.
 */
@Injectable()
export class FoundationalProgrammeScheduler {
  private readonly logger = new Logger(FoundationalProgrammeScheduler.name);

  constructor(private readonly enrolments: FoundationalEnrolmentService) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleDailySweeps() {
    try {
      const expired = await this.enrolments.expireDueEnrolments();
      const cancelled = await this.enrolments.cancelAbandonedPendingEnrolments();
      this.logger.log(
        `Foundational sweeps — expired: ${expired}, cancelled abandoned: ${cancelled}`,
      );
    } catch (err) {
      this.logger.error(
        `Foundational daily sweep failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async handleOverdueSweep() {
    try {
      const overdue = await this.enrolments.markOverdueActivities();
      if (overdue > 0) {
        this.logger.log(`Foundational overdue sweep marked ${overdue} activities`);
      }
    } catch (err) {
      this.logger.error(
        `Foundational overdue sweep failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
