-- Removes the C# starters. The Java ones are in the git history
-- (scripts/fix_trilha_java_class_structure.sql).
BEGIN;
UPDATE challenges
   SET starter_code_by_language = starter_code_by_language - 'csharp'
 WHERE starter_code_by_language ? 'csharp';
COMMIT;
