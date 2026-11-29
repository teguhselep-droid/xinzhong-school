ALTER TABLE `classes` ADD `daily_fee` integer;--> statement-breakpoint
ALTER TABLE `school_payments` ADD `daily_fee` integer;
--> statement-breakpoint
CREATE TRIGGER tuition_daily_payment_validate BEFORE INSERT ON school_payments
WHEN NEW.kind = 'tuition' AND NEW.daily_fee IS NOT NULL
BEGIN
  SELECT CASE WHEN NEW.daily_fee < 1 OR NEW.daily_fee IS NOT (
    SELECT daily_fee FROM classes WHERE id = NEW.class_id
  ) OR NEW.total <> NEW.daily_fee * json_array_length(NEW.detail)
    OR json_array_length(NEW.detail) NOT BETWEEN 1 AND 99
    THEN RAISE(ABORT, 'PAYMENT_DAILY_FEE_CHANGED') END;
  SELECT CASE WHEN EXISTS (
    SELECT id FROM (
      SELECT d.id FROM class_days d WHERE d.class_id = NEW.class_id
        AND NOT EXISTS (SELECT 1 FROM tuition_coverage t WHERE t.student_id = NEW.student_id AND t.day_id = d.id AND t.released = 0)
        AND NOT EXISTS (SELECT 1 FROM class_leave_days l WHERE l.student_id = NEW.student_id AND l.day_id = d.id)
      ORDER BY d.date, d.time, d.day_number LIMIT json_array_length(NEW.detail)
    ) EXCEPT SELECT json_extract(value, '$.id') FROM json_each(NEW.detail)
  ) THEN RAISE(ABORT, 'PAYMENT_DAYS_CHANGED') END;
END;
