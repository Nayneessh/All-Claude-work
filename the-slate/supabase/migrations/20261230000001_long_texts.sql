-- Long texts. Nothing a recruiter types or uploads is cut at a few thousand characters any more:
--  * what was said on a call (a finding's answer): 4,000 -> 1,000,000 characters
--  * the text read out of a CV or a job description: 200,000 -> 5,000,000 characters
--  * a hiring manager's extra criterion: 300 -> 2,000 characters
-- Only the ceilings of three CHECK constraints change; no row is touched and no other rule is relaxed.
alter table public.screening_findings drop constraint if exists screening_findings_answer_check;
alter table public.screening_findings add constraint screening_findings_answer_check check (char_length(answer) <= 1000000);
alter table public.candidate_file_text drop constraint if exists candidate_file_text_body_check;
alter table public.candidate_file_text add constraint candidate_file_text_body_check check (char_length(body) <= 5000000);
alter table public.mandate_document_text drop constraint if exists mandate_document_text_body_check;
alter table public.mandate_document_text add constraint mandate_document_text_body_check check (char_length(body) <= 5000000);
alter table public.mandate_criteria drop constraint if exists mandate_criteria_text_check;
alter table public.mandate_criteria add constraint mandate_criteria_text_check check (char_length(btrim(text)) >= 2 and char_length(btrim(text)) <= 2000);
