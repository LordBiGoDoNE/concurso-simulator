package br.com.concursosimulator.examdiagnosis.infrastructure.persistence;

import static br.com.concursosimulator.examdiagnosis.infrastructure.persistence.ExamRows.*;

import br.com.concursosimulator.examdiagnosis.application.ImageContent;
import br.com.concursosimulator.examdiagnosis.application.QuestionFilter;
import br.com.concursosimulator.examdiagnosis.application.QuestionPage;
import br.com.concursosimulator.examdiagnosis.application.QuestionRecord;
import br.com.concursosimulator.examdiagnosis.application.port.ExamQuestionStore;
import br.com.concursosimulator.examdiagnosis.domain.*;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Questões de provas, imagens e novas tentativas da conta. Toda consulta filtra pelo dono. */
@Repository
public class JpaExamQuestionStore implements ExamQuestionStore {
    static final String COLLISION = "ed_retry_owner_operation_key";

    private static final String COLUMNS = "select q.id, q.number, q.subject_key, cast(q.answer_key as text), q.marked,"
            + " cast(q.payload as text), e.id, e.title, e.answer_key_source, s.name, s.discipline_key,"
            + " s.canonical_topic_id, d.name, d.canonical_discipline_id";

    private static final String FROM = " from ed_question q"
            + " join ed_exam e on e.id=q.exam_id and e.owner_id=q.owner_id"
            + " join ed_subject s on s.owner_id=q.owner_id and s.key=q.subject_key"
            + " join ed_discipline d on d.owner_id=s.owner_id and d.key=s.discipline_key"
            + " where q.owner_id=:owner";

    private static final String RESOLVED =
            "exists(select 1 from ed_retry r where r.question_id=q.id and r.owner_id=q.owner_id and r.correct)";

    private final EntityManager em;
    private final TransactionTemplate writes;
    private final TransactionTemplate reads;

    public JpaExamQuestionStore(EntityManager em, PlatformTransactionManager manager) {
        this.em = em;
        writes = new TransactionTemplate(manager);
        writes.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        writes.setTimeout(15);
        reads = new TransactionTemplate(manager);
        reads.setReadOnly(true);
        reads.setTimeout(15);
        reads.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        reads.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    }

    @Override
    @SuppressWarnings("unchecked")
    public QuestionPage questions(UUID owner, QuestionFilter filter, int page, int size) {
        if (page < 0 || size < 1 || size > QuestionPage.MAX_SIZE) throw new IllegalArgumentException("Página inválida");
        return reads.execute(status -> {
            var condition = new StringBuilder();
            var parameters = new LinkedHashMap<String, Object>();
            parameters.put("owner", owner);
            if (filter.examId() != null) {
                condition.append(" and q.exam_id=:exam");
                parameters.put("exam", filter.examId());
            }
            if (filter.disciplineKey() != null) {
                condition.append(" and s.discipline_key=:discipline");
                parameters.put("discipline", filter.disciplineKey());
            }
            if (filter.subjectKey() != null) {
                condition.append(" and q.subject_key=:subject");
                parameters.put("subject", filter.subjectKey());
            }
            if (filter.topic() != null) {
                condition.append(" and s.canonical_topic_id=:topic");
                parameters.put("topic", filter.topic().id());
            }
            if (filter.outcome() != null) {
                condition.append(" and q.outcome=:outcome");
                parameters.put("outcome", filter.outcome().name());
            }
            if (filter.notebook() != null)
                condition.append(
                        switch (filter.notebook()) {
                            case PENDING -> " and q.in_notebook and not " + RESOLVED;
                            case RESOLVED -> " and q.in_notebook and " + RESOLVED;
                            case NOT_IN_NOTEBOOK -> " and not q.in_notebook";
                        });
            long total = ((Number) bind(em.createNativeQuery("select count(*)" + FROM + condition), parameters)
                            .getSingleResult())
                    .longValue();
            var rows = (List<Object[]>) bind(
                            em.createNativeQuery(COLUMNS + FROM + condition
                                    + " order by e.imported_at desc, e.id, q.number limit :limit offset :offset"),
                            parameters)
                    .setParameter("limit", size)
                    .setParameter("offset", (long) page * size)
                    .getResultList();
            return new QuestionPage(records(owner, rows), page, size, total);
        });
    }

    @Override
    public Optional<QuestionRecord> question(UUID owner, UUID questionId) {
        return reads.execute(status -> find(owner, questionId));
    }

    @Override
    @SuppressWarnings("unchecked")
    public Optional<ImageContent> image(UUID owner, UUID questionId, String sha256) {
        return reads.execute(status -> ((List<Object[]>) em.createNativeQuery(
                                "select cast(i.sha256 as text), i.media_type, i.content, qi.description from ed_question_image qi"
                                        + " join ed_question q on q.id=qi.question_id and q.exam_id=qi.exam_id"
                                        + " join ed_image i on i.exam_id=qi.exam_id and i.sha256=qi.sha256"
                                        + " where q.owner_id=:owner and q.id=:question and qi.sha256=:sha")
                        .setParameter("owner", owner)
                        .setParameter("question", questionId)
                        .setParameter("sha", sha256)
                        .getResultList())
                .stream()
                        .findFirst()
                        .map(r -> new ImageContent(
                                new ExamImage(
                                        ((String) r[0]).trim(), ExamImage.MediaType.fromValue((String) r[1]), (byte[])
                                                r[2]),
                                (String) r[3])));
    }

    @Override
    public <T> T retryTransaction(Function<RetrySession, T> operation) {
        try {
            return writes.execute(status -> {
                var result = operation.apply(new JpaRetrySession());
                em.flush();
                return result;
            });
        } catch (RuntimeException failure) {
            if (violatedConstraint(failure).filter(COLLISION::equals).isPresent()) throw new Collision(failure);
            throw failure;
        }
    }

    @SuppressWarnings("unchecked")
    private Optional<QuestionRecord> find(UUID owner, UUID questionId) {
        var rows = (List<Object[]>) em.createNativeQuery(COLUMNS + FROM + " and q.id=:question")
                .setParameter("owner", owner)
                .setParameter("question", questionId)
                .getResultList();
        return records(owner, rows).stream().findFirst();
    }

    private static Query bind(Query query, Map<String, Object> parameters) {
        parameters.forEach(query::setParameter);
        return query;
    }

    private List<QuestionRecord> records(UUID owner, List<Object[]> rows) {
        if (rows.isEmpty()) return List.of();
        var retries = retries(owner, rows.stream().map(r -> uuid(r[0])).toList());
        return rows.stream()
                .map(r -> {
                    var question = ExamRows.question(
                            uuid(r[0]), integer(r[1]), (String) r[2], (String) r[3], (String) r[4], (String) r[5]);
                    return new QuestionRecord(
                            uuid(r[6]),
                            (String) r[7],
                            AnswerKeySource.valueOf((String) r[8]),
                            discipline((String) r[10], (String) r[12], (String) r[13]),
                            subject((String) r[2], (String) r[10], (String) r[9], (String) r[11]),
                            question,
                            retries.getOrDefault(question.id(), List.of()));
                })
                .toList();
    }

    @SuppressWarnings("unchecked")
    private Map<UUID, List<Retry>> retries(UUID owner, List<UUID> questions) {
        var rows = (List<Object[]>) em.createNativeQuery("select id, question_id, operation_id, chosen, correct, "
                        + IMPORTED_AT.replace("e.imported_at", "answered_at")
                        + " from ed_retry where owner_id=:owner and question_id in (:questions)"
                        + " order by answered_at, id")
                .setParameter("owner", owner)
                .setParameter("questions", questions)
                .getResultList();
        var result = new HashMap<UUID, List<Retry>>();
        for (var r : rows)
            result.computeIfAbsent(uuid(r[1]), k -> new ArrayList<>()).add(retry(owner, r));
        return result;
    }

    private static Retry retry(UUID owner, Object[] r) {
        return new Retry(
                uuid(r[0]),
                owner,
                uuid(r[1]),
                uuid(r[2]),
                Letter.of(r[3].toString()),
                (Boolean) r[4],
                Instant.parse((String) r[5]));
    }

    private final class JpaRetrySession implements RetrySession {
        @Override
        public Optional<QuestionRecord> question(UUID owner, UUID questionId) {
            return find(owner, questionId);
        }

        @Override
        @SuppressWarnings("unchecked")
        public Optional<Retry> byOperation(UUID owner, UUID operationId) {
            return ((List<Object[]>) em.createNativeQuery("select id, question_id, operation_id, chosen, correct, "
                                    + IMPORTED_AT.replace("e.imported_at", "answered_at")
                                    + " from ed_retry where owner_id=:owner and operation_id=:operation")
                            .setParameter("owner", owner)
                            .setParameter("operation", operationId)
                            .getResultList())
                    .stream().findFirst().map(r -> retry(owner, r));
        }

        @Override
        public void add(Retry retry) {
            em.createNativeQuery("insert into ed_retry(id,owner_id,question_id,operation_id,chosen,correct,answered_at)"
                            + " values (:id,:owner,:question,:operation,:chosen,:correct,:at)")
                    .setParameter("id", retry.id())
                    .setParameter("owner", retry.owner())
                    .setParameter("question", retry.questionId())
                    .setParameter("operation", retry.operationId())
                    .setParameter("chosen", retry.chosen().toString())
                    .setParameter("correct", retry.correct())
                    .setParameter("at", retry.answeredAt())
                    .executeUpdate();
        }
    }
}
