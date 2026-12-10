package br.com.concursosimulator.examdiagnosis.infrastructure.persistence;

import br.com.concursosimulator.examdiagnosis.application.ExamSummary;
import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.questionbank.domain.Discipline;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import br.com.concursosimulator.questionbank.domain.Topic;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.hibernate.exception.ConstraintViolationException;
import tools.jackson.databind.json.JsonMapper;

/** Conversões entre linhas ed_* e o domínio. O conteúdo da questão fica em JSONB ({@link Payload}). */
final class ExamRows {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** Instantes lidos como texto UTC para não depender do mapeamento de tipos do driver. */
    static final String IMPORTED_AT = "to_char(e.imported_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')";

    /**
     * Dupla marcação com a letra do gabarito entre as marcadas, derivada de {@code answer_key}/{@code marked} (D5):
     * espelha {@link ExamQuestion#markedIncludesKey()}.
     */
    static final String MARKED_INCLUDES_KEY =
            "q.outcome='ANNULLED_MULTIPLE_MARK' and strpos(q.marked, q.answer_key) > 0";

    static final String SUMMARY_COLUMNS =
            "e.id, e.exam_key, e.title, e.contest, e.board, e.year, e.role, cast(e.applied_on as text),"
                    + " e.canonical_role_id, e.answer_key_source, e.answer_key_note, e.question_count, " + IMPORTED_AT
                    + ","
                    + " count(*) filter (where q.outcome='CORRECT'), count(*) filter (where q.outcome='WRONG'),"
                    + " count(*) filter (where q.outcome='BLANK'), count(*) filter (where q.outcome='ANNULLED_MULTIPLE_MARK'),"
                    + " count(*) filter (where q.outcome='VOIDED_BY_BOARD'),"
                    + " count(*) filter (where q.in_notebook and not exists"
                    + " (select 1 from ed_retry r where r.question_id=q.id and r.correct)),"
                    + " count(*) filter (where " + MARKED_INCLUDES_KEY + ")";

    static final String SUMMARY_FROM =
            " from ed_exam e join ed_question q on q.exam_id=e.id and q.owner_id=e.owner_id where e.owner_id=:owner";

    static final String SUMMARY_GROUP = " group by e.id order by e.imported_at desc, e.id";

    private ExamRows() {}

    record Option(String letter, String text) {}

    record Photo(int page, String sha256) {}

    /**
     * Conteúdo da questão gravado em {@code ed_question.payload}: textos puros, páginas de origem e as fotos dessas
     * páginas (página → SHA-256). A ligação que autoriza servir a foto fica em {@code ed_question_image}.
     */
    record Payload(
            String theme,
            Integer page,
            List<Integer> sourcePages,
            String statement,
            List<Option> alternatives,
            String resolution,
            List<Photo> photos) {}

    static String payload(ExamQuestion q) {
        var options = q.alternatives().stream()
                .map(a -> new Option(a.letter().toString(), a.content().text()))
                .toList();
        return JSON.writeValueAsString(new Payload(
                q.theme().orElse(null),
                q.page().orElse(null),
                q.sourcePages(),
                q.statement().text(),
                options,
                q.resolution().map(ExamText::text).orElse(null),
                q.photos().stream().map(p -> new Photo(p.page(), p.sha256())).toList()));
    }

    static ExamQuestion question(UUID id, int number, String subjectKey, String answerKey, String marked, String json) {
        var payload = JSON.readValue(json, Payload.class);
        var alternatives = payload.alternatives().stream()
                .map(o -> new Alternative(Letter.of(o.letter()), new ExamText(o.text())))
                .toList();
        return ExamQuestion.create(
                id,
                number,
                subjectKey,
                payload.theme(),
                payload.page(),
                // Gravadas as páginas efetivas: vazia (sem página) volta a ser "não declarada".
                payload.sourcePages().isEmpty() ? null : payload.sourcePages(),
                new ExamText(payload.statement()),
                alternatives,
                answerKey == null ? AnswerKey.voided() : AnswerKey.of(Letter.of(answerKey)),
                new MarkedAnswer(
                        marked.chars().mapToObj(c -> new Letter((char) c)).toList()),
                payload.resolution() == null ? null : new ExamText(payload.resolution()),
                payload.photos().stream()
                        .map(p -> new SourcePhoto(p.page(), p.sha256()))
                        .toList(),
                null);
    }

    static String letters(ExamQuestion q) {
        var out = new StringBuilder();
        q.alternatives().forEach(a -> out.append(a.letter().value()));
        return out.toString();
    }

    static String marked(ExamQuestion q) {
        var out = new StringBuilder();
        q.marked().letters().forEach(l -> out.append(l.value()));
        return out.toString();
    }

    static ExamSummary summary(Object[] row) {
        var metadata = new ExamMetadata(
                (String) row[1],
                (String) row[2],
                (String) row[3],
                (String) row[4],
                integer(row[5]),
                (String) row[6],
                row[7] == null ? null : LocalDate.parse((String) row[7]),
                row[8] == null ? null : TargetRole.fromId((String) row[8]),
                AnswerKeySource.valueOf((String) row[9]),
                (String) row[10]);
        var counts = new ExamDiagnosis.Counts(
                integer(row[13]),
                integer(row[14]),
                integer(row[15]),
                integer(row[16]),
                integer(row[17]),
                integer(row[19]));
        return new ExamSummary(
                uuid(row[0]), metadata, Instant.parse((String) row[12]), integer(row[11]), counts, integer(row[18]));
    }

    static ExamDiscipline discipline(String key, String name, String canonical) {
        return new ExamDiscipline(key, name, canonical == null ? null : Discipline.fromId(canonical));
    }

    static ExamSubject subject(String key, String disciplineKey, String name, String canonicalTopic) {
        return new ExamSubject(key, disciplineKey, name, canonicalTopic == null ? null : Topic.fromId(canonicalTopic));
    }

    static UUID uuid(Object value) {
        return value instanceof UUID id ? id : UUID.fromString(value.toString());
    }

    static int integer(Object value) {
        return Math.toIntExact(((Number) value).longValue());
    }

    /** Nome da constraint violada, procurando na cadeia de causas; vazio para qualquer outra falha. */
    static Optional<String> violatedConstraint(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause())
            if (cause instanceof ConstraintViolationException violation && violation.getConstraintName() != null)
                return Optional.of(violation.getConstraintName());
        return Optional.empty();
    }
}
