-- Provas realizadas (exam-diagnosis): dados privados por conta, aditivos. Nada aqui lê ou altera qb_*/me_*,
-- exceto as FKs de leitura para o catálogo canônico (qb_discipline, qb_topic, qb_role).

CREATE TABLE ed_discipline (
 owner_id UUID NOT NULL REFERENCES app_user(id),
 key VARCHAR(64) NOT NULL CHECK (key ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
 name VARCHAR(200) NOT NULL CHECK (btrim(name) <> ''),
 canonical_discipline_id VARCHAR(64) REFERENCES qb_discipline(id),
 PRIMARY KEY (owner_id, key),
 CONSTRAINT ed_discipline_canonical_key UNIQUE (owner_id, key, canonical_discipline_id)
);

-- O tópico canônico pertence à disciplina canônica da disciplina dona: a FK composta para ed_discipline fixa a
-- disciplina canônica e a FK composta para qb_topic confere o par (tópico, disciplina).
CREATE TABLE ed_subject (
 owner_id UUID NOT NULL,
 key VARCHAR(64) NOT NULL CHECK (key ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
 discipline_key VARCHAR(64) NOT NULL,
 name VARCHAR(200) NOT NULL CHECK (btrim(name) <> ''),
 canonical_discipline_id VARCHAR(64),
 canonical_topic_id VARCHAR(16),
 PRIMARY KEY (owner_id, key),
 FOREIGN KEY (owner_id, discipline_key) REFERENCES ed_discipline(owner_id, key),
 FOREIGN KEY (owner_id, discipline_key, canonical_discipline_id)
  REFERENCES ed_discipline(owner_id, key, canonical_discipline_id),
 FOREIGN KEY (canonical_topic_id, canonical_discipline_id) REFERENCES qb_topic(id, discipline_id),
 CONSTRAINT ed_subject_canonical_pair CHECK ((canonical_topic_id IS NULL) = (canonical_discipline_id IS NULL))
);

CREATE TABLE ed_exam (
 id UUID PRIMARY KEY,
 owner_id UUID NOT NULL REFERENCES app_user(id),
 exam_key VARCHAR(64) NOT NULL CHECK (exam_key ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
 digest CHAR(64) NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 title VARCHAR(200) NOT NULL CHECK (btrim(title) <> ''),
 contest VARCHAR(200) NOT NULL CHECK (btrim(contest) <> ''),
 board VARCHAR(200) NOT NULL CHECK (btrim(board) <> ''),
 role VARCHAR(200) NOT NULL CHECK (btrim(role) <> ''),
 year SMALLINT NOT NULL CHECK (year BETWEEN 1900 AND 2100),
 applied_on DATE,
 canonical_role_id VARCHAR(64) REFERENCES qb_role(id),
 answer_key_source VARCHAR(32) NOT NULL
  CHECK (answer_key_source IN ('OFFICIAL_FINAL', 'OFFICIAL_PRELIMINARY', 'UNOFFICIAL')),
 answer_key_note VARCHAR(2000) CHECK (btrim(answer_key_note) <> ''),
 question_count SMALLINT NOT NULL CHECK (question_count BETWEEN 1 AND 200),
 imported_at TIMESTAMPTZ NOT NULL,
 CONSTRAINT ed_exam_owner_digest_key UNIQUE (owner_id, digest),
 CONSTRAINT ed_exam_owner_key_key UNIQUE (owner_id, exam_key),
 CONSTRAINT ed_exam_id_owner_key UNIQUE (id, owner_id)
);
CREATE INDEX ed_exam_owner_idx ON ed_exam(owner_id, imported_at DESC, id);

-- letters: letras das alternativas na ordem da prova; answer_key NULL = anulada pela banca; marked: letras marcadas.
CREATE TABLE ed_question (
 id UUID PRIMARY KEY,
 exam_id UUID NOT NULL,
 owner_id UUID NOT NULL,
 number SMALLINT NOT NULL CHECK (number BETWEEN 1 AND 999),
 subject_key VARCHAR(64) NOT NULL,
 letters VARCHAR(10) NOT NULL CHECK (letters ~ '^[A-Z]{2,10}$'),
 answer_key CHAR(1) CHECK (answer_key ~ '^[A-Z]$' AND strpos(letters, answer_key) > 0),
 marked VARCHAR(10) NOT NULL CHECK (marked = '' OR marked ~ ('^[' || letters || ']+$')),
 outcome VARCHAR(32) NOT NULL,
 in_notebook BOOLEAN GENERATED ALWAYS AS (outcome IN ('WRONG', 'BLANK', 'ANNULLED_MULTIPLE_MARK')) STORED,
 payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
 FOREIGN KEY (exam_id, owner_id) REFERENCES ed_exam(id, owner_id) ON DELETE CASCADE,
 FOREIGN KEY (owner_id, subject_key) REFERENCES ed_subject(owner_id, key),
 CONSTRAINT ed_question_exam_number_key UNIQUE (exam_id, number),
 CONSTRAINT ed_question_id_owner_key UNIQUE (id, owner_id),
 CONSTRAINT ed_question_id_exam_key UNIQUE (id, exam_id),
 -- Mesma tabela de QuestionOutcome.of (D5).
 CONSTRAINT ed_question_outcome CHECK (
  (answer_key IS NULL AND outcome = 'VOIDED_BY_BOARD')
  OR (answer_key IS NOT NULL AND (
   (marked = '' AND outcome = 'BLANK')
   OR (length(marked) >= 2 AND outcome = 'ANNULLED_MULTIPLE_MARK')
   OR (length(marked) = 1 AND marked = answer_key AND outcome = 'CORRECT')
   OR (length(marked) = 1 AND marked <> answer_key AND outcome = 'WRONG'))))
);
CREATE INDEX ed_question_owner_subject_idx ON ed_question(owner_id, subject_key);
CREATE INDEX ed_question_owner_notebook_idx ON ed_question(owner_id, in_notebook, exam_id, number);

-- Imagens privadas por prova (não usa qb_import_blob, que é global e imutável).
CREATE TABLE ed_image (
 exam_id UUID NOT NULL,
 owner_id UUID NOT NULL,
 sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
 media_type VARCHAR(16) NOT NULL CHECK (media_type IN ('image/png', 'image/jpeg')),
 content BYTEA NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 1048576),
 PRIMARY KEY (exam_id, sha256),
 FOREIGN KEY (exam_id, owner_id) REFERENCES ed_exam(id, owner_id) ON DELETE CASCADE,
 CONSTRAINT ed_image_digest CHECK (encode(sha256(content), 'hex') = sha256)
);

CREATE TABLE ed_question_image (
 question_id UUID NOT NULL,
 exam_id UUID NOT NULL,
 sha256 CHAR(64) NOT NULL,
 description VARCHAR(2000) NOT NULL CHECK (btrim(description) <> ''),
 PRIMARY KEY (question_id, sha256),
 FOREIGN KEY (question_id, exam_id) REFERENCES ed_question(id, exam_id) ON DELETE CASCADE,
 FOREIGN KEY (exam_id, sha256) REFERENCES ed_image(exam_id, sha256) ON DELETE CASCADE
);

CREATE TABLE ed_retry (
 id UUID PRIMARY KEY,
 owner_id UUID NOT NULL,
 question_id UUID NOT NULL,
 operation_id UUID NOT NULL,
 chosen CHAR(1) NOT NULL CHECK (chosen ~ '^[A-Z]$'),
 correct BOOLEAN NOT NULL,
 answered_at TIMESTAMPTZ NOT NULL,
 CONSTRAINT ed_retry_owner_operation_key UNIQUE (owner_id, operation_id),
 FOREIGN KEY (question_id, owner_id) REFERENCES ed_question(id, owner_id) ON DELETE CASCADE
);
CREATE INDEX ed_retry_question_idx ON ed_retry(question_id, answered_at);

-- Linhas são imutáveis: correção de gabarito é exclusão da prova e nova importação.
CREATE FUNCTION ed_immutable() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Taken exam rows are immutable' USING ERRCODE='23514', CONSTRAINT='ed_immutable';
END $$;
CREATE TRIGGER ed_discipline_immutable BEFORE UPDATE ON ed_discipline FOR EACH ROW EXECUTE FUNCTION ed_immutable();
CREATE TRIGGER ed_subject_immutable BEFORE UPDATE ON ed_subject FOR EACH ROW EXECUTE FUNCTION ed_immutable();
CREATE TRIGGER ed_exam_immutable BEFORE UPDATE ON ed_exam FOR EACH ROW EXECUTE FUNCTION ed_immutable();
CREATE TRIGGER ed_question_immutable BEFORE UPDATE ON ed_question FOR EACH ROW EXECUTE FUNCTION ed_immutable();
CREATE TRIGGER ed_image_immutable BEFORE UPDATE ON ed_image FOR EACH ROW EXECUTE FUNCTION ed_immutable();
CREATE TRIGGER ed_question_image_immutable BEFORE UPDATE ON ed_question_image
 FOR EACH ROW EXECUTE FUNCTION ed_immutable();
CREATE TRIGGER ed_retry_immutable BEFORE UPDATE ON ed_retry FOR EACH ROW EXECUTE FUNCTION ed_immutable();

-- Nova tentativa coerente com a questão: não anulada pela banca, letra das alternativas e acerto calculado.
CREATE FUNCTION ed_retry_consistent() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE key CHAR(1); options VARCHAR(10);
BEGIN
 SELECT answer_key, letters INTO key, options FROM ed_question WHERE id = NEW.question_id AND owner_id = NEW.owner_id;
 IF key IS NULL OR strpos(options, NEW.chosen) = 0 OR NEW.correct IS DISTINCT FROM (NEW.chosen = key) THEN
   RAISE EXCEPTION 'Retry inconsistent with question' USING ERRCODE='23514', CONSTRAINT='ed_retry_consistent';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ed_retry_consistent BEFORE INSERT ON ed_retry FOR EACH ROW EXECUTE FUNCTION ed_retry_consistent();

-- Barreira de conta ativa própria do módulo (a função da V13 não muda).
CREATE FUNCTION ed_active_account_guard() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE available BOOLEAN;
BEGIN
 SELECT active INTO available FROM app_user WHERE id = NEW.owner_id FOR SHARE;
 IF available IS NOT TRUE THEN
   RAISE EXCEPTION 'Inactive account' USING ERRCODE='23514', CONSTRAINT='active_account_write';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ed_exam_active_account BEFORE INSERT ON ed_exam
 FOR EACH ROW EXECUTE FUNCTION ed_active_account_guard();
CREATE TRIGGER ed_discipline_active_account BEFORE INSERT ON ed_discipline
 FOR EACH ROW EXECUTE FUNCTION ed_active_account_guard();
CREATE TRIGGER ed_subject_active_account BEFORE INSERT ON ed_subject
 FOR EACH ROW EXECUTE FUNCTION ed_active_account_guard();
CREATE TRIGGER ed_retry_active_account BEFORE INSERT ON ed_retry
 FOR EACH ROW EXECUTE FUNCTION ed_active_account_guard();
