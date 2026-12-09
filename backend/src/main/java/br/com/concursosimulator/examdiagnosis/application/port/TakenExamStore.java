package br.com.concursosimulator.examdiagnosis.application.port;

import br.com.concursosimulator.examdiagnosis.application.ExamEvidence;
import br.com.concursosimulator.examdiagnosis.application.ExamSummary;
import br.com.concursosimulator.examdiagnosis.domain.*;
import br.com.concursosimulator.questionbank.domain.TargetRole;
import java.util.*;
import java.util.function.Function;

/** Provas realizadas da conta. Toda leitura e escrita é filtrada pelo dono. */
public interface TakenExamStore {
    /** Unidade de escrita; retorna só depois do commit ou do rollback. */
    <T> T transaction(Function<Session, T> operation);

    List<ExamSummary> list(UUID owner);

    Optional<ExamSummary> summary(UUID owner, UUID examId);

    /** Catálogo usado pela prova e evidência das questões dela, com a situação atual do caderno. */
    Optional<ExamEvidence> examEvidence(UUID owner, UUID examId);

    /** Catálogo da conta e evidência de todas as provas. */
    ExamEvidence allEvidence(UUID owner);

    /** Cargo canônico da prova importada mais recente que tiver um. */
    Optional<TargetRole> latestCanonicalRole(UUID owner);

    interface Session {
        /** Serializa as importações e exclusões da mesma conta (cota e catálogo). */
        void lockOwner(UUID owner);

        Optional<ExamSummary> byDigest(UUID owner, PackageDigest digest);

        Optional<ExamSummary> byKey(UUID owner, String examKey);

        int count(UUID owner);

        List<ExamDiscipline> disciplines(UUID owner);

        List<ExamSubject> subjects(UUID owner);

        void addCatalog(UUID owner, List<ExamDiscipline> disciplines, List<ExamSubject> subjects);

        void add(TakenExam exam);

        /** Exclui a prova e as entradas do catálogo que nenhuma outra prova usa. */
        boolean delete(UUID owner, UUID examId);
    }

    /** Corrida na importação: violação de {@code ed_exam_owner_digest_key} ou {@code ed_exam_owner_key_key}. */
    final class Collision extends RuntimeException {
        public Collision(Throwable cause) {
            super("Colisão de importação", cause);
        }
    }
}
