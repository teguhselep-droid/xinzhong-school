CREATE TABLE `classrooms` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`recorded_by` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `classrooms_name_unique` ON `classrooms` (`name`);--> statement-breakpoint
ALTER TABLE `class_days` ADD `classroom_id` integer REFERENCES classrooms(id);--> statement-breakpoint
ALTER TABLE `classes` ADD `classroom_id` integer REFERENCES classrooms(id);
--> statement-breakpoint
INSERT INTO classrooms (name, created_at, recorded_by)
SELECT min(trim(name)), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'migration'
FROM (SELECT location AS name FROM classes UNION ALL SELECT location FROM class_days)
WHERE trim(coalesce(name, '')) <> '' GROUP BY lower(trim(name));
--> statement-breakpoint
CREATE UNIQUE INDEX classroom_name_normalized ON classrooms (lower(trim(name)));
--> statement-breakpoint
UPDATE classes SET classroom_id = (SELECT id FROM classrooms WHERE lower(name) = lower(trim(classes.location)));
--> statement-breakpoint
UPDATE class_days SET classroom_id = (SELECT r.id FROM classrooms r WHERE lower(r.name) = lower(trim(class_days.location)))
WHERE location IS NOT NULL;
--> statement-breakpoint
UPDATE class_days SET classroom_id = (SELECT classroom_id FROM classes WHERE id = class_days.class_id)
WHERE recorded_at IS NOT NULL AND classroom_id IS NULL;
--> statement-breakpoint
CREATE VIEW classroom_bookings AS
SELECT d.id, d.class_id, coalesce(d.classroom_id, c.classroom_id) AS classroom_id,
  unixepoch(d.date || 'T' || d.time || ':00') AS starts_at,
  unixepoch(d.date || 'T' || d.time || ':00') + d.minutes * 60 AS ends_at
FROM class_days d JOIN classes c ON c.id = d.class_id;
--> statement-breakpoint
UPDATE class_days SET location = (SELECT location FROM classes WHERE id = class_days.class_id)
WHERE recorded_at IS NOT NULL AND location IS NULL;

--> statement-breakpoint
CREATE TRIGGER classroom_day_insert BEFORE INSERT ON class_days BEGIN SELECT CASE WHEN EXISTS (
 SELECT 1 FROM classroom_bookings b
 WHERE b.id <> NEW.id AND b.classroom_id = coalesce(NEW.classroom_id, (SELECT classroom_id FROM classes WHERE id = NEW.class_id))
 AND b.starts_at < unixepoch(NEW.date || 'T' || NEW.time || ':00') + NEW.minutes * 60
 AND b.ends_at > unixepoch(NEW.date || 'T' || NEW.time || ':00')
) THEN RAISE(ABORT, 'CLASSROOM_CONFLICT') END; END;
--> statement-breakpoint
CREATE TRIGGER classroom_day_update BEFORE UPDATE OF date, time, minutes, classroom_id ON class_days
WHEN NEW.date IS NOT OLD.date OR NEW.time IS NOT OLD.time OR NEW.minutes IS NOT OLD.minutes
 OR coalesce(NEW.classroom_id, (SELECT classroom_id FROM classes WHERE id = NEW.class_id))
 IS NOT coalesce(OLD.classroom_id, (SELECT classroom_id FROM classes WHERE id = OLD.class_id))
BEGIN SELECT CASE WHEN EXISTS (
 SELECT 1 FROM classroom_bookings b
 WHERE b.id <> NEW.id AND b.classroom_id = coalesce(NEW.classroom_id, (SELECT classroom_id FROM classes WHERE id = NEW.class_id))
 AND b.starts_at < unixepoch(NEW.date || 'T' || NEW.time || ':00') + NEW.minutes * 60
 AND b.ends_at > unixepoch(NEW.date || 'T' || NEW.time || ':00')
) THEN RAISE(ABORT, 'CLASSROOM_CONFLICT') END; END;
--> statement-breakpoint
CREATE TRIGGER classroom_default_update BEFORE UPDATE OF classroom_id ON classes
WHEN NEW.classroom_id IS NOT OLD.classroom_id
BEGIN
 SELECT CASE WHEN EXISTS (
  SELECT 1 FROM class_days d JOIN classroom_bookings b ON b.id <> d.id
  WHERE d.class_id = OLD.id AND d.classroom_id IS NULL
   AND (CASE WHEN b.class_id = OLD.id AND (SELECT classroom_id FROM class_days WHERE id = b.id) IS NULL
     THEN NEW.classroom_id ELSE b.classroom_id END) = NEW.classroom_id
   AND b.starts_at < unixepoch(d.date || 'T' || d.time || ':00') + d.minutes * 60
   AND b.ends_at > unixepoch(d.date || 'T' || d.time || ':00')
 ) THEN RAISE(ABORT, 'CLASSROOM_CONFLICT') END;
END;
