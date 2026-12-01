-- Patient updates already lock their row. Medication changes take the same lock
-- as Wellness generation, so a concurrent plan cannot retain removed facts.
CREATE OR REPLACE FUNCTION carecycle_invalidate_wellness_patient()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW."age", NEW."conditions", NEW."allergies", NEW."notes", NEW."language", NEW."timezone")
     IS DISTINCT FROM ROW(OLD."age", OLD."conditions", OLD."allergies", OLD."notes", OLD."language", OLD."timezone") THEN
    DELETE FROM wellness_plans WHERE "patientId" = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER carecycle_wellness_patient_changed
AFTER UPDATE OF "age", "conditions", "allergies", "notes", "language", "timezone" ON patients
FOR EACH ROW EXECUTE FUNCTION carecycle_invalidate_wellness_patient();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION carecycle_invalidate_wellness_medicine()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pid integer;
BEGIN
  IF TG_OP = 'DELETE' THEN pid := OLD."patientId";
  ELSE pid := NEW."patientId";
  END IF;
  IF TG_OP = 'UPDATE' AND
    ROW(NEW."name", NEW."strength", NEW."instructions", NEW."active", NEW."dosePerIntake", NEW."doseUnit", NEW."times", NEW."startDate", NEW."endDate", NEW."scheduleType")
    IS NOT DISTINCT FROM
    ROW(OLD."name", OLD."strength", OLD."instructions", OLD."active", OLD."dosePerIntake", OLD."doseUnit", OLD."times", OLD."startDate", OLD."endDate", OLD."scheduleType") THEN
    RETURN NEW;
  END IF;
  PERFORM id FROM patients WHERE id = pid FOR UPDATE;
  DELETE FROM wellness_plans WHERE "patientId" = pid;
  IF TG_OP = 'DELETE' THEN RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER carecycle_wellness_medicine_changed
BEFORE INSERT OR DELETE OR UPDATE OF "name", "strength", "instructions", "active", "dosePerIntake", "doseUnit", "times", "startDate", "endDate", "scheduleType" ON medications
FOR EACH ROW EXECUTE FUNCTION carecycle_invalidate_wellness_medicine();
