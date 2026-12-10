package br.com.concursosimulator.examdiagnosis.infrastructure.persistence;

import static br.com.concursosimulator.examdiagnosis.infrastructure.persistence.ExamRows.*;

import br.com.concursosimulator.examdiagnosis.application.ExamEvidence;
import br.com.concursosimulator.examdiagnosis.application.ExamSummary;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.util.*;
import java.util.function.Function;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Provas realizadas em SQL nativo (bytea, JSONB e constraints compostas). Toda consulta filtra pelo dono; textos
 * opcionais vão como '' e viram NULL no banco ({@code nullif}), sem depender da tipagem de nulos do driver.
 */
@Repository
public class JpaTakenExamStore implements TakenExamStore {
    static final Set<String> COLLISIONS = Set.of("ed_exam_owner_digest_key", "ed_exam_owner_key_key");
    private final EntityManager em;
    private final TransactionTemplate writes;
    private final TransactionTemplate reads;

    public JpaTakenExamStore(EntityManager em, PlatformTransactionManager manager) {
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
    public <T> T transaction(Function<Session, T> operation) {
        try {
            return writes.execute(status -> {
                var result = operation.apply(new JpaSession());
                em.flush();
                return result;
            });
        } catch (RuntimeException failure) {
            // Já fora da transação (rollback feito): só as duas chaves únicas da importação são corrida conhecida.
            if (violatedConstraint(failure).filter(COLLISIONS::contains).isPresent()) throw new Collision(failure);
            throw failure;
        }
    }

    @Override
    public List<ExamSummary> list(UUID owner) {
        return reads.execute(status -> summaries(owner, "", Map.of()));
    }

    @Override
    public Optional<ExamSummary> summary(UUID owner, UUID examId) {
        return reads.execute(status -> summaries(owner, " and e.id=:exam", Map.of("exam", examId)).stream()
                .findFirst());
    }

    @Override
    public Optional<ExamEvidence> examEvidence(UUID owner, UUID examId) {
        return reads.execute(status -> {
            if (summaries(owner, " and e.id=:exam", Map.of("exam", examId)).isEmpty()) return Optional.empty();
            var used = " and exists(select 1 from ed_question q where q.owner_id=s.owner_id and q.subject_key=s.key"
                    + " and q.exam_id=:exam)";
            return Optional.of(evidence(owner, used, " and q.exam_id=:exam", Map.of("exam", examId)));
        });
    }

    @Override
    public ExamEvidence allEvidence(UUID owner) {
        return reads.execute(status -> evidence(owner, "", "", Map.of()));
    }

    @Override
    public Optional<TargetRole> latestCanonicalRole(UUID owner) {
        return reads.execute(status -> {
            List<?> ids = em.createNativeQuery(
                            "select canonical_role_id from ed_exam where owner_id=:owner and canonical_role_id is not null"
                                    + " order by imported_at desc, id limit 1")
                    .setParameter("owner", owner)
                    .getResultList();
            return ids.stream().findFirst().map(id -> TargetRole.fromId(id.toString()));
        });
    }

    @SuppressWarnings("unchecked")
    private List<ExamSummary> summaries(UUID owner, String condition, Map<String, Object> parameters) {
        var query = em.createNativeQuery("select " + SUMMARY_COLUMNS + SUMMARY_FROM + condition + SUMMARY_GROUP);
        query.setParameter("owner", owner);
        parameters.forEach(query::setParameter);
        return ((List<Object[]>) query.getResultList())
                .stream().map(ExamRows::summary).toList();
    }

    @SuppressWarnings("unchecked")
    private ExamEvidence evidence(
            UUID owner, String subjectCondition, String questionCondition, Map<String, Object> p) {
        var subjectQuery = em.createNativeQuery(
                "select s.key, s.discipline_key, s.name, s.canonical_topic_id from ed_subject s where s.owner_id=:owner"
                        + subjectCondition + " order by s.key");
        var subjects = ((List<Object[]>) bind(subjectQuery, owner, p).getResultList())
                .stream()
                        .map(r -> subject((String) r[0], (String) r[1], (String) r[2], (String) r[3]))
                        .toList();
        var keys = subjects.stream().map(ExamSubject::disciplineKey).collect(java.util.stream.Collectors.toSet());
        var disciplines =
                disciplines(owner).stream().filter(d -> keys.contains(d.key())).toList();
        var questionQuery = em.createNativeQuery("select q.exam_id, q.subject_key, q.outcome, q.in_notebook,"
                + " exists(select 1 from ed_retry r where r.question_id=q.id and r.correct),"
                + " coalesce(" + ExamRows.MARKED_INCLUDES_KEY + ", false)"
                + " from ed_question q where q.owner_id=:owner" + questionCondition
                + " order by q.exam_id, q.number");
        var evidence = ((List<Object[]>) bind(questionQuery, owner, p).getResultList())
                .stream()
                        .map(r -> {
                            var outcome = QuestionOutcome.valueOf((String) r[2]);
                            var status = !(Boolean) r[3]
                                    ? NotebookStatus.NOT_IN_NOTEBOOK
                                    : (Boolean) r[4] ? NotebookStatus.RESOLVED : NotebookStatus.PENDING;
                            return new ExamDiagnosis.Evidence(
                                    uuid(r[0]), (String) r[1], outcome, status, (Boolean) r[5]);
                        })
                        .toList();
        return new ExamEvidence(new ExamCatalog(disciplines, subjects), evidence);
    }

    private static Query bind(Query query, UUID owner, Map<String, Object> parameters) {
        query.setParameter("owner", owner);
        parameters.forEach(query::setParameter);
        return query;
    }

    @SuppressWarnings("unchecked")
    private List<ExamDiscipline> disciplines(UUID owner) {
        return ((List<Object[]>) em.createNativeQuery(
                                "select key, name, canonical_discipline_id from ed_discipline where owner_id=:owner"
                                        + " order by key")
                        .setParameter("owner", owner)
                        .getResultList())
                .stream()
                        .map(r -> discipline((String) r[0], (String) r[1], (String) r[2]))
                        .toList();
    }

    @SuppressWarnings("unchecked")
    private List<ExamSubject> subjects(UUID owner) {
        return ((List<Object[]>)
                        em.createNativeQuery("select key, discipline_key, name, canonical_topic_id from ed_subject"
                                        + " where owner_id=:owner order by key")
                                .setParameter("owner", owner)
                                .getResultList())
                .stream()
                        .map(r -> subject((String) r[0], (String) r[1], (String) r[2], (String) r[3]))
                        .toList();
    }

    private static String text(String value) {
        return value == null ? "" : value;
    }

    private final class JpaSession implements Session {
        @Override
        public void lockOwner(UUID owner) {
            // Trava transacional por conta: serializa cota e catálogo sem bloquear outras escritas do usuário.
            em.createNativeQuery("select count(*) from (select pg_advisory_xact_lock("
                            + "hashtextextended('ed_exam:' || cast(:owner as text), 0))) l")
                    .setParameter("owner", owner)
                    .getSingleResult();
        }

        @Override
        public Optional<ExamSummary> byDigest(UUID owner, PackageDigest digest) {
            return summaries(owner, " and e.digest=:digest", Map.of("digest", digest.value())).stream()
                    .findFirst();
        }

        @Override
        public Optional<ExamSummary> byKey(UUID owner, String examKey) {
            return summaries(owner, " and e.exam_key=:key", Map.of("key", examKey)).stream()
                    .findFirst();
        }

        @Override
        public int count(UUID owner) {
            return integer(em.createNativeQuery("select count(*) from ed_exam where owner_id=:owner")
                    .setParameter("owner", owner)
                    .getSingleResult());
        }

        @Override
        public List<ExamDiscipline> disciplines(UUID owner) {
            return JpaTakenExamStore.this.disciplines(owner);
        }

        @Override
        public List<ExamSubject> subjects(UUID owner) {
            return JpaTakenExamStore.this.subjects(owner);
        }

        @Override
        public void addCatalog(UUID owner, List<ExamDiscipline> disciplines, List<ExamSubject> subjects) {
            for (var d : disciplines)
                em.createNativeQuery("insert into ed_discipline(owner_id,key,name,canonical_discipline_id)"
                                + " values (:owner,:key,:name,nullif(:canonical,''))")
                        .setParameter("owner", owner)
                        .setParameter("key", d.key())
                        .setParameter("name", d.name())
                        .setParameter(
                                "canonical",
                                d.canonical() == null ? "" : d.canonical().id())
                        .executeUpdate();
            for (var s : subjects) {
                var topic = s.canonical();
                em.createNativeQuery("insert into ed_subject(owner_id,key,discipline_key,name,canonical_discipline_id,"
                                + "canonical_topic_id) values (:owner,:key,:discipline,:name,nullif(:canonicalDiscipline,''),"
                                + "nullif(:topic,''))")
                        .setParameter("owner", owner)
                        .setParameter("key", s.key())
                        .setParameter("discipline", s.disciplineKey())
                        .setParameter("name", s.name())
                        .setParameter(
                                "canonicalDiscipline",
                                topic == null ? "" : topic.discipline().id())
                        .setParameter("topic", topic == null ? "" : topic.id())
                        .executeUpdate();
            }
        }

        @Override
        public void add(TakenExam exam) {
            var m = exam.metadata();
            em.createNativeQuery(
                            "insert into ed_exam(id,owner_id,exam_key,digest,title,contest,board,role,year,applied_on,"
                                    + "canonical_role_id,answer_key_source,answer_key_note,question_count,imported_at) values"
                                    + " (:id,:owner,:key,:digest,:title,:contest,:board,:role,:year,"
                                    + "cast(nullif(:appliedOn,'') as date),nullif(:canonicalRole,''),:source,nullif(:note,''),"
                                    + ":questions,:importedAt)")
                    .setParameter("id", exam.id())
                    .setParameter("owner", exam.owner())
                    .setParameter("key", m.key())
                    .setParameter("digest", exam.digest().value())
                    .setParameter("title", m.title())
                    .setParameter("contest", m.contest())
                    .setParameter("board", m.board())
                    .setParameter("role", m.role())
                    .setParameter("year", m.year())
                    .setParameter(
                            "appliedOn",
                            m.appliedOn() == null ? "" : m.appliedOn().toString())
                    .setParameter(
                            "canonicalRole",
                            m.canonicalRole() == null ? "" : m.canonicalRole().id())
                    .setParameter("source", m.answerKeySource().name())
                    .setParameter("note", text(m.answerKeyNote()))
                    .setParameter("questions", exam.questions().size())
                    .setParameter("importedAt", exam.importedAt())
                    .executeUpdate();
            for (var image : exam.images())
                em.createNativeQuery("insert into ed_image(exam_id,owner_id,sha256,media_type,content)"
                                + " values (:exam,:owner,:sha,:type,:content)")
                        .setParameter("exam", exam.id())
                        .setParameter("owner", exam.owner())
                        .setParameter("sha", image.sha256())
                        .setParameter("type", image.mediaType().value())
                        .setParameter("content", image.bytes())
                        .executeUpdate();
            for (var q : exam.questions()) {
                em.createNativeQuery(
                                "insert into ed_question(id,exam_id,owner_id,number,subject_key,letters,answer_key,"
                                        + "marked,outcome,payload) values (:id,:exam,:owner,:number,:subject,:letters,"
                                        + "nullif(:key,''),:marked,:outcome,cast(:payload as jsonb))")
                        .setParameter("id", q.id())
                        .setParameter("exam", exam.id())
                        .setParameter("owner", exam.owner())
                        .setParameter("number", q.number())
                        .setParameter("subject", q.subjectKey())
                        .setParameter("letters", letters(q))
                        .setParameter(
                                "key",
                                q.answerKey()
                                        .correctLetter()
                                        .map(Letter::toString)
                                        .orElse(""))
                        .setParameter("marked", marked(q))
                        .setParameter("outcome", q.outcome().name())
                        .setParameter("payload", payload(q))
                        .executeUpdate();
                var descriptions = new LinkedHashMap<String, String>();
                imageRefs(q).forEach(r -> descriptions.putIfAbsent(r.sha256(), r.description()));
                descriptions.forEach((sha, description) -> em.createNativeQuery(
                                "insert into ed_question_image(question_id,exam_id,sha256,description)"
                                        + " values (:question,:exam,:sha,:description)")
                        .setParameter("question", q.id())
                        .setParameter("exam", exam.id())
                        .setParameter("sha", sha)
                        .setParameter("description", description)
                        .executeUpdate());
            }
        }

        @Override
        public boolean delete(UUID owner, UUID examId) {
            int removed = em.createNativeQuery("delete from ed_exam where id=:exam and owner_id=:owner")
                    .setParameter("exam", examId)
                    .setParameter("owner", owner)
                    .executeUpdate();
            if (removed == 0) return false;
            // Catálogo é da conta, mas só existe enquanto alguma prova o usa.
            em.createNativeQuery("delete from ed_subject s where s.owner_id=:owner and not exists"
                            + " (select 1 from ed_question q where q.owner_id=s.owner_id and q.subject_key=s.key)")
                    .setParameter("owner", owner)
                    .executeUpdate();
            em.createNativeQuery("delete from ed_discipline d where d.owner_id=:owner and not exists"
                            + " (select 1 from ed_subject s where s.owner_id=d.owner_id and s.discipline_key=d.key)")
                    .setParameter("owner", owner)
                    .executeUpdate();
            return true;
        }
    }

    /** Referências de imagem da questão em ordem de aparição; a primeira descrição de cada imagem vale. */
    private static List<ImageRef> imageRefs(ExamQuestion q) {
        var refs = new ArrayList<ImageRef>(q.statement().images());
        q.alternatives().forEach(a -> refs.addAll(a.content().images()));
        q.resolution().ifPresent(r -> refs.addAll(r.images()));
        return refs;
    }
}
