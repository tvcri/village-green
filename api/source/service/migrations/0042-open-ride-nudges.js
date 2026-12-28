const MigrationHandler = require('./lib/MigrationHandler')

// Automatic repeat emails for rides that still have no volunteer
// (VG-202612-564, rule settled by Margie 2026-12-21). The event decides which
// rides are due and queues notification_event rows; the email sidecar sends them.
//
//   two_week_nudge  14 calendar days before service, if volunteers were last
//                   emailed about the ride 7 or more days ago
//   one_week_nudge  7 calendar days before service, unless volunteers were
//                   emailed yesterday
//   last_chance     3 business days before service: the business day before the
//                   member is called, so the call always comes after it
//
// A ride first emailed today or later gets nothing: that first email already
// serves the purpose.
//
// Deliberate choices:
// - THE EVENT IS CREATED DISABLED. Staff send repeats by hand until go-live.
//   ALTER EVENT evt_queue_open_ride_nudges ENABLE turns it on, DISABLE off.
//   Each email is due on one exact day, so enabling it releases no backlog.
// - 5 AM Eastern is checked against the clock, not set by STARTS, which would
//   drift an hour with daylight saving. The event wakes every 10 minutes and
//   acts only in the 5 o'clock hour, so a restart at 5:00 is caught up; the
//   same-day check keeps repeats out.
// - payload.sendBefore is the first Eastern date on which the email must no
//   longer go out: the call day for a last chance, tomorrow for a nudge.
// - "Emailed" leaves out failed rows and rows that reached nobody.
// - Holidays are the 12 office holidays in the Hub SC Handbook, on their actual
//   dates. They are computed, so there is no list to run out.
//
// createdUserId tells hand-sent emails from automatic ones: the signed-in user,
// or the task user below. NULL for older rows and for vg_reminder_enqueue.
const upMigration = [
  `ALTER TABLE notification_event
    MODIFY COLUMN eventType VARCHAR(32) NOT NULL
      COMMENT 'open | confirmed | cancelled | reminder | two_week_nudge | one_week_nudge | last_chance | member_welcome | enroll_ineligible',
    ADD COLUMN createdUserId INT NULL
      COMMENT 'Who caused the email; a task user for automatic ones',
    ADD CONSTRAINT fk_notification_event_created_user
      FOREIGN KEY (createdUserId) REFERENCES user_data (userId)`,

  // Copied in generateSchema.sh for fresh installs; change the two together.
  `INSERT INTO user_data (username, taskName, status)
    VALUES ('_task_open_request_nudge', 'open_request_nudge', 'unavailable')`,

  `DROP EVENT IF EXISTS evt_queue_open_ride_nudges`,

  `CREATE EVENT evt_queue_open_ride_nudges
    ON SCHEDULE EVERY 10 MINUTE STARTS '2026-12-22 00:00:00'
    ON COMPLETION PRESERVE DISABLE
  DO BEGIN
    DECLARE v_now DATETIME DEFAULT CONVERT_TZ(UTC_TIMESTAMP(), 'UTC', 'America/New_York');
    DECLARE v_today DATE DEFAULT DATE(v_now);
    DECLARE v_taskUserId INT;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
      ROLLBACK;
      RESIGNAL;
    END;

    IF v_now IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'open ride nudges: MySQL time zone tables are not loaded';
    END IF;

    IF HOUR(v_now) = 5 THEN

      SELECT userId INTO v_taskUserId FROM user_data WHERE taskName = 'open_request_nudge';
      IF v_taskUserId IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'open ride nudges: task user open_request_nudge is missing';
      END IF;

      START TRANSACTION;

      INSERT INTO notification_event (eventType, serviceRequestId, createdUserId, payload)
      WITH RECURSIVE day (d) AS (
        SELECT v_today
        UNION ALL
        SELECT d + INTERVAL 1 DAY FROM day WHERE d < v_today + INTERVAL 14 DAY
      ),
      business (d) AS (
        SELECT d FROM day
        WHERE DAYOFWEEK(d) BETWEEN 2 AND 6
          AND NOT (
            -- New Years Day, Juneteenth, Independence, Veterans, Christmas
            DATE_FORMAT(d, '%m-%d') IN ('01-01', '06-19', '07-04', '11-11', '12-25')
            OR (DAYOFWEEK(d) = 2 AND (
              -- Martin Luther King Jr. (3rd Mon Jan), Presidents (3rd Mon Feb)
              (MONTH(d) IN (1, 2) AND DAY(d) BETWEEN 15 AND 21)
              -- Memorial (last Mon May)
              OR (MONTH(d) = 5 AND DAY(d) >= 25)
              -- Victory (2nd Mon Aug), Columbus/Indigenous Peoples (2nd Mon Oct)
              OR (MONTH(d) IN (8, 10) AND DAY(d) BETWEEN 8 AND 14)
              -- Labor (1st Mon Sep)
              OR (MONTH(d) = 9 AND DAY(d) <= 7)
            ))
            -- Thanksgiving (4th Thu Nov)
            OR (DAYOFWEEK(d) = 5 AND MONTH(d) = 11 AND DAY(d) BETWEEN 22 AND 28)
          )
      ),
      emailed AS (
        SELECT serviceRequestId,
               MIN(DATE(CONVERT_TZ(COALESCE(sentAt, createdAt), 'UTC', 'America/New_York'))) AS firstDate,
               MAX(DATE(CONVERT_TZ(COALESCE(sentAt, createdAt), 'UTC', 'America/New_York'))) AS lastDate
        FROM notification_event
        WHERE eventType IN ('open', 'two_week_nudge', 'one_week_nudge', 'last_chance')
          AND failedAt IS NULL
          AND COALESCE(JSON_LENGTH(recipients), 1) > 0
        GROUP BY serviceRequestId
      ),
      due AS (
        SELECT sr.id,
               CASE
                 WHEN EXISTS (SELECT 1 FROM business WHERE d = v_today)
                   AND (SELECT COUNT(*) FROM business WHERE d < sr.serviceDate) = 3
                   THEN 'last_chance'
                 WHEN sr.serviceDate = v_today + INTERVAL 7 DAY
                   AND e.lastDate < v_today - INTERVAL 1 DAY
                   THEN 'one_week_nudge'
                 WHEN sr.serviceDate = v_today + INTERVAL 14 DAY
                   AND e.lastDate <= v_today - INTERVAL 7 DAY
                   THEN 'two_week_nudge'
               END AS eventType
        FROM service_request sr
        JOIN emailed e ON e.serviceRequestId = sr.id
        WHERE sr.\`status\` = 'Open'
          AND sr.serviceName LIKE 'Ride:%'
          AND sr.serviceDate BETWEEN v_today AND v_today + INTERVAL 14 DAY
          AND e.firstDate < v_today
      )
      SELECT due.eventType, due.id, v_taskUserId,
             JSON_OBJECT('sendBefore', DATE_FORMAT(
               IF(due.eventType = 'last_chance',
                  (SELECT MIN(d) FROM business WHERE d > v_today),
                  v_today + INTERVAL 1 DAY), '%Y-%m-%d'))
      FROM due
      WHERE due.eventType IS NOT NULL
        -- Already queued this morning, sent or not. A ride whose service date
        -- moves is due again on its new day.
        AND NOT EXISTS (
          SELECT 1 FROM notification_event ne
          WHERE ne.serviceRequestId = due.id
            AND ne.eventType = due.eventType
            AND DATE(CONVERT_TZ(ne.createdAt, 'UTC', 'America/New_York')) = v_today
        );

      COMMIT;

    END IF;
  END`,
]

const downMigration = [
  `DROP EVENT IF EXISTS evt_queue_open_ride_nudges`,
  `ALTER TABLE notification_event
    DROP FOREIGN KEY fk_notification_event_created_user,
    DROP COLUMN createdUserId`,
  `DELETE FROM user_data WHERE taskName = 'open_request_nudge'`,
]

const migrationHandler = new MigrationHandler(upMigration, downMigration)
module.exports = {
  up: async (pool) => {
    await migrationHandler.up(pool, __filename)
  },
  down: async (pool) => {
    await migrationHandler.down(pool, __filename)
  }
}
